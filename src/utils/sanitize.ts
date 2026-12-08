import {
  FLOWER_SPECIES,
  type FlowerSpeciesId,
  LYRIC_FONT_MAP,
  type LyricFontId,
  MOOD_THEMES,
  type MoodThemeId,
} from '../types/theme';

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function isValidYouTubeId(raw: unknown): raw is string {
  return typeof raw === 'string' && YT_ID_RE.test(raw);
}

export function sanitizeText(raw: unknown, maxLen = 140, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(CONTROL_CHARS_RE, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

export function sanitizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  // Reject quotes, parentheses, or backslashes that could break CSS url(...)
  if (/["'()\\\n\r]/.test(trimmed)) return null;

  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'blob:') {
      return u.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export function sanitizeSupabaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:') {
      return u.origin;
    }
  } catch {
    // invalid URL
  }
  return '';
}

export function sanitizeThemeId(raw: unknown): MoodThemeId {
  if (raw === 'custom') return 'custom';
  if (typeof raw === 'string' && raw in MOOD_THEMES) {
    return raw as MoodThemeId;
  }
  return 'rose-dusk';
}

export function sanitizeHexColor(raw: unknown): string | undefined {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return undefined;
}

export function sanitizeFlowerId(raw: unknown): FlowerSpeciesId {
  if (typeof raw === 'string' && FLOWER_SPECIES.some((f) => f.id === raw)) {
    return raw as FlowerSpeciesId;
  }
  return 'rose-up';
}

export function sanitizeFontId(raw: unknown): LyricFontId {
  if (typeof raw === 'string' && raw in LYRIC_FONT_MAP) {
    return raw as LyricFontId;
  }
  return 'cormorant';
}
