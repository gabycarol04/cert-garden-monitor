import { RADAR_CLIENT_PING_MS, RADAR_RETRY_DELAYS_S } from '@/lib/config/radar-limits';
import type {
  CreateSessionBody,
  CreateSessionResponse,
  EventDetailResponse,
  InvalidBody,
  RadarMode,
  RadarSseEventName,
  RadarSseMessages,
  UpdateSessionBody,
} from '@/types/radar';

/**
 * Cliente del Radar en el navegador (cert-radar, Requirements 1.9 y 10.14; sección "Reconexión del
 * navegador" del diseño). Crea la sesión, abre el stream SSE, manda el ping y reconecta.
 *
 * No usa el reintento automático de `EventSource`: ante un error lo cierra, espera 1, 2, 4, 8, 16 y
 * luego 30 segundos, y crea una sesión nueva con las listas y la búsqueda del momento.
 */

export type RadarMessage = { [K in RadarSseEventName]: { event: K; data: RadarSseMessages[K] } }[RadarSseEventName];

export type ConnectionState = 'connecting' | 'open' | 'reconnecting' | 'failed';

export interface ConnectionInfo {
  state: ConnectionState;
  mode: RadarMode | null;
  liveAvailable: boolean;
  /** true al volver después de un corte: los Hallazgos de ese intervalo no se recuperan (Requirement 1.9). */
  recoveredFromLoss: boolean;
  /** Con `failed`: el motivo que dio el servidor. */
  failure: InvalidBody['error'] | 'rejected' | null;
}

/** Resultado de pedir un detalle: el Evento, "ya no está en memoria" (410) o una falla de red. */
export type DetailResult = { status: 'ok'; data: EventDetailResponse } | { status: 'gone' } | { status: 'error' };

const SSE_EVENTS: readonly RadarSseEventName[] = ['ready', 'status', 'sample', 'finding', 'match', 'counters'];

/** Lo mínimo de `EventSource` que usa el cliente, para poder reemplazarlo en las pruebas. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void;
  onerror: ((event: Event) => void) | null;
  close(): void;
}

export interface RadarClientOptions {
  /** Las listas, el umbral, el modo guardado y la búsqueda del momento; se piden en cada conexión. */
  body: () => CreateSessionBody;
  onMessage: (message: RadarMessage) => void;
  onConnection: (info: ConnectionInfo) => void;
  fetch?: typeof fetch;
  createEventSource?: (url: string) => EventSourceLike;
  now?: () => number;
}

/** Espera antes del intento número `attempt` (0, 1, 2…): 1, 2, 4, 8, 16 y luego siempre 30 segundos. */
export function retryDelayMs(attempt: number): number {
  return RADAR_RETRY_DELAYS_S[Math.min(attempt, RADAR_RETRY_DELAYS_S.length - 1)] * 1000;
}

export const sessionUrl = (id: string, suffix = '') => `/api/radar/session/${encodeURIComponent(id)}${suffix}`;

export class RadarClient {
  private readonly fetch: typeof fetch;
  private readonly createEventSource: (url: string) => EventSourceLike;
  private readonly now: () => number;
  private source: EventSourceLike | null = null;
  private sessionId: string | null = null;
  private attempt = 0;
  private lost = false;
  private stopped = true;
  private lastPingAt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private info: ConnectionInfo = { state: 'connecting', mode: null, liveAvailable: false, recoveredFromLoss: false, failure: null };

  constructor(private readonly options: RadarClientOptions) {
    this.fetch = options.fetch ?? ((...args) => globalThis.fetch(...args));
    this.createEventSource = options.createEventSource ?? ((url) => new EventSource(url, { withCredentials: true }));
    this.now = options.now ?? (() => Date.now());
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.lost = false;
    // Respaldo del ping: el principal lo disparan los mensajes `counters` (Requirement 10.14).
    this.pingTimer = setInterval(() => this.maybePing(), RADAR_CLIENT_PING_MS);
    void this.connect();
  }

