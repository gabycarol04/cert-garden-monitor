import {
  RADAR_COUNTER_WINDOW_S,
  RADAR_FINDINGS_PER_SESSION,
  RADAR_FINDING_DOMAINS_KEPT,
  RADAR_MATCHES_PER_S,
  RADAR_SAMPLE_PER_S,
  RADAR_THRESHOLD_DEFAULT,
} from '@/lib/config/radar-limits';
import type { Finding, RadarEvent, RadarMode, RadarSseEventName, RadarSseMessages, WatchlistEntry } from '@/types/radar';
import { watchedHosts } from './detect/emission';
import type { SourceKind } from './source/ct-source';

/** Lo que una sesión usa para detectar (Requirement 10.9). Solo vive en memoria, dentro de la sesión. */
export interface SessionConfig {
  watchlist: WatchlistEntry[];
  threshold: number;
  /** Mi lista, ya validada; vacía si el usuario no tiene dominios (se usa la Lista de ejemplo, Requirement 8.1). */
  myDomains: string[];
}

/** Copia de un Hallazgo para el detalle: hasta 100 dominios, más la cantidad total (Requirements 9.7 y 10.6). */
export interface StoredFinding {
  finding: Finding;
  domains: string[];
  domainsTotal: number;
  notBefore: string | null;
  notAfter: string | null;
  logName: string | null;
}

/** Lo que el servidor manda por el stream de una sesión: un mensaje con nombre o un latido. */
export type RadarOutgoing =
  | { [K in RadarSseEventName]: { kind: 'event'; event: K; data: RadarSseMessages[K] } }[RadarSseEventName]
  | { kind: 'heartbeat' };

/** Recibe los mensajes de una sesión. La ruta del stream (tarea 4) los escribe en formato SSE. */
export type RadarSink = (message: RadarOutgoing) => void;

/**
 * Estado de una Conexión del Radar (cert-radar, Requirements 4.2 y 10.9). Solo vive en memoria,
 * dentro de `RadarHub`, y se descarta entero al cerrarse. Las listas, la búsqueda y los Hallazgos
 * se agregan en las tareas siguientes.
 */
export class RadarSession {
  private sink: RadarSink | null = null;
  private onEnd: (() => void) | null = null;
  private sampleSecond = -1;
  private sampleSent = 0;
  /** Si alguna vez tuvo un stream conectado (para descartarla si no lo tiene a los 10 s). */
  everAttached = false;
  attachTimer: ReturnType<typeof setTimeout> | null = null;
  /** Grupo de configuración de su Lista de vigilancia; null si la lista está vacía. */
  groupKey: string | null = null;
  /** Los últimos 500 Hallazgos de esta sesión (Requirement 10.6). */
  private readonly findings = new Map<string, StoredFinding>();
  /** Fuentes a las que está suscrita en el `RadarHub`; lo maneja el hub. */
  readonly subscribed = new Set<SourceKind>();
  /** La última señal de vida: el ping o cualquier otra petición autorizada de esta sesión (Requirement 10.14). */
  lastSeenAt = 0;
  /** Si, estando en Modo demo, sigue pendiente de la fuente en vivo para ofrecer volver (Requirement 2.7). */
  watchesLive = false;
  /** Lo contado en el modo anterior cuando la sesión cambia de modo: los contadores no se reinician. */
  carriedTotal = 0;
  carriedCapacityDropped = 0;
  /** Hosts vigilados para las Emisiones inesperadas: Mi lista o la Lista de ejemplo, sin puerto (Requirement 8.1). */
  watched: ReadonlySet<string>;
  /**
   * Texto de búsqueda activo, en minúsculas, o null (Requirement 5.1). Solo vive aquí, en memoria, y
   * nunca se escribe en logs (Requirement 10.9).
   */
  private searchText: string | null = null;
  private matchSecond = -1;
  private matchSent = 0;
  /** Coincidencias por segundo de los últimos 60 segundos (Requirement 5.9). */
  private readonly matchBuckets = new Array<number>(RADAR_COUNTER_WINDOW_S).fill(0);
  private readonly matchBucketSecond = new Array<number>(RADAR_COUNTER_WINDOW_S).fill(-1);

  constructor(
    readonly id: string,
    /** El modo de esta sesión; solo el `RadarHub` lo cambia, con `updateMode` (Requirement 2.8). */
    public mode: RadarMode,
    /** Secreto de la cookie; solo vive aquí, en memoria (sección "Cookie de sesión"). */
    readonly secret: string,
    /** Totales de la fuente al abrir la sesión (o al cambiar de modo), para contar desde ese momento (Requirement 4.6). */
    public totalAtOpen: number,
    public capacityDroppedAtOpen: number,
    readonly config: SessionConfig = { watchlist: [], threshold: RADAR_THRESHOLD_DEFAULT, myDomains: [] },
  ) {
    this.watched = watchedHosts(config.myDomains);
  }

  get search(): string | null {
    return this.searchText;
  }

  /**
   * Cambia o borra la búsqueda (Requirements 5.1 y 5.10). La anterior se descarta entera: su texto,
   * su cupo y su contador del último minuto.
   */
  setSearch(q: string | null): void {
    this.searchText = q === null ? null : q.toLowerCase();
    this.matchSecond = -1;
    this.matchSent = 0;
    this.matchBuckets.fill(0);
    this.matchBucketSecond.fill(-1);
  }

