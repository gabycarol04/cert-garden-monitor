import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RADAR_MAX_DOMAINS_PER_EVENT } from '@/lib/config/radar-limits';
import { CertStreamSource, issuerName, parseCertstreamMessage, retryDelayMs } from '@/lib/radar/source/certstream-source';
import { readCtSourceConfig } from '@/lib/radar/source/ct-source';
import type { RadarEvent, SourceStatus } from '@/types/radar';

/**
 * Fuente CT en vivo (cert-radar, tarea 19.1; Requirements 1.1 a 1.7, 2.4 y 12.3). Las pruebas se
 * conectan a un servidor WebSocket falso en 127.0.0.1, nunca a la Fuente CT real (2.5), y mueven el
 * reloj con relojes simulados. Solo se simulan los temporizadores y la fecha: la red es de verdad.
 */

const START = Date.UTC(2026, 11, 13, 12, 0, 0);

// Los temporizadores reales, para esperar la red mientras los demás están simulados.
const realSetTimeout = globalThis.setTimeout;
const sleep = (ms: number) => new Promise<void>((resolve) => realSetTimeout(resolve, ms));

async function until(condition: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
  const started = performance.now();
  while (!condition()) {
    if (performance.now() - started > timeoutMs) throw new Error(`Se agotó el tiempo esperando: ${what}`);
    await sleep(2);
  }
}

/** Un servidor CertStream falso. */
class FakeCertstream {
  readonly sockets: ServerSocket[] = [];
  readonly connectedAt: number[] = [];
  pings = 0;
  /** Si es true, corta cada conexión apenas llega. */
  dropOnConnect = false;
  private constructor(private readonly wss: WebSocketServer) {
    wss.on('connection', (socket) => {
      this.sockets.push(socket);
      this.connectedAt.push(Date.now());
      socket.on('ping', () => {
        this.pings += 1;
      });
      if (this.dropOnConnect) socket.terminate();
    });
  }

  static async start(port = 0): Promise<FakeCertstream> {
    const wss = new WebSocketServer({ host: '127.0.0.1', port });
    await new Promise<void>((resolve, reject) => {
      wss.once('listening', resolve);
      wss.once('error', reject);
    });
    return new FakeCertstream(wss);
  }

  get port(): number {
    return (this.wss.address() as AddressInfo).port;
  }

  get url(): string {
    return `ws://127.0.0.1:${this.port}/`;
  }

