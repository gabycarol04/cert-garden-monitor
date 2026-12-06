import { PlantSvg } from './Pot';

/** Seca: planta seca y gris (Requirement 6.4). */
export function DryPlant({ className }: { className?: string }) {
  return (
    <PlantSvg className={className}>
      <path
        d="M50 86 C50 70 48 58 40 50 C34 46 30 48 28 54"
        stroke="#8a8a8a"
        strokeWidth="3.5"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M49 74 C58 74 64 80 66 84" stroke="#9ca3af" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M28 54 L24 60 M28 54 L33 59" stroke="#6b7280" strokeWidth="2" strokeLinecap="round" />
      <path d="M58 84 L66 86 L58 87 Z" fill="#a8a29e" />
    </PlantSvg>
  );
}
