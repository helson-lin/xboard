import { Platform } from 'react-native';

const paletteCache = new Map<string, string[]>();

function toHex(r: number, g: number, b: number): string {
  const c = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${c(r)}${c(g)}${c(b)}`;
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/** Deterministic curated fallback palette when pixel sampling is unavailable (e.g. CORS / native without canvas). */
function fallbackPalette(seed: string): string[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const baseHue = Math.abs(h) % 360;
  const hslToHex = (hue: number, sat: number, light: number) => {
    const s = sat / 100;
    const l = light / 100;
    const k = (n: number) => (n + hue / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) =>
      l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
  };
  return [
    hslToHex(baseHue, 24, 15),
    hslToHex(baseHue, 58, 42),
    hslToHex((baseHue + 18) % 360, 62, 58),
    hslToHex((baseHue + 34) % 360, 44, 76),
    hslToHex(baseHue, 14, 92),
  ];
}

/**
 * Extracts 5 distinct dominant HEX swatches from an artwork URL.
 * Uses real offscreen HTML5 Canvas quantized sampling on Web, with instant
 * memoized cache and graceful fallback on native / cross-origin images.
 */
export async function extractSwatches(
  uri?: string | null,
  seed = '',
): Promise<string[]> {
  const key = uri || seed;
  if (!key) return fallbackPalette('xboard');
  const cached = paletteCache.get(key);
  if (cached) return cached;

  if (Platform.OS === 'web' && uri && typeof document !== 'undefined') {
    try {
      const colors = await sampleWebImage(uri);
      if (colors.length >= 5) {
        paletteCache.set(key, colors);
        return colors;
      }
    } catch {
      /* fallback below */
    }
  }

  const fb = fallbackPalette(key);
  paletteCache.set(key, fb);
  return fb;
}

function sampleWebImage(uri: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => reject(new Error('timeout')), 2500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('no ctx'));
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const k = `${r >> 4}-${g >> 4}-${b >> 4}`;
          const prev = buckets.get(k);
          if (prev) {
            prev.r += r;
            prev.g += g;
            prev.b += b;
            prev.n += 1;
          } else {
            buckets.set(k, { r, g, b, n: 1 });
          }
        }

        const sorted = Array.from(buckets.values())
          .map((b) => ({
            rgb: [b.r / b.n, b.g / b.n, b.b / b.n] as [number, number, number],
            n: b.n,
          }))
          .sort((a, b) => b.n - a.n);

        const picked: [number, number, number][] = [];
        for (const cand of sorted) {
          if (picked.every((p) => colorDist(p, cand.rgb) > 42)) {
            picked.push(cand.rgb);
            if (picked.length === 5) break;
          }
        }
        // Relax threshold if monochromatic
        if (picked.length < 5) {
          for (const cand of sorted) {
            if (picked.every((p) => colorDist(p, cand.rgb) > 18)) {
              picked.push(cand.rgb);
              if (picked.length === 5) break;
            }
          }
        }
        // Sort dark -> light for editorial Leica swatch bar look
        picked.sort(
          (a, b) =>
            0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2] -
            (0.299 * b[0] + 0.587 * b[1] + 0.114 * b[2]),
        );
        resolve(picked.map((rgb) => toHex(rgb[0], rgb[1], rgb[2])));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = (e) => {
      clearTimeout(timer);
      reject(e);
    };
    img.src = uri;
  });
}