  /** Manda un mensaje (o un texto tal cual) a todas las conexiones abiertas. */
  send(message: unknown): void {
    const text = typeof message === 'string' ? message : JSON.stringify(message);
    for (const socket of this.sockets) if (socket.readyState === socket.OPEN) socket.send(text);
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.terminate();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}

const cert = (domains: string[] = ['flores.example', 'www.flores.example']) => ({
  message_type: 'certificate_update',
  data: {
    update_type: 'PrecertLogEntry',
    leaf_cert: {
      all_domains: domains,
      issuer: { CN: 'R3', O: "Let's Encrypt", aggregated: "/C=US/CN=R3/O=Let's Encrypt" },
      not_before: 1_700_000_000,
      not_after: 1_707_776_000,
    },
    source: { name: 'DigiCert Yeti2022-2 Log', url: 'https://yeti2022-2.ct.digicert.com/log' },
    seen: 1_700_000_100.5,
  },
});

describe('cert-radar Requirements 1.1 y 1.7: lectura de los mensajes de CertStream', () => {
  it('Req 1.1: un certificate_update da los dominios, el emisor, las fechas en UTC y el log de origen', () => {
    const parsed = parseCertstreamMessage(JSON.stringify(cert()));
    expect(parsed).toEqual({
      kind: 'event',
      event: {
        domains: ['flores.example', 'www.flores.example'],
        domainsOmitted: 0,
        issuer: "Let's Encrypt R3",
        notBefore: new Date(1_700_000_000 * 1000).toISOString(),
        notAfter: new Date(1_707_776_000 * 1000).toISOString(),
        logName: 'DigiCert Yeti2022-2 Log',
      },
    });
  });

  it('Req 1.1: el emisor usa el CN, con la organización delante si el CN es corto; sin CN usa la organización', () => {
    expect(issuerName({ CN: 'R3', O: "Let's Encrypt" })).toBe("Let's Encrypt R3");
    expect(issuerName({ CN: 'WR1', O: 'Google Trust Services' })).toBe('Google Trust Services WR1');
    expect(issuerName({ CN: 'Sectigo RSA Domain Validation Secure Server CA', O: 'Sectigo Limited' })).toBe('Sectigo RSA Domain Validation Secure Server CA');
    expect(issuerName({ CN: null, O: 'Una Autoridad' })).toBe('Una Autoridad');
    expect(issuerName({ aggregated: '/C=ES/O=X' })).toBe('/C=ES/O=X');
    expect(issuerName(undefined)).toBe('—');
    expect(issuerName({ CN: 'x'.repeat(500) })).toHaveLength(200);
  });

  it('Req 1.1: las fechas y el log que faltan quedan en null; el certificado igual se acepta', () => {
    const message = { message_type: 'certificate_update', data: { leaf_cert: { all_domains: ['a.example'], not_before: 'ayer' } } };
    expect(parseCertstreamMessage(JSON.stringify(message))).toMatchObject({ kind: 'event', event: { notBefore: null, notAfter: null, logName: null, issuer: '—' } });
  });

  it('Req 1.7: un latido se ignora, sin contarlo como descartado', () => {
    expect(parseCertstreamMessage('{"message_type":"heartbeat","timestamp":1.7e9}')).toEqual({ kind: 'ignore' });
  });

  it.each([
    ['un texto que no es JSON', 'esto no es json'],
    ['una lista', '[1,2]'],
    ['un objeto vacío', '{}'],
    ['otro tipo de mensaje', '{"message_type":"dns_entries","data":["a.example"]}'],
    ['sin datos del certificado', '{"message_type":"certificate_update","data":{}}'],
    ['sin dominios', '{"message_type":"certificate_update","data":{"leaf_cert":{}}}'],
    ['con la lista de dominios vacía', '{"message_type":"certificate_update","data":{"leaf_cert":{"all_domains":[]}}}'],
    ['con dominios que no son texto', '{"message_type":"certificate_update","data":{"leaf_cert":{"all_domains":["a.example",7]}}}'],
    ['con un dominio vacío', '{"message_type":"certificate_update","data":{"leaf_cert":{"all_domains":[""]}}}'],
  ])('Req 1.7: %s se descarta', (_name, raw) => {
    expect(parseCertstreamMessage(raw)).toEqual({ kind: 'discard' });
  });

  it('Req 7.6: los dominios que pasan del máximo por Evento se cuentan como omitidos', () => {
    const domains = Array.from({ length: RADAR_MAX_DOMAINS_PER_EVENT + 50 }, (_, i) => `n${i}.example`);
    const parsed = parseCertstreamMessage(JSON.stringify(cert(domains)));
    expect(parsed.kind === 'event' && parsed.event.domains).toHaveLength(RADAR_MAX_DOMAINS_PER_EVENT);
    expect(parsed.kind === 'event' && parsed.event.domainsOmitted).toBe(50);
  });
});

describe('cert-radar Requirements 1.2 y 2.6: CT_SOURCE_URL', () => {
  it('Req 2.6: vacía, con espacios o ausente, no hay Fuente CT', () => {
    expect(readCtSourceConfig({})).toEqual({ kind: 'none' });
    expect(readCtSourceConfig({ CT_SOURCE_URL: '' })).toEqual({ kind: 'none' });
    expect(readCtSourceConfig({ CT_SOURCE_URL: '   ' })).toEqual({ kind: 'none' });
  });

  it('Req 1.2: una dirección ws:// o wss:// es la Fuente CT', () => {
    expect(readCtSourceConfig({ CT_SOURCE_URL: 'ws://127.0.0.1:8080/' })).toEqual({ kind: 'configured', url: 'ws://127.0.0.1:8080/' });
    expect(readCtSourceConfig({ CT_SOURCE_URL: '  wss://certstream.ejemplo.test/full-stream  ' })).toEqual({
      kind: 'configured',
      url: 'wss://certstream.ejemplo.test/full-stream',
    });
  });

  it.each(['http://127.0.0.1:8080/', '127.0.0.1:8080', 'ws://', 'no es una dirección', 'file:///etc/passwd'])('Req 1.2: "%s" no sirve y se ignora', (value) => {
    expect(readCtSourceConfig({ CT_SOURCE_URL: value })).toEqual({ kind: 'invalid' });
  });
});

describe('cert-radar Requirement 1.4: esperas entre reintentos', () => {
  it('Req 1.4: 1, 2, 4, 8, 16 y luego siempre 30 segundos', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map((n) => retryDelayMs(n) / 1000)).toEqual([1, 2, 4, 8, 16, 30, 30, 30]);
  });
});