  /**
   * Si algún dominio contiene el texto buscado, como texto literal y sin distinguir mayúsculas
   * (Requirement 5.7). Usa `includes`, nunca una expresión regular, así que el costo crece en forma
   * lineal con el largo y un texto como `(a+)+$` no puede bloquear el servidor.
   */
  matchesSearch(domains: readonly string[]): boolean {
    const q = this.searchText;
    if (q === null) return false;
    return domains.some((d) => d.toLowerCase().includes(q));
  }

  /** Cuenta una coincidencia y dice si cabe en el cupo de 20 por segundo (Requirement 5.9). */
  takeMatchSlot(nowMs: number): boolean {
    const second = Math.floor(nowMs / 1000);
    const i = second % RADAR_COUNTER_WINDOW_S;
    if (this.matchBucketSecond[i] !== second) {
      this.matchBucketSecond[i] = second;
      this.matchBuckets[i] = 0;
    }
    this.matchBuckets[i] += 1;
    if (second !== this.matchSecond) {
      this.matchSecond = second;
      this.matchSent = 0;
    }
    if (this.matchSent >= RADAR_MATCHES_PER_S) return false;
    this.matchSent += 1;
    return true;
  }

  /** Coincidencias del último minuto, o null si no hay búsqueda (Requirement 5.9). */
  matchesLastMinute(nowMs: number): number | null {
    if (this.searchText === null) return null;
    const second = Math.floor(nowMs / 1000);
    let sum = 0;
    for (let i = 0; i < RADAR_COUNTER_WINDOW_S; i++) {
      if (second - this.matchBucketSecond[i] < RADAR_COUNTER_WINDOW_S) sum += this.matchBuckets[i];
    }
    return sum;
  }

  /** Reemplaza Mi lista cuando el navegador la vuelve a enviar (Requirement 10.9). */
  setMyDomains(myDomains: string[]): void {
    this.config.myDomains = myDomains;
    this.watched = watchedHosts(myDomains);
  }

  /** Guarda un Hallazgo; por encima de 500 descarta el más antiguo. */
  storeFinding(finding: Finding, event: RadarEvent): void {
    this.findings.set(event.id, {
      finding,
      domains: event.domains.slice(0, RADAR_FINDING_DOMAINS_KEPT),
      domainsTotal: event.domains.length + event.domainsOmitted,
      notBefore: event.notBefore,
      notAfter: event.notAfter,
      logName: event.logName,
    });
    if (this.findings.size > RADAR_FINDINGS_PER_SESSION) this.findings.delete(this.findings.keys().next().value!);
  }

  getFinding(eventId: string): StoredFinding | undefined {
    return this.findings.get(eventId);
  }

  get findingsCount(): number {
    return this.findings.size;
  }

  get attached(): boolean {
    return this.sink !== null;
  }

  /** Si el navegador lee lento: el búfer de salida de su stream está lleno (Requirement 10.17). */
  private backedUp: (() => boolean) | null = null;
  /** Hallazgos que esperan a que el navegador lea; hasta 500 (Requirement 10.17). */
  private readonly pendingFindings: Finding[] = [];

  /** Conecta el stream. `onEnd` se llama si el servidor cierra la sesión, para cerrar el stream. */
  attach(sink: RadarSink, onEnd?: () => void, backedUp?: () => boolean): void {
    this.sink = sink;
    this.onEnd = onEnd ?? null;
    this.backedUp = backedUp ?? null;
    this.everAttached = true;
  }

  /** Desconecta el stream y le avisa que la sesión terminó. */
  end(): void {
    const onEnd = this.onEnd;
    this.sink = null;
    this.onEnd = null;
    this.backedUp = null;
    this.pendingFindings.length = 0;
    if (this.attachTimer) clearTimeout(this.attachTimer);
    this.attachTimer = null;
    onEnd?.();
  }

  /** Si el stream de esta sesión tiene presión de salida: el navegador lee más lento de lo que se le manda. */
  get slowReader(): boolean {
    return this.backedUp?.() ?? false;
  }

  /**
   * Manda un Hallazgo en orden (Requirement 10.17). Con el lector lento, lo deja en cola; devuelve false
   * si la cola ya tiene 500 y no cabe: el hub cierra la sesión y el navegador reconecta (Requirement 1.9).
   */
  sendFinding(finding: Finding): boolean {
    if (this.slowReader) {
      if (this.pendingFindings.length >= RADAR_FINDINGS_PER_SESSION) return false;
      this.pendingFindings.push(finding);
      return true;
    }
    this.flushFindings();
    this.send('finding', finding);
    return true;
  }

  /** Manda los Hallazgos en cola si el lector ya alcanzó. */
  flushFindings(): void {
    if (this.pendingFindings.length === 0 || this.slowReader) return;
    for (const finding of this.pendingFindings.splice(0)) this.send('finding', finding);
  }

  get pendingFindingsCount(): number {
    return this.pendingFindings.length;
  }

  send<K extends RadarSseEventName>(event: K, data: RadarSseMessages[K]): void {
    this.sink?.({ kind: 'event', event, data } as RadarOutgoing);
  }

  heartbeat(): void {
    this.sink?.({ kind: 'heartbeat' });
  }

  /**
   * Cupo de la muestra: como máximo `RADAR_SAMPLE_PER_S` Eventos normales por segundo de reloj,
   * en el orden en que llegan (Requirements 1.8, 4.2 y 11.6). Los Hallazgos no usan este cupo.
   */
  takeSampleSlot(nowMs: number): boolean {
    const second = Math.floor(nowMs / 1000);
    if (second !== this.sampleSecond) {
      this.sampleSecond = second;
      this.sampleSent = 0;
    }
    if (this.sampleSent >= RADAR_SAMPLE_PER_S) return false;
    this.sampleSent += 1;
    return true;
  }
}
