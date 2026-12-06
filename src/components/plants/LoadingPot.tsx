import { PlantSvg } from './Pot';

/** Maceta con animación de carga mientras se revisa (Requirement 6.12). */
export function LoadingPot({ className }: { className?: string }) {
  return (
    <PlantSvg className={className}>
      <g className="origin-[50px_56px] animate-spin motion-reduce:animate-none">
        <circle cx="50" cy="56" r="16" fill="none" stroke="#d6d3d1" strokeWidth="5" />
        <path d="M50 40 A16 16 0 0 1 66 56" fill="none" stroke="#3fb34f" strokeWidth="5" strokeLinecap="round" />
      </g>
    </PlantSvg>
  );
}