  /** Cierra todo y avisa al servidor con un `DELETE` que sobrevive al cierre de la pestaña. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.retryTimer = null;
    this.pingTimer = null;
    this.closeSource();
    const id = this.sessionId;
    this.sessionId = null;
    if (id) void this.fetch(sessionUrl(id), { method: 'DELETE', keepalive: true, credentials: 'same-origin' }).catch(() => {});
  }

  /**
   * Vuelve a enviar lo que cambió, por ejemplo Mi lista (Requirement 10.9). Sin sesión abierta no
   * hace nada: la próxima conexión ya lee los valores del momento con `body()`. Si el servidor ya
   * descartó la sesión (404), se trata como un corte.
   */
  update(patch: UpdateSessionBody): void {
    const id = this.sessionId;
    if (!id || this.stopped) return;
    void this.fetch(sessionUrl(id), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(patch),
    })
      .then((res) => {
        if (res.status === 404 && this.sessionId === id) {
          this.closeSource();
          this.sessionId = null;
          this.scheduleRetry();
        }
      })
      .catch(() => {});
  }

  /**
   * Cambia o borra la búsqueda en el servidor (Requirements 5.1 y 5.10). Sin sesión abierta no hace
   * nada: la próxima conexión la envía con `body()`.
   */
  setSearch(q: string | null): void {
    const id = this.sessionId;
    if (!id || this.stopped) return;
    void this.fetch(sessionUrl(id, '/search'), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ q }),
    }).catch(() => {});
  }

  /** Pide el detalle de un Evento (Requirements 9.1, 9.6 y 9.7). */
  async fetchDetail(eventId: string): Promise<DetailResult> {
    const id = this.sessionId;
    if (!id) return { status: 'error' };
    try {
      const res = await this.fetch(sessionUrl(id, `/event/${encodeURIComponent(eventId)}`), { credentials: 'same-origin' });
      if (res.status === 410) return { status: 'gone' };
      if (!res.ok) return { status: 'error' };
      return { status: 'ok', data: (await res.json()) as EventDetailResponse };
    } catch {
      return { status: 'error' };
    }
  }

  private setInfo(patch: Partial<ConnectionInfo>): void {
    this.info = { ...this.info, ...patch };
    this.options.onConnection(this.info);
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    this.setInfo({ state: this.lost ? 'reconnecting' : 'connecting', failure: null });
    let response: Response;
    try {
      response = await this.fetch('/api/radar/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(this.options.body()),
      });
    } catch {
      this.scheduleRetry();
      return;
    }
    if (response.status === 201) {
      const created = (await response.json()) as CreateSessionResponse;
      // Si la pestaña salió mientras se creaba, la sesión se cierra apenas llega (Requirement 10.9).
      if (this.stopped) {
        void this.fetch(sessionUrl(created.sessionId), { method: 'DELETE', keepalive: true, credentials: 'same-origin' }).catch(() => {});
        return;
      }
      this.sessionId = created.sessionId;
      this.lastPingAt = this.now();
      this.info = { ...this.info, mode: created.mode, liveAvailable: created.liveAvailable };
      this.openStream(created.sessionId);
      return;
    }
    if (this.stopped) return;
    if (response.status === 400 || response.status === 413) {
      // Las listas no son válidas: reintentar daría lo mismo.
      const body = (await response.json().catch(() => null)) as InvalidBody | null;
      this.setInfo({ state: 'failed', failure: body?.error ?? 'invalid_body' });
      return;
    }
    if (response.status === 429) {
      // Radar lleno o límite por IP: el aviso y "Reintentar" llegan en la tarea 20.
      this.setInfo({ state: 'failed', failure: 'rejected' });
      return;
    }
    this.scheduleRetry();
  }

  private openStream(id: string): void {
    const source = this.createEventSource(sessionUrl(id, '/stream'));
    this.source = source;
    for (const event of SSE_EVENTS) {
      source.addEventListener(event, (e) => {
        if (this.source !== source) return;
        let data: unknown;
        try {
          data = JSON.parse(e.data);
        } catch {
          return;
        }
        this.onMessage({ event, data } as RadarMessage);
      });
    }
    source.onerror = () => {
      if (this.source !== source) return;
      this.closeSource();
      this.sessionId = null;
      this.scheduleRetry();
    };
  }

  private onMessage(message: RadarMessage): void {
    if (message.event === 'ready') {
      this.attempt = 0;
      const recovered = this.lost;
      this.lost = false;
      this.setInfo({ state: 'open', mode: message.data.mode, liveAvailable: message.data.liveAvailable, recoveredFromLoss: recovered });
    }
    // El servidor avisa el modo de esta sesión en cada `status`; cambia con `PUT { mode }` (Requirement 2.8).
    if (message.event === 'status' && message.data.mode !== this.info.mode) this.setInfo({ mode: message.data.mode });
    if (message.event === 'counters') this.maybePing();
    this.options.onMessage(message);
  }

  private maybePing(): void {
    const id = this.sessionId;
    if (!id || this.stopped || this.now() - this.lastPingAt < RADAR_CLIENT_PING_MS) return;
    this.lastPingAt = this.now();
    void this.fetch(sessionUrl(id, '/ping'), { method: 'POST', credentials: 'same-origin' })
      .then((res) => {
        // 404: el servidor ya descartó la sesión. Se trata como un corte.
        if (res.status === 404 && this.sessionId === id) {
          this.closeSource();
          this.sessionId = null;
          this.scheduleRetry();
        }
      })
      .catch(() => {});
  }

  private scheduleRetry(): void {
    if (this.stopped) return;
    this.lost = true;
    const delay = retryDelayMs(this.attempt);
    this.attempt += 1;
    this.setInfo({ state: 'reconnecting' });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.connect();
    }, delay);
  }

  private closeSource(): void {
    const source = this.source;
    this.source = null;
    source?.close();
  }
}
