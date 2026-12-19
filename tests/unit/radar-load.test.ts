import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RADAR_CAPACITY_LOG_S, RADAR_DEGRADE_HOLD_S, RADAR_DEGRADE_LEVELS, RADAR_FINDINGS_PER_SESSION, RADAR_INPUT_QUEUE, RADAR_RECOVER_S } from '@/lib/config/radar-limits';
import { handleCreateSession } from '@/lib/radar/api';
import { RadarHub } from '@/lib/radar/hub';
import { LoadMonitor } from '@/lib/radar/load';
import { formatRadarLog, type RadarLogEvent, type RadarLogFields } from '@/lib/radar/log';
import type { RadarOutgoing } from '@/lib/radar/session';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';
import type { Counters, RejectBody, StatusMessage } from '@/types/radar';

/**
 * Modo degradado y descartes por capacidad (cert-radar, tarea 22; Requirements 10.17, 10.18, 10.21 y
 * 10.22). Los relojes son simulados: la carga se carga con `hub.load.addBusy` y el costo de analizar un
 * Evento con un reloj de análisis falso.
 */
const START = Date.UTC(2026, 11, 13, 12, 0, 0);
const MY_SITE = 'mi-sitio.example';

class ManualSource implements CtSource {
  readonly kind = 'demo' as const;
  handlers: SourceHandlers | null = null;
  start(h: SourceHandlers) {
    this.handlers = h;
  }
  stop() {
    this.handlers = null;
  }
  /** Eventos que son Hallazgos (brotes en tu terreno): cada uno se tiene que analizar y enviar. */
  emit(count: number, domain = MY_SITE) {
    for (let i = 0; i < count; i++) {
      this.handlers?.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains: [domain], domainsOmitted: 0, issuer: 'R10', notBefore: null, notAfter: null, logName: null });
    }
  }
}

let hub: RadarHub;
let source: ManualSource;
let logs: string[];
/** Lo que el servidor deja para después con `schedule`: la prueba lo ejecuta cuando quiere. */
let deferred: (() => void)[];
/** Cuánto tarda, en milisegundos, analizar cada Evento (reloj de análisis falso). */
let costMs: number;
let clockMs: number;

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  source = new ManualSource();
  logs = [];
  deferred = [];
  costMs = 0;
  clockMs = 0;
  hub = new RadarHub({
    now: () => Date.now(),
    createSource: () => source,
    log: (event: RadarLogEvent, fields?: RadarLogFields) => {
      const line = formatRadarLog(event, fields);
      if (line) logs.push(line);
    },
    liveAvailable: false,
    busyClock: () => (clockMs += costMs),
    schedule: (run) => deferred.push(run),
  });
});
afterEach(() => {
  hub.shutdown();
  vi.useRealTimers();
});

/** Ejecuta lo que el servidor dejó para después, hasta que no quede nada. */
function runDeferred() {
  while (deferred.length > 0) deferred.shift()!();
}

function open(search: string | null = null) {
  const session = hub.openSession('demo', 's', { watchlist: [], threshold: 70, myDomains: [MY_SITE] });
  session.setSearch(search);
  const messages: RadarOutgoing[] = [];
  let backedUp = false;
  hub.attach(session.id, (m) => messages.push(m), undefined, () => backedUp);
  const of = (event: string) => messages.filter((m): m is Extract<RadarOutgoing, { kind: 'event' }> => m.kind === 'event' && m.event === event);
  return {
    session,
    setBackedUp: (value: boolean) => (backedUp = value),
    findings: () => of('finding').length,
    samples: () => of('sample').length,
    matches: () => of('match').length,
    statuses: () => of('status').map((m) => m.data as StatusMessage),
    lastCounters: () => (of('counters').at(-1)?.data as Counters | undefined),
  };
}

