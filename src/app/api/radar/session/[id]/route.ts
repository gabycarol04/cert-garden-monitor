import { handleDeleteSession, handleUpdateSession } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PUT /api/radar/session/[id]: el navegador vuelve a enviar Mi lista (cert-radar, Requirement 10.9). */
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleUpdateSession(request, id, getRadarHub());
}

/** DELETE /api/radar/session/[id]: cierra la sesión (cert-radar, Requirement 10.9). */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleDeleteSession(request, id, getRadarHub());
}
