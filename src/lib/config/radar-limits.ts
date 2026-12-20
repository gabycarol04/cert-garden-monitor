/**
 * Límites del Radar (cert-radar, Requirement 10.8). Este es el único lugar donde se definen:
 * el servidor, la interfaz y las pruebas los leen de aquí. No dependen de Next.js ni del navegador.
 *
 * Todos son constantes. Solo los de `RADAR_ENV_DEFAULTS` se pueden cambiar con una variable de
 * entorno del mismo nombre, y solo el servidor la lee (`readRadarEnvLimits`).
 */

// --- Lista de vigilancia y detección (Requirements 6 y 7) ---

/** Máximo de marcas en la Lista de vigilancia (Requirement 6.5). */
export const RADAR_MAX_BRANDS = 50;
/** Largo mínimo y máximo de una marca, ya normalizada (Requirement 6.3). */
export const RADAR_BRAND_MIN_LENGTH = 3;
export const RADAR_BRAND_MAX_LENGTH = 30;
/** Máximo de Dominios oficiales por marca (Requirement 6.8). */
export const RADAR_MAX_OFFICIALS_PER_BRAND = 20;
/** Umbral de sospecha: valor por defecto, rango y paso del control (Requirement 7.3). */
export const RADAR_THRESHOLD_DEFAULT = 70;
export const RADAR_THRESHOLD_MIN = 50;
export const RADAR_THRESHOLD_MAX = 95;
export const RADAR_THRESHOLD_STEP = 5;
/** Máximo de dominios que se analizan por Evento; los demás se cuentan (Requirement 7.6). */
export const RADAR_MAX_DOMAINS_PER_EVENT = 1000;

// --- Flujo, muestra y contadores (Requirements 4 y 11) ---

/** Filas visibles en el flujo (Requirement 4.3). */
export const RADAR_FEED_ROWS = 200;
/** Eventos normales por segundo que recibe cada navegador (Requirements 1.8, 4.2 y 11.6). */
export const RADAR_SAMPLE_PER_S = 10;
/** Ventana de los contadores, en segundos (Requirement 4.6). */
export const RADAR_COUNTER_WINDOW_S = 60;
/** Como máximo un Hallazgo anunciado al lector de pantalla cada tantos milisegundos (Requirement 11.4). */
export const RADAR_ANNOUNCE_EVERY_MS = 10_000;

/** Los mensajes del Radar se juntan y se aplican a la pantalla como máximo cada tantos milisegundos (Requirement 11.1). */
export const RADAR_BATCH_MS = 100;
// --- Búsqueda (Requirement 5) ---

export const RADAR_SEARCH_MIN = 3;
export const RADAR_SEARCH_MAX = 100;
export const RADAR_SEARCH_DEBOUNCE_MS = 300;
/** Coincidencias por segundo que recibe cada navegador (Requirement 5.9). */
export const RADAR_MATCHES_PER_S = 20;

// --- Memoria (Requirements 8.4, 9.7, 10.6 y 14.1) ---

/** Eventos guardados en el servidor (Requirement 10.6). */
export const RADAR_SERVER_EVENTS = 1000;
/** Hallazgos guardados por Conexión del Radar (Requirement 10.6). */
export const RADAR_FINDINGS_PER_SESSION = 500;
/** Dominios que conserva la copia de cada Hallazgo (Requirement 9.7). */
export const RADAR_FINDING_DOMAINS_KEPT = 100;
/** Hallazgos guardados en el navegador para exportar (Requirement 14.1). */
export const RADAR_FINDINGS_IN_BROWSER = 500;
/** Emisiones inesperadas guardadas en el navegador (Requirement 8.4). */
export const RADAR_SAVED_EMISSIONS = 50;

// --- Conexión con la Fuente CT (Requirements 1 y 2) ---

/** Esperas entre reintentos, en segundos; después se repite la última (Requirements 1.4 y 1.9). */
export const RADAR_RETRY_DELAYS_S: readonly number[] = [1, 2, 4, 8, 16, 30];
/** Sin ningún mensaje durante este tiempo, la conexión cuenta como perdida (Requirement 1.6). */
export const RADAR_SOURCE_SILENCE_MS = 60_000;
/** Sin conectar durante este tiempo, la fuente se avisa como no disponible (Requirement 2.4). */
export const RADAR_SOURCE_UNAVAILABLE_MS = 30_000;
/** Sin sesiones en vivo durante este tiempo, se cierra la conexión con la fuente (Requirement 1.3). */
export const RADAR_SOURCE_IDLE_CLOSE_MS = 30_000;
/** Ping del cliente WebSocket hacia certstream-server-go. */
export const RADAR_SOURCE_PING_MS = 30_000;
/** Tiempo máximo para completar el saludo de WebSocket con la fuente; si no, cuenta como intento fallido. */
export const RADAR_SOURCE_HANDSHAKE_MS = 15_000;
/** Tamaño máximo de un mensaje de la fuente (2 MiB). Un certificado con 1.000 dominios ocupa unos 100 KB. */
export const RADAR_SOURCE_MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
/** El Modo demo agrupa los Eventos en tandas cada tantos milisegundos. */
export const RADAR_DEMO_BATCH_MS = 50;

