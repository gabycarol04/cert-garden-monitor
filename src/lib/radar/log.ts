/**
 * El único logger del Radar (cert-radar, Requirement 10.9). Solo escribe nombres de eventos fijos
 * y cifras: su tipo no admite texto libre, así que no hay manera de escribir una marca, un dominio,
 * una búsqueda, una IP o un identificador de sesión.
 *
 * Formato de cada línea: `radar_session_opened sessions=3`.
 */

export type RadarLogEvent =
  | 'radar_session_opened'
  | 'radar_session_closed'
  | 'radar_source_started'
  | 'radar_source_stopped'
  /** Una Conexión del Radar rechazada por saturación (Requirement 10.18). Solo cifras. */
  | 'radar_overloaded_reject'
  /** Eventos descartados por capacidad, una vez por minuto (Requirement 10.21). Solo cifras. */
  | 'radar_capacity_dropped'
  /** `CT_SOURCE_URL` existe pero no es una dirección `ws://` o `wss://`; se ignora. Sin la dirección, que puede llevar claves. */
  | 'radar_source_url_invalid';

export type RadarLogField = 'sessions' | 'events_per_s' | 'load_pct' | 'last_min' | 'total';

export type RadarLogFields = Partial<Record<RadarLogField, number>>;

export type RadarLogger = (event: RadarLogEvent, fields?: RadarLogFields) => void;

const EVENTS: ReadonlySet<string> = new Set<RadarLogEvent>([
  'radar_session_opened',
  'radar_session_closed',
  'radar_source_started',
  'radar_source_stopped',
  'radar_overloaded_reject',
  'radar_capacity_dropped',
  'radar_source_url_invalid',
]);
const FIELDS: ReadonlySet<string> = new Set<RadarLogField>(['sessions', 'events_per_s', 'load_pct', 'last_min', 'total']);

/**
 * Arma la línea. Además del tipo, revisa en tiempo de ejecución: descarta eventos y campos que no
 * están en la lista y valores que no son números finitos. Así, ni un `as any` deja pasar texto.
 */
export function formatRadarLog(event: RadarLogEvent, fields: RadarLogFields = {}): string | null {
  if (!EVENTS.has(event)) return null;
  const parts: string[] = [event];
  for (const [key, value] of Object.entries(fields)) {
    if (FIELDS.has(key) && typeof value === 'number' && Number.isFinite(value)) parts.push(`${key}=${value}`);
  }
  return parts.join(' ');
}

export function createRadarLogger(write: (line: string) => void = (line) => console.info(line)): RadarLogger {
  return (event, fields) => {
    const line = formatRadarLog(event, fields);
    if (line) write(line);
  };
}
