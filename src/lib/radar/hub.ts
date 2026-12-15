import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  RADAR_COUNTER_WINDOW_S,
  RADAR_HEARTBEAT_MS,
  RADAR_SERVER_EVENTS,
  RADAR_STREAM_ATTACH_MS,
  readRadarEnvLimits,
} from '@/lib/config/radar-limits';
import type { Counters, EventSummary, Finding, RadarEvent, RadarMode, WatchlistEntry } from '@/types/radar';
import { toDisplayDomain } from './detect/display';
import { findEmission } from './detect/emission';
import { prepareEvent, type PreparedDomain } from './detect/prepare';
import { bestSuspicion, compileWatchlist, isSuspicious, type CompiledBrand, type Suspicion } from './detect/score';
import { createRadarLogger, type RadarLogger } from './log';
import { secretsMatch } from './session-cookie';
import { RadarSession, type RadarSink, type SessionConfig } from './session';
import type { CtSource, SourceKind } from './source/ct-source';
import { DemoSource, loadDemoLines } from './source/demo-source';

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

const sourceKindOf = (mode: RadarMode): SourceKind => (mode === 'live' ? 'certstream' : 'demo');

export interface RadarHubDeps {
  /** Reloj (tech.md regla 7). */
  now: () => number;
  /** Crea la fuente de un tipo. Se llama una sola vez por tipo mientras haya sesiones. */
  createSource: (kind: SourceKind) => CtSource;
  log: RadarLogger;
  /** Si hay una Fuente CT configurada. Mientras sea false, toda sesión usa el Modo demo. */
  liveAvailable: boolean;
}

/**
 * `RadarHub` (cert-radar, Requirements 1.3, 1.8, 4.2, 4.6, 10.6, 10.7 y 10.9): una sola instancia
 * por proceso. Guarda las sesiones, arranca y detiene una sola instancia de cada fuente, y reparte
 * a cada sesión su muestra, los contadores y el latido.
 */
export class RadarHub {
  private readonly sessions = new Map<string, RadarSession>();
  private readonly channels = new Map<SourceKind, { source: CtSource; sessions: Set<string> }>();
  /** Los contadores sobreviven a que la fuente se detenga: cuentan desde que arrancó el proceso. */
  private readonly counters = new Map<SourceKind, CounterWindow>();
  private readonly events = new EventStore(RADAR_SERVER_EVENTS);
  private readonly groups = new Map<string, { brands: CompiledBrand[]; sessions: Set<string> }>();
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(private readonly deps: RadarHubDeps) {}

  get liveAvailable(): boolean {
    return this.deps.liveAvailable;
  }

  /**
   * Abre una Conexión del Radar. Si no se le conecta un stream en 10 s, se descarta.
   * Los máximos llegan en la tarea 20.
   */
  openSession(requested: RadarMode, secret = '', config?: SessionConfig): RadarSession {
    const mode: RadarMode = requested === 'live' && this.deps.liveAvailable ? 'live' : 'demo';
    const kind = sourceKindOf(mode);
    const counters = this.countersOf(kind);
    const session = new RadarSession(randomUUID(), mode, secret, counters.total, counters.capacityDropped, config);
    this.sessions.set(session.id, session);
    this.joinGroup(session);
    session.attachTimer = setTimeout(() => {
      if (!session.everAttached) this.closeSession(session.id);
    }, RADAR_STREAM_ATTACH_MS);
    this.subscribe(kind, session.id);
    this.startTimers();
    this.deps.log('radar_session_opened', { sessions: this.sessions.size });
    return session;
  }