/** Un segundo de reloj con esa carga, en %: suma el tiempo de análisis y deja que corra el contador del servidor. */
function second(loadPct: number, alive: { lastSeenAt: number }[] = []) {
  hub.load.addBusy(loadPct * 10);
  vi.advanceTimersByTime(1000);
  for (const s of alive) s.lastSeenAt = Date.now();
}
const seconds = (n: number, loadPct: number, alive: { lastSeenAt: number }[] = []) => {
  for (let i = 0; i < n; i++) second(loadPct, alive);
};

describe('cert-radar Requirement 10.17: niveles de carga (LoadMonitor)', () => {
  it('Req 10.17: los niveles son 70 %, 85 % y 95 %, con 3 segundos para entrar y 10 para salir', () => {
    expect(RADAR_DEGRADE_LEVELS).toEqual([70, 85, 95]);
    expect(RADAR_DEGRADE_HOLD_S).toBe(3);
    expect(RADAR_RECOVER_S).toBe(10);
  });

  it('Req 10.17: con 70 % durante 2 segundos no pasa nada; al tercero entra el nivel 1', () => {
    const load = new LoadMonitor();
    load.observe(70);
    load.observe(70);
    expect(load.level).toBe(0);
    load.observe(70);
    expect(load.level).toBe(1);
    expect(load.overloaded).toBe(false);
  });

  it('Req 10.17: 69 % no cuenta, y un segundo por debajo reinicia la cuenta de los 3 segundos', () => {
    const load = new LoadMonitor();
    for (const pct of [70, 70, 69, 70, 70]) load.observe(pct);
    expect(load.level).toBe(0);
    load.observe(70);
    expect(load.level).toBe(1);
  });

  it('Req 10.17: con 85 % durante 3 segundos entra el nivel 2', () => {
    const load = new LoadMonitor();
    for (let i = 0; i < 3; i++) load.observe(85);
    expect(load.level).toBe(2);
    expect(load.overloaded).toBe(false);
  });

  it('Req 10.17: cada nivel sale después de 10 segundos seguidos por debajo, no antes', () => {
    const load = new LoadMonitor();
    for (let i = 0; i < 3; i++) load.observe(90);
    expect(load.level).toBe(2);
    for (let i = 0; i < 9; i++) load.observe(0);
    expect(load.level).toBe(2);
    load.observe(0);
    expect(load.level).toBe(0);
  });

  it('Req 10.17: con 80 % de carga, el nivel 2 sale a los 10 segundos y queda el nivel 1', () => {
    const load = new LoadMonitor();
    for (let i = 0; i < 3; i++) load.observe(90);
    for (let i = 0; i < 10; i++) load.observe(80);
    expect(load.level).toBe(1);
  });

  it('Req 10.17: un segundo con carga alta durante la recuperación reinicia los 10 segundos', () => {
    const load = new LoadMonitor();
    for (let i = 0; i < 3; i++) load.observe(75);
    for (let i = 0; i < 9; i++) load.observe(0);
    load.observe(75);
    for (let i = 0; i < 9; i++) load.observe(0);
    expect(load.level).toBe(1);
    load.observe(0);
    expect(load.level).toBe(0);
  });

  it('Req 10.18: con 95 % durante 3 segundos se rechazan conexiones nuevas, hasta 10 segundos por debajo', () => {
    const load = new LoadMonitor();
    for (let i = 0; i < 3; i++) load.observe(95);
    expect(load.overloaded).toBe(true);
    expect(load.level).toBe(2);
    for (let i = 0; i < 9; i++) load.observe(94);
    expect(load.overloaded).toBe(true);
    load.observe(94);
    expect(load.overloaded).toBe(false);
  });

  it('Req 10.17: la carga es el tiempo de análisis de cada segundo dividido por ese segundo, y no pasa de 100 %', () => {
    const load = new LoadMonitor();
    load.addBusy(700);
    load.tick();
    expect(load.lastPct).toBe(70);
    load.addBusy(5000);
    load.tick();
    expect(load.lastPct).toBe(100);
    load.tick();
    expect(load.lastPct).toBe(0);
  });
});

