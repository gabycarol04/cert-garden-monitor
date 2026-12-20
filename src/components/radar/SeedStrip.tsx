'use client';
import { seedPlan } from '@/lib/client/seed-strip';

/**
 * Franja decorativa de semillas que cruzan con el viento (cert-radar, Requirements 15.4 a 15.6). Cada semilla
 * representa un grupo de Eventos y la velocidad sigue el ritmo (`seedPlan`, con la fórmula del diseño). Está
 * oculta para lectores de pantalla y queda quieta si el sistema pide reducir el movimiento (clase `seed-drift`
 * en globals.css).
 */

/** Semilla de diente de león, en el mismo estilo plano de las plantas. */
function Seed() {
  return (
    <svg viewBox="0 0 16 16" className="size-4">
      <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none">
        <path d="M8 14 L8 7" />
        <path d="M8 7 L3.5 3.5 M8 7 L8 2 M8 7 L12.5 3.5 M8 7 L5 2.5 M8 7 L11 2.5" />
      </g>
      <ellipse cx="8" cy="14" rx="1.6" ry="1.2" fill="currentColor" />
    </svg>
  );
}

/**
 * `weedShare` y `sproutShare`: qué parte de las filas visibles son malezas imitadoras y brotes en tu
 * terreno. Esa misma parte de las semillas se dibuja en ámbar y en celeste, como mínimo una de cada
 * tipo si hay alguno (Requirement 15.4).
 */
export function SeedStrip({ eventsLast60s, weedShare = 0, sproutShare = 0 }: { eventsLast60s: number; weedShare?: number; sproutShare?: number }) {
  const { count, groupSize, durationS } = seedPlan(eventsLast60s / 60);
  const weedSeeds = weedShare > 0 ? Math.max(1, Math.round(count * weedShare)) : 0;
  const sproutSeeds = sproutShare > 0 ? Math.min(count - weedSeeds, Math.max(1, Math.round(count * sproutShare))) : 0;
  const kindOf = (i: number) => (i < weedSeeds ? 'weed' : i < weedSeeds + sproutSeeds ? 'sprout' : 'seed');
  const colorOf = { weed: 'text-amber-600 dark:text-amber-400', sprout: 'text-sky-600 dark:text-sky-400', seed: 'text-stone-500 dark:text-stone-300' };
  const duration = durationS.toFixed(2);
  return (
    <div
      aria-hidden="true"
      data-testid="seed-strip"
      data-group-size={groupSize}
      data-duration-s={duration}
      className="relative h-12 overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-50 via-sky-50 to-emerald-50 dark:from-emerald-950/60 dark:via-sky-950/50 dark:to-emerald-950/60"
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          data-seed={kindOf(i)}
          className={`seed-drift absolute ${colorOf[kindOf(i)]}`}
          style={{
            // Posición fija si no hay animación; la animación la reemplaza mientras cruza.
            left: `${((i + 0.5) / count) * 100}%`,
            top: `${8 + ((i * 37) % 22)}px`,
            // Todas cruzan a la velocidad del ritmo, repartidas a lo largo de un cruce.
            animationDuration: `${duration}s`,
            animationDelay: `-${((i / count) * durationS).toFixed(2)}s`,
          }}
        >
          <Seed />
        </span>
      ))}
    </div>
  );
}
