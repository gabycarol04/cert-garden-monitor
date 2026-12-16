import WebSocket from 'ws';
import {
  RADAR_MAX_DOMAINS_PER_EVENT,
  RADAR_RETRY_DELAYS_S,
  RADAR_SOURCE_HANDSHAKE_MS,
  RADAR_SOURCE_MAX_MESSAGE_BYTES,
  RADAR_SOURCE_PING_MS,
  RADAR_SOURCE_SILENCE_MS,
  RADAR_SOURCE_UNAVAILABLE_MS,
} from '@/lib/config/radar-limits';
import type { RadarEvent } from '@/types/radar';
import { nextEventId, type CtSource, type SourceHandlers } from './ct-source';

/**
 * Fuente CT en vivo (cert-radar, Requirements 1.1 a 1.7 y 2.4; sección "CertStreamSource" del diseño):
 * un cliente del protocolo CertStream, que habla con un `certstream-server-go` propio o público.
 *
 * Este es el único archivo de `lib/radar` que abre una conexión de red, y solo hacia la dirección
 * que el operador puso en `CT_SOURCE_URL`. Nunca se conecta a los dominios de los certificados.
 *
 * - Lee los mensajes `certificate_update`, descarta los latidos y cuenta como descartado cualquier
 *   mensaje que no se pueda leer o que no traiga dominios (1.7).
 * - Manda un ping cada 30 s, porque el servidor desconecta a quien no lo hace en 60 s.
 * - Si se pierde la conexión, reintenta a los 1, 2, 4, 8, 16 y luego cada 30 s (1.4).
 * - Si pasan 60 s sin ningún mensaje, cierra el socket y reintenta (1.6).
 * - Si pasan 30 s sin conectar, avisa `unavailable` (2.4); sigue reintentando.
 */

/** Lo que lleva un Evento antes de recibir su identificador y su hora de recepción. */
type ParsedEvent = Omit<RadarEvent, 'id' | 'receivedAt'>;

export type ParsedMessage = { kind: 'event'; event: ParsedEvent } | { kind: 'ignore' } | { kind: 'discard' };

const MAX_TEXT = 200;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, MAX_TEXT) : null);