describe('cert-radar Requirement 10.17: el hub en cada nivel', () => {
  it('Req 10.17: en el nivel 1 se pausa la muestra de Eventos normales, y los Hallazgos siguen llegando', () => {
    const s = open();
    source.emit(5, 'otro.example');
    expect(s.samples()).toBe(5);
    seconds(RADAR_DEGRADE_HOLD_S, 70, [s.session]);
    source.emit(50, 'otro.example');
    expect(s.samples()).toBe(5);
    source.emit(7);
    expect(s.findings()).toBe(7);
  });

  it('Req 10.17: el nivel 1 se avisa a la sesión con degraded 1, y el 2 con degraded 2', () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 70, [s.session]);
    expect(s.statuses().at(-1)?.degraded).toBe(1);
    seconds(RADAR_DEGRADE_HOLD_S, 85, [s.session]);
    expect(s.statuses().at(-1)?.degraded).toBe(2);
  });

  it('Req 10.17: en el nivel 2 también se pausan las coincidencias, pero se siguen contando', () => {
    const s = open('otro');
    source.emit(3, 'otro-dominio.example');
    expect(s.matches()).toBe(3);
    seconds(RADAR_DEGRADE_HOLD_S, 85, [s.session]);
    source.emit(10, 'otro-dominio.example');
    expect(s.matches()).toBe(3);
    source.emit(4);
    expect(s.findings()).toBe(4);
    vi.advanceTimersByTime(1000);
    expect(s.lastCounters()!.matchesLastMinute).toBe(13);
  });

  it('Req 10.17: en el nivel 1 las coincidencias de la búsqueda siguen llegando', () => {
    const s = open('otro');
    seconds(RADAR_DEGRADE_HOLD_S, 70, [s.session]);
    source.emit(5, 'otro-dominio.example');
    expect(s.matches()).toBe(5);
  });

  it('Req 10.17: ningún Evento queda sin analizar en ningún nivel: 100 Hallazgos entran, 100 Hallazgos salen', () => {
    const s = open();
    for (const pct of [0, 70, 85]) {
      seconds(RADAR_DEGRADE_HOLD_S, pct, [s.session]);
      const before = s.findings();
      source.emit(100);
      expect(s.findings() - before).toBe(100);
    }
    expect(hub.countersFor(s.session.id)!.capacityDroppedSinceOpen).toBe(0);
  });

  it('Req 10.17: los contadores se siguen enviando cada segundo en el nivel 2', () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 90, [s.session]);
    source.emit(9);
    vi.advanceTimersByTime(1000);
    expect(s.lastCounters()!.totalSinceOpen).toBe(9);
  });

  it('Req 10.17: pasados 10 segundos por debajo del nivel, la muestra vuelve y la sesión recibe degraded 0', () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 70, [s.session]);
    seconds(RADAR_RECOVER_S - 1, 0, [s.session]);
    source.emit(5, 'otro.example');
    expect(s.samples()).toBe(0);
    seconds(1, 0, [s.session]);
    expect(s.statuses().at(-1)?.degraded).toBe(0);
    source.emit(5, 'otro.example');
    expect(s.samples()).toBe(5);
  });

  it('Req 10.17: una sesión que se conecta con el servidor en el nivel 1 lo sabe desde el principio', () => {
    const first = open();
    seconds(RADAR_DEGRADE_HOLD_S, 70, [first.session]);
    const late = open();
    expect(late.statuses().at(-1)?.degraded).toBe(1);
  });
});

