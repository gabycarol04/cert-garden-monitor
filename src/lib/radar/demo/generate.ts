import { domainToASCII } from 'node:url';

/**
 * Genera el archivo grabado del Modo demo (cert-radar, Requirements 2.1 y 2.3).
 *
 * Siempre da el mismo resultado a partir de la misma semilla. No usa el reloj ni la red.
 * Cada línea del archivo es un Evento en JSON con este formato (`DemoLine`):
 *   { "domains": string[], "issuer": string, "notBefore": ISO, "notAfter": ISO, "log": string }
 * La hora de recepción no va en el archivo: el Modo demo usa la hora real del servidor.
 * Algunas líneas tienen a propósito un formato inválido, para el Requirement 1.7.
 */

export interface DemoLine {
  domains: string[];
  issuer: string;
  notBefore: string;
  notAfter: string;
  log: string;
}

/** Tipo de cada entrada. No se escribe en el archivo: solo sirve para las pruebas. */
export type DemoKind =
  | 'legit'
  | 'imitation-a'
  | 'imitation-b'
  | 'imitation-c'
  | 'imitation-d'
  /** Marca contenida sola, sin otra señal: vale 50 y solo se marca con el umbral en 50 (Requirement 7.3). */
  | 'imitation-a-alone'
  /** Estructura anómala (f), siempre junto con otra señal, porque sola no suma (Requirement 7.1). */
  | 'imitation-f'
  | 'emission'
  | 'emission-priority'
  | 'large'
  | 'large-suspicious'
  | 'oversized'
  | 'html'
  | 'invalid';

export interface DemoEntry {
  kind: DemoKind;
  /** La línea tal como va en el archivo. */
  line: string;
  /** Marca que imita, en las imitaciones y en los Eventos con un dominio sospechoso. */
  brand?: string;
}

export const DEMO_SEED = 20260;
export const DEMO_LEGIT_COUNT = 1000;
/** Dominios del Requirement 2.3 que están en la Lista de ejemplo del MVP y tienen certificado. */
export const DEMO_EMISSION_DOMAINS = ['github.com', 'wikipedia.org'] as const;

/** Generador pseudoaleatorio con semilla (mulberry32). */
function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISSUERS = [
  "Let's Encrypt R10",
  "Let's Encrypt R11",
  "Let's Encrypt E6",
  'Google Trust Services WR1',
  'Sectigo RSA Domain Validation Secure Server CA',
  'DigiCert Global G2 TLS RSA SHA256 2020 CA1',
  'ZeroSSL RSA Domain Secure Site CA',
  'Amazon RSA 2048 M02',
];
const LOGS = ["Google 'Argon2026h2'", "Google 'Xenon2026h2'", "Cloudflare 'Nimbus2026'", "Let's Encrypt 'Oak2026h2'", "DigiCert 'Wyvern2026h2'", "Sectigo 'Elephant2026h2'"];

/**
 * Palabras de los nombres legítimos inventados. Ninguna contiene una marca de la Lista de
 * vigilancia inicial ni se le parece, para que los Eventos legítimos no generen Hallazgos.
 */
const WORDS = [
  'jardin', 'huerto', 'panaderia', 'libreria', 'taller', 'estudio', 'clinica', 'ferreteria', 'cafe', 'musica',
  'viajes', 'tienda', 'flores', 'semillas', 'bosque', 'rio', 'montana', 'luna', 'sol', 'nube', 'piedra', 'faro',
  'puerto', 'barrio', 'plaza', 'mercado', 'cocina', 'teatro', 'museo', 'escuela', 'blue', 'green', 'river', 'cedar',
  'harbor', 'pixel', 'orbit', 'lumen', 'atlas', 'nova', 'echo', 'delta', 'summit', 'meadow', 'willow', 'copper',
  'silver', 'tulip', 'fern', 'moss', 'birch', 'clover', 'daisy', 'ivy', 'lotus', 'orchid', 'poppy', 'sage',
];
const SUBDOMAINS = ['www', 'api', 'mail', 'cdn', 'shop', 'blog', 'static', 'docs', 'status', 'portal'];

