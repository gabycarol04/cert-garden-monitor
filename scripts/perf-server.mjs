// Servidor de producción para las pruebas de rendimiento del Radar (cert-radar, tarea 23): construye la app y la
// arranca en un puerto con una cantidad de Eventos por segundo del Modo demo.
//   node scripts/perf-server.mjs 3200 500   (latencia, Requirement 11.1; npm run test:perf)
//   node scripts/perf-server.mjs 3201 20    (memoria, Requirement 11.2; npm run test:soak)
import { spawn, spawnSync } from 'node:child_process';

const [port = '3200', rate = '500'] = process.argv.slice(2);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const build = spawnSync(npx, ['next', 'build'], { stdio: 'inherit', env: process.env });
if (build.status !== 0) process.exit(build.status ?? 1);

const server = spawn(npx, ['next', 'start', '-p', port], {
  stdio: 'inherit',
  // Sin Fuente CT (Modo demo), y sin el cupo por IP ni el máximo de sesiones, porque las pruebas abren el Radar muchas veces.
  env: { ...process.env, CT_SOURCE_URL: '', RADAR_SESSIONS_PER_IP_PER_MIN: '100000', RADAR_MAX_SESSIONS: '50', RADAR_DEMO_RATE: rate },
});
const stop = () => {
  server.kill();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', (code) => process.exit(code ?? 0));