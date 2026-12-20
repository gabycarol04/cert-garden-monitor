import { RADAR_THRESHOLD_MAX, RADAR_THRESHOLD_MIN, RADAR_THRESHOLD_STEP } from '@/lib/config/radar-limits';

/**
 * Umbral de sospecha válido (cert-radar, Requirement 7.3): un entero de 50 a 95, de 5 en 5.
 * Lo usan el servidor, para validar las peticiones (10.10), y el navegador, para leer el guardado.
 */
export function isValidThreshold(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= RADAR_THRESHOLD_MIN &&
    value <= RADAR_THRESHOLD_MAX &&
    (value - RADAR_THRESHOLD_MIN) % RADAR_THRESHOLD_STEP === 0
  );
}
