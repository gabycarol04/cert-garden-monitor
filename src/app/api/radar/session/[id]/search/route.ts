import { handleSearch } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PUT /api/radar/session/[id]/search: cambia o borra la búsqueda (cert-radar, Requirements 5.1 y 5.10). */
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleSearch(request, id, getRadarHub());
}