// --- Sesiones, transporte y cookie (Requirement 10) ---

/** Latido del stream SSE. */
export const RADAR_HEARTBEAT_MS = 15_000;
/** Ping del navegador al servidor (Requirement 10.14). */
export const RADAR_CLIENT_PING_MS = 20_000;
/** Sin ping ni otra petición durante este tiempo, la sesión se descarta (Requirement 10.14). */
export const RADAR_SESSION_TTL_MS = 60_000;
/** Si no se adjunta un stream en este tiempo, la sesión se descarta. */
export const RADAR_STREAM_ATTACH_MS = 10_000;
/** Cada cuánto se recorren las sesiones para limpiar. */
export const RADAR_SWEEP_MS = 10_000;
/** Vida de la cookie de sesión, renovada en cada ping. */
export const RADAR_COOKIE_MAX_AGE_S = 120;
/** Tamaño máximo del cuerpo de una petición: 384 KB. */
export const RADAR_BODY_MAX_BYTES = 393_216;

// --- Pestañas ocultas (Requirements 10.19 y 10.20) ---

export const RADAR_HIDDEN_CLOSE_MS = 300_000;
export const RADAR_RETURN_NOTICE_MS = 5000;

// --- Modo degradado y descartes por capacidad (Requirements 10.17, 10.18 y 10.21) ---

/** Niveles de carga, en %: pausa de la muestra, pausa de las coincidencias y rechazo. */
export const RADAR_DEGRADE_LEVELS: readonly [number, number, number] = [70, 85, 95];
/** Segundos seguidos por encima de un nivel para activarlo. */
export const RADAR_DEGRADE_HOLD_S = 3;
/** Segundos seguidos por debajo de un nivel para salir de él. */
export const RADAR_RECOVER_S = 10;
/** Eventos que pueden esperar a ser analizados; los que no caben se descartan (Requirement 10.21). */
export const RADAR_INPUT_QUEUE = 1000;
/** Tiempo máximo que el servidor analiza seguido antes de ceder el turno; lo que sigue espera en la cola de entrada. */
export const RADAR_DRAIN_BUDGET_MS = 20;
/** Un Evento grande se analiza por partes de este tamaño como máximo, cediendo el control entre una y otra (Requirement 7.6). */
export const RADAR_ANALYSIS_SLICE_MS = 10;
/** Cada cuántos segundos se escribe el log de descartes por capacidad (Requirement 10.21). */
export const RADAR_CAPACITY_LOG_S = 60;

/** Ventana del cupo de creación de sesiones por IP (Requirement 10.16): un minuto. */
export const RADAR_RATE_WINDOW_MS = 60_000;

// --- Valores que se pueden cambiar con una variable de entorno ---

/** Valores por defecto de los límites configurables. */
export const RADAR_ENV_DEFAULTS = {
  /** Conexiones del Radar simultáneas (Requirement 10.11). */
  RADAR_MAX_SESSIONS: 10,
  /** Configuraciones distintas de Lista de vigilancia (Requirement 10.12). */
  RADAR_MAX_GROUPS: 10,
  /** Conexiones del Radar creadas por dirección IP por minuto (Requirement 10.16). */
  RADAR_SESSIONS_PER_IP_PER_MIN: 6,
  /** Eventos por segundo del Modo demo (Requirement 2.1). */
  RADAR_DEMO_RATE: 20,
} as const;

export type RadarEnvLimits = { -readonly [K in keyof typeof RADAR_ENV_DEFAULTS]: number };

/**
 * `RADAR_TRUST_PROXY=true` indica que el servidor está detrás de un balanceador de confianza (en AWS,
 * el ALB), así que la IP del cliente se toma de `X-Forwarded-For` (Requirement 10.16). Cualquier otro
 * valor, o ninguno, es "sin proxy": el cupo por IP es uno solo para todos.
 */
export function readRadarTrustProxy(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.RADAR_TRUST_PROXY?.trim().toLowerCase() === 'true';
}

/** Acepta solo enteros positivos escritos con dígitos ("10", no "10.5", "-1", "0" ni "1e3"). */
function parsePositiveInt(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * Lee los límites configurables. Si una variable falta o no es un entero positivo, usa el valor
 * por defecto. Recibe el entorno como parámetro para poder probarlo.
 */
export function readRadarEnvLimits(env: Readonly<Record<string, string | undefined>>): RadarEnvLimits {
  const result: RadarEnvLimits = { ...RADAR_ENV_DEFAULTS };
  for (const key of Object.keys(RADAR_ENV_DEFAULTS) as (keyof RadarEnvLimits)[]) {
    result[key] = parsePositiveInt(env[key]) ?? RADAR_ENV_DEFAULTS[key];
  }
  return result;
}
