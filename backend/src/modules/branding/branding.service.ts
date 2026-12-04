import { isSingleAgency, singleAgencyCode } from '../../common/utils/single-agency';
import { FEATURE_KEYS, FEATURE_COLUMNS, featuresFromSettings, invalidateFeatureCache } from '../../common/features';
import { Prisma } from '@prisma/client';
import { ALL_ENTRY_MODES, normaliseModes } from '../../common/utils/entry-modes';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';

const BRANDING_SELECT = {
  id: true,
  name: true,
  code: true,
  logoUrl: true,
  primaryColor: true,
  secondaryColor: true,
  primaryTextColor: true,
  emailIconBg: true,
  customDomain: true,
  stripeEnabled: true,
  stripeRed: true,
  stripeNavy: true,
  stripeSky: true,
  stripeLeaf: true,
  requireApproval: true,
  requireDispatchHostApproval: true,
  defaultWorkflow: true,
  photoRetentionDays: true,
  updatedAt: true,
} as const;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** v36.1: stripe colours may carry opacity as #RRGGBBAA (alpha 00 = line hidden). */
const STRIPE_HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SIZE = /^\d+(\.\d+)?(px|%|vh|vw|em|rem)$/i;
export const APP_VERSION = '1.0.1-v36';

export const DEFAULT_STRIPE = { stripeRed: '#e3242b', stripeNavy: '#1f3a8a', stripeSky: '#2b9fe0', stripeLeaf: '#3fa34d' } as const;
const STRIPE_KEYS = ['stripeRed', 'stripeNavy', 'stripeSky', 'stripeLeaf'] as const;

/** v36: organisation value, else the platform default, else the default palette. Stripe is off unless enabled. */
function resolveStripe(org: any, settings: any) {
  const enabled = org?.stripeEnabled ?? settings?.stripeEnabled ?? false;
  const out: Record<string, any> = { stripeEnabled: !!enabled };
  for (const k of STRIPE_KEYS) out[k] = org?.[k] || settings?.[k] || DEFAULT_STRIPE[k];
  return out;
}

function normStripeHex(v: unknown, field: string): string {
  const s = String(v || '').trim();
  if (!STRIPE_HEX.test(s)) throw new BadRequestException(`${field} must be a hex colour like #2563eb or #2563eb80`);
  let h = s.slice(1).toLowerCase();
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  if (h.length === 8 && h.endsWith('ff')) h = h.slice(0, 6); // fully opaque = plain #RRGGBB
  return '#' + h;
}

/**
 * nullable=true (organisation): null/blank clears the value so it inherits the platform default.
 * nullable=false (platform): the live DB may still carry the v35.2 NOT NULL colour columns, so a reset
 * writes the default palette instead of null.
 */
function stripeData(body: Record<string, any>, data: Record<string, any>, nullable: boolean) {
  if (body.stripeEnabled !== undefined) data.stripeEnabled = body.stripeEnabled === null && nullable ? null : body.stripeEnabled === true;
  const labels: Record<string, string> = { stripeRed: 'Stripe red', stripeNavy: 'Stripe navy', stripeSky: 'Stripe sky', stripeLeaf: 'Stripe leaf' };
  for (const k of STRIPE_KEYS) {
    if (body[k] === undefined) continue;
    const raw = body[k];
    data[k] = raw === null || raw === '' ? (nullable ? null : DEFAULT_STRIPE[k]) : normStripeHex(raw, labels[k]);
  }
}

function normHex(v: unknown, field: string): string {
  const s = String(v || '').trim();
  if (!HEX.test(s)) throw new BadRequestException(`${field} must be a hex colour like #2563eb`);
  if (s.length === 4) {
    return ('#' + s.slice(1).split('').map((c) => c + c).join('')).toLowerCase();
  }
  return s.toLowerCase();
}

function normSize(v: unknown, field: string, fallback?: string): string {
  const s = String(v ?? '').trim();
  if (!s) {
    if (fallback !== undefined) return fallback;
    throw new BadRequestException(`${field} is required`);
  }
  if (!SIZE.test(s)) throw new BadRequestException(`${field} must be a size like 180px, 40%, 70vw or 50vh`);
  return s;
}

