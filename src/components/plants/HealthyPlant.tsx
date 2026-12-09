import { PlantSvg } from './Pot';

/** Sana: planta verde con una margarita lila de cinco pétalos (Requirement 6.2 y 15.1). */
export function HealthyPlant({ className }: { className?: string }) {
  return (
    <PlantSvg className={className}>
      <path d="M50 86 V40" stroke="#2f8f3a" strokeWidth="4" strokeLinecap="round" />
      <path d="M50 72 C36 68 30 58 30 52 C40 54 48 60 50 68 Z" fill="#3fb34f" />
      <path d="M50 62 C64 58 70 48 70 42 C60 44 52 50 50 58 Z" fill="#3fb34f" />
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="50" cy="23" rx="7" ry="11" fill="#c4a1f2" transform={`rotate(${a} 50 34)`} />
      ))}
      <circle cx="50" cy="34" r="7" fill="#f5d36b" />
    </PlantSvg>
  );
}
