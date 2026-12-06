import { handleCheckRequest } from '@/lib/checker/handle-request';
import { getDefaultChecker } from '@/lib/checker/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/check  { "domains": ["github.com", "ejemplo.com:8443"] } */
export async function POST(request: Request) {
  const { status, body } = await handleCheckRequest(await request.text(), getDefaultChecker());
  return Response.json(body, { status });
}
