import { BadRequestException, ForbiddenException } from '@nestjs/common';

/** Built-in palette used when neither the agency nor the platform has set a colour. */
export const DEFAULT_STRIPE = { stripeRed: '#e3242b', stripeNavy: '#1f3a8a', stripeSky: '#2b9fe0', stripeLeaf: '#3fa34d' } as const;
export const STRIPE_KEYS = ['stripeRed', 'stripeNavy', 'stripeSky', 'stripeLeaf'] as const;

/** v36.1: stripe colours may carry opacity as #RRGGBBAA (alpha 00 = line hidden). */
const STRIPE_HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const LABELS: Record<(typeof STRIPE_KEYS)[number], string> = {
  stripeRed: 'Stripe red',
  stripeNavy: 'Stripe navy',
  stripeSky: 'Stripe sky',
  stripeLeaf: 'Stripe leaf',
};

/** Agency Admin (role ADMIN) is the only role that may write an organisation stripe. */
export function canEditAgencyStripe(role?: string | null) {
  return role === 'ADMIN';
}

/** The platform-default stripe is edited only by the Super Admin. */
export function canEditPlatformStripe(role?: string | null) {
  return role === 'SUPER_ADMIN';
}

export function bodyTouchesStripe(body: Record<string, any> | null | undefined) {
  if (!body) return false;
  if (body.stripeEnabled !== undefined) return true;
  return STRIPE_KEYS.some((k) => body[k] !== undefined);
}

/**
 * Refuse organisation-stripe writes from anyone who is not that agency's admin.
 * The caller always targets the signed-in user's own organisation, so an agency
 * admin cannot reach another agency's row.
 */
export function assertAgencyStripeWrite(role: string | undefined, body: Record<string, any>) {
  if (!bodyTouchesStripe(body)) return;
  if (!canEditAgencyStripe(role)) {
    throw new ForbiddenException("Only an agency admin can change their own agency's top stripe");
  }
}

/**
 * Organisation value when it is set, otherwise the platform default, otherwise the built-in palette.
 * Pass org=null to resolve the platform default on its own (platform roles and public pages).
 * A colour is "set" when it is a non-empty string. stripeEnabled is "set" when it is not null.
 */
export function resolveStripe(org: any, settings: any) {
  const enabled = org?.stripeEnabled ?? settings?.stripeEnabled ?? false;
  const out: Record<string, any> = { stripeEnabled: !!enabled };
  for (const k of STRIPE_KEYS) out[k] = org?.[k] || settings?.[k] || DEFAULT_STRIPE[k];
  return out;
}

/** Concrete platform-default colours (palette filled in) for the agency editor preview. */
export function platformStripeView(settings: any) {
  const resolved = resolveStripe(null, settings);
  return {
    enabled: !!resolved.stripeEnabled,
    red: resolved.stripeRed as string,
    navy: resolved.stripeNavy as string,
    sky: resolved.stripeSky as string,
    leaf: resolved.stripeLeaf as string,
  };
}

export function normStripeHex(v: unknown, field: string): string {
  const s = String(v || '').trim();
  if (!STRIPE_HEX.test(s)) throw new BadRequestException(`${field} must be a hex colour like #2563eb or #2563eb80`);
  let h = s.slice(1).toLowerCase();
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  if (h.length === 8 && h.endsWith('ff')) h = h.slice(0, 6); // fully opaque = plain #RRGGBB
  return '#' + h;
}

/**
 * nullable=true (organisation): null/blank clears the value so it inherits the platform default.
 * nullable=false (platform): a reset writes the built-in palette instead of null, and enabled is a real boolean.
 */
export function stripeData(body: Record<string, any>, data: Record<string, any>, nullable: boolean) {
  if (body.stripeEnabled !== undefined) data.stripeEnabled = body.stripeEnabled === null && nullable ? null : body.stripeEnabled === true;
  for (const k of STRIPE_KEYS) {
    if (body[k] === undefined) continue;
    const raw = body[k];
    data[k] = raw === null || raw === '' ? (nullable ? null : DEFAULT_STRIPE[k]) : normStripeHex(raw, LABELS[k]);
  }
}
