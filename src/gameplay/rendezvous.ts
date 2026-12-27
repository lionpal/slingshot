export const OFFER_SECONDS = 10,
  CLEAR = 670,
  LEAD = 8,
  CHASE = 20,
  REQUIRED = 10;
export const STYLE = { rings: 100, tug: 180, wing: 280, deckPerSecond: 4, outerPerSecond: 6 };
export const LINE = 1.05;
export const fighterAsk = (scale: number) => ({ min: LINE * scale, seconds: CHASE });
export function canOffer(seconds: number, metres: number, speed: number) {
  return seconds >= OFFER_SECONDS && metres < 400 && metres + speed * (8 + LEAD + CHASE + 3) < CLEAR;
}

export const tugAsk = (scale: number) => ({ min: 0.83 * scale, max: 0.97 * scale, seconds: CHASE });
