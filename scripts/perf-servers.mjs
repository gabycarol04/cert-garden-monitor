// Servidores para las pruebas de rendimiento del Radar (cert-radar, tarea 23): construye la app una vez y
// arranca dos copias de producción, una a 500 Eventos por segundo (puerto 3200, Requirement 11.1) y otra
// a 20 (puerto 3201, Requirement 11.2). Playwright espera al primero; el segundo ya está arriba para entonces.
import { spawn, spawnSync } from 'node:child_process';

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const common = { CT_SOURCE_URL: '', RADAR_SESSIONS_PER_IP_PER_MIN: '100000', RADAR_MAX_SESSIONS: '50' };

const build = spawnSync(npx, ['next', 'build'], { stdio: 'inherit', env: process.env });
if (build.status !== 0) process.exit(build.status ?? 1);

const start = (port, rate) => spawn(npx, ['next', 'start', '-p', String(port)], { stdio: 'inherit', env: { ...process.env, ...common, RADAR_DEMO_RATE: String(rate) } });
const children = [start(3201, 20)];

async function waitFor(url) {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Todavía no arranca.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No arrancó ${url}`);
}

await waitFor('http://localhost:3201/jardin');
children.push(start(3200, 500));

const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
for (const child of children) child.on('exit', (code) => code && process.exit(code));