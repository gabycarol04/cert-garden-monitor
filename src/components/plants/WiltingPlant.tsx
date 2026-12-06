import { PlantSvg } from './Pot';

/** Marchita: planta inclinada y de color ámbar (Requirement 6.3). */
export function WiltingPlant({ className }: { className?: string }) {
  return (
    <PlantSvg className={className}>
      <g transform="rotate(22 50 86)">
        <path d="M50 86 C50 64 52 50 62 42" stroke="#b7791f" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M50 72 C38 72 32 66 30 60 C40 60 46 64 50 68 Z" fill="#d69e2e" />
        <path d="M52 60 C62 62 68 58 72 54 C64 50 56 52 52 56 Z" fill="#d69e2e" />
        <path d="M62 42 C70 44 74 52 72 60 C66 56 62 50 62 42 Z" fill="#f6ad55" />
      </g>
    </PlantSvg>
  );
}
