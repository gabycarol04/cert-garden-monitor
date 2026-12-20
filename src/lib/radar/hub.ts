import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  RADAR_ANALYSIS_SLICE_MS,
  RADAR_CAPACITY_LOG_S,
  RADAR_COUNTER_WINDOW_S,
  RADAR_DRAIN_BUDGET_MS,
  RADAR_ENV_DEFAULTS,
  RADAR_HEARTBEAT_MS,
  RADAR_INPUT_QUEUE,
  RADAR_SERVER_EVENTS,
  RADAR_SESSION_TTL_MS,
  RADAR_SOURCE_IDLE_CLOSE_MS,
  RADAR_STREAM_ATTACH_MS,
  RADAR_SWEEP_MS,
  readRadarEnvLimits,
  readRadarTrustProxy,
} from '@/lib/config/radar-limits';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import type { Counters, EventSummary, Finding, RadarEvent, RadarMode, RejectBody, SourceStatus, StatusMessage, WatchlistEntry } from '@/types/radar';
import { toDisplayDomain } from './detect/display';
import { findEmission } from './detect/emission';
import { prepareEvent } from './detect/prepare';
import { compileWatchlist, EventScorer, isSuspicious, type CompiledBrand, type Suspicion } from './detect/score';
import { LoadMonitor } from './load';
import { createRadarLogger, type RadarLogger } from './log';
import { SessionRateLimiter, type QuotaResult } from './rate-limit';
import { secretsMatch } from './session-cookie';
import { RadarSession, type RadarSink, type SessionConfig } from './session';
import { createSource } from './source/create-source';
import { readCtSourceConfig, type CtSource, type SourceKind } from './source/ct-source';
import { loadDemoLines } from './source/demo-source';

/** Cuenta Eventos por segundo en una ventana circular de 60 casilleros (Requirement 4.6). */
class CounterWindow {
  private readonly buckets = new Array<number>(RADAR_COUNTER_WINDOW_S).fill(0);
  private readonly seconds = new Array<number>(RADAR_COUNTER_WINDOW_S).fill(-1);
  total = 0;
  discarded = 0;
  capacityDropped = 0;

  add(nowMs: number): void {
    const second = Math.floor(nowMs / 1000);
    const i = second % RADAR_COUNTER_WINDOW_S;
    if (this.seconds[i] !== second) {
      this.seconds[i] = second;
      this.buckets[i] = 0;
    }
    this.buckets[i] += 1;
    this.total += 1;
  }

  lastWindow(nowMs: number): number {
    const second = Math.floor(nowMs / 1000);
    let sum = 0;
    for (let i = 0; i < RADAR_COUNTER_WINDOW_S; i++) {
      if (second - this.seconds[i] < RADAR_COUNTER_WINDOW_S) sum += this.buckets[i];
    }
    return sum;
  }
}

/** Los últimos `RADAR_SERVER_EVENTS` Eventos, para el detalle (Requirements 9.1 y 10.6). */
class EventStore {
  private readonly events = new Map<string, RadarEvent>();
  constructor(private readonly capacity: number) {}

  put(event: RadarEvent): void {
    this.events.set(event.id, event);
    if (this.events.size > this.capacity) this.events.delete(this.events.keys().next().value!);
  }

  get(id: string): RadarEvent | undefined {
    return this.events.get(id);
  }

  get size(): number {
    return this.events.size;
  }
}

/** Resumen que viaja en el stream (Requirement 4.1): dominio principal sin "*." y cuántos más hay. */
export function summarize(event: RadarEvent): EventSummary {
  return {
    id: event.id,
    receivedAt: event.receivedAt,
    primaryDomain: event.domains[0].replace(/^\*\./, ''),
    extraCount: event.domains.length + event.domainsOmitted - 1,
    issuer: event.issuer,
  };
}

/** El setImmediate real, guardado al cargar el módulo: los relojes simulados de las pruebas no lo reemplazan. */
const nativeSetImmediate = setImmediate;
const realSetImmediate = (run: () => void): void => void nativeSetImmediate(run);

const sourceKindOf = (mode: RadarMode): SourceKind => (mode === 'live' ? 'certstream' : 'demo');
const modeOfKind = (kind: SourceKind): RadarMode => (kind === 'certstream' ? 'live' : 'demo');

/**
 * La huella de una Lista de vigilancia: las marcas en orden, con sus Dominios oficiales. El umbral no
 * cuenta (Requirement 10.12). Una lista vacía no tiene huella: no hace trabajo de detección.
 */