/** v25: placeholder token for a custom field key/label, e.g. "Rank" → "rank", "Service No." → "serviceno". */
export function placeholderSlug(v: any) {
  return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** v25 profile header templates — defaults reproduce the pre-v25 layout exactly. */
export const PROFILE_TOKENS_VERSION = 2;

/** Pre-v29 templates used [department] for the system portfolio field; it is now [portfolio]. */
export function migrateLegacyTokens(t: string) {
  return String(t).replace(/\[([^\[\]]*)\]/g, (m, name) => (placeholderSlug(name) === 'department' ? '[portfolio]' : m));
}

export const DEFAULT_PROFILE_TEMPLATES = {
  dashboard: { title: '[fullname]', subtitle: '[agency] · [role]', chips: [] as string[] },
  hostCard: { title: '[fullname]', subtitle: '[agency]' },
  myProfile: { title: '[fullname]', subtitle: '[email]', badges: ['[role]'], meta: '[agency]' },
};

export function normaliseProfileTemplates(raw: any, strict = false) {
  const D = DEFAULT_PROFILE_TEMPLATES;
  const r = raw && typeof raw === 'object' ? raw : {};
  // Stored before v29 (no token version): rename the system [department] to [portfolio] on read.
  // Saves (strict) come from the v29 builder, where [department] means a custom field.
  const legacy = !strict && Object.keys(r).length > 0 && r.tokens !== PROFILE_TOKENS_VERSION;
  const up = (t: string) => (legacy ? migrateLegacyTokens(t) : t);
  const line = (v: any, fallback: string, label: string) => {
    if (v === undefined || v === null) return fallback;
    const t = up(String(v).replace(/\s+/g, ' ').trim());
    if (strict && t.length > 160) throw new BadRequestException(`${label} must be 160 characters or fewer`);
    return t.slice(0, 160);
  };
  const list = (v: any, fallback: string[], label: string) => {
    if (!Array.isArray(v)) return fallback;
    const items = v.map((x) => up(String(x || '').replace(/\s+/g, ' ').trim())).filter(Boolean);
    if (strict && items.length > 6) throw new BadRequestException(`${label}: up to 6 items`);
    return items.slice(0, 6).map((x) => x.slice(0, 80));
  };
  return {
    tokens: PROFILE_TOKENS_VERSION,
    dashboard: {
      title: line(r.dashboard?.title, D.dashboard.title, 'Dashboard title'),
      subtitle: line(r.dashboard?.subtitle, D.dashboard.subtitle, 'Dashboard subtitle'),
      chips: list(r.dashboard?.chips, D.dashboard.chips, 'Dashboard chips'),
    },
    hostCard: {
      title: line(r.hostCard?.title, D.hostCard.title, 'Host card title'),
      subtitle: line(r.hostCard?.subtitle, D.hostCard.subtitle, 'Host card subtitle'),
    },
    myProfile: {
      title: line(r.myProfile?.title, D.myProfile.title, 'Profile title'),
      subtitle: line(r.myProfile?.subtitle, D.myProfile.subtitle, 'Profile subtitle'),
      badges: list(r.myProfile?.badges, D.myProfile.badges, 'Profile badges'),
      meta: line(r.myProfile?.meta, D.myProfile.meta, 'Profile meta line'),
    },
  };
}

@Injectable()
export class BrandingService {
  constructor(private prisma: PrismaService) {}

  private logoDir() {
    const dir = path.join(process.env.PHOTO_STORAGE_PATH || '/data/photos', 'logos');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  /**
   * The platform owner (Defence Headquarters) organisation, resolved deterministically:
   * 1. the organisation whose code matches ORGANIZATION_CODE (the one the deploy seed creates),
   * 2. otherwise the organisation of the oldest active Super Admin.
   * Never "any" Super Admin — an unordered pick could land on an agency (e.g. Air Force).
   */
  async platformOwnerOrgId(): Promise<string | null> {
    const code = singleAgencyCode() || (process.env.ORGANIZATION_CODE || '').trim();
    if (code) {
      const byCode = await this.prisma.organisation.findUnique({ where: { code }, select: { id: true } });
      if (byCode) return byCode.id;
    }
    const platformAdmin = await this.prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      select: { organisationId: true },
    });
    return platformAdmin?.organisationId || null;
  }

  async ensurePlatform() {
    return this.prisma.platformSettings.upsert({
      where: { id: 'platform' },
      create: { id: 'platform' },
      update: {},
    });
  }

  async getPlatform() {
    const settings = await this.ensurePlatform();
    const agencies = await this.loginAgencies(true);
    return { ...settings, loginTitle: (settings as any).loginTitle || 'Defence Headquarters', agencies };
  }

  /**
   * Super Admin, Super Admin II and Super Gate Officers all wear the platform
   * (Defence Headquarters) branding — not the agency they may be attached to.
   */
  async getForUser(user: { orgId?: string; role?: string }) {
    const platformRoles = ['SUPER_ADMIN', 'GLOBAL_ADMIN', 'GLOBAL_GATE'];
    let orgId = user?.orgId;
    if (platformRoles.includes(String(user?.role || ''))) {
      orgId = (await this.platformOwnerOrgId()) || orgId;
    }
    if (!orgId) throw new NotFoundException('Organisation not found');
    return this.get(orgId);
  }

  async get(orgId: string) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
      select: BRANDING_SELECT,
    });
    if (!org) throw new NotFoundException('Organisation not found');
    const platformOwnerId = await this.platformOwnerOrgId();
    const platform = platformOwnerId && platformOwnerId !== orgId
      ? await this.prisma.organisation.findUnique({ where: { id: platformOwnerId }, select: BRANDING_SELECT })
      : null;
    const settings = await this.ensurePlatform();
    return {
      ...org,
      name: org.name || platform?.name || process.env.ORGANIZATION || 'Vicit',
      logoUrl: org.logoUrl || platform?.logoUrl || null,
      primaryColor: org.primaryColor && org.primaryColor.toLowerCase() !== '#2563eb' ? org.primaryColor : platform?.primaryColor || org.primaryColor || '#2563eb',
      secondaryColor: org.secondaryColor && org.secondaryColor.toLowerCase() !== '#1e40af' ? org.secondaryColor : platform?.secondaryColor || org.secondaryColor || '#1e40af',
      primaryTextColor: org.primaryTextColor
        || (!(org.primaryColor && org.primaryColor.toLowerCase() !== '#2563eb') ? platform?.primaryTextColor || null : null),
      emailIconBg: org.emailIconBg && org.emailIconBg.toLowerCase() !== '#ffffff' ? org.emailIconBg : platform?.emailIconBg || org.emailIconBg || '#ffffff',
      footerCredit: settings.footerCredit,
      footerCreditEnabled: settings.footerCreditEnabled,
      footerCreditMobileMode: (settings as any).footerCreditMobileMode === 'STATIC' ? 'STATIC' : 'FLOATING',
      assetVersion: settings.assetVersion || APP_VERSION,
      contractorMinDurationDays: settings.contractorMinDurationDays,
      allowedEntryModes: normaliseModes((settings as any).allowedEntryModes),
      // v25
      superAdminCanInvite: (settings as any).superAdminCanInvite !== false,
      // v36: platform-wide feature toggles + resolved stripe (own colours, else platform default)
      features: featuresFromSettings(settings),
      ...resolveStripe(org, settings),
      stripePlatformEnabled: !!(settings as any).stripeEnabled,
      stripeOwn: { enabled: (org as any).stripeEnabled ?? null, red: (org as any).stripeRed || null, navy: (org as any).stripeNavy || null, sky: (org as any).stripeSky || null, leaf: (org as any).stripeLeaf || null },
      singleAgency: await this.singleAgencyInfo(),
      profileTemplates: normaliseProfileTemplates((settings as any).profileTemplates),
    };
  }

  /** v25: placeholders + sample people for the Super Admin profile header builder. */
  async profileBuilderData() {
    const fields = await this.prisma.agencyCustomField.findMany({
      where: { isActive: true },
      select: { key: true, label: true, organisation: { select: { name: true } } },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
    const custom = new Map<string, { token: string; label: string; agencies: string[] }>();
    for (const f of fields) {
      const token = placeholderSlug(f.key) || placeholderSlug(f.label);
      if (!token) continue;
      const row = custom.get(token) || { token, label: f.label, agencies: [] as string[] };
      if (f.organisation?.name && !row.agencies.includes(f.organisation.name)) row.agencies.push(f.organisation.name);
      custom.set(token, row);
    }
    const samples = await this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, fullName: true, role: true, organisation: { select: { name: true } } },
      orderBy: [{ organisation: { name: 'asc' } }, { fullName: 'asc' }],
      take: 300,
    });
    return {
      custom: [...custom.values()],
      samples: samples.map((u) => ({ id: u.id, fullName: u.fullName, role: u.role, agency: u.organisation?.name || null })),
    };
  }

  /** v25: one person's values for the builder preview (any agency — Super Admin only). */
  async profileBuilderSample(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true, email: true, phone: true, role: true, portfolio: true, customFields: true, organisationId: true, organisation: { select: { name: true, code: true } } },
    });
    if (!u) throw new NotFoundException('User not found');
    const values: any = u.customFields && typeof u.customFields === 'object' ? u.customFields : {};
    const defs = u.organisationId ? await this.prisma.agencyCustomField.findMany({ where: { organisationId: u.organisationId }, orderBy: { sortOrder: 'asc' } }) : [];
    const customFieldsList = defs
      .filter((d) => values[d.key] !== undefined && values[d.key] !== '' && values[d.key] !== null)
      .map((d) => ({ key: d.key, label: d.label, type: d.type, value: values[d.key] }));
    const { customFields, ...rest } = u as any;
    return { ...rest, customFieldsList };
  }

  /**
   * Unauthenticated branding for the login screen, PWA manifest, splash and visitor pages.
   * Login cosmetics come only from platform sign-in settings — never the last-visited agency.
   */
  async getPublic() {
    const settings = await this.ensurePlatform();
    const platformOwnerId = await this.platformOwnerOrgId();
    const org = platformOwnerId
      ? await this.prisma.organisation.findUnique({ where: { id: platformOwnerId }, select: BRANDING_SELECT })
      : null;
    const appName = process.env.NEXT_PUBLIC_APP_NAME || 'Vicit Llog';
    const title = (settings as any).loginTitle || 'Defence Headquarters';
    const agencies = await this.loginAgencies(false);
    return {
      name: title,
      appName,
      logoUrl: org?.logoUrl || null,
      primaryColor: settings.loginPrimaryColor || org?.primaryColor || '#2563eb',
      secondaryColor: settings.loginSecondaryColor || org?.secondaryColor || '#1e40af',
      primaryTextColor: org?.primaryTextColor || null,
      emailIconBg: org?.emailIconBg || '#ffffff',
      updatedAt: settings.updatedAt || org?.updatedAt || null,
      footerCredit: settings.footerCredit,
      footerCreditEnabled: settings.footerCreditEnabled,
      footerCreditMobileMode: (settings as any).footerCreditMobileMode === 'STATIC' ? 'STATIC' : 'FLOATING',
      assetVersion: settings.assetVersion || APP_VERSION,
      allowedEntryModes: normaliseModes((settings as any).allowedEntryModes),
      features: featuresFromSettings(settings),
      ...resolveStripe(null, settings),
      singleAgency: await this.singleAgencyInfo(),
      login: {
        logoUrl: settings.loginLogoUrl || null,
        logoWidth: settings.loginLogoWidth || '180px',
        watermarkUrl: settings.loginWatermarkUrl || null,
        watermarkWidth: settings.loginWatermarkWidth || '70vw',
        watermarkHeight: settings.loginWatermarkHeight || '70vh',
        watermarkOpacity: settings.loginWatermarkOpacity ?? 0.08,
        title,
        showLogo: (settings as any).loginLogoVisible !== false,
        headline: settings.loginHeadline || title,
        primaryColor: settings.loginPrimaryColor || org?.primaryColor || '#2563eb',
        secondaryColor: settings.loginSecondaryColor || org?.secondaryColor || '#1e40af',
      },
      agencies,
    };
  }

  /** Public (visible only) or admin (all) list of agencies for the login grid. */
  /** v32: standalone install (SINGLE_AGENCY_CODE) — the one agency, else null. */
  async singleAgencyInfo() {
    const code = singleAgencyCode();
    if (!code) return null;
    const org = await this.prisma.organisation.findUnique({ where: { code }, select: { id: true, name: true, code: true } });
    return org || { id: null, name: code, code };
  }

  async loginAgencies(includeHidden = false) {
    const rows = await this.prisma.organisation.findMany({
      ...(isSingleAgency() ? { where: { code: singleAgencyCode() as string } } : {}),
      select: { id: true, name: true, code: true, shortName: true, logoUrl: true, primaryColor: true, secondaryColor: true, loginOrder: true, loginVisible: true, loginTileColor: true },
      orderBy: [{ loginOrder: 'asc' }, { name: 'asc' }],
    });
    return includeHidden ? rows : rows.filter((r) => r.loginVisible !== false);
  }

  async updateLoginAgencies(items: Array<{ id: string; loginOrder?: number; loginVisible?: boolean; shortName?: string | null; loginTileColor?: string | null }>) {
    if (!Array.isArray(items)) throw new BadRequestException('Agency list is required');
    for (const [i, item] of items.entries()) {
      if (!item?.id) continue;
      const data: Record<string, any> = {};
      if (item.loginOrder !== undefined) data.loginOrder = Number.isFinite(Number(item.loginOrder)) ? Number(item.loginOrder) : i;
      else data.loginOrder = i;
      if (item.loginVisible !== undefined) data.loginVisible = Boolean(item.loginVisible);
      if (item.shortName !== undefined) {
        const n = item.shortName == null ? null : String(item.shortName).trim().slice(0, 40);
        data.shortName = n || null;
      }
      if (item.loginTileColor !== undefined) {
        const raw = item.loginTileColor == null ? '' : String(item.loginTileColor).trim();
        if (!raw || raw.toLowerCase() === 'auto') data.loginTileColor = null;
        else data.loginTileColor = normHex(raw, 'Tile background');
      }
      if (Object.keys(data).length) {
        await this.prisma.organisation.update({ where: { id: item.id }, data }).catch(() => {
          throw new BadRequestException('One of the agencies could not be updated');
        });
      }
    }
    await this.ensurePlatform();
    await this.prisma.platformSettings.update({
      where: { id: 'platform' },
      data: { assetVersion: `${APP_VERSION}-${Date.now().toString(36)}` },
    });
    return this.loginAgencies(true);
  }

  /** Whitelisted, validated update — previously the raw body was passed to Prisma. */
  async update(orgId: string, body: Record<string, any>) {
    const data: Record<string, any> = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2 || name.length > 120) {
        throw new BadRequestException('Organisation name must be 2–120 characters');
      }
      data.name = name;
    }
    if (body.logoUrl !== undefined) {
      const v = body.logoUrl ? String(body.logoUrl).trim() : null;
      if (v && !/^(https:\/\/|\/branding\/logo\/)/i.test(v)) {
        throw new BadRequestException('Logo must be uploaded or an https:// URL');
      }
      data.logoUrl = v;
    }
    stripeData(body, data, true);
    if (body.primaryColor !== undefined) data.primaryColor = normHex(body.primaryColor, 'Primary colour');
    if (body.secondaryColor !== undefined)
      data.secondaryColor = normHex(body.secondaryColor, 'Secondary colour');
    if (body.primaryTextColor !== undefined) {
      const raw = body.primaryTextColor;
      if (raw === null || raw === '' || String(raw).trim().toLowerCase() === 'auto') {
        data.primaryTextColor = null;
      } else {
        data.primaryTextColor = normHex(raw, 'Theme text colour');
      }
    }
    if (body.emailIconBg !== undefined) data.emailIconBg = normHex(body.emailIconBg, 'Email icon background');
    if (body.customDomain !== undefined) {
      const d = String(body.customDomain || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '');
      if (d && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d+)?$/.test(d)) {
        throw new BadRequestException('Custom domain must look like visitors.yourorg.com');
      }
      data.customDomain = d || null;
    }
    if (body.requireApproval !== undefined) data.requireApproval = Boolean(body.requireApproval);
    if (body.requireDispatchHostApproval !== undefined) data.requireDispatchHostApproval = Boolean(body.requireDispatchHostApproval);
    if (body.photoRetentionDays !== undefined) {
      const n = parseInt(String(body.photoRetentionDays), 10);
      if (!Number.isFinite(n) || n < 7 || n > 3650) {
        throw new BadRequestException('Photo retention must be between 7 and 3650 days');
      }
      data.photoRetentionDays = n;
    }
    await this.prisma.organisation.update({ where: { id: orgId }, data, select: { id: true } });
    return this.get(orgId);
  }

  async updatePlatform(body: Record<string, any>) {
    const data: Record<string, any> = {};
    if (body.loginLogoUrl !== undefined) {
      const v = body.loginLogoUrl ? String(body.loginLogoUrl).trim() : null;
      if (v && !/^(https:\/\/|\/branding\/logo\/)/i.test(v)) {
        throw new BadRequestException('Login logo must be uploaded or an https:// URL');
      }
      data.loginLogoUrl = v;
    }
    if (body.loginLogoWidth !== undefined) data.loginLogoWidth = body.loginLogoWidth ? normSize(body.loginLogoWidth, 'Login logo width') : '180px';
    if (body.loginWatermarkUrl !== undefined) {
      const v = body.loginWatermarkUrl ? String(body.loginWatermarkUrl).trim() : null;
      if (v && !/^(https:\/\/|\/branding\/logo\/)/i.test(v)) {
        throw new BadRequestException('Watermark must be uploaded or an https:// URL');
      }
      data.loginWatermarkUrl = v;
    }
    if (body.loginWatermarkWidth !== undefined) data.loginWatermarkWidth = body.loginWatermarkWidth ? normSize(body.loginWatermarkWidth, 'Watermark width') : '70vw';
    if (body.loginWatermarkHeight !== undefined) data.loginWatermarkHeight = body.loginWatermarkHeight ? normSize(body.loginWatermarkHeight, 'Watermark height') : '70vh';
    if (body.loginWatermarkOpacity !== undefined) {
      const n = Number(body.loginWatermarkOpacity);
      if (!Number.isFinite(n) || n < 0 || n > 1) throw new BadRequestException('Watermark opacity must be between 0 and 1');
      data.loginWatermarkOpacity = Math.round(n * 1000) / 1000;
    }
    if (body.loginHeadline !== undefined) {
      const h = String(body.loginHeadline || '').trim();
      if (h.length > 120) throw new BadRequestException('Headline must be 120 characters or fewer');
      data.loginHeadline = h || null;
    }
    if (body.loginTitle !== undefined) {
      const t = String(body.loginTitle || '').trim();
      if (t.length > 120) throw new BadRequestException('Sign-in title must be 120 characters or fewer');
      data.loginTitle = t || 'Defence Headquarters';
    }
    if (body.loginLogoVisible !== undefined) data.loginLogoVisible = body.loginLogoVisible !== false;
    if (body.loginPrimaryColor !== undefined) {
      const raw = body.loginPrimaryColor;
      data.loginPrimaryColor = raw === null || raw === '' ? null : normHex(raw, 'Sign-in primary colour');
    }
    if (body.loginSecondaryColor !== undefined) {
      const raw = body.loginSecondaryColor;
      data.loginSecondaryColor = raw === null || raw === '' ? null : normHex(raw, 'Sign-in secondary colour');
    }
    if (body.footerCredit !== undefined) {
      const c = String(body.footerCredit || '').trim();
      if (c.length > 160) throw new BadRequestException('Footer credit must be 160 characters or fewer');
      data.footerCredit = c || "Powered by CISTECH's Vicit 1.0.1";
    }
    if (body.footerCreditEnabled !== undefined) data.footerCreditEnabled = Boolean(body.footerCreditEnabled);
    if (body.footerCreditMobileMode !== undefined) {
      const mode = String(body.footerCreditMobileMode || '').trim().toUpperCase();
      if (mode !== 'FLOATING' && mode !== 'STATIC') {
        throw new BadRequestException('Mobile placement must be FLOATING or STATIC');
      }
      data.footerCreditMobileMode = mode;
    }
    if (body.contractorMinDurationDays !== undefined) {
      const n = parseInt(String(body.contractorMinDurationDays), 10);
      if (!Number.isFinite(n) || n < 1 || n > 365) throw new BadRequestException('Minimum contractor duration must be 1–365 days');
      data.contractorMinDurationDays = n;
    }
    if (body.allowedEntryModes !== undefined) {
      const raw = Array.isArray(body.allowedEntryModes) ? body.allowedEntryModes.map((m: any) => String(m).toUpperCase()) : [];
      const modes = ALL_ENTRY_MODES.filter((m) => raw.includes(m));
      if (!modes.length) throw new BadRequestException('Keep at least one mode of entry switched on');
      data.allowedEntryModes = [...modes];
    }
    if (body.superAdminCanInvite !== undefined) data.superAdminCanInvite = body.superAdminCanInvite !== false;
    // v36: platform-wide feature toggles (no per-organisation overrides) + platform stripe default
    if (body.features && typeof body.features === 'object') {
      for (const k of FEATURE_KEYS) {
        if (body.features[k] !== undefined) data[FEATURE_COLUMNS[k].column] = body.features[k] === true;
      }
      invalidateFeatureCache();
    }
    stripeData(body, data, false);
    if (body.profileTemplates !== undefined) {
      data.profileTemplates = body.profileTemplates === null ? Prisma.DbNull : normaliseProfileTemplates(body.profileTemplates, true);
    }
    data.assetVersion = `${APP_VERSION}-${Date.now().toString(36)}`;
    const settings = await this.prisma.platformSettings.update({ where: { id: 'platform' }, data });
    if (Array.isArray(body.agencies) || Array.isArray(body.loginAgencies)) {
      await this.updateLoginAgencies(body.agencies || body.loginAgencies);
    }
    return settings;
  }

  async uploadLogo(orgId: string, file: Express.Multer.File) {
    const ext = (path.extname(file.originalname) || '.png').toLowerCase().replace(/[^.a-z0-9]/g, '');
    const filename = `logo-${orgId.slice(0, 8)}-${uuidv4()}${ext}`;
    const filepath = path.join(this.logoDir(), filename);
    fs.writeFileSync(filepath, file.buffer);
    const logoUrl = `/branding/logo/${filename}`;
    return this.update(orgId, { logoUrl });
  }

  async uploadPlatformImage(kind: 'login-logo' | 'watermark', file: Express.Multer.File) {
    await this.ensurePlatform();
    const ext = (path.extname(file.originalname) || '.png').toLowerCase().replace(/[^.a-z0-9]/g, '');
    const filename = `${kind}-${uuidv4()}${ext}`;
    const filepath = path.join(this.logoDir(), filename);
    fs.writeFileSync(filepath, file.buffer);
    const url = `/branding/logo/${filename}`;
    if (kind === 'login-logo') return this.updatePlatform({ loginLogoUrl: url });
    return this.updatePlatform({ loginWatermarkUrl: url });
  }

  getLogoPath(filename: string) {
    const filepath = path.join(this.logoDir(), path.basename(filename));
    if (!fs.existsSync(filepath)) throw new NotFoundException('Logo not found');
    return filepath;
  }
}
