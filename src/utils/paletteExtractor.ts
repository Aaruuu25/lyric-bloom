import type { MoodTheme } from '../types/theme';

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = lN - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [232, 164, 180];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rN = r / 255;
  const gN = g / 255;
  const bN = b / 255;
  const max = Math.max(rN, gN, bN);
  const min = Math.min(rN, gN, bN);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rN) h = (gN - bN) / d + (gN < bN ? 6 : 0);
  else if (max === gN) h = (bN - rN) / d + 2;
  else h = (rN - gN) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}

export function buildCustomMoodTheme(hex: string): MoodTheme {
  const [r, g, b] = hexToRgb(hex);
  const [h, rawS] = rgbToHsl(r, g, b);
  const s = Math.max(42, Math.min(88, rawS || 65));

  return {
    id: 'custom',
    label: 'Custom',
    swatch: hslToHex(h, s, 68),
    stemColor: 'rgba(112, 148, 122, 0.74)',
    leafColor: 'rgba(94, 132, 108, 0.58)',
    outerPetal: [hslToHex(h, Math.min(90, s + 8), 24), hslToHex(h, s, 52)],
    midPetal: [hslToHex(h, s, 38), hslToHex(h, s, 72)],
    innerPetal: [hslToHex(h, Math.max(35, s - 8), 60), hslToHex(h, Math.max(30, s - 15), 90)],
    coreGlow: `rgba(${r}, ${g}, ${b}, 0.65)`,
    stamenColor: hslToHex((h + 24) % 360, 82, 84),
    auraRgba: `rgba(${r}, ${g}, ${b}, 0.13)`,
  };
}

export async function extractColorFromImage(imageUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 3500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const c = document.createElement('canvas');
        c.width = 16;
        c.height = 16;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;

        let bestScore = -1;
        let bestRgb: [number, number, number] | null = null;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;

          const [, s, l] = rgbToHsl(r, g, b);
          if (l < 15 || l > 88) continue;
          const score = s * (1 - Math.abs(l - 55) / 60);
          if (score > bestScore) {
            bestScore = score;
            bestRgb = [r, g, b];
          }
        }

        if (!bestRgb) {
          resolve(null);
          return;
        }
        const [r, g, b] = bestRgb;
        resolve(
          `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
        );
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };

    img.src = imageUrl;
  });
}
