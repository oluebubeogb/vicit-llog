/** v36.1: stripe colours are #RRGGBB or #RRGGBBAA (alpha 00 = that line is hidden). */
export const STRIPE_DEFAULTS = { red: '#e3242b', navy: '#1f3a8a', sky: '#2b9fe0', leaf: '#3fa34d' } as const;

/** Split a stripe hex into its colour (#rrggbb) and opacity (0-100). Unknown input falls back to the default. */
export function splitStripe(hex: string | null | undefined, fallback: string): { rgb: string; pct: number } {
  const parse = (v: string) => /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(String(v || '').trim().toLowerCase());
  const m = parse(hex || '') || parse(fallback) || ['', '000000', undefined];
  return { rgb: '#' + m[1], pct: m[2] ? Math.round((parseInt(m[2], 16) / 255) * 100) : 100 };
}

/** Join a colour and opacity (0-100) into #rrggbb (opaque) or #rrggbbaa. */
export function joinStripe(rgb: string, pct: number): string {
  const base = /^#[0-9a-f]{6}/i.test(rgb) ? rgb.slice(0, 7).toLowerCase() : '#000000';
  const p = Math.max(0, Math.min(100, Math.round(Number(pct))));
  if (!Number.isFinite(p) || p >= 100) return base;
  return base + Math.round((p / 100) * 255).toString(16).padStart(2, '0');
}

/** True when the line has no visible colour (opacity 0). */
export function stripeHidden(hex: string | null | undefined): boolean {
  const m = /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(String(hex || '').trim());
  return !!m && parseInt(m[1], 16) === 0;
}
