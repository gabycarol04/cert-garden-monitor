/**
 * Tipos compartidos entre el servidor del Radar y la Interfaz web (spec cert-radar).
 * Las fechas viajan como texto ISO 8601 en UTC.
 */

/** Modo de una Conexión del Radar: "En vivo" o "Invernadero (modo demo)" (Requirements 2.8 y 2.9). */
export type RadarMode = 'live' | 'demo';

/** Un certificado recibido de la Fuente CT o del Modo demo, tal como lo guarda el servidor. */
export interface RadarEvent {
  /** Identificador interno, para pedir el detalle (Requirement 9.1). */
  id: string;
  /** Hora de recepción en el servidor. */
  receivedAt: string;
  /** CN y SAN, en el orden recibido, como máximo `RADAR_MAX_DOMAINS_PER_EVENT`. */
  domains: string[];
  /** Cantidad de dominios recibidos que no entraron en `domains` (Requirement 7.6). */
  domainsOmitted: number;
  issuer: string;
  notBefore: string | null;
  notAfter: string | null;
  /** Log de CT de origen (Requirement 9.1). */
  logName: string | null;
}

/** Resumen de un Evento que viaja en el stream (Requirement 4.1). */
export interface EventSummary {
  id: string;
  receivedAt: string;
  /** CN o primer SAN, sin "*.". */
  primaryDomain: string;
  /** Dominios adicionales del SAN. */
  extraCount: number;
  issuer: string;
}

/** Detalle completo de un Evento (Requirements 9.1, 9.6 y 9.7). */
export interface EventDetail extends EventSummary {
  domains: string[];
  /** Total de dominios del certificado; puede ser mayor que `domains.length` (Requirement 9.7). */
  domainsTotal: number;
  notBefore: string | null;
  notAfter: string | null;
  logName: string | null;
}

/** Señales de sospecha (Requirement 7.2). */
export type SignalCode = 'contained' | 'substitution' | 'typo' | 'idn' | 'deception' | 'structure';

/** Un motivo de sospecha como código con datos; la interfaz lo traduce (Requirements 7.5 y 13.1). */
export type Reason =
  | { code: 'contained'; brand: string; partial: boolean }
  | { code: 'substitution'; from: string; to: string }
  | { code: 'typo'; word: string }
  | { code: 'idn'; label: string; skeleton: string }
  | { code: 'deception'; word: string }
  | { code: 'structure'; kind: 'many_labels' | 'many_hyphens' };

/** Un Hallazgo de una Conexión del Radar (Requirements 4.7, 4.8, 7.5 y 8.1). */
export type Finding =
  | {
      kind: 'emission';
      event: EventSummary;
      /** Dominio del Evento que coincidió. */
      matched: string;
      /** Dominio de Mi lista (o de la Lista de ejemplo) al que corresponde. */
      watched: string;
    }
  | {
      kind: 'suspicious';
      event: EventSummary;
      /** El dominio sospechoso, tal como llegó (con `xn--` si usa punycode). */
      domain: string;
      /** El mismo dominio con las etiquetas `xn--` traducidas a sus letras originales (Requirement 4.12). */
      displayDomain: string;
      brand: string;
      score: number;
      reasons: Reason[];
    };

/** Contadores que el servidor envía una vez por segundo (Requirements 1.7, 4.6, 5.9 y 10.22). */
export interface Counters {
  /** Global: Eventos recibidos en los últimos 60 segundos. */
  eventsLast60s: number;
  /** Global: Eventos recibidos desde que se abrió esta sesión. */
  totalSinceOpen: number;
  /** Global: Eventos con formato inválido (Requirement 1.7). */
  discarded: number;
  /** Global: Eventos descartados por capacidad desde que se abrió esta sesión (Requirement 10.22). */
  capacityDroppedSinceOpen: number;
  /** De esta sesión: coincidencias del último minuto, o null si no hay búsqueda (Requirement 5.9). */
  matchesLastMinute: number | null;
}