export function groupKeyOf(watchlist: readonly WatchlistEntry[]): string | null {
  if (watchlist.length === 0) return null;
  return watchlist.map((e) => `${e.brand}:${[...e.officials].sort().join(',')}`).join('|');
}

/** La huella de la Lista de vigilancia inicial, para saber si ya está en uso (Requirement 10.12). */
const INITIAL_GROUP_KEY = groupKeyOf(INITIAL_WATCHLIST);

/** Los máximos del hub (Requirements 10.11, 10.12 y 10.16). Todos se pueden cambiar con una variable de entorno. */
export interface RadarHubLimits {
  /** Conexiones del Radar simultáneas. */
  maxSessions: number;
  /** Configuraciones distintas de Lista de vigilancia. */
  maxGroups: number;
  /** Conexiones creadas por dirección IP por minuto. */
  sessionsPerIpPerMin: number;
  /** Si hay un balanceador de confianza delante (la IP sale de `X-Forwarded-For`). */
  trustProxy: boolean;
}

export const DEFAULT_HUB_LIMITS: RadarHubLimits = {
  maxSessions: RADAR_ENV_DEFAULTS.RADAR_MAX_SESSIONS,
  maxGroups: RADAR_ENV_DEFAULTS.RADAR_MAX_GROUPS,
  sessionsPerIpPerMin: RADAR_ENV_DEFAULTS.RADAR_SESSIONS_PER_IP_PER_MIN,
  trustProxy: false,
};

export interface RadarHubDeps {
  /** Reloj (tech.md regla 7). */
  now: () => number;
  /** Crea la fuente de un tipo. Se llama una sola vez por tipo mientras haya sesiones. */
  createSource: (kind: SourceKind) => CtSource;
  log: RadarLogger;
  /** Si hay una Fuente CT configurada. Mientras sea false, toda sesión usa el Modo demo. */
  liveAvailable: boolean;
  /** Los máximos; lo que no se indique usa el valor por defecto. */
  limits?: Partial<RadarHubLimits>;
  /** Reloj de alta resolución para medir el tiempo de análisis, en milisegundos (Requirement 10.17). */
  busyClock?: () => number;
  /** Cede el turno al resto del servidor antes de seguir con la cola de entrada. */
  schedule?: (run: () => void) => void;
}

/** Un Evento que espera a ser analizado (Requirement 10.21). */
interface QueuedEvent {
  kind: SourceKind;
  subscribers: ReadonlySet<string>;
  counters: CounterWindow;
  event: RadarEvent;
}

/**
 * `RadarHub` (cert-radar, Requirements 1.3, 1.5, 1.8, 2.4, 2.7 a 2.9, 4.2, 4.6, 10.6, 10.7 y 10.9): una
 * sola instancia por proceso. Guarda las sesiones, arranca y detiene una sola instancia de cada
 * fuente, y reparte a cada sesión su muestra, los contadores y el latido.
 *
 * Cada sesión tiene su propio modo: `live` o `demo`. Una sesión en Modo demo puede seguir
 * pendiente de la fuente en vivo (`watchesLive`) para poder ofrecerle volver cuando regrese (2.7).
 */
export class RadarHub {
  private readonly sessions = new Map<string, RadarSession>();
  private readonly channels = new Map<SourceKind, { source: CtSource; sessions: Set<string> }>();
  /** Los contadores sobreviven a que la fuente se detenga: cuentan desde que arrancó el proceso. */
  private readonly counters = new Map<SourceKind, CounterWindow>();
  private readonly events = new EventStore(RADAR_SERVER_EVENTS);
  private readonly groups = new Map<string, { brands: CompiledBrand[]; sessions: Set<string> }>();
  private timers: ReturnType<typeof setInterval>[] = [];
  /** Último estado de la Fuente CT en vivo; null si no está arrancada (Requirement 1.5). */
  private liveStatus: SourceStatus | null = null;
  /** Hora del último Evento real; se conserva aunque la fuente se detenga (Requirement 1.5). */
  private lastLiveEventAt: string | null = null;
  /** Esperas de 30 s antes de cerrar la Fuente CT en vivo sin sesiones (Requirement 1.3). */
  private readonly idleTimers = new Map<SourceKind, ReturnType<typeof setTimeout>>();
  readonly limits: RadarHubLimits;
  private readonly rateLimiter: SessionRateLimiter;
  /** Carga y niveles del modo degradado (Requirements 10.17 y 10.18). */
  readonly load = new LoadMonitor();
  private announcedLevel = 0;
  /** Eventos que esperan a ser analizados, hasta RADAR_INPUT_QUEUE (Requirement 10.21). */
  private queue: QueuedEvent[] = [];
  private queueHead = 0;
  private draining = false;
  private drainScheduled = false;
  /** Tiempo de análisis gastado desde la última vez que el servidor cedió el turno. */
  private spentMs = 0;
  /** El Evento que se está analizando por partes, si cedió el control a la mitad. */
  private current: Generator<void> | null = null;
  /** Cuándo empezó la parte en curso; el análisis cede el control al pasar RADAR_ANALYSIS_SLICE_MS. */
  private sliceStart = 0;
  /** Descartados por capacidad: en el minuto en curso y desde que arrancó el proceso (Requirement 10.21). */
  private droppedThisMinute = 0;
  private droppedTotal = 0;
  private logSeconds = 0;