describe('cert-radar Requirement 10.18: rechazo por saturación', () => {
  const post = () =>
    handleCreateSession(
      new Request('http://localhost:3000/api/radar/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ watchlist: [], myDomains: [], threshold: 70, savedMode: null, search: null }),
      }),
      hub,
    );

  it('Req 10.18: con 95 % durante 3 segundos, la conexión nueva recibe 429 "overloaded" y no se abre', async () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 95, [s.session]);
    const res = await post();
    expect(res.status).toBe(429);
    expect((await res.json()) as RejectBody).toEqual({ reason: 'overloaded' });
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(hub.stats().sessions).toBe(1);
  });

  it('Req 10.18: cada rechazo escribe una línea del log solo con cifras', async () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 97, [s.session]);
    await post();
    await post();
    const lines = logs.filter((l) => l.startsWith('radar_overloaded_reject'));
    expect(lines).toEqual(['radar_overloaded_reject load_pct=97 sessions=1', 'radar_overloaded_reject load_pct=97 sessions=1']);
  });

  it('Req 10.18: con 94 % no se rechaza', async () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S + 2, 94, [s.session]);
    expect((await post()).status).toBe(201);
  });

  it('Req 10.18: las sesiones que ya estaban abiertas siguen igual, y a los 10 segundos por debajo se vuelve a aceptar', async () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 95, [s.session]);
    expect((await post()).status).toBe(429);
    source.emit(3);
    expect(s.findings()).toBe(3);
    seconds(RADAR_RECOVER_S - 1, 0, [s.session]);
    expect((await post()).status).toBe(429);
    seconds(1, 0, [s.session]);
    expect((await post()).status).toBe(201);
  });

  it('Req 10.18: sin sesiones ya no se mide, así que la saturación no queda prendida', async () => {
    const s = open();
    seconds(RADAR_DEGRADE_HOLD_S, 95, [s.session]);
    expect(hub.load.overloaded).toBe(true);
    hub.closeSession(s.session.id);
    expect(hub.load.overloaded).toBe(false);
    expect((await post()).status).toBe(201);
  });
});

describe('cert-radar Requirement 10.17: lector lento', () => {
  it('Req 10.17: solo a la sesión con el stream lleno se le pausan la muestra y las coincidencias', () => {
    const slow = open('otro');
    const fast = open('otro');
    slow.setBackedUp(true);
    source.emit(4, 'otro-dominio.example');
    expect(slow.matches()).toBe(0);
    expect(fast.matches()).toBe(4);
  });

  it('Req 10.17: la muestra tampoco se manda al lector lento, y sí a los demás', () => {
    const slow = open();
    const fast = open();
    slow.setBackedUp(true);
    source.emit(3, 'otro.example');
    expect(slow.samples()).toBe(0);
    expect(fast.samples()).toBe(3);
  });

  it('Req 10.17: los Hallazgos del lector lento se encolan y salen en orden cuando alcanza', () => {
    const slow = open();
    slow.setBackedUp(true);
    source.emit(3);
    expect(slow.findings()).toBe(0);
    expect(slow.session.pendingFindingsCount).toBe(3);
    slow.setBackedUp(false);
    vi.advanceTimersByTime(1000);
    slow.session.lastSeenAt = Date.now();
    expect(slow.findings()).toBe(3);
    expect(slow.session.pendingFindingsCount).toBe(0);
  });

  it('Req 10.17: el Hallazgo nuevo no se adelanta a los que esperaban', () => {
    const slow = open();
    slow.setBackedUp(true);
    source.emit(2);
    slow.setBackedUp(false);
    source.emit(1);
    expect(slow.findings()).toBe(3);
  });

  it('Req 10.17: con 500 Hallazgos en cola, el 501 cierra la sesión y no a las demás', () => {
    const slow = open();
    const fast = open();
    slow.setBackedUp(true);
    source.emit(RADAR_FINDINGS_PER_SESSION);
    expect(hub.getSession(slow.session.id)).toBeDefined();
    expect(slow.session.pendingFindingsCount).toBe(RADAR_FINDINGS_PER_SESSION);
    source.emit(1);
    expect(hub.getSession(slow.session.id)).toBeUndefined();
    expect(hub.getSession(fast.session.id)).toBeDefined();
    expect(fast.findings()).toBe(RADAR_FINDINGS_PER_SESSION + 1);
  });
});

