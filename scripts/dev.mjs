// Arranca la aplicación (interfaz web + API) con un solo comando (Requirement 1.1, 1.2 y 1.4).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';

const port = Number(process.env.PORT ?? 3000);

function isPortFree(p) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(p);
  });
}

if (!(await isPortFree(port))) {
  console.error(`
  El puerto ${port} ya está ocupado por otro programa.

  Para usar otro puerto, ejecuta por ejemplo:
      PORT=3001 npm run dev            (macOS, Linux o WSL)
      $env:PORT=3001; npm run dev      (Windows, PowerShell)
  y abre http://localhost:3001
`);
  process.exit(1);
}

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port)], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
