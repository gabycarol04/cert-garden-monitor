import { handleStream } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/radar/session/[id]/stream: el stream SSE de la sesión (cert-radar, sección "Mensajes SSE"). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleStream(request, id, getRadarHub());
}