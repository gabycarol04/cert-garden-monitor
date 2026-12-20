import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import tls from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDomain } from '@/lib/checker/tls-check';

/**
 * Requirement 9.3 del MVP: el Verificador solo completa el handshake TLS y lee el certificado, sin enviar
 * peticiones HTTP ni descargar contenido. Se prueba contra un servidor TLS local que anota todo lo que recibe.
 * El certificado y su clave (`tests/fixtures/test-tls-*.pem`) son autofirmados, solo para esta prueba, para el
 * nombre inventado `prueba-local.test`.
 */
const key = readFileSync(new URL('../fixtures/test-tls-key.pem', import.meta.url));
const cert = readFileSync(new URL('../fixtures/test-tls-cert.pem', import.meta.url));

let server: tls.Server | null = null;
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

/** Arranca el servidor y devuelve su puerto, cuántos handshakes completó y cuántos bytes recibió después. */
async function startServer() {
  // `connections` y `closed` cuentan la conexión TCP; `bytes`, lo que llega por TLS después del handshake. El
  // Verificador cierra apenas lee el certificado, así que a veces el servidor ni llega a avisar el handshake.
  const seen = { connections: 0, bytes: 0, closed: 0 };
  server = tls.createServer({ key, cert }, (socket) => {
    socket.on('data', (chunk) => (seen.bytes += chunk.length));
    socket.on('error', () => {});
  });
  server.on('connection', (raw) => {
    seen.connections += 1;
    raw.on('close', () => (seen.closed += 1));
  });
  server.on('tlsClientError', () => {});
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return { port: (server!.address() as AddressInfo).port, seen };
}

describe('Requirement 9.3: solo el handshake, sin HTTP', () => {
  it('Req 9.3: lee el certificado y cierra la conexión sin mandar ni un byte de HTTP', async () => {
    const { port, seen } = await startServer();
    const result = await checkDomain('prueba-local.test', port, {
      now: () => new Date('2030-01-01T00:00:00Z'),
      // Se resuelve al servidor local, y se permite solo en esta prueba (el bloqueo real de IPs privadas tiene sus propias pruebas).
      resolve: async () => ['127.0.0.1'],
      isAllowed: () => true,
      timeoutMs: 5000,
    });
    expect(result.commonName).toBe('prueba-local.test');
    expect(result.san).toContain('prueba-local.test');
    // Espera a que el servidor vea el cierre, para saber que ya no llegará nada más.
    for (let i = 0; i < 100 && seen.closed === 0; i++) await new Promise((r) => setTimeout(r, 10));
    expect(seen.connections).toBe(1);
    expect(seen.closed).toBe(1);
    expect(seen.bytes).toBe(0);
  });
});
