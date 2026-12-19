import { RADAR_BODY_MAX_BYTES } from '@/lib/config/radar-limits';
import { initialMode } from '@/lib/radar-shared/initial-mode';
import { validateWatchlist } from '@/lib/radar-shared/watchlist';
import type { CreateSessionResponse, EventDetailResponse, InvalidBody, RejectBody } from '@/types/radar';
import { summarize, type RadarHub } from './hub';
import { quotaKey } from './rate-limit';
import type { RadarOutgoing } from './session';
import { clearSessionCookie, createSessionSecret, readSessionSecrets, sessionCookie } from './session-cookie';
import { parseCreateSessionBody, parseSearchBody, parseUpdateSessionBody } from './validate';

/** Un cuerpo de búsqueda válido ocupa unos pocos cientos de bytes: 100 caracteres de hasta 4 bytes. */
const SEARCH_BODY_MAX_BYTES = 1024;

/**
 * Lógica de las rutas de sesión del Radar (cert-radar, sección "Transporte" del diseño).
 * Las rutas de `src/app/api/radar/session` solo llaman a estas funciones, que reciben el
 * `RadarHub` como parámetro para poder probarlas sin levantar Next.js.
 */

const NO_STORE = { 'Cache-Control': 'no-store' };

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

const notFound = () => new Response(null, { status: 404, headers: NO_STORE });

/**
 * 429 con el motivo (Requirements 10.11, 10.12, 10.13 y 10.16). Con `rate_limited` lleva también
 * `Retry-After`, con los segundos que faltan.
 */
const rejected = (body: RejectBody) => json(body, 429, body.retryAfterS === undefined ? {} : { 'Retry-After': String(body.retryAfterS) });