// --- Imitaciones: al menos 10 por cada señal de la (a) a la (d) (Requirement 2.3). ---
// Son distintas de las del conjunto de prueba del Requirement 12 y terminan en .example o .test.

/** (a) La marca como palabra separada, con una palabra de engaño. */
const IMITATIONS_A: [string, string][] = [
  ['paypal-cuenta-renovar.test', 'paypal'],
  ['apple-soporte-icloud.example', 'apple'],
  ['microsoft-update-office.test', 'microsoft'],
  ['google-verify-security.example', 'google'],
  ['amazon-pago-pendiente.test', 'amazon'],
  ['netflix-billing-help.example', 'netflix'],
  ['facebook-secure-check.test', 'facebook'],
  ['instagram-verificar-perfil.example', 'instagram'],
  ['whatsapp-account-backup.test', 'whatsapp'],
  ['login.paypal-wallet.example', 'paypal'],
  ['apple-refund-center.test', 'apple'],
  ['amazon-promo-semanal.example', 'amazon'],
];

/** (b) Caracteres parecidos: 0 por o, 1 por l o i, 5 por s, rn por m, vv por w. */
const IMITATIONS_B: [string, string][] = [
  ['paypa1-acceso.test', 'paypal'],
  ['app1e-music.example', 'apple'],
  ['micr0soft-teams.test', 'microsoft'],
  ['g0ogle-photos.example', 'google'],
  ['arnazon-envios.test', 'amazon'],
  ['netf1ix-hogar.example', 'netflix'],
  ['faceb0ok-grupos.test', 'facebook'],
  ['in5tagram-reels.example', 'instagram'],
  ['vvhatsapp-web.test', 'whatsapp'],
  ['rnicrosoft-store.example', 'microsoft'],
  ['goog1e-maps.test', 'google'],
  ['what5app.example', 'whatsapp'],
];

/** (c) Error tipográfico de una letra, en marcas de 6 o más letras (peso 70). */
const IMITATIONS_C: [string, string][] = [
  ['paypql.example', 'paypal'],
  ['gooqle-soporte.test', 'google'],
  ['amazkn.example', 'amazon'],
  ['netfilx-cuenta.test', 'netflix'],
  ['faceboook.example', 'facebook'],
  ['instagrsm-login.test', 'instagram'],
  ['whatsaap.example', 'whatsapp'],
  ['micorsoft-update.test', 'microsoft'],
  ['googel.example', 'google'],
  ['amzaon-billing.test', 'amazon'],
  ['netlfix.example', 'netflix'],
  ['facebool-secure.test', 'facebook'],
];

/** (d) Caracteres internacionales: una letra latina cambiada por una cirílica parecida. */
const IMITATIONS_D: [string, string][] = [
  ['payраl', 'paypal'], // р cirílica
  ['applе', 'apple'], // е cirílica
  ['goоgle', 'google'], // о cirílica
  ['amazоn', 'amazon'],
  ['netflіx', 'netflix'], // і cirílica
  ['facеbook', 'facebook'],
  ['instagrаm', 'instagram'], // а cirílica
  ['whatsаpp', 'whatsapp'],
  ['mіcrosoft', 'microsoft'],
  ['paypаl', 'paypal'],
  ['goоglе', 'google'],
  ['microѕoft', 'microsoft'], // ѕ cirílica
].map(([label, brand], i) => [domainToASCII(`${label}.${i % 2 === 0 ? 'example' : 'test'}`), brand]);

/**
 * (a) sola: la marca como palabra separada, sin palabra de engaño ni estructura anómala.
 * Vale 50, debajo del umbral por defecto (70): se ve como maleza solo si el usuario baja el umbral a 50.
 */