  constructor(private readonly deps: RadarHubDeps) {
    this.limits = { ...DEFAULT_HUB_LIMITS, ...deps.limits };
    this.rateLimiter = new SessionRateLimiter(this.limits.sessionsPerIpPerMin, deps.now);
  }

  get liveAvailable(): boolean {
    return this.deps.liveAvailable;
  }

  /**
   * Si el servidor está saturado y no acepta Conexiones del Radar nuevas (Requirement 10.18). Cada
   * rechazo se anota en el log, solo con cifras.
   */
  checkOverload(): RejectBody | null {
    if (!this.load.overloaded) return null;
    this.deps.log('radar_overloaded_reject', { load_pct: Math.round(this.load.lastPct), sessions: this.sessions.size });
    return { reason: 'overloaded' };
  }

  /**
   * Si una Conexión del Radar nueva, con esa Lista de vigilancia, cabe en los máximos (Requirements
   * 10.11 y 10.12). Devuelve null si cabe, o el motivo del rechazo. Una configuración que ya está en
   * uso se acepta aunque los grupos estén llenos, porque no agrega trabajo; una lista vacía tampoco.
   */
  checkCapacity(watchlist: readonly WatchlistEntry[]): RejectBody | null {
    if (this.sessions.size >= this.limits.maxSessions) return { reason: 'max_sessions' };
    return this.checkGroupRoom(watchlist, 0);
  }

  /**
   * Si una sesión ya abierta puede cambiar a esa Lista de vigilancia (Requirement 10.13). Si es la
   * única de su grupo, ese grupo se libera, así que cambiar de lista no ocupa un lugar más.
   */
  checkWatchlistChange(sessionId: string, watchlist: readonly WatchlistEntry[]): RejectBody | null {
    const session = this.sessions.get(sessionId);
    const own = session?.groupKey ? this.groups.get(session.groupKey) : undefined;
    return this.checkGroupRoom(watchlist, own && own.sessions.size === 1 ? 1 : 0);
  }

  private checkGroupRoom(watchlist: readonly WatchlistEntry[], freed: number): RejectBody | null {
    const key = groupKeyOf(watchlist);
    if (key === null || this.groups.has(key)) return null;
    if (this.groups.size - freed < this.limits.maxGroups) return null;
    // Solo se ofrece "Usar la lista inicial" si su configuración ya está en uso: si no, también se rechazaría.
    return { reason: 'max_groups', initialAvailable: INITIAL_GROUP_KEY !== null && this.groups.has(INITIAL_GROUP_KEY) };
  }

  /** Si esa dirección puede crear otra sesión ahora (Requirement 10.16). No gasta cupo. */
  checkIpQuota(key: string): QuotaResult {
    return this.rateLimiter.check(key);
  }

  /** Anota una sesión creada para esa dirección; solo se llama cuando el servidor llegó a abrirla. */
  recordIpCreation(key: string): void {
    this.rateLimiter.record(key);
  }

  /**
   * Abre una Conexión del Radar. Si no se le conecta un stream en 10 s, se descarta. No revisa los
   * máximos: eso lo hace quien la pide, con `checkCapacity`, antes de abrirla.
   */
  openSession(requested: RadarMode, secret = '', config?: SessionConfig): RadarSession {
    const mode: RadarMode = requested === 'live' && this.deps.liveAvailable ? 'live' : 'demo';
    const kind = sourceKindOf(mode);
    const counters = this.countersOf(kind);
    const session = new RadarSession(randomUUID(), mode, secret, counters.total, counters.capacityDropped, config);
    session.lastSeenAt = this.deps.now();
    this.sessions.set(session.id, session);
    this.joinGroup(session);
    session.attachTimer = setTimeout(() => {
      if (!session.everAttached) this.closeSession(session.id);
    }, RADAR_STREAM_ATTACH_MS);
    this.syncSubscriptions(session);
    this.startTimers();
    this.deps.log('radar_session_opened', { sessions: this.sessions.size });
    return session;
  }

