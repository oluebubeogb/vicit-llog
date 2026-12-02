import { cleanHostPhone } from './external-host';

export type InviteHostInput = {
  hostId?: string | null;
  organisationId?: string | null;
  hostName?: string | null;
  hostPhone?: string | null;
  hostOffice?: string | null;
  host?: { id?: string; fullName?: string | null; email?: string | null; phone?: string | null; portfolio?: string | null } | null;
};

export type HostRecipient = {
  userId: string;
  email?: string | null;
  phone?: string | null;
  /** Greeting / display name: form host when set, otherwise the account. */
  fullName: string;
  /** True when the form host matched an agency user account. */
  matchedFormHost: boolean;
  /** True when a form host was set but no matching account was found (creator is notified). */
  formHostUnmatched: boolean;
};

type UserPick = { id: string; fullName: string; email?: string | null; phone?: string | null };

type PrismaLike = {
  user: {
    findUnique: (args: any) => Promise<UserPick | null>;
    findFirst: (args: any) => Promise<UserPick | null>;
    findMany: (args: any) => Promise<UserPick[]>;
  };
};

export function normHostName(s?: string | null): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function hostPhoneDigits(s?: string | null): string {
  const d = String(s || '').replace(/\D/g, '');
  return d.length >= 7 ? d.slice(-10) : '';
}

/** Display name: host typed on the invite form, else the submitting account. */
export function inviteHostName(invite?: InviteHostInput | null): string {
  if (!invite) return '';
  return String(invite.hostName || '').trim() || String(invite.host?.fullName || '').trim();
}

/** Prisma `Invite` where-clause for a dashboard/drill host key (`uuid` or `name:…`). */
export function inviteHostWhere(hostKey?: string | null): Record<string, unknown> {
  const k = String(hostKey || '').trim();
  if (!k) return {};
  if (k.startsWith('name:')) {
    return { hostName: { equals: k.slice(5), mode: 'insensitive' } };
  }
  return { hostId: k };
}

/** Grouping key + label for analytics “hosted by” rows. */
export function inviteHostBucket(invite?: InviteHostInput | null): { id: string; name: string; portfolio?: string | null } | null {
  if (!invite) return null;
  const form = String(invite.hostName || '').trim();
  if (form) return { id: `name:${form}`, name: form, portfolio: invite.hostOffice || null };
  if (invite.host?.id) {
    return { id: invite.host.id, name: invite.host.fullName || '', portfolio: invite.host.portfolio || null };
  }
  return null;
}


/** API-facing host object: form host when set (not linked to the submitting account). */
export function presentInviteHost(invite?: InviteHostInput | null) {
  if (!invite) return null;
  const form = String(invite.hostName || '').trim();
  if (form) {
    return {
      id: undefined as string | undefined,
      fullName: form,
      displayName: form,
      phone: invite.hostPhone || null,
      portfolio: invite.hostOffice || null,
      email: undefined as string | undefined,
      external: true,
    };
  }
  if (!invite.host) return null;
  return {
    id: invite.host.id,
    fullName: invite.host.fullName,
    displayName: invite.host.fullName,
    phone: invite.host.phone || null,
    portfolio: invite.host.portfolio || null,
    email: invite.host.email,
    external: false,
  };
}

/**
 * Who should receive host alerts.
 * If the form host matches an active user in the agency (exact name or phone), use that
 * account. Otherwise keep notifying the creator (hostId).
 */
export async function resolveHostRecipient(prisma: PrismaLike, invite: InviteHostInput): Promise<HostRecipient | null> {
  const formName = String(invite.hostName || '').trim();
  const formPhone = cleanHostPhone(invite.hostPhone);
  const creatorId = invite.hostId;
  let creator: UserPick | null = invite.host?.id
    ? { id: invite.host.id, fullName: invite.host.fullName || '', email: invite.host.email, phone: invite.host.phone }
    : null;
  if (!creator && creatorId) {
    creator = await prisma.user.findUnique({
      where: { id: creatorId },
      select: { id: true, fullName: true, email: true, phone: true },
    });
  }

  if ((formName || formPhone) && invite.organisationId) {
    const select = { id: true, fullName: true, email: true, phone: true };
    let confirmed: UserPick | null = null;
    if (formName) {
      const byName = await prisma.user.findFirst({
        where: { organisationId: invite.organisationId, isActive: true, fullName: { equals: formName, mode: 'insensitive' } },
        select,
      });
      if (byName && normHostName(byName.fullName) === normHostName(formName)) confirmed = byName;
    }
    const digits = hostPhoneDigits(formPhone);
    if (!confirmed && digits) {
      const byPhone = await prisma.user.findMany({
        where: { organisationId: invite.organisationId, isActive: true, NOT: { phone: null } },
        select,
        take: 500,
      });
      confirmed = byPhone.find((u) => hostPhoneDigits(u.phone) === digits) || null;
    }
    if (confirmed) {
      return {
        userId: confirmed.id,
        email: confirmed.email,
        phone: confirmed.phone,
        fullName: formName || confirmed.fullName,
        matchedFormHost: true,
        formHostUnmatched: false,
      };
    }
    if (creator) {
      return {
        userId: creator.id,
        email: creator.email,
        phone: creator.phone,
        fullName: formName || creator.fullName,
        matchedFormHost: false,
        formHostUnmatched: true,
      };
    }
  }

  if (!creator) return null;
  return {
    userId: creator.id,
    email: creator.email,
    phone: creator.phone,
    fullName: creator.fullName,
    matchedFormHost: false,
    formHostUnmatched: false,
  };
}
