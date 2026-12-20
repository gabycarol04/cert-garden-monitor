import { handleEventDetail } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/radar/session/[id]/event/[eventId]: el detalle de un Evento (cert-radar, Requirements 9.1, 9.6 y 9.7). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string; eventId: string }> }) {
  const { id, eventId } = await ctx.params;
  return handleEventDetail(request, id, eventId, getRadarHub());
}
