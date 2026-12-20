import { handlePing } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/radar/session/[id]/ping: la pestaña sigue activa (cert-radar, Requirement 10.14). */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handlePing(request, id, getRadarHub());
}