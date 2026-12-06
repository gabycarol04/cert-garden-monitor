import type { HealthStatus } from '@/types/cert';
import { DryPlant } from './DryPlant';
import { ErrorPot } from './ErrorPot';
import { HealthyPlant } from './HealthyPlant';
import { LoadingPot } from './LoadingPot';
import { RottenPlant } from './RottenPlant';
import { WiltingPlant } from './WiltingPlant';

const BY_STATUS = {
  HEALTHY: HealthyPlant,
  WILTING: WiltingPlant,
  DRY: DryPlant,
  ROTTEN: RottenPlant,
  ERROR: ErrorPot,
  LOADING: LoadingPot,
} as const;

export function PlantArt({ status, className }: { status: HealthStatus | 'LOADING'; className?: string }) {
  const Art = BY_STATUS[status];
  return <Art className={className} />;
}
