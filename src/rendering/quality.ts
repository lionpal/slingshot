import type { QualityTier } from '@arcady/sdk';

export type Tier = 'low' | 'mid' | 'high';
export type Level = QualityTier;
export interface Quality {
  tier: Tier;
  level: Level;
  budget: number;
  pixelRatio: number;
  leastPixelRatio: number;
  antialias: boolean;
  shadows: number;
  bloom: boolean;
  shaftSteps: number;
  cloudSteps: number;
  density: number;
  reach: number;
  coarse: number;
  seaSpokes: number;
}

type Settings = Omit<Quality, 'tier' | 'level'>;
const TIERS: Record<Tier, Settings> = {
  low: {
    budget: 1000000,
    pixelRatio: 1.5,
    leastPixelRatio: 0.75,
    antialias: false,
    shadows: 0,
    bloom: false,
    shaftSteps: 12,
    cloudSteps: 0,
    density: 0.4,
    reach: 0.5,
    coarse: 2,
    seaSpokes: 128,
  },
  mid: {
    budget: 2000000,
    pixelRatio: 1.5,
    leastPixelRatio: 0.85,
    antialias: true,
    shadows: 0,
    bloom: true,
    shaftSteps: 20,
    cloudSteps: 40,
    density: 0.7,
    reach: 0.8,
    coarse: 2,
    seaSpokes: 160,
  },
  high: {
    budget: 2000000,
    pixelRatio: 2,
    leastPixelRatio: 1,
    antialias: true,
    shadows: 0,
    bloom: true,
    shaftSteps: 40,
    cloudSteps: 72,
    density: 1,
    reach: 1,
    coarse: 1,
    seaSpokes: 176,
  },
};
const LIGHTER: Record<Exclude<Level, 'full'>, Settings> = {
  lite: {
    budget: 300000,
    pixelRatio: 1.25,
    leastPixelRatio: 0.7,
    antialias: false,
    shadows: 0,
    bloom: false,
    shaftSteps: 8,
    cloudSteps: 0,
    density: 0.22,
    reach: 0.4,
    coarse: 2,
    seaSpokes: 96,
  },
  basic: {
    budget: 120000,
    pixelRatio: 1,
    leastPixelRatio: 0.6,
    antialias: false,
    shadows: 0,
    bloom: false,
    shaftSteps: 0,
    cloudSteps: 0,
    density: 0.1,
    reach: 0.3,
    coarse: 2,
    seaSpokes: 64,
  },
};
function guess(): Tier | Level {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const ipad = !!nav && /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1;
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const cores = nav ? nav.hardwareConcurrency || 4 : 8;
  return ipad || coarse ? 'lite' : cores <= 4 ? 'mid' : 'high';
}

function pick(override?: Level): Quality {
  const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const asked = override ?? query.get('q');
  const want = asked && (asked in TIERS || asked in LIGHTER) ? (asked as Tier | Level) : guess();
  return want in LIGHTER
    ? { tier: 'low', level: want as Level, ...LIGHTER[want as keyof typeof LIGHTER] }
    : { tier: want as Tier, level: 'full', ...TIERS[want as Tier] };
}

export const quality: Quality = pick();
export function applyQualityTier(tier: QualityTier): void {
  Object.assign(quality, pick(tier));
}
