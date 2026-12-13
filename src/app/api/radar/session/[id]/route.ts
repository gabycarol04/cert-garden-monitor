import { handleDeleteSession } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DELETE /api/radar/session/[id]: cierra la sesión (cert-radar, Requirement 10.9). */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleDeleteSession(request, id, getRadarHub());
}