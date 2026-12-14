// Genera las capturas del README en docs/img/ (npm run screenshots).
//
// - Usa la app en modo producción en http://localhost:$PORT (3100 por defecto, para no chocar con
//   "npm run dev"). Si ya hay un servidor respondiendo ahí, lo reutiliza; si no, ejecuta
//   "next build" y "next start", y lo detiene al terminar.
// - Carga en Mi lista los dominios de examples/dominios-prueba.txt, con la misma lógica que
//   la importación de la app, y espera a que terminen las revisiones.
// - Necesita internet: las revisiones se hacen contra los sitios reales.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { planAdd } from '@/lib/domains/plan-add';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'img');
const DOMAINS_FILE = path.join(ROOT, 'examples', 'dominios-prueba.txt');
const PORT = Number(process.env.PORT ?? 3100);
const BASE_URL = `http://localhost:${PORT}`;
const MAX_BYTES = 400 * 1024;
const CHECK_TIMEOUT_MS = 180_000;

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

type Theme = 'light' | 'dark';

interface Shot {
  file: string;
  path: string;
  theme: Theme;
  viewport: { width: number; height: number };
  /** Captura toda la página en lugar de solo la ventana. */
  fullPage?: boolean;
  /** Captura solo este elemento (selector CSS), en lugar de la ventana. */
  element?: string;
  /** No espera las revisiones reales: el contenido no depende de ellas. */
  skipChecks?: boolean;
  /** Qué esperar antes de capturar. */
  ready: (page: Page) => Promise<void>;
}

const gardenReady = async (page: Page) => {
  await page.getByRole('list', { name: 'Jardín de certificados' }).waitFor();
};

const SHOTS: Shot[] = [
  { file: 'jardin.png', path: '/jardin', theme: 'light', viewport: DESKTOP, ready: gardenReady },
  { file: 'jardin-oscuro.png', path: '/jardin', theme: 'dark', viewport: DESKTOP, ready: gardenReady },
  {
    file: 'lista.png',
    path: '/lista',
    theme: 'light',
    viewport: DESKTOP,
    ready: async (page) => {
      await page.getByRole('table').waitFor();
    },
  },
  {
    file: 'mis-dominios.png',
    path: '/dominios',
    theme: 'light',
    viewport: DESKTOP,
    ready: async (page) => {
      await page.getByRole('list', { name: 'Mi lista' }).waitFor();
    },
  },
  {
    file: 'guia.png',
    path: '/guia',
    theme: 'light',
    viewport: DESKTOP,
    fullPage: true,
    ready: async (page) => {
      await page.getByRole('list', { name: 'Jardín de muestra' }).waitFor();
    },
  },
  {
    // Jardín de muestra de la Guía: plantas simuladas, una por estado (Requirement 14.3).
    file: 'jardin-muestra.png',
    path: '/guia',
    theme: 'light',
    viewport: DESKTOP,
    element: 'section[aria-labelledby="guia-muestra"]',
    skipChecks: true,
    ready: async (page) => {
      await page.getByRole('list', { name: 'Jardín de muestra' }).waitFor();
    },
  },
  { file: 'movil.png', path: '/jardin', theme: 'light', viewport: MOBILE, ready: gardenReady },
];

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');

function log(message: string) {
  console.log(`[screenshots] ${message}`);
}

