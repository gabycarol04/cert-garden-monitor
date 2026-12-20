'use client';
import { neutralize } from '@/lib/radar-shared/neutralize';
import { useI18n } from '../I18nProvider';
import { useRadar } from './RadarProvider';

/**
 * Región que lee el lector de pantalla (cert-radar, Requirement 11.4): no anuncia cada Evento, solo
 * los Hallazgos nuevos, como máximo uno cada 10 segundos. El dominio va neutralizado.
 */
export function FindingsAnnouncer() {
  const { t } = useI18n();
  const { announced } = useRadar();
  const text = !announced
    ? ''
    : announced.kind === 'suspicious'
      ? t.radar.finding.announceWeed(neutralize(announced.domain), announced.brand)
      : t.radar.finding.announceSprout(announced.matched);
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only" data-testid="findings-announcer">
      {text}
    </div>
  );
}