describe('cert-radar Requirements 10.21 y 10.22: cola de entrada y descartes por capacidad', () => {
  it('Req 10.21: la cola de entrada es de 1.000 Eventos y el log sale cada 60 segundos', () => {
    expect(RADAR_INPUT_QUEUE).toBe(1000);
    expect(RADAR_CAPACITY_LOG_S).toBe(60);
  });

  it('Req 10.21: con la cola llena, el Evento siguiente se descarta sin analizar y suma a "descartados por capacidad", no a "formato inválido"', () => {
    const s = open();
    costMs = 40;
    // El primero se analiza y gasta el turno: los que llegan en esa misma ráfaga esperan en la cola.
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE);
    expect(s.findings()).toBe(1);
    source.emit(5);
    const counters = hub.countersFor(s.session.id)!;
    expect(counters.capacityDroppedSinceOpen).toBe(5);
    expect(counters.discarded).toBe(0);
  });

  it('Req 10.21 y 10.17: todo lo que entró a la cola se analiza después, y lo descartado nunca llega', () => {
    const s = open();
    costMs = 40;
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE + 5);
    costMs = 0;
    runDeferred();
    expect(s.findings()).toBe(1 + RADAR_INPUT_QUEUE);
    expect(hub.countersFor(s.session.id)!.capacityDroppedSinceOpen).toBe(5);
  });

  it('Req 10.21: sin saturación no se descarta nada', () => {
    const s = open();
    source.emit(3000);
    expect(hub.countersFor(s.session.id)!.capacityDroppedSinceOpen).toBe(0);
    expect(s.findings()).toBe(3000);
  });

  it('Req 10.21: el log de descartes sale una vez por minuto, con los de ese minuto y el total, solo con cifras', () => {
    const s = open();
    costMs = 40;
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE + 5);
    seconds(RADAR_CAPACITY_LOG_S - 1, 0, [s.session]);
    expect(logs.filter((l) => l.startsWith('radar_capacity_dropped'))).toEqual([]);
    seconds(1, 0, [s.session]);
    expect(logs.filter((l) => l.startsWith('radar_capacity_dropped'))).toEqual(['radar_capacity_dropped last_min=5 total=5']);
  });

  it('Req 10.21: si en un minuto no se descartó nada, no se escribe nada; en el siguiente se cuenta ese minuto y el total', () => {
    const s = open();
    costMs = 40;
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE + 5);
    seconds(RADAR_CAPACITY_LOG_S, 0, [s.session]);
    seconds(RADAR_CAPACITY_LOG_S, 0, [s.session]);
    expect(logs.filter((l) => l.startsWith('radar_capacity_dropped'))).toHaveLength(1);
    // Se vacía la cola y se vuelve a llenar: 2 descartados más.
    costMs = 0;
    runDeferred();
    costMs = 40;
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE + 2);
    seconds(RADAR_CAPACITY_LOG_S, 0, [s.session]);
    expect(logs.filter((l) => l.startsWith('radar_capacity_dropped'))).toEqual(['radar_capacity_dropped last_min=5 total=5', 'radar_capacity_dropped last_min=2 total=7']);
  });

  it('Req 10.22: capacityDroppedSinceOpen cuenta desde que se abrió la sesión', () => {
    const early = open();
    costMs = 40;
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE + 4);
    costMs = 0;
    runDeferred();
    const late = open();
    expect(hub.countersFor(early.session.id)!.capacityDroppedSinceOpen).toBe(4);
    expect(hub.countersFor(late.session.id)!.capacityDroppedSinceOpen).toBe(0);
    costMs = 40;
    source.emit(1);
    source.emit(RADAR_INPUT_QUEUE + 3);
    expect(hub.countersFor(early.session.id)!.capacityDroppedSinceOpen).toBe(7);
    expect(hub.countersFor(late.session.id)!.capacityDroppedSinceOpen).toBe(3);
  });
});