/** Lee el cuerpo sin pasar de `max` bytes. Devuelve null si es más grande. */
async function readBodyLimited(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Crea una Conexión del Radar y pone su cookie. Es lo que hacen `POST /api/radar/session` y
 * `POST /api/radar/session/[id]/replace` (la reconexión de una pestaña, Requirement 10.15).
 *
 * El orden es el del diseño: cupo por IP (10.16, que no se gasta si algo falla), validar las listas
 * (10.10), descartar la sesión anterior de esa pestaña (10.15) y, con eso ya liberado, revisar los
 * máximos de sesiones y de configuraciones (10.11 y 10.12). Antes de todo, la saturación del servidor
 * (10.18) rechaza cualquier conexión nueva. El cupo por IP solo se anota cuando la sesión llegó a abrirse.
 */
async function createSession(request: Request, hub: RadarHub, replaceId: string | null): Promise<Response> {
  // Con el servidor saturado no se acepta ninguna conexión nueva, ni gasta cupo (Requirement 10.18).
  const overloaded = hub.checkOverload();
  if (overloaded) return rejected(overloaded);
  const key = quotaKey(request.headers, hub.limits.trustProxy);
  const quota = hub.checkIpQuota(key);
  if (!quota.ok) return rejected({ reason: 'rate_limited', retryAfterS: quota.retryAfterS });

  const raw = await readBodyLimited(request, RADAR_BODY_MAX_BYTES);
  if (raw === null) return json({ error: 'invalid_body' } satisfies InvalidBody, 413);
  const parsed = parseCreateSessionBody(raw);
  if (!parsed.ok) return json({ error: parsed.error } satisfies InvalidBody, 400);
  // Mismas reglas que la interfaz: marcas y Dominios oficiales normalizados (Requirement 10.10).
  const watchlist = validateWatchlist(parsed.body.watchlist);
  if (!watchlist.ok) return json({ error: 'invalid_watchlist' } satisfies InvalidBody, 400);

  // Una pestaña ocupa un solo lugar: si trae la cookie de su sesión anterior, esa se descarta primero.
  // Sin el secreto correcto no se descarta nada: conocer solo el `sessionId` público no alcanza (10.15).
  let previous: string | null = null;
  if (replaceId) {
    const old = hub.authorize(replaceId, readSessionSecrets(request.headers.get('cookie')));
    if (old) {
      hub.closeSession(old.id);
      previous = old.id;
    }
  }

  const full = hub.checkCapacity(watchlist.watchlist);
  if (full) return rejected(full);

  const secret = createSessionSecret();
  const session = hub.openSession(initialMode(hub.liveAvailable, parsed.body.savedMode), secret, {
    watchlist: watchlist.watchlist,
    threshold: parsed.body.threshold,
    myDomains: parsed.body.myDomains,
  });
  // Al reconectar, la sesión nueva sigue con la búsqueda que había (Requirement 1.9).
  if (parsed.body.search !== null) session.setSearch(parsed.body.search);
  hub.recordIpCreation(key);
  const body: CreateSessionResponse = { sessionId: session.id, mode: session.mode, liveAvailable: hub.liveAvailable };
  const headers = new Headers({ ...NO_STORE, 'Content-Type': 'application/json' });
  headers.append('Set-Cookie', sessionCookie(session.id, secret));
  if (previous) headers.append('Set-Cookie', clearSessionCookie(previous));
  return new Response(JSON.stringify(body), { status: 201, headers });
}

/** `POST /api/radar/session`: crea la sesión y pone su cookie. */
export const handleCreateSession = (request: Request, hub: RadarHub): Promise<Response> => createSession(request, hub, null);

/**
 * `POST /api/radar/session/[id]/replace`: la reconexión de una pestaña (Requirements 1.9 y 10.15).
 * Descarta la sesión anterior, si la cookie trae su secreto, y crea una nueva. Si la anterior ya no
 * existe, simplemente crea la nueva.
 */
export const handleReplaceSession = (request: Request, oldSessionId: string, hub: RadarHub): Promise<Response> =>
  createSession(request, hub, oldSessionId);
/**
 * `PUT /api/radar/session/[id]`: el navegador vuelve a enviar lo que cambió: la Lista de vigilancia,
 * Mi lista, el umbral o el modo (Requirements 2.8, 6.7, 7.3 y 10.9). Se valida con las mismas reglas que al crear la
 * sesión (10.10). Si algo no es válido, la sesión sigue con lo anterior.
 */
export async function handleUpdateSession(request: Request, sessionId: string, hub: RadarHub): Promise<Response> {
  const session = hub.authorize(sessionId, readSessionSecrets(request.headers.get('cookie')));
  if (!session) return notFound();
  const raw = await readBodyLimited(request, RADAR_BODY_MAX_BYTES);
  if (raw === null) return json({ error: 'invalid_body' } satisfies InvalidBody, 413);
  const parsed = parseUpdateSessionBody(raw);
  if (!parsed.ok) return json({ error: parsed.error } satisfies InvalidBody, 400);
  const { watchlist, myDomains, threshold, mode } = parsed.body;
  // Sin Fuente CT no existe el modo en vivo (Requirement 2.6).
  if (mode === 'live' && !hub.liveAvailable) return json({ error: 'invalid_body' } satisfies InvalidBody, 400);
  // Primero se valida todo; si algo no es válido, la sesión no cambia nada.
  const normalized = watchlist ? validateWatchlist(watchlist) : null;
  if (normalized && !normalized.ok) return json({ error: 'invalid_watchlist' } satisfies InvalidBody, 400);
  // Si la lista nueva crearía una configuración por encima del máximo, la sesión sigue con la anterior
  // y no cambia nada más; el navegador ya guardó la lista y lo avisa (Requirement 10.13).
  if (normalized?.ok) {
    const full = hub.checkWatchlistChange(session.id, normalized.watchlist);
    if (full) return rejected(full);
    hub.updateWatchlist(session.id, normalized.watchlist);
  }
  if (myDomains) hub.updateMyDomains(session.id, myDomains);
  if (threshold !== undefined) hub.updateThreshold(session.id, threshold);
  if (mode !== undefined) hub.updateMode(session.id, mode);
  return new Response(null, { status: 204, headers: NO_STORE });
}

/**
 * `PUT /api/radar/session/[id]/search`: cambia o borra la búsqueda (Requirements 5.1, 5.10 y 10.10).
 * Acepta `{ q }` con un texto de 3 a 100 caracteres, o `{ q: null }` para borrarla.
 */
export async function handleSearch(request: Request, sessionId: string, hub: RadarHub): Promise<Response> {
  const session = hub.authorize(sessionId, readSessionSecrets(request.headers.get('cookie')));
  if (!session) return notFound();
  const raw = await readBodyLimited(request, SEARCH_BODY_MAX_BYTES);
  if (raw === null) return json({ error: 'invalid_body' } satisfies InvalidBody, 413);
  const parsed = parseSearchBody(raw);
  if (!parsed.ok) return json({ error: parsed.error } satisfies InvalidBody, 400);
  session.setSearch(parsed.q);
  return new Response(null, { status: 204, headers: NO_STORE });
}

/**
 * `GET /api/radar/session/[id]/event/[eventId]`: el detalle de un Evento (Requirements 9.1, 9.2,
 * 9.6 y 9.7). Un Hallazgo de esta sesión sale de su copia, con hasta 100 dominios, aunque el Evento
 * ya no esté entre los últimos 1.000. Un Evento normal sale de esos 1.000; si ya salió, responde 410.
 */
export function handleEventDetail(request: Request, sessionId: string, eventId: string, hub: RadarHub): Response {
  const session = hub.authorize(sessionId, readSessionSecrets(request.headers.get('cookie')));
  if (!session) return notFound();
  const stored = session.getFinding(eventId);
  if (stored) {
    const { finding, domains, domainsTotal, notBefore, notAfter, logName } = stored;
    const body: EventDetailResponse = { event: { ...finding.event, domains, domainsTotal, notBefore, notAfter, logName }, finding };
    return json(body, 200);
  }
  const event = hub.getEvent(eventId);
  if (!event) return new Response(null, { status: 410, headers: NO_STORE });
  const body: EventDetailResponse = {
    event: {
      ...summarize(event),
      domains: event.domains,
      domainsTotal: event.domains.length + event.domainsOmitted,
      notBefore: event.notBefore,
      notAfter: event.notAfter,
      logName: event.logName,
    },
    finding: null,
  };
  return json(body, 200);
}

/** `DELETE /api/radar/session/[id]`: cierra la sesión y borra la cookie. */
export function handleDeleteSession(request: Request, sessionId: string, hub: RadarHub): Response {
  const session = hub.authorize(sessionId, readSessionSecrets(request.headers.get('cookie')));
  if (!session) return notFound();
  hub.closeSession(session.id);
  return new Response(null, { status: 204, headers: { ...NO_STORE, 'Set-Cookie': clearSessionCookie(session.id) } });
}

/** `POST /api/radar/session/[id]/ping`: la pestaña sigue activa; renueva la cookie (Requirement 10.14). */
export function handlePing(request: Request, sessionId: string, hub: RadarHub): Response {
  const session = hub.authorize(sessionId, readSessionSecrets(request.headers.get('cookie')));
  if (!session) return notFound();
  return new Response(null, { status: 204, headers: { ...NO_STORE, 'Set-Cookie': sessionCookie(session.id, session.secret) } });
}

/** Un mensaje en formato SSE. `JSON.stringify` nunca deja saltos de línea sin escapar. */
export function encodeSse(message: RadarOutgoing): string {
  if (message.kind === 'heartbeat') return ': hb\n\n';
  return `event: ${message.event}\ndata: ${JSON.stringify(message.data)}\n\n`;
}

/**
 * Relleno inicial de 2 KB, como comentario SSE que el navegador ignora. Safari no muestra nada de un
 * stream hasta recibir 1.024 bytes (`guides/streaming.md`), y así los primeros mensajes llegan en el acto.
 */
export const SSE_PADDING = `:${' '.repeat(2048)}\n\n`;

/** `GET /api/radar/session/[id]/stream`: el stream SSE de una sesión. */
export function handleStream(request: Request, sessionId: string, hub: RadarHub): Response {
  const session = hub.authorize(sessionId, readSessionSecrets(request.headers.get('cookie')));
  if (!session) return notFound();
  if (session.attached) return new Response(null, { status: 409, headers: NO_STORE });

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>(
    {
    start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Ya estaba cerrado.
        }
      };
      controller.enqueue(encoder.encode(SSE_PADDING));
      hub.attach(
        session.id,
        (message) => {
          if (!closed) controller.enqueue(encoder.encode(encodeSse(message)));
        },
        close,
        // Presión de salida: el búfer del stream está lleno porque el navegador lee lento (Requirement 10.17).
        () => (controller.desiredSize ?? 1) <= 0,
      );
      // Si el navegador corta la conexión, la sesión se descarta en el acto (Requirement 10.9).
      request.signal.addEventListener('abort', () => hub.closeSession(session.id), { once: true });
    },
    cancel() {
      closed = true;
      hub.closeSession(session.id);
    },
    },
    // Hasta 64 mensajes sin leer es normal; más que eso es un lector lento (Requirement 10.17).
    new CountQueuingStrategy({ highWaterMark: 64 }),
  );

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform: que ninguna capa comprima ni acumule el stream.
      'Cache-Control': 'no-cache, no-transform',
      // Para Nginx y proxies parecidos (guides/streaming.md).
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    },
  });
}
