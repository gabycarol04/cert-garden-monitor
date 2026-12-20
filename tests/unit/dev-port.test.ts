import { spawn } from 'node:child_process';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';

/**
 * Requirement 1.4 del MVP: si el puerto está ocupado, `npm run dev` muestra en la terminal cómo usar otro, con la
 * forma de macOS, Linux y WSL y la de PowerShell. Se ocupa un puerto libre cualquiera y se arranca `scripts/dev.mjs`
 * con ese puerto: termina antes de levantar Next.js.
 */
function runDev(port: number): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['scripts/dev.mjs'], { env: { ...process.env, PORT: String(port) } });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('exit', (code) => resolve({ code, output }));
  });
}

describe('Requirement 1.4: puerto ocupado', () => {
  it('Req 1.4: con el puerto ocupado, explica cómo usar otro en Linux, macOS y WSL, y en PowerShell, y termina con error', async () => {
    const busy = net.createServer();
    await new Promise<void>((resolve) => busy.listen(0, resolve));
    const port = (busy.address() as AddressInfo).port;
    try {
      const { code, output } = await runDev(port);
      expect(code).toBe(1);
      expect(output).toContain(`El puerto ${port} ya está ocupado`);
      expect(output).toContain('PORT=3001 npm run dev');
      expect(output).toContain('$env:PORT=3001; npm run dev');
      expect(output).toContain('http://localhost:3001');
    } finally {
      await new Promise<void>((resolve) => busy.close(() => resolve()));
    }
  }, 20_000);
});
