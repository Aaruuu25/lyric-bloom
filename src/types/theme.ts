export type MoodThemeId = 'rose-dusk' | 'moonlit-blue' | 'golden-spring' | 'custom';

export type LyricFontId =
  | 'cormorant'
  | 'instrument'
  | 'playfair'
  | 'cinzel'
  | 'dancing'
  | 'caveat'
  | 'grotesk'
  | 'mono';

export interface LyricFontOption {
  id: LyricFontId;
  label: string;
  tag: string;
  cssFamily: string;
}

export const LYRIC_FONTS: LyricFontOption[] = [
  { id: 'cormorant', label: 'Cormorant', tag: 'Poetic', cssFamily: "'Cormorant Garamond', Georgia, serif" },
  { id: 'instrument', label: 'Instrument', tag: 'Cinema', cssFamily: "'Instrument Serif', Georgia, serif" },
  { id: 'playfair', label: 'Playfair', tag: 'Editorial', cssFamily: "'Playfair Display', Georgia, serif" },
  { id: 'cinzel', label: 'Cinzel', tag: 'Classical', cssFamily: "'Cinzel', Georgia, serif" },
  { id: 'dancing', label: 'Dancing', tag: 'Script', cssFamily: "'Dancing Script', cursive" },
  { id: 'caveat', label: 'Caveat', tag: 'Handwritten', cssFamily: "'Caveat', cursive" },
  { id: 'grotesk', label: 'Space Grotesk', tag: 'Modern', cssFamily: "'Space Grotesk', sans-serif" },
  { id: 'mono', label: 'Space Mono', tag: 'Lo-Fi', cssFamily: "'Space Mono', monospace" },
];

export const LYRIC_FONT_MAP: Record<LyricFontId, LyricFontOption> = Object.fromEntries(
  LYRIC_FONTS.map((f) => [f.id, f])
) as Record<LyricFontId, LyricFontOption>;

export type FlowerSpeciesId =
  | 'rose-up'
  | 'tulip'
  | 'lotus'
  | 'sunflower'
  | 'sakura'
  | 'lily'
  | 'daisy'
  | 'peony'
  | 'bellflower'
  | 'orchid'
  | 'dahlia'
  | 'hibiscus';

export interface FlowerSpeciesInfo {
  id: FlowerSpeciesId;
  label: string;
  tag: string;
}

export const FLOWER_SPECIES: FlowerSpeciesInfo[] = [
  { id: 'rose-up', label: 'Uptop Rose', tag: 'Cupped' },
  { id: 'tulip', label: 'Dutch Tulip', tag: 'Upright' },
  { id: 'lotus', label: 'Night Lotus', tag: 'Layered' },
  { id: 'sakura', label: 'Sakura', tag: 'Notched' },
  { id: 'sunflower', label: 'Sunflower', tag: 'Radiant' },
  { id: 'lily', label: 'Stargazer Lily', tag: 'Star' },
  { id: 'peony', label: 'Peony', tag: 'Lush' },
  { id: 'dahlia', label: 'Dahlia', tag: 'Quilled' },
  { id: 'orchid', label: 'Orchid', tag: 'Exotic' },
  { id: 'daisy', label: 'Moon Daisy', tag: 'Slender' },
  { id: 'bellflower', label: 'Bellflower', tag: 'Graceful' },
  { id: 'hibiscus', label: 'Hibiscus', tag: 'Tropical' },
];

export interface MoodTheme {
  id: MoodThemeId;
  label: string;
  swatch: string;
  stemColor: string;
  leafColor: string;
  outerPetal: [string, string];
  midPetal: [string, string];
  innerPetal: [string, string];
  coreGlow: string;
  stamenColor: string;
  auraRgba: string;
}

export const MOOD_THEMES: Record<Exclude<MoodThemeId, 'custom'>, MoodTheme> = {
  'rose-dusk': {
    id: 'rose-dusk',
    label: 'Rose Dusk',
    swatch: '#e8a4b4',
    stemColor: 'rgba(116, 148, 124, 0.72)',
    leafColor: 'rgba(98, 134, 110, 0.58)',
    outerPetal: ['#5b243b', '#b85c79'],
    midPetal: ['#8c3756', '#e49ab0'],
    innerPetal: ['#c96d88', '#fbe0e6'],
    coreGlow: 'rgba(249, 214, 184, 0.65)',
    stamenColor: '#f7d89c',
    auraRgba: 'rgba(234, 164, 184, 0.12)',
  },
  'moonlit-blue': {
    id: 'moonlit-blue',
    label: 'Moonlit Blue',
    swatch: '#93b8f5',
    stemColor: 'rgba(96, 134, 148, 0.72)',
    leafColor: 'rgba(80, 118, 136, 0.56)',
    outerPetal: ['#1d2e5c', '#4c72b8'],
    midPetal: ['#345494', '#8eb4f0'],
    innerPetal: ['#6b92d6', '#e4efff'],
    coreGlow: 'rgba(216, 234, 255, 0.7)',
    stamenColor: '#e8f3ff',
    auraRgba: 'rgba(130, 168, 240, 0.13)',
  },
  'golden-spring': {
    id: 'golden-spring',
    label: 'Golden Spring',
    swatch: '#f2cb79',
    stemColor: 'rgba(126, 158, 108, 0.76)',
    leafColor: 'rgba(108, 144, 94, 0.6)',
    outerPetal: ['#6e4618', '#c98d36'],
    midPetal: ['#a86d24', '#edc26b'],
    innerPetal: ['#dba246', '#fff2cc'],
    coreGlow: 'rgba(255, 232, 168, 0.75)',
    stamenColor: '#fff5d1',
    auraRgba: 'rgba(242, 203, 121, 0.12)',
  },
};

export const MOOD_THEME_LIST: MoodTheme[] = [
  MOOD_THEMES['rose-dusk'],
  MOOD_THEMES['moonlit-blue'],
  MOOD_THEMES['golden-spring'],
];

export type SlideId =
  | 'mirror'
  | 'vinyl'
  | 'rain'
  | 'embers'
  | 'flowers'
  | 'meteors'
  | 'aurora'
  | 'ocean'
  | 'lanterns';

export interface StageSlideInfo {
  id: SlideId;
  index: number;
  label: string;
}

export const FLOWERS_SLIDE_INDEX = 4;

// Symmetric layout: 4 slides on the left (0..3), Flowers in the exact center (4), 4 slides on the right (5..8)
export const STAGE_SLIDES: StageSlideInfo[] = [
  { id: 'mirror', index: 0, label: 'Mirror' },
  { id: 'vinyl', index: 1, label: 'Vinyl' },
  { id: 'rain', index: 2, label: 'Rainy Window' },
  { id: 'embers', index: 3, label: 'Embers' },
  { id: 'flowers', index: 4, label: 'Flowers' },
  { id: 'meteors', index: 5, label: 'Meteors' },
  { id: 'aurora', index: 6, label: 'Aurora' },
  { id: 'ocean', index: 7, label: 'Ocean' },
  { id: 'lanterns', index: 8, label: 'Lanterns' },
];

export type VisualIntensity = 'calm' | 'normal' | 'intense';

export const INTENSITY_SCALE: Record<VisualIntensity, number> = {
  calm: 0.55,
  normal: 1,
  intense: 1.55,
};
