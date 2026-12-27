import { CHASE, REQUIRED, STYLE, fighterAsk, tugAsk } from './rendezvous';

const svgCard = (bg1: string, bg2: string, accent: string, shape: string) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="160" height="96" fill="url(#g)"/>${shape}<rect x="0" y="92" width="160" height="4" fill="${accent}"/></svg>`,
  );
const beaconsArt = svgCard(
  '#06172e',
  '#0d3b66',
  '#52e8ff',
  '<circle cx="80" cy="48" r="24" fill="none" stroke="#52e8ff" stroke-width="5"/><circle cx="80" cy="48" r="12" fill="none" stroke="#a6f7ff" stroke-width="2.5"/>',
);
const tugArt = svgCard(
  '#14212e',
  '#1b4954',
  '#69efd8',
  '<polygon points="48,58 112,58 122,44 38,44" fill="#69efd8"/><rect x="58" y="34" width="44" height="10" rx="3" fill="#ffd35a"/><line x1="80" y1="58" x2="80" y2="86" stroke="#69efd8" stroke-width="6" stroke-dasharray="4 4"/>',
);
const fighterArt = svgCard(
  '#1c102e',
  '#441a52',
  '#ff6bd6',
  '<polygon points="80,18 118,68 80,54 42,68" fill="#ff6bd6"/><polygon points="80,26 98,58 80,50 62,58" fill="#ffe17d"/>',
);
export const yardCards = (scale: number) => [
  {
    key: 'rings',
    name: 'Beacon Rings',
    detail: `Glide through the rings at any pace for ${STYLE.rings} style.`,
    picture: '🔵',
    image: beaconsArt,
    effort: { other: 'Any effort' },
  },
  {
    key: 'tug',
    name: 'Cargo Tug Draft',
    detail: `Hold ${Math.round(tugAsk(scale).min * 100)}–${Math.round(tugAsk(scale).max * 100)}% for ${REQUIRED} of ${CHASE}s to earn ${STYLE.tug} style.`,
    picture: '🧲',
    image: tugArt,
    effort: tugAsk(scale),
  },
  {
    key: 'wing',
    name: 'Fighter Wingmate',
    detail: `Reach ${Math.round(fighterAsk(scale).min * 100)}% for ${REQUIRED} of ${CHASE}s to earn ${STYLE.wing} style.`,
    picture: '🚀',
    image: fighterArt,
    effort: fighterAsk(scale),
  },
];

export const YARD = 'yard',
  MOON = 'moon';
export const moonCards = [
  {
    key: 'deck',
    name: 'Main Deck Line',
    picture: '\u{1F6E3}\uFE0F',
    detail: 'Stay low with a clear view.',
    effort: { other: 'Flat line' },
  },
  {
    key: 'ring',
    name: 'Outer Debris Ring',
    picture: '\u2604\uFE0F',
    detail: `Bank past the rocks for ${STYLE.outerPerSecond} style per second in overdrive.`,
    effort: { other: `Overdrive earns +${STYLE.outerPerSecond}/s` },
  },
];
