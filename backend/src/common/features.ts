import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

/**
 * v36 platform-wide feature toggles (Super Admin → Branding & settings → Features).
 * One row (PlatformSettings 'platform'); no per-organisation overrides.
 * Defaults keep today's live behaviour: everything that ran before stays on.
 */
export type FeatureKey =
  | 'globalRoles'
  | 'calls'
  | 'guestSelfRegistration'
  | 'identityReview'
  | 'dispatch'
  | 'attendance'
  | 'contractors'
  | 'rfid'
  | 'manualExit';
export type Features = Record<FeatureKey, boolean>;

/** feature key -> PlatformSettings column, default when the column/row is missing */
export const FEATURE_COLUMNS: Record<FeatureKey, { column: string; dflt: boolean }> = {
  globalRoles: { column: 'featureGlobalRoles', dflt: true },
  calls: { column: 'featureCalls', dflt: true },
  guestSelfRegistration: { column: 'guestSelfRegistration', dflt: true },
  identityReview: { column: 'identityReview', dflt: true },
  dispatch: { column: 'featureDispatch', dflt: true },
  attendance: { column: 'featureAttendance', dflt: true },
  contractors: { column: 'featureContractors', dflt: true },
  rfid: { column: 'rfidEnabled', dflt: false },
  manualExit: { column: 'allowManualExit', dflt: true },
};

export const FEATURE_LABEL: Record<FeatureKey, string> = {
  globalRoles: 'Super Admin II and Super Gate Officer accounts',
  calls: 'In-app calls',
  guestSelfRegistration: 'Guest self-registration',
  identityReview: 'Guest identity review',
  dispatch: 'Dispatch',
  attendance: 'Attendance',
  contractors: 'Contractors',
  rfid: 'RFID badges',
  manualExit: 'Mark guest exited by hand',
};

export const FEATURE_KEYS = Object.keys(FEATURE_COLUMNS) as FeatureKey[];

export function defaultFeatures(): Features {
  const out = {} as Features;
  for (const k of FEATURE_KEYS) out[k] = FEATURE_COLUMNS[k].dflt;
  return out;
}

export function featuresFromSettings(s: any): Features {
  const out = {} as Features;
  for (const k of FEATURE_KEYS) {
    const { column, dflt } = FEATURE_COLUMNS[k];
    const v = s ? s[column] : undefined;
    out[k] = typeof v === 'boolean' ? v : dflt;
  }
  return out;
}

let cache: { at: number; value: Features } | null = null;

export function invalidateFeatureCache() {
  cache = null;
}

export async function loadFeatures(prisma: PrismaService): Promise<Features> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  const s: any = await prisma.platformSettings.findUnique({ where: { id: 'platform' } }).catch(() => null);
  const value = featuresFromSettings(s);
  cache = { at: Date.now(), value };
  return value;
}

/** Which feature a request path belongs to (null = always available). */
export function featureForPath(rawPath: string): FeatureKey | null {
  const p = String(rawPath || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
  if (/^\/dispatches(\/|$)/.test(p)) return 'dispatch';
  if (/^\/contractors(\/|$)/.test(p) || /^\/gate\/contractor-(entry|exit)$/.test(p)) return 'contractors';
  if (/^\/analytics\/attendance(\/|$)/.test(p) || /^\/users\/me\/staff-qr(\/|$)/.test(p) || /^\/users\/staff-badge(\/|$)/.test(p) || /^\/users\/[^/]+\/clear-staff-pin$/.test(p)) return 'attendance';
  if (/^\/rings(\/|$)/.test(p)) return 'calls';
  if (/^\/invites\/identity(\/|$)/.test(p) || /^\/invites\/visitors\/[^/]+\/identity$/.test(p) || /^\/gate\/identity-request$/.test(p)) return 'identityReview';
  // Guest-facing registration: invite lookup by token, photo upload/preview/confirm, QR image by token.
  if (/^\/invites\/public\/[^/]+$/.test(p) || /^\/visitors\/qr\/[^/]+\/[^/]+$/.test(p) || /^\/visitors\/[^/]+\/[^/]+\/photo(\/(preview|confirm))?$/.test(p)) return 'guestSelfRegistration';
  return null;
}

@Injectable()
export class FeaturesMiddleware implements NestMiddleware {
  constructor(private prisma: PrismaService) {}
  async use(req: any, _res: any, next: (err?: any) => void) {
    const key = featureForPath(req.originalUrl || req.url);
    if (!key) return next();
    try {
      const f = await loadFeatures(this.prisma);
      if (!f[key]) return next(new ForbiddenException(`${FEATURE_LABEL[key]} is switched off`));
    } catch {
      /* settings unreadable: fail open, keep today's behaviour */
    }
    next();
  }
}

/** Global roles (GLOBAL_ADMIN / GLOBAL_GATE) are usable only while the toggle is on. */
export function isGlobalRole(role?: string | null) {
  return role === 'GLOBAL_ADMIN' || role === 'GLOBAL_GATE';
}
