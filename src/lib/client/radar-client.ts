import { RADAR_CLIENT_PING_MS, RADAR_RETRY_DELAYS_S } from '@/lib/config/radar-limits';
import type {
  CreateSessionBody,
  CreateSessionResponse,
  EventDetailResponse,
  InvalidBody,
  RadarMode,
  RadarSseEventName,
  RadarSseMessages,
  RejectBody,
  UpdateSessionBody,
} from '@/types/radar';
import { visibilityAction, type PageVisibility } from './radar-visibility';

/**
 * Cliente del Radar en el navegador (cert-radar, Requirements 1.9, 10.14, 10.15, 10.19 y 10.20;
 * secciones "Reconexión del navegador" y "Pestañas ocultas" del diseño). Crea la sesión, abre el
 * stream SSE, manda el ping y reconecta.
 *
 * No usa el reintento automático de `EventSource`: ante un error lo cierra, espera 1, 2, 4, 8, 16 y
 * luego 30 segundos, y pide una sesión nueva con `replace`, que descarta la anterior de esta pestaña
 * (así una pestaña nunca ocupa dos lugares del máximo). La sesión nueva lleva las listas y la
 * búsqueda del momento.
 *
 * Si la pestaña pasa 5 minutos oculta, cierra su conexión para liberar el lugar, y la reabre sola, sin
 * esperas, cuando se vuelve a ver. Si el servidor responde 429 (radar lleno o límite por IP), no
 * reintenta sola: espera a que el usuario pida "Reintentar".
 */

export type RadarMessage = { [K in RadarSseEventName]: { event: K; data: RadarSseMessages[K] } }[RadarSseEventName];

/** `rejected`: el servidor respondió 429. El motivo está en `reject`. */
export type ConnectionState = 'connecting' | 'open' | 'reconnecting' | 'failed' | 'rejected';

export interface ConnectionInfo {
  state: ConnectionState;
  mode: RadarMode | null;
  liveAvailable: boolean;
  /** true al volver después de un corte: los Hallazgos de ese intervalo no se recuperan (Requirement 1.9). */
  recoveredFromLoss: boolean;
  /** true al volver de una pestaña oculta más de 5 minutos: se muestra el aviso del Requirement 10.20, en lugar del 1.9. */
  returnedFromHidden: boolean;
  /** Con `failed`: el motivo que dio el servidor. */
  failure: InvalidBody['error'] | 'rejected' | null;
  /** Con `rejected`: por qué el servidor no abrió la conexión (Requirements 10.11, 10.12, 10.16 y 10.18). */
  reject: RejectBody | null;
}

export const INITIAL_CONNECTION: ConnectionInfo = {
  state: 'connecting',
  mode: null,
  liveAvailable: false,
  recoveredFromLoss: false,
  returnedFromHidden: false,
  failure: null,
  reject: null,
};

/** Resultado de pedir un detalle: el Evento, "ya no está en memoria" (410) o una falla de red. */
export type DetailResult = { status: 'ok'; data: EventDetailResponse } | { status: 'gone' } | { status: 'error' };

/** Resultado de reenviar un cambio: `rejected` es el 429 de un máximo (Requirement 10.13). */
export type UpdateResult = { status: 'ok' } | { status: 'rejected'; body: RejectBody } | { status: 'gone' } | { status: 'error' };

const SSE_EVENTS: readonly RadarSseEventName[] = ['ready', 'status', 'sample', 'finding', 'match', 'counters'];

