import { PlantSvg } from './Pot';

/** Error: maceta vacía con ícono de alerta (Requirement 6.7). */
export function ErrorPot({ className }: { className?: string }) {
  return (
    <PlantSvg className={className}>
      <path d="M50 40 L70 76 H30 Z" fill="#fde68a" stroke="#b45309" strokeWidth="3" strokeLinejoin="round" />
      <path d="M50 52 V64" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
      <circle cx="50" cy="70" r="2.2" fill="#92400e" />
    </PlantSvg>
  );
}
