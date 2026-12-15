import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * cert-radar Requirement 13.3: los colores de las malezas imitadoras (ámbar) y de los brotes en tu
 * terreno (celeste) se distinguen también con daltonismo. Recalcula la tabla de la sección "Colores"
 * del diseño con los valores reales de `tailwindcss/theme.css`, la simulación de Machado (2009) y la
 * diferencia de color CIEDE2000. Los fondos del modo oscuro (`*-950/50`) se mezclan sobre `stone-900`.
 */

const theme = readFileSync(path.join(process.cwd(), 'node_modules', 'tailwindcss', 'theme.css'), 'utf8');

type Rgb = [number, number, number];

/** Lee `--color-<nombre>: oklch(L% C h)` del tema de Tailwind. */
function oklch(name: string): [number, number, number] {
  const m = new RegExp(`--color-${name}:\\s*oklch\\(([\\d.]+)%\\s+([\\d.]+)\\s+([\\d.]+)\\)`).exec(theme);
  if (!m) throw new Error(`Color ${name} no encontrado en tailwindcss/theme.css`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** OKLCH → sRGB (0 a 1), recortado a la gama como hace el navegador en pantallas sRGB. */
function srgb(name: string): Rgb {
  const [L, C, h] = oklch(name);
  const l = L / 100;
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin: Rgb = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return lin.map((v) => encode(clamp(v))) as Rgb;
}

/** `bg-x/50` sobre otro fondo, mezclado en sRGB como el navegador. */
const over = (top: string, bottom: string, alpha = 0.5): Rgb => {
  const t = srgb(top);
  const b = srgb(bottom);
  return t.map((v, i) => v * alpha + b[i] * (1 - alpha)) as Rgb;
};

/** Matrices de Machado, Oliveira y Fernandes (2009), severidad 1, sobre sRGB lineal. */
const VISION: Record<string, number[][]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopía: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopía: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopía: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

const simulate = (rgb: Rgb, m: number[][]): Rgb => {
  const lin = rgb.map(decode);
  return m.map((row) => encode(clamp(row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]))) as Rgb;
};

function lab(rgb: Rgb): [number, number, number] {
  const [r, g, b] = rgb.map(decode);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Diferencia de color CIEDE2000 (Sharma, Wu y Dalal, 2005). */
function deltaE2000(c1: Rgb, c2: Rgb): number {
  const [L1, a1, b1] = lab(c1);
  const [L2, a2, b2] = lab(c2);
  const rad = Math.PI / 180;
  const Cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1;
  const ap2 = (1 + G) * a2;
  const Cp1 = Math.hypot(ap1, b1);
  const Cp2 = Math.hypot(ap2, b2);
  const hue = (b: number, a: number) => {
    const v = Math.atan2(b, a) / rad;
    return v < 0 ? v + 360 : v;
  };
  const hp1 = hue(b1, ap1);
  const hp2 = hue(b2, ap2);
  let dh = hp2 - hp1;
  if (Cp1 * Cp2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dL = L2 - L1;
  const dC = Cp2 - Cp1;
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2;
  const Cpm = (Cp1 + Cp2) / 2;
  let hm = hp1 + hp2;
  if (Cp1 * Cp2 !== 0) hm = Math.abs(hp1 - hp2) > 180 ? (hp1 + hp2 + (hp1 + hp2 < 360 ? 360 : -360)) / 2 : (hp1 + hp2) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const SC = 1 + 0.045 * Cpm;
  const SH = 1 + 0.015 * Cpm * T;
  const RT = -2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** Las mismas clases que usan las filas de `EventRow`. */
const parts = (hue: 'amber' | 'sky', dark: boolean) => ({
  fondo: dark ? over(`${hue}-950`, 'stone-900') : srgb(`${hue}-50`),
  borde: srgb(`${hue}-${dark ? 400 : 600}`),
  etiqueta: srgb(`${hue}-${dark ? 200 : 800}`),
});

const MIN = { fondo: 8, borde: 30, etiqueta: 30 } as const;

describe('cert-radar Requirement 13.3: ámbar y celeste se distinguen con los tres tipos de daltonismo', () => {
  for (const dark of [false, true]) {
    const weed = parts('amber', dark);
    const sprout = parts('sky', dark);
    for (const part of ['fondo', 'borde', 'etiqueta'] as const) {
      it(`Req 13.3: ${part} en modo ${dark ? 'oscuro' : 'claro'}: CIEDE2000 de al menos ${MIN[part]} con visión normal, protanopía, deuteranopía y tritanopía`, () => {
        for (const [vision, matrix] of Object.entries(VISION)) {
          const delta = deltaE2000(simulate(weed[part], matrix), simulate(sprout[part], matrix));
          expect(delta, `${part}, ${dark ? 'oscuro' : 'claro'}, ${vision}: ${delta.toFixed(1)}`).toBeGreaterThanOrEqual(MIN[part]);
        }
      });
    }
  }

  it('la tabla del diseño se reproduce: el fondo claro con deuteranopía da 11,6', () => {
    const delta = deltaE2000(simulate(parts('amber', false).fondo, VISION.deuteranopía), simulate(parts('sky', false).fondo, VISION.deuteranopía));
    expect(delta).toBeCloseTo(11.6, 1);
  });
});