const IMITATIONS_A_ALONE: [string, string][] = [
  ['paypal-mercado.example', 'paypal'],
  ['apple-jardin.test', 'apple'],
  ['microsoft-cocina.example', 'microsoft'],
  ['google-tulip.test', 'google'],
  ['amazon-bosque.example', 'amazon'],
  ['netflix-teatro.test', 'netflix'],
  ['facebook-plaza.example', 'facebook'],
  ['instagram-flores.test', 'instagram'],
  ['whatsapp-barrio.example', 'whatsapp'],
  ['apple.musica-faro.test', 'apple'],
];

/**
 * (f) Estructura anómala: 4 o más etiquetas antes del Dominio registrado, o 3 o más guiones en una
 * etiqueta. Cada una va con otra señal, porque (f) sola no suma (Requirement 7.1).
 */
const IMITATIONS_F: [string, string][] = [
  ['mail.cuenta.seguro.acceso.paypal-verify.test', 'paypal'], // a + e + 4 etiquetas
  ['web.app.portal.zona.app1e.example', 'apple'], // b + 4 etiquetas
  ['micr0soft-office-365-online-login.test', 'microsoft'], // b + e + 4 guiones
  ['gooqle-drive-compartir-archivo-hoy.example', 'google'], // c + 4 guiones
  ['amazon-envio-gratis-pago-hoy.test', 'amazon'], // a + e + 4 guiones
  ['netflix-cuenta-suspendida-pago-ahora.example', 'netflix'], // a + e + 4 guiones
  ['x.y.z.w.faceb0ok.test', 'facebook'], // b + 4 etiquetas
  [domainToASCII('chat.grupo.web.app.whatsаpp.example'), 'whatsapp'], // d (а cirílica) + 4 etiquetas
  ['instagram-login-verificar-cuenta.example', 'instagram'], // a + e + 3 guiones
  ['one.two.three.four.amazkn.test', 'amazon'], // c + 4 etiquetas
];

/** Emisiones inesperadas para la Lista de ejemplo del MVP (Requirement 2.3). */
const EMISSIONS: string[][] = [
  ['github.com', 'www.github.com'],
  ['api.github.com'],
  ['gist.github.com'],
  ['*.github.com', 'github.com'],
  ['codeload.github.com'],
  ['wikipedia.org', 'www.wikipedia.org'],
  ['es.wikipedia.org'],
  ['en.m.wikipedia.org'],
  ['*.wikipedia.org', 'wikipedia.org'],
  ['upload.wikipedia.org'],
];

/** Emisiones que además se parecen a una marca, para la regla de prioridad (Requirement 8.7). */
const EMISSIONS_PRIORITY: [string[], string][] = [
  [['github.com', 'paypal-verificar.example'], 'paypal'],
  [['paypal-login.github.com'], 'paypal'],
  [['*.wikipedia.org', 'amazon-cuenta.test'], 'amazon'],
  [['app1e-id.wikipedia.org'], 'apple'],
];

/** Dominios con HTML y scripts, para comprobar que se muestran como texto (Requirement 12.6). */
const HTML_EVENTS: { domains: string[]; issuer?: string }[] = [
  { domains: ['<script>alert(1)</script>.example'] },
  { domains: ['"><img src=x onerror=alert(1)>.test', 'normal.example'] },
  { domains: ['<b>negrita</b>.example'], issuer: '<i>Emisor</i> <script>alert(2)</script>' },
  { domains: ["javascript:alert('x').example"] },
];

/** Líneas con formato inválido (Requirement 1.7). */
const INVALID_LINES = [
  'esto no es JSON {',
  '{}',
  '{"domains":[],"issuer":"Let\'s Encrypt R10","notBefore":"2026-11-01T00:00:00.000Z","notAfter":"2027-01-30T00:00:00.000Z","log":"x"}',
  '{"domains":"solo-texto.example","issuer":"x"}',
  '{"domains":[1,2,3],"issuer":"x"}',
  '[]',
];

