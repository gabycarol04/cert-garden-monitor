import { handleReplaceSession } from '@/lib/radar/api';
import { getRadarHub } from '@/lib/radar/hub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/radar/session/[id]/replace: la reconexión de una pestaña (cert-radar, Requirements 1.9 y 10.15).
 * Como esta ruta está dentro del `Path` de la cookie de la sesión anterior, el navegador la manda sola.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleReplaceSession(request, id, getRadarHub());
}
