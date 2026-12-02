/** Host typed on the invite form, falling back to the account that submitted it. */

export type InviteHost = {
  name: string;
  phone?: string | null;
  office?: string | null;
  email?: string | null;
  userId?: string | null;
  external: boolean;
};

export function inviteHost(inv: any): InviteHost | null {
  if (!inv) return null;
  const form = String(inv.hostName || inv.externalHost?.name || '').trim();
  const host = inv.host;
  if (form) {
    return {
      name: form,
      phone: inv.hostPhone || inv.externalHost?.phone || null,
      office: inv.hostOffice || inv.externalHost?.office || null,
      email: null,
      userId: null,
      external: true,
    };
  }
  if (!host) return null;
  // Gate lookup already remaps host.fullName to the form name and sets external: true.
  if (host.external) {
    return {
      name: String(host.fullName || host.displayName || '').trim(),
      phone: host.phone || null,
      office: host.portfolio || null,
      email: null,
      userId: null,
      external: true,
    };
  }
  const name = String(host.fullName || host.displayName || '').trim();
  if (!name) return null;
  return {
    name,
    phone: host.phone || null,
    office: host.portfolio || null,
    email: host.email || null,
    userId: host.id || null,
    external: false,
  };
}

export function inviteHostName(inv: any): string {
  return inviteHost(inv)?.name || '';
}