/** Lo mínimo de `EventSource` que usa el cliente, para poder reemplazarlo en las pruebas. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void;
  onerror: ((event: Event) => void) | null;
  close(): void;
}

/** Lo mínimo de `document` que usa el cliente para saber si la pestaña se ve. */
export interface VisibilityTarget {
  readonly visibilityState: PageVisibility | string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface RadarClientOptions {
  /** Las listas, el umbral, el modo guardado y la búsqueda del momento; se piden en cada conexión. */
  body: () => CreateSessionBody;
  onMessage: (message: RadarMessage) => void;
  onConnection: (info: ConnectionInfo) => void;
  fetch?: typeof fetch;
  createEventSource?: (url: string) => EventSourceLike;
  now?: () => number;
  /** El documento, para saber si la pestaña está oculta. Por defecto, el del navegador. */
  document?: VisibilityTarget | null;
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
  private readonly doc: VisibilityTarget | null;
  private source: EventSourceLike | null = null;
  private sessionId: string | null = null;
  /** La sesión que se perdió y que la próxima conexión debe reemplazar (Requirement 10.15). */
  private replaceId: string | null = null;
  private attempt = 0;
  private lost = false;
  private stopped = true;
  private lastPingAt = 0;
  /** Desde cuándo está oculta la pestaña, o null si se ve (Requirement 10.19). */
  private hiddenSince: number | null = null;
  /** Si la conexión se cerró por estar oculta 5 minutos (Requirement 10.19). */
  private closedByHidden = false;
  /** Si la conexión que se está abriendo es la vuelta de una pestaña oculta (Requirement 10.20). */
  private returning = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private info: ConnectionInfo = INITIAL_CONNECTION;

  constructor(private readonly options: RadarClientOptions) {
    this.fetch = options.fetch ?? ((...args) => globalThis.fetch(...args));
    this.createEventSource = options.createEventSource ?? ((url) => new EventSource(url, { withCredentials: true }));
    this.now = options.now ?? (() => Date.now());
    this.doc = options.document === undefined ? (typeof document === 'undefined' ? null : document) : options.document;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.lost = false;
    this.replaceId = null;
    this.closedByHidden = false;
    this.returning = false;
    this.hiddenSince = this.doc?.visibilityState === 'hidden' ? this.now() : null;
    this.doc?.addEventListener('visibilitychange', this.onVisibility);
    // Respaldo del ping: el principal lo disparan los mensajes `counters` (Requirement 10.14).
    this.pingTimer = setInterval(() => {
      this.maybePing();
      this.closeIfHiddenTooLong();
    }, RADAR_CLIENT_PING_MS);
    void this.connect();
  }

  /** Cierra todo y avisa al servidor con un `DELETE` que sobrevive al cierre de la pestaña. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.doc?.removeEventListener('visibilitychange', this.onVisibility);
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
   * "Reintentar" después de un 429 (Requirements 10.11, 10.12 y 10.16): un `POST` nuevo, ahora. Nunca
   * se reintenta sola, para no gastar el cupo por IP.
   */
  retry(): void {
    if (this.stopped || this.info.state !== 'rejected') return;
    this.attempt = 0;
    void this.connect();
  }

  /** Oculta los avisos de "volviste" (Requirements 1.9 y 10.20) para que no reaparezcan con el siguiente cambio de estado. */
  dismissNotices(): void {
    if (this.info.recoveredFromLoss || this.info.returnedFromHidden) this.setInfo({ recoveredFromLoss: false, returnedFromHidden: false });
  }

  /**
   * Vuelve a enviar lo que cambió, por ejemplo Mi lista (Requirement 10.9). Sin sesión abierta no
   * hace nada: la próxima conexión ya lee los valores del momento con `body()`. Si el servidor ya
   * descartó la sesión (404), se trata como un corte. Un 429 es el máximo de configuraciones, y el
   * servidor se queda con la lista anterior (Requirement 10.13).
   */
  async update(patch: UpdateSessionBody): Promise<UpdateResult> {
    const id = this.sessionId;
    if (!id || this.stopped) return { status: 'error' };
    try {
      const res = await this.fetch(sessionUrl(id), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(patch),
      });
      if (res.status === 404) {
        if (this.sessionId === id) this.lose(id);
        return { status: 'gone' };
      }
      if (res.status === 429) return { status: 'rejected', body: await readReject(res) };
      return res.ok ? { status: 'ok' } : { status: 'error' };
    } catch {
      return { status: 'error' };
    }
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

  // --- Pestañas ocultas (Requirements 10.19 y 10.20) ---

  private readonly onVisibility = (): void => {
    const state: PageVisibility = this.doc?.visibilityState === 'hidden' ? 'hidden' : 'visible';
    if (state === 'hidden') {
      if (this.hiddenSince === null) this.hiddenSince = this.now();
      return;
    }
    const action = visibilityAction('visible', this.hiddenSince, this.now(), this.closedByHidden);
    this.hiddenSince = null;
    if (action === 'reconnect') this.reconnectAfterHidden();
  };

  /** Al llegar `counters` (y con el temporizador de respaldo): ¿ya pasaron 5 minutos oculta? Si sí, se cierra la conexión. */
  private closeIfHiddenTooLong(): void {
    if (this.stopped || this.doc?.visibilityState !== 'hidden') return;
    if (visibilityAction('hidden', this.hiddenSince, this.now(), this.closedByHidden) !== 'close') return;
    this.closedByHidden = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.closeSource();
    const id = this.sessionId;
    this.sessionId = null;
    // El servidor libera el lugar de esta pestaña en el acto, como con cualquier cierre (Requirement 10.9).
    if (id) void this.fetch(sessionUrl(id), { method: 'DELETE', keepalive: true, credentials: 'same-origin' }).catch(() => {});
    this.setInfo({ state: 'reconnecting' });
  }

  /** La pestaña volvió a verse después de estar oculta 5 minutos o más: se reconecta sola, sin esperas (Requirement 10.20). */
  private reconnectAfterHidden(): void {
    if (this.stopped) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    // Si el navegador cortó el stream y nadie llegó a cerrar la sesión, esta se reemplaza (10.15).
    // Si se cerró por estar oculta, ya no hay nada que reemplazar y se crea una nueva.
    const open = this.sessionId;
    if (open) {
      this.closeSource();
      this.sessionId = null;
      this.replaceId = open;
    }
    this.closedByHidden = false;
    this.returning = true;
    this.lost = false;
    this.attempt = 0;
    void this.connect();
  }

  /** Si la pestaña lleva 5 minutos oculta, no vale la pena abrir una conexión que se cerraría enseguida. */
  private hiddenTooLong(): boolean {
    return this.doc?.visibilityState === 'hidden' && visibilityAction('hidden', this.hiddenSince, this.now(), false) === 'close';
  }

  // --- Conexión ---

  private async connect(): Promise<void> {
    if (this.stopped) return;
    if (this.hiddenTooLong()) {
      // Se espera a que la pestaña vuelva a verse; entonces `onVisibility` reconecta.
      this.closedByHidden = true;
      this.setInfo({ state: 'reconnecting' });
      return;
    }
    this.setInfo({ state: this.lost || this.returning ? 'reconnecting' : 'connecting', failure: null, reject: null, returnedFromHidden: false });
    // La reconexión usa `replace`, para descartar la sesión anterior de esta pestaña (Requirement 10.15).
    const url = this.replaceId ? sessionUrl(this.replaceId, '/replace') : '/api/radar/session';
    let response: Response;
    try {
      response = await this.fetch(url, {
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
      this.replaceId = null;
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
      // Radar lleno o límite por IP: se avisa y se espera a "Reintentar". No se reintenta sola, para no
      // gastar el cupo por IP (Requirement 10.16), y no se muestra el aviso de "volviste" (10.20).
      this.returning = false;
      this.setInfo({ state: 'rejected', failure: 'rejected', reject: await readReject(response), returnedFromHidden: false });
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
      this.lose(id);
    };
  }

  /** Se perdió la sesión (el stream se cortó, o el servidor la descartó): se reemplaza con la espera creciente. */
  private lose(id: string): void {
    this.closeSource();
    this.sessionId = null;
    this.replaceId = id;
    this.scheduleRetry();
  }

  private onMessage(message: RadarMessage): void {
    if (message.event === 'ready') {
      this.attempt = 0;
      // Al volver de una pestaña oculta se muestra el aviso del 10.20, en lugar del del 1.9.
      const returned = this.returning;
      const recovered = this.lost && !returned;
      this.lost = false;
      this.returning = false;
      this.setInfo({ state: 'open', mode: message.data.mode, liveAvailable: message.data.liveAvailable, recoveredFromLoss: recovered, returnedFromHidden: returned });
    }
    // El servidor avisa el modo de esta sesión en cada `status`; cambia con `PUT { mode }` (Requirement 2.8).
    if (message.event === 'status' && message.data.mode !== this.info.mode) this.setInfo({ mode: message.data.mode });
    if (message.event === 'counters') {
      this.maybePing();
      this.closeIfHiddenTooLong();
    }
    this.options.onMessage(message);
  }

  private maybePing(): void {
    const id = this.sessionId;
    if (!id || this.stopped || this.now() - this.lastPingAt < RADAR_CLIENT_PING_MS) return;
    this.lastPingAt = this.now();
    void this.fetch(sessionUrl(id, '/ping'), { method: 'POST', credentials: 'same-origin' })
      .then((res) => {
        // 404: el servidor ya descartó la sesión. Se trata como un corte.
        if (res.status === 404 && this.sessionId === id) this.lose(id);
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

/** El motivo de un 429. Si el cuerpo no se puede leer, se trata como radar lleno. */
async function readReject(res: Response): Promise<RejectBody> {
  const body = (await res.json().catch(() => null)) as Partial<RejectBody> | null;
  const reasons = ['max_sessions', 'max_groups', 'rate_limited', 'overloaded'];
  if (!body || typeof body.reason !== 'string' || !reasons.includes(body.reason)) return { reason: 'max_sessions' };
  return { reason: body.reason, retryAfterS: typeof body.retryAfterS === 'number' ? body.retryAfterS : undefined, initialAvailable: body.initialAvailable === true };
}