  /**
   * La sesión, solo si el secreto coincide. Si no, null: igual que si no existiera. Toda petición
   * autorizada cuenta como señal de vida de la sesión (Requirement 10.14).
   */
  authorize(sessionId: string, secrets: readonly string[]): RadarSession | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.secret === '') return null;
    if (!secrets.some((s) => secretsMatch(session.secret, s))) return null;
    session.lastSeenAt = this.deps.now();
    return session;
  }

  /**
   * Conecta el stream de una sesión y le manda `ready`. Devuelve false si la sesión no existe o ya
   * tiene un stream. `onEnd` se llama cuando el servidor cierra la sesión.
   */
  attach(sessionId: string, sink: RadarSink, onEnd?: () => void, backedUp?: () => boolean): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.attached) return false;
    session.attach(sink, onEnd, backedUp);
    if (session.attachTimer) clearTimeout(session.attachTimer);
    session.attachTimer = null;
    session.send('ready', { mode: session.mode, liveAvailable: this.deps.liveAvailable, sourceStatus: this.liveStatus, lastLiveEventAt: this.lastLiveEventAt });
    // Si el servidor ya está en un nivel de pausa, la sesión nueva lo sabe desde el principio (Requirement 10.17).
    if (this.load.level > 0) session.send('status', this.statusFor(session));
    return true;
  }

  /** Cierra una sesión y descarta todo su estado (Requirement 10.9). */
  closeSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);
    this.leaveGroup(session);
    session.end();
    for (const kind of session.subscribed) this.unsubscribe(kind, sessionId);
    session.subscribed.clear();
    if (this.sessions.size === 0) this.stopTimers();
    this.deps.log('radar_session_closed', { sessions: this.sessions.size });
  }

  getEvent(eventId: string): RadarEvent | undefined {
    return this.events.get(eventId);
  }

  countersFor(sessionId: string): Counters | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const window = this.countersOf(sourceKindOf(session.mode));
    const now = this.deps.now();
    return {
      eventsLast60s: window.lastWindow(now),
      totalSinceOpen: session.carriedTotal + window.total - session.totalAtOpen,
      discarded: window.discarded,
      capacityDroppedSinceOpen: session.carriedCapacityDropped + window.capacityDropped - session.capacityDroppedAtOpen,
      matchesLastMinute: session.matchesLastMinute(now),
    };
  }

  /** Para pruebas y diagnóstico: solo cifras, nunca contenido de las sesiones. */
  stats(): { sessions: number; storedEvents: number; runningSources: SourceKind[] } {
    return { sessions: this.sessions.size, storedEvents: this.events.size, runningSources: [...this.channels.keys()] };
  }

  /** Cierra todo. Lo usan las pruebas. */
  shutdown(): void {
    for (const id of [...this.sessions.keys()]) this.closeSession(id);
    for (const timer of this.idleTimers.values()) clearTimeout(timer);
    this.idleTimers.clear();
    for (const kind of [...this.channels.keys()]) this.stopChannel(kind);
  }

  private countersOf(kind: SourceKind): CounterWindow {
    let window = this.counters.get(kind);
    if (!window) {
      window = new CounterWindow();
      this.counters.set(kind, window);
    }
    return window;
  }

  /** Las fuentes que una sesión necesita: la de su modo y, si sigue pendiente de ella, la fuente en vivo. */
  private wantedKinds(session: RadarSession): Set<SourceKind> {
    const kinds = new Set<SourceKind>([sourceKindOf(session.mode)]);
    if (session.watchesLive && this.deps.liveAvailable) kinds.add('certstream');
    return kinds;
  }

  /** Suscribe la sesión a las fuentes que necesita y la desuscribe de las demás. */
  private syncSubscriptions(session: RadarSession): void {
    const wanted = this.wantedKinds(session);
    for (const kind of [...session.subscribed]) {
      if (wanted.has(kind)) continue;
      session.subscribed.delete(kind);
      this.unsubscribe(kind, session.id);
    }
    for (const kind of wanted) {
      if (session.subscribed.has(kind)) continue;
      session.subscribed.add(kind);
      this.subscribe(kind, session.id);
    }
  }

  private subscribe(kind: SourceKind, sessionId: string): void {
    // Si la Fuente CT estaba esperando para cerrarse, vuelve a tener quien la use (Requirement 1.3).
    const idle = this.idleTimers.get(kind);
    if (idle) {
      clearTimeout(idle);
      this.idleTimers.delete(kind);
    }
    const existing = this.channels.get(kind);
    if (existing) {
      existing.sessions.add(sessionId);
      return;
    }
    const channel = { source: this.deps.createSource(kind), sessions: new Set([sessionId]) };
    this.channels.set(kind, channel);
    const counters = this.countersOf(kind);
    channel.source.start({
      onEvent: (event) => this.enqueue({ kind, subscribers: channel.sessions, counters, event }),
      onStatus: (status) => this.onSourceStatus(kind, status),
      onDiscard: () => {
        counters.discarded += 1;
      },
    });
    this.deps.log('radar_source_started', { sessions: channel.sessions.size });
  }

  private unsubscribe(kind: SourceKind, sessionId: string): void {
    const channel = this.channels.get(kind);
    if (!channel) return;
    channel.sessions.delete(sessionId);
    if (channel.sessions.size > 0) return;
    // Sin sesiones, el Modo demo se detiene en el acto. La Fuente CT en vivo espera 30 s antes de
    // cerrarse, por si alguien vuelve a abrir el Radar enseguida (Requirement 1.3).
    if (kind === 'demo') {
      this.stopChannel(kind);
      return;
    }
    if (this.idleTimers.has(kind)) return;
    this.idleTimers.set(
      kind,
      setTimeout(() => {
        this.idleTimers.delete(kind);
        if (this.channels.get(kind)?.sessions.size === 0) this.stopChannel(kind);
      }, RADAR_SOURCE_IDLE_CLOSE_MS),
    );
  }

  private stopChannel(kind: SourceKind): void {
    const channel = this.channels.get(kind);
    if (!channel) return;
    channel.source.stop();
    this.channels.delete(kind);
    // Una fuente detenida no tiene estado; la hora del último Evento real sí se conserva.
    if (kind === 'certstream') this.liveStatus = null;
    this.deps.log('radar_source_stopped', { sessions: this.sessions.size });
  }

  /** Lo que se le cuenta a una sesión sobre la fuente en vivo (Requirements 1.5, 2.4 y 2.7). */
  private statusFor(session: RadarSession): StatusMessage {
    return { mode: session.mode, sourceStatus: this.liveStatus, lastLiveEventAt: this.lastLiveEventAt, degraded: this.load.level };
  }

  /**
   * La Fuente CT en vivo cambió de estado: se avisa a todas las sesiones, también a las que están
   * en Modo demo, para que puedan mostrar la hora del último Evento real y ofrecer volver (2.7).
   * Cuando la fuente vuelve a estar en vivo, las sesiones que solo la vigilaban dejan de hacerlo.
   */
  private onSourceStatus(kind: SourceKind, status: SourceStatus): void {
    if (kind !== 'certstream') return;
    this.liveStatus = status;
    for (const session of this.sessions.values()) {
      if (status.state === 'live' && session.watchesLive) {
        session.watchesLive = false;
        this.syncSubscriptions(session);
      }
      if (session.attached) session.send('status', this.statusFor(session));
    }
  }
  /**
   * Grupos por la huella de la Lista de vigilancia: las marcas en orden, con sus Dominios oficiales.
   * El umbral no cuenta: el puntaje se calcula una vez por grupo y cada sesión aplica el suyo.
   */
  private joinGroup(session: RadarSession): void {
    const { watchlist } = session.config;
    if (watchlist.length === 0) return;
    const key = groupKeyOf(watchlist)!;
    let group = this.groups.get(key);
    if (!group) {
      group = { brands: compileWatchlist(watchlist), sessions: new Set() };
      this.groups.set(key, group);
    }
    group.sessions.add(session.id);
    session.groupKey = key;
  }

  private leaveGroup(session: RadarSession): void {
    if (!session.groupKey) return;
    const group = this.groups.get(session.groupKey);
    group?.sessions.delete(session.id);
    if (group && group.sessions.size === 0) this.groups.delete(session.groupKey);
  }

  /** Cuántos grupos de configuración distintos hay (para pruebas y para el máximo de la tarea 20). */
  get groupCount(): number {
    return this.groups.size;
  }

  getSession(sessionId: string): RadarSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Reemplaza la Lista de vigilancia de una sesión (Requirement 6.7): cambia de grupo y se aplica a
   * los Eventos que lleguen desde ahora. Los Hallazgos ya enviados no se recalculan. El máximo de
   * configuraciones distintas (10.12 y 10.13) llega en la tarea 20.
   */
  updateWatchlist(sessionId: string, watchlist: WatchlistEntry[]): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    this.leaveGroup(session);
    session.groupKey = null;
    session.config.watchlist = watchlist;
    this.joinGroup(session);
    return true;
  }

  /** Cambia el Umbral de sospecha de una sesión (Requirement 7.3). No cambia de grupo. */
  updateThreshold(sessionId: string, threshold: number): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.config.threshold = threshold;
    return true;
  }

  /**
   * Cambia el modo de una sola sesión (Requirements 2.4, 2.7 y 2.8): no afecta a las demás. Devuelve
   * false si la sesión no existe o si pide `live` y no hay Fuente CT. Lo ya contado se conserva.
   * Si pasa al Modo demo mientras la fuente en vivo no está en vivo, la sesión sigue pendiente de
   * ella para poder ofrecerle volver cuando regrese (2.7).
   */
  updateMode(sessionId: string, mode: RadarMode): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    if (mode === 'live' && !this.deps.liveAvailable) return false;
    if (mode !== session.mode) {
      const from = this.countersOf(sourceKindOf(session.mode));
      const to = this.countersOf(sourceKindOf(mode));
      session.carriedTotal += from.total - session.totalAtOpen;
      session.carriedCapacityDropped += from.capacityDropped - session.capacityDroppedAtOpen;
      session.totalAtOpen = to.total;
      session.capacityDroppedAtOpen = to.capacityDropped;
      session.watchesLive = mode === 'demo' && session.mode === 'live' && this.liveStatus?.state !== 'live';
      session.mode = mode;
      this.syncSubscriptions(session);
    }
    if (session.attached) session.send('status', this.statusFor(session));
    return true;
  }

  /** Reemplaza Mi lista de una sesión (Requirement 10.9). Devuelve false si la sesión no existe. */
  updateMyDomains(sessionId: string, myDomains: string[]): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.setMyDomains(myDomains);
    return true;
  }

  /**
   * Un Evento llegó de una fuente (Requirements 10.17 y 10.21). Espera en la cola de entrada y se analiza
   * enseguida, salvo que el servidor esté cediendo el turno porque ya analizó demasiado seguido. Si la
   * cola ya tiene RADAR_INPUT_QUEUE Eventos, este se descarta sin analizarlo y se cuenta aparte.
   */
  private enqueue(item: QueuedEvent): void {
    if (this.queue.length - this.queueHead >= RADAR_INPUT_QUEUE) {
      item.counters.capacityDropped += 1;
      this.droppedThisMinute += 1;
      this.droppedTotal += 1;
      return;
    }
    this.queue.push(item);
    if (!this.drainScheduled) this.drain();
  }

  /**
   * Analiza los Eventos en cola. Cuando el análisis ya gastó `RADAR_DRAIN_BUDGET_MS` sin ceder el turno,
   * lo que sigue espera en la cola hasta que el servidor atienda lo demás (Requirement 10.21).
   */
  private drain(): void {
    if (this.draining) return;
    this.draining = true;
    const clock = this.clock;
    try {
      while (this.current || this.queueHead < this.queue.length) {
        this.current ??= this.analyze(this.queue[this.queueHead++]);
        const t0 = clock();
        this.sliceStart = t0;
        let step: IteratorResult<void>;
        try {
          step = this.current.next();
        } catch (error) {
          this.current = null;
          throw error;
        }
        const cost = clock() - t0;
        this.load.addBusy(cost);
        this.spentMs += cost;
        // Un Evento grande cede el control entre una parte y otra (Requirement 7.6): sigue después.
        if (!step.done) {
          this.yieldTurn();
          break;
        }
        this.current = null;
        if (this.spentMs >= RADAR_DRAIN_BUDGET_MS) {
          this.yieldTurn();
          break;
        }
      }
    } finally {
      this.draining = false;
      if (this.queueHead >= this.queue.length) {
        this.queue = [];
        this.queueHead = 0;
      } else if (this.queueHead > 512) {
        this.queue = this.queue.slice(this.queueHead);
        this.queueHead = 0;
      }
    }
  }

  /** Cede el turno: los Eventos que lleguen ahora esperan en la cola, y se siguen analizando después. */
  private yieldTurn(): void {
    if (this.drainScheduled) return;
    this.drainScheduled = true;
    (this.deps.schedule ?? realSetImmediate)(() => {
      this.drainScheduled = false;
      this.spentMs = 0;
      this.drain();
    });
  }
  /** Manda un Hallazgo; si el lector es lento y su cola de 500 se llenó, cierra la sesión (Requirement 10.17). */
  private sendFinding(session: RadarSession, finding: Finding): void {
    if (!session.sendFinding(finding)) this.closeSession(session.id);
  }

  private get clock(): () => number {
    return this.deps.busyClock ?? (() => performance.now());
  }

  /**
   * Analiza un Evento y lo reparte a las sesiones. Es un generador: el cálculo de la sospecha de un Evento grande
   * se hace por partes de RADAR_ANALYSIS_SLICE_MS, y entre una y otra el servidor atiende todo lo demás, así que
   * un solo Evento nunca lo bloquea más de ese tiempo (Requirement 7.6). Un Evento chico termina en el primer paso.
   */
  private *analyze({ kind, subscribers, counters, event }: QueuedEvent): Generator<void> {
    let now = this.deps.now();
    const level = this.load.level;
    counters.add(now);
    this.events.put(event);
    if (kind === 'certstream') this.lastLiveEventAt = event.receivedAt;
    const mode = modeOfKind(kind);
    let summary: EventSummary | null = null;
    // El trabajo común se hace una vez por Evento, y el puntaje una vez por grupo (Requirement 7.6).
    let scorer: EventScorer | null = null;
    const shouldYield = () => this.clock() - this.sliceStart >= RADAR_ANALYSIS_SLICE_MS;
    const byGroup = new Map<string, Suspicion | null>();
    let display: Map<string, string> | null = null;
    for (const id of subscribers) {
      const session = this.sessions.get(id);
      // Una sesión pendiente de la fuente en vivo, pero en Modo demo, no recibe sus Eventos.
      if (!session?.attached || session.mode !== mode) continue;
      now = this.deps.now();
      // Búsqueda (Requirements 5.1 y 5.9): se busca en todos los Eventos, no solo en la muestra.
      const matched = session.matchesSearch(event.domains);
      const sendMatch = () => {
        if (!matched) return;
        const slot = session.takeMatchSlot(now);
        // Con el nivel 2, o con un lector lento, la coincidencia se cuenta pero no se envía (Requirement 10.17).
        if (!slot || level >= 2 || session.slowReader) return;
        summary ??= summarize(event);
        session.send('match', summary);
      };
      // Regla de prioridad (Requirement 8.7): si es un brote en tu terreno, no se calcula la sospecha.
      const emission = findEmission(event.domains, session.watched);
      if (emission) {
        summary ??= summarize(event);
        const finding: Finding = { kind: 'emission', event: summary, ...emission };
        session.storeFinding(finding, event);
        this.sendFinding(session, finding);
        sendMatch();
        continue;
      }
      if (session.groupKey) {
        let suspicion = byGroup.get(session.groupKey);
        if (suspicion === undefined) {
          // La preparación y los candidatos de cada marca se comparten entre todos los grupos del Evento.
          scorer ??= new EventScorer(prepareEvent(event.domains));
          suspicion = yield* scorer.best(this.groups.get(session.groupKey)!.brands, shouldYield);
          byGroup.set(session.groupKey, suspicion);
        }
        if (suspicion && isSuspicious(suspicion.score, session.config.threshold)) {
          // Los Hallazgos siempre se envían y no usan el cupo de la muestra (Requirement 4.2).
          summary ??= summarize(event);
          display ??= new Map();
          let displayDomain = display.get(suspicion.domain);
          if (displayDomain === undefined) {
            displayDomain = toDisplayDomain(suspicion.domain);
            display.set(suspicion.domain, displayDomain);
          }
          const finding: Finding = { kind: 'suspicious', event: summary, ...suspicion, displayDomain };
          session.storeFinding(finding, event);
          this.sendFinding(session, finding);
          sendMatch();
          continue;
        }
      }
      // Con una búsqueda activa, el flujo muestra solo sus coincidencias: no se envía la muestra.
      if (session.search !== null) {
        sendMatch();
        continue;
      }
      // Con el nivel 1 o 2, o con un lector lento, no se envía la muestra de Eventos normales (Requirement 10.17).
      if (level >= 1 || session.slowReader) continue;
      if (!session.takeSampleSlot(now)) continue;
      summary ??= summarize(event);
      session.send('sample', summary);
    }
  }

  /**
   * Limpieza periódica (Requirement 10.14): descarta las sesiones que llevan `RADAR_SESSION_TTL_MS` = 60 s
   * sin ping ni ninguna otra petición, aunque su stream siga abierto (un proxy puede dejar la conexión
   * colgada). Descartar es lo mismo que cerrar: se borra todo lo de la sesión (10.9). También quita del
   * cupo por IP las anotaciones que ya salieron de la ventana.
   */
  sweep(): void {
    const now = this.deps.now();
    for (const session of [...this.sessions.values()]) {
      if (now - session.lastSeenAt >= RADAR_SESSION_TTL_MS) this.closeSession(session.id);
    }
    this.rateLimiter.sweep();
  }

  private startTimers(): void {
    if (this.timers.length > 0) return;
    this.timers = [
      // Limpieza de sesiones sin señal, cada 10 s (Requirement 10.14).
      setInterval(() => this.sweep(), RADAR_SWEEP_MS),
      // Cada segundo: carga, Hallazgos en cola y contadores (Requirements 10.17, 10.21 y 11.6).
      setInterval(() => this.tickSecond(), 1000),
      // Latido cada 15 s, para que proxies y balanceadores no cierren la conexión.
      setInterval(() => {
        for (const session of this.sessions.values()) session.heartbeat();
      }, RADAR_HEARTBEAT_MS),
    ];
  }

  /** Lo que se hace una vez por segundo mientras haya sesiones. */
  private tickSecond(): void {
    this.load.tick();
    if (this.load.level !== this.announcedLevel) {
      this.announcedLevel = this.load.level;
      for (const session of this.sessions.values()) {
        if (session.attached) session.send('status', this.statusFor(session));
      }
    }
    // El log de descartes sale una vez por minuto, y solo si algo se descartó en ese minuto (Requirement 10.21).
    this.logSeconds += 1;
    if (this.logSeconds >= RADAR_CAPACITY_LOG_S) {
      this.logSeconds = 0;
      if (this.droppedThisMinute > 0) this.deps.log('radar_capacity_dropped', { last_min: this.droppedThisMinute, total: this.droppedTotal });
      this.droppedThisMinute = 0;
    }
    for (const session of [...this.sessions.values()]) {
      if (!session.attached) continue;
      session.flushFindings();
      session.send('counters', this.countersFor(session.id)!);
    }
  }

  private stopTimers(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    // Sin sesiones ya no se mide: la saturación no puede quedar prendida para siempre.
    this.load.reset();
    this.announcedLevel = 0;
  }
}