  /** La sesión, solo si el secreto coincide. Si no, null: igual que si no existiera. */
  authorize(sessionId: string, secrets: readonly string[]): RadarSession | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.secret === '') return null;
    return secrets.some((s) => secretsMatch(session.secret, s)) ? session : null;
  }

  /**
   * Conecta el stream de una sesión y le manda `ready`. Devuelve false si la sesión no existe o ya
   * tiene un stream. `onEnd` se llama cuando el servidor cierra la sesión.
   */
  attach(sessionId: string, sink: RadarSink, onEnd?: () => void): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.attached) return false;
    session.attach(sink, onEnd);
    if (session.attachTimer) clearTimeout(session.attachTimer);
    session.attachTimer = null;
    session.send('ready', { mode: session.mode, liveAvailable: this.deps.liveAvailable, sourceStatus: null, lastLiveEventAt: null });
    return true;
  }

  /** Cierra una sesión y descarta todo su estado (Requirement 10.9). */
  closeSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);
    this.leaveGroup(session);
    session.end();
    this.unsubscribe(sourceKindOf(session.mode), sessionId);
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
      totalSinceOpen: window.total - session.totalAtOpen,
      discarded: window.discarded,
      capacityDroppedSinceOpen: window.capacityDropped - session.capacityDroppedAtOpen,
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
  }

  private countersOf(kind: SourceKind): CounterWindow {
    let window = this.counters.get(kind);
    if (!window) {
      window = new CounterWindow();
      this.counters.set(kind, window);
    }
    return window;
  }

  private subscribe(kind: SourceKind, sessionId: string): void {
    const existing = this.channels.get(kind);
    if (existing) {
      existing.sessions.add(sessionId);
      return;
    }
    const channel = { source: this.deps.createSource(kind), sessions: new Set([sessionId]) };
    this.channels.set(kind, channel);
    const counters = this.countersOf(kind);
    channel.source.start({
      onEvent: (event) => this.onEvent(channel.sessions, counters, event),
      onStatus: () => {
        // Los estados de la Fuente CT en vivo llegan en la tarea 19.
      },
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
    // Sin sesiones, la fuente se detiene. El Modo demo se detiene en el acto; la espera de 30 s
    // antes de cerrar la Fuente CT en vivo (Requirement 1.3) llega con su adaptador, en la tarea 19.
    channel.source.stop();
    this.channels.delete(kind);
    this.deps.log('radar_source_stopped', { sessions: this.sessions.size });
  }

  /**
   * Grupos por la huella de la Lista de vigilancia: las marcas en orden, con sus Dominios oficiales.
   * El umbral no cuenta: el puntaje se calcula una vez por grupo y cada sesión aplica el suyo.
   */
  private joinGroup(session: RadarSession): void {
    const { watchlist } = session.config;
    if (watchlist.length === 0) return;
    const key = watchlist.map((e) => `${e.brand}:${[...e.officials].sort().join(',')}`).join('|');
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

  /** Reemplaza Mi lista de una sesión (Requirement 10.9). Devuelve false si la sesión no existe. */
  updateMyDomains(sessionId: string, myDomains: string[]): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.setMyDomains(myDomains);
    return true;
  }

  private onEvent(subscribers: ReadonlySet<string>, counters: CounterWindow, event: RadarEvent): void {
    const now = this.deps.now();
    counters.add(now);
    this.events.put(event);
    let summary: EventSummary | null = null;
    // El trabajo común se hace una vez por Evento, y el puntaje una vez por grupo (Requirement 7.6).
    let prepared: PreparedDomain[] | null = null;
    const byGroup = new Map<string, Suspicion | null>();
    let display: Map<string, string> | null = null;
    for (const id of subscribers) {
      const session = this.sessions.get(id);
      if (!session?.attached) continue;
      // Búsqueda (Requirements 5.1 y 5.9): se busca en todos los Eventos, no solo en la muestra.
      const matched = session.matchesSearch(event.domains);
      const sendMatch = () => {
        if (!matched || !session.takeMatchSlot(now)) return;
        summary ??= summarize(event);
        session.send('match', summary);
      };
      // Regla de prioridad (Requirement 8.7): si es un brote en tu terreno, no se calcula la sospecha.
      const emission = findEmission(event.domains, session.watched);
      if (emission) {
        summary ??= summarize(event);
        const finding: Finding = { kind: 'emission', event: summary, ...emission };
        session.storeFinding(finding, event);
        session.send('finding', finding);
        sendMatch();
        continue;
      }
      if (session.groupKey) {
        let suspicion = byGroup.get(session.groupKey);
        if (suspicion === undefined) {
          prepared ??= prepareEvent(event.domains);
          suspicion = bestSuspicion(prepared, this.groups.get(session.groupKey)!.brands);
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
          session.send('finding', finding);
          sendMatch();
          continue;
        }
      }
      // Con una búsqueda activa, el flujo muestra solo sus coincidencias: no se envía la muestra.
      if (session.search !== null) {
        sendMatch();
        continue;
      }
      if (!session.takeSampleSlot(now)) continue;
      summary ??= summarize(event);
      session.send('sample', summary);
    }
  }

  private startTimers(): void {
    if (this.timers.length > 0) return;
    this.timers = [
      // Contadores una vez por segundo (Requirement 11.6).
      setInterval(() => {
        for (const session of this.sessions.values()) {
          if (session.attached) session.send('counters', this.countersFor(session.id)!);
        }
      }, 1000),
      // Latido cada 15 s, para que proxies y balanceadores no cierren la conexión.
      setInterval(() => {
        for (const session of this.sessions.values()) session.heartbeat();
      }, RADAR_HEARTBEAT_MS),
    ];
  }

  private stopTimers(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
  }
}

/** Archivo del Modo demo, leído desde la carpeta del proyecto. */
export const DEMO_EVENTS_FILE = path.join(process.cwd(), 'data', 'radar', 'demo-events.jsonl');

const HUB_KEY = Symbol.for('cert-garden-monitor.radarHub');

/**
 * La instancia única del proceso. Se guarda en `globalThis` para que `next dev`, al recargar
 * módulos, no cree una segunda instancia con su propia conexión a la fuente.
 */
export function getRadarHub(): RadarHub {
  const store = globalThis as typeof globalThis & { [HUB_KEY]?: RadarHub };
  // El archivo se lee una sola vez por proceso, aunque la fuente se detenga y vuelva a arrancar.
  let demoLines: string[] | null = null;
  store[HUB_KEY] ??= new RadarHub({
    now: () => Date.now(),
    log: createRadarLogger(),
    // La Fuente CT en vivo llega en la tarea 19. Hasta entonces, todas las sesiones usan el Modo demo,
    // aunque exista CT_SOURCE_URL.
    liveAvailable: false,
    createSource: (kind) => {
      if (kind !== 'demo') throw new Error('Fuente CT en vivo todavía no disponible');
      const rate = readRadarEnvLimits(process.env).RADAR_DEMO_RATE;
      return new DemoSource({ lines: () => (demoLines ??= loadDemoLines(DEMO_EVENTS_FILE)), rate, now: () => Date.now() });
    },
  });
  return store[HUB_KEY];
}