/** Estado de la Fuente CT (Requirements 1.4, 1.5 y 2.4). */
export type SourceStatus =
  | { state: 'live' }
  | { state: 'reconnecting'; attempt: number }
  /** Más de 30 segundos sin conectar (Requirement 2.4). */
  | { state: 'unavailable'; since: string };

/** Nivel del modo degradado: 0 normal, 1 sin muestra, 2 sin muestra ni coincidencias (Requirement 10.17). */
export type DegradedLevel = 0 | 1 | 2;

// --- Mensajes del stream SSE (`event:` → `data:`) ---

export interface ReadyMessage {
  mode: RadarMode;
  /** Si el servidor tiene una Fuente CT configurada. */
  liveAvailable: boolean;
  sourceStatus: SourceStatus | null;
  /** Hora del último Evento real recibido, o null si nunca llegó ninguno (Requirement 1.5). */
  lastLiveEventAt: string | null;
}

export interface StatusMessage {
  /** El modo de esta sesión, que puede cambiar con `PUT { mode }` (Requirement 2.8). */
  mode: RadarMode;
  /**
   * El estado de la Fuente CT en vivo, también para las sesiones en Modo demo (Requirement 2.7), o
   * null si la fuente no está arrancada o todavía no informó.
   */
  sourceStatus: SourceStatus | null;
  lastLiveEventAt: string | null;
  degraded: DegradedLevel;
}

export interface RadarSseMessages {
  ready: ReadyMessage;
  status: StatusMessage;
  sample: EventSummary;
  finding: Finding;
  match: EventSummary;
  counters: Counters;
}

export type RadarSseEventName = keyof RadarSseMessages;

// --- Cuerpos de las peticiones y respuestas ---

/** Una marca de la Lista de vigilancia con sus Dominios oficiales (Requirements 6.1 y 6.8). */
export interface WatchlistEntry {
  brand: string;
  officials: string[];
}

/** `POST /api/radar/session` y `POST /api/radar/session/[id]/replace`. */
export interface CreateSessionBody {
  watchlist: WatchlistEntry[];
  /** Mi lista; vacía si el usuario no tiene dominios (se usa la Lista de ejemplo, Requirement 8.1). */
  myDomains: string[];
  threshold: number;
  /** El modo guardado en `cgm.radar.mode`, o null si nunca eligió (Requirement 2.9). */
  savedMode: RadarMode | null;
  /** La búsqueda activa al reconectar (Requirement 1.9), o null. */
  search: string | null;
}

export interface CreateSessionResponse {
  sessionId: string;
  mode: RadarMode;
  liveAvailable: boolean;
}

/** `PUT /api/radar/session/[id]`: solo los campos que cambian. */
export interface UpdateSessionBody {
  watchlist?: WatchlistEntry[];
  myDomains?: string[];
  threshold?: number;
  mode?: RadarMode;
}

/** `PUT /api/radar/session/[id]/search`: null borra la búsqueda (Requirement 5.10). */
export interface SearchBody {
  q: string | null;
}

/**
 * `GET /api/radar/session/[id]/event/[eventId]` (Requirements 9.1, 9.2 y 9.7): el Evento completo
 * y, si es un Hallazgo de esta sesión, el Hallazgo. Responde 410 si el servidor ya no lo conserva (9.6).
 */
export interface EventDetailResponse {
  event: EventDetail;
  finding: Finding | null;
}

/** Motivos de un 429 (Requirements 10.11, 10.12, 10.16 y 10.18). */
export type RejectReason = 'max_sessions' | 'max_groups' | 'rate_limited' | 'overloaded';

export interface RejectBody {
  reason: RejectReason;
  /** Segundos a esperar, con `rate_limited` (Requirement 10.16). */
  retryAfterS?: number;
  /** Con `max_groups`: si la Lista de vigilancia inicial ya está en uso (Requirement 10.12). */
  initialAvailable?: boolean;
}

/** Respuesta 400: el motivo como código, para traducirlo en la interfaz. */
export interface InvalidBody {
  error: 'invalid_body' | 'invalid_watchlist' | 'invalid_domains' | 'invalid_threshold' | 'invalid_search';
}