async function isUp(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/jardin`, { signal: AbortSignal.timeout(3_000) });
    return res.ok;
  } catch {
    return false;
  }
}

function run(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [nextBin, ...args], { cwd: ROOT, stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`next ${args[0]} terminó con código ${code}`))));
  });
}

async function startServer(): Promise<ChildProcess | null> {
  if (await isUp()) {
    log(`Usando el servidor que ya responde en ${BASE_URL}.`);
    return null;
  }
  log('Compilando la app en modo producción (next build)…');
  await run(['build']);
  log(`Arrancando next start en el puerto ${PORT}…`);
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], {
    cwd: ROOT,
    stdio: 'ignore',
    detached: process.platform !== 'win32',
  });
  for (let i = 0; i < 60; i++) {
    if (await isUp()) return server;
    await new Promise((r) => setTimeout(r, 1_000));
  }
  stopServer(server);
  throw new Error(`La app no respondió en ${BASE_URL}.`);
}

function stopServer(server: ChildProcess | null) {
  if (!server?.pid) return;
  try {
    // En Linux y macOS se detiene todo el grupo de procesos de next start.
    if (process.platform === 'win32') server.kill();
    else process.kill(-server.pid, 'SIGTERM');
  } catch {
    server.kill();
  }
}

/** Mi lista con los dominios del archivo de ejemplo, normalizados igual que al importar en la app. */
async function exampleDomains(): Promise<string[]> {
  const plan = planAdd(await readFile(DOMAINS_FILE, 'utf8'), []);
  if (plan.toAdd.length === 0) throw new Error(`${DOMAINS_FILE} no tiene dominios válidos.`);
  if (plan.invalid.length || plan.overLimit.length) {
    log(`Aviso: se omitieron ${plan.invalid.length} inválidos y ${plan.overLimit.length} por el límite.`);
  }
  return plan.toAdd;
}

async function newPage(browser: Browser, shot: Shot, domains: string[]): Promise<Page> {
  const context = await browser.newContext({
    viewport: shot.viewport,
    deviceScaleFactor: 1,
    locale: 'es-ES',
    colorScheme: shot.theme,
    reducedMotion: 'reduce',
  });
  await context.addInitScript(
    ({ list, theme }) => {
      localStorage.setItem('cgm.domains', JSON.stringify(list));
      localStorage.setItem('cgm.locale', JSON.stringify('es'));
      localStorage.setItem('cgm.theme', JSON.stringify(theme));
      localStorage.setItem('cgm.sidebarCollapsed', JSON.stringify(false));
    },
    { list: domains, theme: shot.theme },
  );
  return context.newPage();
}

/** Espera a que termine la revisión: sin tarjetas "Revisando…" y con fecha de última revisión. */
async function waitForChecks(page: Page) {
  await page.waitForFunction(
    () => {
      const last = document.querySelector('[data-testid="last-check"]')?.textContent ?? '';
      const busy = document.querySelector('[aria-busy="true"]');
      return !busy && /\d/.test(last);
    },
    undefined,
    { timeout: CHECK_TIMEOUT_MS, polling: 500 },
  );
}

async function capture(browser: Browser, shot: Shot, domains: string[]) {
  const page = await newPage(browser, shot, domains);
  await page.goto(`${BASE_URL}${shot.path}`, { waitUntil: 'networkidle' });
  await shot.ready(page);
  if (!shot.skipChecks) await waitForChecks(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (shot.fullPage) {
    // Se agranda la ventana a la altura de la página (en lugar de fullPage) para que el menú,
    // que mide lo mismo que la ventana, llegue hasta abajo.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: shot.viewport.width, height });
  }
  const file = path.join(OUT_DIR, shot.file);
  let { width, height } = page.viewportSize() ?? shot.viewport;
  if (shot.element) {
    const target = page.locator(shot.element);
    await target.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
    const box = await target.boundingBox();
    if (box) ({ width, height } = { width: Math.round(box.width), height: Math.round(box.height) });
  } else {
    await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
  }
  await page.context().close();

  const { size } = await stat(file);
  const kb = Math.round(size / 1024);
  if (size > MAX_BYTES) throw new Error(`${shot.file} pesa ${kb} KB (máximo ${MAX_BYTES / 1024} KB).`);
  log(`docs/img/${shot.file} — ${width}×${height}, ${shot.theme}, ${kb} KB`);
}

/** Sin argumentos genera todas; "npm run screenshots -- guia movil" genera solo esas. */
function selectedShots(args: string[]): Shot[] {
  if (args.length === 0) return SHOTS;
  const names = new Set(args.map((a) => a.replace(/\.png$/, '')));
  const unknown = [...names].filter((n) => !SHOTS.some((s) => s.file === `${n}.png`));
  if (unknown.length) {
    throw new Error(`Captura desconocida: ${unknown.join(', ')}. Opciones: ${SHOTS.map((s) => s.file).join(', ')}`);
  }
  return SHOTS.filter((s) => names.has(s.file.replace(/\.png$/, '')));
}

async function main() {
  const shots = selectedShots(process.argv.slice(2));
  const domains = await exampleDomains();
  await mkdir(OUT_DIR, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    log(`Revisando ${domains.length} dominios de examples/dominios-prueba.txt…`);
    for (const shot of shots) await capture(browser, shot, domains);
    log('Listo.');
  } finally {
    await browser.close();
    stopServer(server);
  }
}

main().catch((err: unknown) => {
  console.error(`[screenshots] ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
