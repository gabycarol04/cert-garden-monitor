import { PlantSvg } from './Pot';

/** Podrida: planta oscura, con espinas y hongos (Requirement 6.5). */
export function RottenPlant({ className }: { className?: string }) {
  return (
    <PlantSvg className={className}>
      <path
        d="M50 86 C46 70 56 60 48 44 C44 36 50 30 54 26"
        stroke="#3b1f3a"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      {/* espinas */}
      <path
        d="M48 72 L40 68 M51 62 L59 58 M48 50 L40 46 M51 36 L58 33"
        stroke="#1f0f1e"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="54" cy="26" r="6" fill="#4c1d3d" />
      {/* hongos */}
      <rect x="32.5" y="80" width="3" height="6" fill="#d6d3d1" />
      <path d="M28 82 C28 74 40 74 40 82 Z" fill="#7e2a64" />
      <circle cx="31.5" cy="78.5" r="1.3" fill="#e7e5e4" />
      <circle cx="36" cy="77.5" r="1.1" fill="#e7e5e4" />
      <rect x="63.5" y="81" width="3" height="5" fill="#d6d3d1" />
      <path d="M60 83 C60 77 70 77 70 83 Z" fill="#9a3412" />
      <circle cx="64" cy="80" r="1.1" fill="#fecaca" />
    </PlantSvg>
  );
}