/** Segundos desde 1970 (como los manda CertStream) a texto ISO en UTC, o null si no es una fecha válida. */
function epochToIso(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const date = new Date(value * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * El nombre del emisor. Usa el CN; si el CN es corto (como `R3`, `E5` o `WR1`) le antepone la
 * organización (`Let's Encrypt R3`), igual que los nombres del archivo del Modo demo. Sin CN usa la
 * organización, y sin ninguna de las dos, el texto agregado.
 */
export function issuerName(issuer: unknown): string {
  if (!isObject(issuer)) return '—';
  const cn = text(issuer.CN);
  const org = text(issuer.O);
  if (cn && org && cn.length <= 6) return `${org} ${cn}`;
  return cn ?? org ?? text(issuer.aggregated) ?? '—';
}

/**
 * Interpreta un mensaje de CertStream. Devuelve el Evento, `ignore` para los latidos y `discard`
 * para todo lo que no se puede leer (Requirement 1.7). Los dominios que pasan de
 * `RADAR_MAX_DOMAINS_PER_EVENT` se cuentan en `domainsOmitted` (Requirement 7.6).
 */
export function parseCertstreamMessage(raw: string): ParsedMessage {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { kind: 'discard' };
  }
  if (!isObject(value)) return { kind: 'discard' };
  if (value.message_type === 'heartbeat') return { kind: 'ignore' };
  if (value.message_type !== 'certificate_update') return { kind: 'discard' };
  const data = value.data;
  if (!isObject(data) || !isObject(data.leaf_cert)) return { kind: 'discard' };
  const leaf = data.leaf_cert;
  const domains = leaf.all_domains;
  if (!Array.isArray(domains) || domains.length === 0 || !domains.every((d) => typeof d === 'string' && d !== '')) return { kind: 'discard' };
  return {
    kind: 'event',
    event: {
      domains: (domains as string[]).slice(0, RADAR_MAX_DOMAINS_PER_EVENT),
      domainsOmitted: Math.max(0, domains.length - RADAR_MAX_DOMAINS_PER_EVENT),
      issuer: issuerName(leaf.issuer),
      notBefore: epochToIso(leaf.not_before),
      notAfter: epochToIso(leaf.not_after),
      logName: isObject(data.source) ? text(data.source.name) : null,
    },
  };
}

export interface CertStreamSourceOptions {
  /** `ws://` o `wss://` de un servicio CertStream, por ejemplo `ws://127.0.0.1:8080/`. */
  url: string;
  /** Reloj (tech.md regla 7). */
  now: () => number;
}

/** Espera antes del intento número `attempt` (1, 2, 3…): 1, 2, 4, 8, 16 y luego siempre 30 s. */
export const retryDelayMs = (attempt: number) => RADAR_RETRY_DELAYS_S[Math.min(attempt - 1, RADAR_RETRY_DELAYS_S.length - 1)] * 1000;

export class CertStreamSource implements CtSource {
  readonly kind = 'certstream' as const;
  private handlers: SourceHandlers | null = null;
  private socket: WebSocket | null = null;
  /** Intentos fallidos seguidos; vuelve a 0 con el primer mensaje de una conexión sana. */
  private failures = 0;
  /** Desde cuándo no hay conexión (inicio de la espera o primera pérdida), o null si hay una. */
  private downSince: number | null = null;
  private unavailable = false;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private unavailableTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: CertStreamSourceOptions) {}

  start(handlers: SourceHandlers): void {
    if (this.handlers) return;
    this.handlers = handlers;
    this.failures = 0;
    this.markDown();
    this.connect();
  }

  stop(): void {
    this.handlers = null;
    this.clearTimers();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.unavailableTimer) clearTimeout(this.unavailableTimer);
    this.retryTimer = null;
    this.unavailableTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.removeAllListeners();
      // Con un error ya no hay a quién avisar, pero un `error` sin oyente haría caer el proceso.
      socket.on('error', () => {});
      try {
        socket.terminate();
      } catch {
        // Ya estaba cerrado.
      }
    }
  }

  /** Empieza a contar el tiempo sin conexión; a los 30 s se avisa `unavailable` (Requirement 2.4). */
  private markDown(): void {
    if (this.downSince !== null) return;
    this.downSince = this.options.now();
    this.unavailableTimer = setTimeout(() => {
      this.unavailableTimer = null;
      if (!this.handlers || this.downSince === null) return;
      this.unavailable = true;
      this.handlers.onStatus({ state: 'unavailable', since: new Date(this.downSince).toISOString() });
    }, RADAR_SOURCE_UNAVAILABLE_MS);
  }

  private connect(): void {
    if (!this.handlers) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.options.url, {
        handshakeTimeout: RADAR_SOURCE_HANDSHAKE_MS,
        maxPayload: RADAR_SOURCE_MAX_MESSAGE_BYTES,
      });
    } catch {
      // Una dirección que `ws` rechaza al construir el socket cuenta como un intento fallido.
      this.lose(null);
      return;
    }
    this.socket = socket;
    socket.on('open', () => {
      if (this.socket !== socket || !this.handlers) return;
      // Se conectó: ya no hay tiempo sin conexión (Requirement 1.5).
      this.downSince = null;
      this.unavailable = false;
      if (this.unavailableTimer) clearTimeout(this.unavailableTimer);
      this.unavailableTimer = null;
      this.armSilence(socket);
      this.pingTimer = setInterval(() => {
        try {
          socket.ping();
        } catch {
          // Si el socket ya no sirve, el cierre llega por 'close' o 'error'.
        }
      }, RADAR_SOURCE_PING_MS);
      this.handlers.onStatus({ state: 'live' });
    });
    socket.on('message', (data: WebSocket.RawData) => {
      if (this.socket !== socket || !this.handlers) return;
      // Cualquier mensaje, también un latido, prueba que la fuente sigue enviando (Requirement 1.6).
      this.failures = 0;
      this.armSilence(socket);
      const parsed = parseCertstreamMessage(rawToString(data));
      if (parsed.kind === 'ignore') return;
      if (parsed.kind === 'discard') {
        this.handlers.onDiscard();
        return;
      }
      this.handlers.onEvent({ ...parsed.event, id: nextEventId(), receivedAt: new Date(this.options.now()).toISOString() });
    });
    // `error` y `close` llegan juntos casi siempre; `lose` solo actúa una vez por socket.
    socket.on('error', () => this.lose(socket));
    socket.on('close', () => this.lose(socket));
  }

  /** Si pasan 60 s sin ningún mensaje, la conexión cuenta como perdida (Requirement 1.6). */
  private armSilence(socket: WebSocket): void {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => this.lose(socket), RADAR_SOURCE_SILENCE_MS);
  }

  private clearTimers(): void {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.silenceTimer = null;
    this.pingTimer = null;
  }

  /** Se perdió la conexión (o no se pudo abrir): se cierra el socket y se programa el reintento (Requirement 1.4). */
  private lose(socket: WebSocket | null): void {
    if (socket && this.socket !== socket) return;
    const handlers = this.handlers;
    if (!handlers) return;
    this.clearTimers();
    this.socket = null;
    if (socket) {
      socket.removeAllListeners();
      socket.on('error', () => {});
      try {
        socket.terminate();
      } catch {
        // Ya estaba cerrado.
      }
    }
    this.markDown();
    this.failures += 1;
    // Una vez avisado `unavailable`, se conserva ese estado hasta volver a conectar.
    if (!this.unavailable) handlers.onStatus({ state: 'reconnecting', attempt: this.failures });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, retryDelayMs(this.failures));
  }
}

function rawToString(data: WebSocket.RawData): string {
  const buffer = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
  return buffer.toString('utf8');
}