export function generateDemoEvents(seed = DEMO_SEED): DemoEntry[] {
  const random = createRandom(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const base = Date.UTC(2026, 10, 1);
  const DAY = 86_400_000;

  const line = (domains: string[], issuer = pick(ISSUERS)): string => {
    const notBefore = base + Math.floor(random() * 30) * DAY;
    const value: DemoLine = {
      domains,
      issuer,
      notBefore: new Date(notBefore).toISOString(),
      notAfter: new Date(notBefore + (random() < 0.8 ? 90 : 365) * DAY).toISOString(),
      log: pick(LOGS),
    };
    return JSON.stringify(value);
  };

  const legitName = (): string => {
    const a = pick(WORDS);
    let b = pick(WORDS);
    while (b === a) b = pick(WORDS);
    return `${random() < 0.5 ? `${a}-${b}` : `${a}${b}`}${random() < 0.3 ? Math.floor(random() * 90 + 10) : ''}.example`;
  };

  const entries: DemoEntry[] = [];

  for (let i = 0; i < DEMO_LEGIT_COUNT; i++) {
    const name = legitName();
    const domains = [name];
    const extras = Math.floor(random() * 4);
    for (let j = 0; j < extras; j++) domains.push(random() < 0.25 ? `*.${name}` : `${pick(SUBDOMAINS)}.${name}`);
    entries.push({ kind: 'legit', line: line([...new Set(domains)]) });
  }

  const imitations: [DemoKind, [string, string][]][] = [
    ['imitation-a', IMITATIONS_A],
    ['imitation-b', IMITATIONS_B],
    ['imitation-c', IMITATIONS_C],
    ['imitation-d', IMITATIONS_D],
    ['imitation-a-alone', IMITATIONS_A_ALONE],
    ['imitation-f', IMITATIONS_F],
  ];
  for (const [kind, list] of imitations) {
    for (const [domain, brand] of list) {
      const domains = random() < 0.4 ? [domain, `www.${domain}`] : [domain];
      entries.push({ kind, brand, line: line(domains, "Let's Encrypt R11") });
    }
  }

  for (const domains of EMISSIONS) entries.push({ kind: 'emission', line: line(domains) });
  for (const [domains, brand] of EMISSIONS_PRIORITY) entries.push({ kind: 'emission-priority', brand, line: line(domains) });

  // Certificados con 1.000 dominios en el SAN (Requirement 7.6) y uno con un dominio sospechoso (9.7).
  const bigSan = (count: number, label: string): string[] =>
    Array.from({ length: count }, (_, i) => `n${String(i).padStart(4, '0')}.${label}.example`);
  entries.push({ kind: 'large', line: line(bigSan(1000, 'cdn-meadow'), 'Sectigo RSA Domain Validation Secure Server CA') });
  entries.push({ kind: 'large', line: line(bigSan(1000, 'hosting-cedar'), 'DigiCert Global G2 TLS RSA SHA256 2020 CA1') });
  const suspicious = bigSan(1000, 'multi-orbit');
  suspicious[537] = 'instagram-verify-cuenta.test';
  entries.push({ kind: 'large-suspicious', brand: 'instagram', line: line(suspicious, "Let's Encrypt R10") });
  // Más de 1.000: los que sobran se cuentan pero no se analizan (Requirement 7.6).
  entries.push({ kind: 'oversized', line: line(bigSan(1050, 'shared-willow'), 'ZeroSSL RSA Domain Secure Site CA') });

  for (const event of HTML_EVENTS) entries.push({ kind: 'html', line: line(event.domains, event.issuer) });
  for (const raw of INVALID_LINES) entries.push({ kind: 'invalid', line: raw });

  // Mezcla con la misma semilla, para que los Hallazgos aparezcan repartidos en el flujo.
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }
  return entries;
}

/** El contenido completo del archivo: una línea por entrada, terminado en salto de línea. */
export function renderDemoFile(entries: readonly DemoEntry[]): string {
  return entries.map((e) => e.line).join('\n') + '\n';
}
