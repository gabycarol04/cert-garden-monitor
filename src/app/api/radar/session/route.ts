import { handleCreateSession } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/radar/session: crea una Conexión del Radar (cert-radar, sección "Sesiones"). */
export async function POST(request: Request) {
  return handleCreateSession(request, getRadarHub());
}