describe('cert-radar Requirements 1.1 a 1.7, 2.4 y 12.3: CertStreamSource con un servidor WebSocket falso', () => {
  let server: FakeCertstream;
  let source: CertStreamSource | null;
  let events: RadarEvent[];
  let statuses: SourceStatus[];
  let discarded: number;

  const handlers = {
    onEvent: (e: RadarEvent) => void events.push(e),
    onStatus: (s: SourceStatus) => void statuses.push(s),
    onDiscard: () => void (discarded += 1),
  };
  const open = (url = server.url) => {
    source = new CertStreamSource({ url, now: () => Date.now() });
    source.start(handlers);
    return source;
  };
  const reconnecting = () => statuses.filter((s) => s.state === 'reconnecting').length;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: START });
    server = await FakeCertstream.start();
    source = null;
    events = [];
    statuses = [];
    discarded = 0;
  });
  afterEach(async () => {
    source?.stop();
    await server.close();
    vi.useRealTimers();
  });

  it('Req 1.1 y 1.5: se conecta, avisa "live" y entrega cada certificado con su identificador y la hora de recepción', async () => {
    open();
    await until(() => statuses.length === 1, 'estado live');
    expect(statuses).toEqual([{ state: 'live' }]);
    server.send(cert());
    await until(() => events.length === 1, 'el certificado');
    expect(events[0]).toMatchObject({ domains: ['flores.example', 'www.flores.example'], issuer: "Let's Encrypt R3", logName: 'DigiCert Yeti2022-2 Log', receivedAt: new Date(START).toISOString() });
    expect(events[0].id).toMatch(/^[0-9a-f]{6}-[0-9a-z]+$/);
  });

  it('Req 1.7: los latidos se ignoran y los mensajes ilegibles se descartan y se cuentan, sin cortar el flujo', async () => {
    open();
    await until(() => statuses.length === 1, 'estado live');
    server.send({ message_type: 'heartbeat' });
    server.send('esto no es json');
    server.send({ message_type: 'certificate_update', data: { leaf_cert: { all_domains: [] } } });
    server.send(cert(['despues.example']));
    await until(() => events.length === 1, 'el certificado válido');
    expect(discarded).toBe(2);
    expect(events[0].domains).toEqual(['despues.example']);
    expect(statuses).toEqual([{ state: 'live' }]);
  });

  it('Req 1.1: un segundo start() no abre otra conexión', async () => {
    const s = open();
    s.start(handlers);
    await until(() => server.connectedAt.length >= 1, 'la conexión');
    await sleep(30);
    expect(server.connectedAt).toHaveLength(1);
  });

  it('Req 12.3 y 1.1: manda un ping cada 30 segundos, porque el servidor desconecta a quien no lo hace en 60', async () => {
    open();
    await until(() => statuses.length === 1, 'estado live');
    await vi.advanceTimersByTimeAsync(29_999);
    expect(server.pings).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await until(() => server.pings === 1, 'el primer ping');
    server.send(cert());
    await until(() => events.length === 1, 'el certificado');
    await vi.advanceTimersByTimeAsync(30_000);
    await until(() => server.pings === 2, 'el segundo ping');
  });

  it('Req 1.6: 60 segundos sin ningún mensaje cuentan como conexión perdida: avisa "reconectando" y vuelve a conectar', async () => {
    open();
    await until(() => statuses.length === 1, 'estado live');
    await vi.advanceTimersByTimeAsync(59_999);
    expect(statuses).toEqual([{ state: 'live' }]);
    await vi.advanceTimersByTimeAsync(1);
    await until(() => reconnecting() === 1, 'el aviso de reconexión');
    expect(statuses.at(-1)).toEqual({ state: 'reconnecting', attempt: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    await until(() => server.connectedAt.length === 2, 'la segunda conexión');
    await until(() => statuses.at(-1)?.state === 'live', 'volver a live');
  });

  it('Req 1.6: cualquier mensaje, también un latido, reinicia los 60 segundos', async () => {
    open();
    await until(() => statuses.length === 1, 'estado live');
    for (let i = 1; i <= 3; i++) {
      await vi.advanceTimersByTimeAsync(50_000);
      server.send({ message_type: 'heartbeat' });
      await sleep(30);
    }
    expect(server.connectedAt).toHaveLength(1);
    expect(statuses).toEqual([{ state: 'live' }]);
  });

  it('Req 1.4: reintenta a los 1, 2, 4, 8, 16 y luego cada 30 segundos, y avisa "reconectando" con el número de intento', async () => {
    server.dropOnConnect = true;
    open();
    const delays = [1, 2, 4, 8, 16, 30, 30];
    for (let attempt = 1; attempt <= delays.length; attempt++) {
      await until(() => server.connectedAt.length === attempt, `la conexión ${attempt}`);
      await until(() => reconnecting() === attempt, `el aviso de reconexión ${attempt}`);
      const seconds = delays[attempt - 1];
      await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
      expect(server.connectedAt).toHaveLength(attempt);
      await vi.advanceTimersByTimeAsync(1);
    }
    await until(() => server.connectedAt.length === delays.length + 1, 'la última conexión');
    const gaps = server.connectedAt.slice(1).map((t, i) => (t - server.connectedAt[i]) / 1000);
    expect(gaps).toEqual(delays);
    // Los primeros siete avisos llevan el número de intento; la octava conexión también se corta, y no se mira.
    const attempts = statuses.flatMap((s) => (s.state === 'reconnecting' ? [s.attempt] : []));
    expect(attempts.slice(0, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('Req 1.4: después de recibir un mensaje, la espera vuelve a empezar en 1 segundo', async () => {
    server.dropOnConnect = true;
    open();
    await until(() => reconnecting() === 1, 'el primer corte');
    server.dropOnConnect = false;
    await vi.advanceTimersByTimeAsync(1000);
    await until(() => server.connectedAt.length === 2, 'la segunda conexión');
    await until(() => statuses.at(-1)?.state === 'live', 'volver a live');
    server.send(cert());
    await until(() => events.length === 1, 'el certificado');
    server.sockets[1].terminate();
    await until(() => reconnecting() === 2, 'el segundo corte');
    expect(statuses.at(-1)).toEqual({ state: 'reconnecting', attempt: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    await until(() => server.connectedAt.length === 3, 'la tercera conexión');
  });

  it('Req 2.4: a los 30 segundos sin conectar avisa "unavailable" una sola vez, sigue reintentando y vuelve a "live" cuando la fuente vuelve', async () => {
    // Un puerto donde no hay nadie escuchando.
    const dead = await FakeCertstream.start();
    const { port } = dead;
    await dead.close();
    open(`ws://127.0.0.1:${port}/`);
    for (let second = 1; second <= 31; second++) {
      await vi.advanceTimersByTimeAsync(1000);
      await sleep(3);
    }
    const unavailable = statuses.filter((s) => s.state === 'unavailable');
    expect(unavailable).toEqual([{ state: 'unavailable', since: new Date(START).toISOString() }]);
    // Después de avisar, no vuelve a decir "reconectando": sigue "no disponible" hasta conectar.
    const afterIndex = statuses.findIndex((s) => s.state === 'unavailable');
    expect(statuses.slice(afterIndex + 1).filter((s) => s.state === 'reconnecting')).toEqual([]);
    // La fuente vuelve.
    const back = await FakeCertstream.start(port);
    try {
      for (let second = 1; second <= 31 && statuses.at(-1)?.state !== 'live'; second++) {
        await vi.advanceTimersByTimeAsync(1000);
        await sleep(3);
      }
      await until(() => statuses.at(-1)?.state === 'live', 'volver a live');
      expect(back.connectedAt).toHaveLength(1);
    } finally {
      source?.stop();
      await back.close();
    }
  });

  it('Req 2.4: si conecta antes de los 30 segundos, nunca avisa "unavailable"', async () => {
    open();
    await until(() => statuses.length === 1, 'estado live');
    await vi.advanceTimersByTimeAsync(45_000);
    server.send(cert());
    await until(() => events.length === 1, 'el certificado');
    expect(statuses.some((s) => s.state === 'unavailable')).toBe(false);
  });

  it('Req 1.3: stop() cierra la conexión y no vuelve a conectar ni a avisar nada', async () => {
    const s = open();
    await until(() => statuses.length === 1, 'estado live');
    s.stop();
    await until(() => server.sockets[0].readyState === server.sockets[0].CLOSED, 'el cierre del socket');
    const seen = statuses.length;
    await vi.advanceTimersByTimeAsync(180_000);
    await sleep(30);
    expect(server.connectedAt).toHaveLength(1);
    expect(statuses).toHaveLength(seen);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('Req 1.3: se puede volver a arrancar después de detenerla', async () => {
    const s = open();
    await until(() => statuses.length === 1, 'estado live');
    s.stop();
    await until(() => server.sockets[0].readyState === server.sockets[0].CLOSED, 'el cierre del socket');
    s.start(handlers);
    await until(() => server.connectedAt.length === 2, 'la nueva conexión');
    await until(() => statuses.filter((x) => x.state === 'live').length === 2, 'live otra vez');
  });
});