/** Archivo del Modo demo, leído desde la carpeta del proyecto. */
export const DEMO_EVENTS_FILE = path.join(process.cwd(), 'data', 'radar', 'demo-events.jsonl');

const HUB_KEY = Symbol.for('cert-garden-monitor.radarHub');

/**
 * La instancia única del proceso. Se guarda en `globalThis` para que `next dev`, al recargar
 * módulos, no cree una segunda instancia con su propia conexión a la fuente.
 *
 * Lee `CT_SOURCE_URL` una sola vez, al crearla (Requirements 1.2 y 2.6): sin una dirección `ws://` o
 * `wss://` válida, no hay Fuente CT y todas las sesiones usan el Modo demo. Para cambiar la dirección
 * hay que reiniciar el servidor.
 */
export function getRadarHub(): RadarHub {
  const store = globalThis as typeof globalThis & { [HUB_KEY]?: RadarHub };
  store[HUB_KEY] ??= createRadarHub();
  return store[HUB_KEY];
}

function createRadarHub(): RadarHub {
  const log = createRadarLogger();
  const config = readCtSourceConfig(process.env);
  // Se anota solo que la dirección no sirve, nunca la dirección: puede llevar claves.
  if (config.kind === 'invalid') log('radar_source_url_invalid');
  // El archivo se lee una sola vez por proceso, aunque la fuente se detenga y vuelva a arrancar.
  let demoLines: string[] | null = null;
  const env = readRadarEnvLimits(process.env);
  const rate = env.RADAR_DEMO_RATE;
  return new RadarHub({
    now: () => Date.now(),
    log,
    liveAvailable: config.kind === 'configured',
    limits: {
      maxSessions: env.RADAR_MAX_SESSIONS,
      maxGroups: env.RADAR_MAX_GROUPS,
      sessionsPerIpPerMin: env.RADAR_SESSIONS_PER_IP_PER_MIN,
      trustProxy: readRadarTrustProxy(process.env),
    },
    createSource: (kind) =>
      createSource(kind, { config, now: () => Date.now(), demo: { lines: () => (demoLines ??= loadDemoLines(DEMO_EVENTS_FILE)), rate } }),
  });
}