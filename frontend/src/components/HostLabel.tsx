'use client';

import PersonLink from '@/components/PersonLink';
import { inviteHost } from '@/lib/inviteHost';

/** Host entered on the invite form, or the submitting account if the form host was left blank. */
export default function HostLabel({ invite, className = '' }: { invite?: any; className?: string }) {
  const h = inviteHost(invite);
  if (!h?.name) return <span className={className}>—</span>;
  if (h.userId) return <PersonLink id={h.userId} name={h.name} className={className} />;
  return <span className={className}>{h.name}</span>;
}

export function hostLine(invite?: any): string {
  const h = inviteHost(invite);
  if (!h?.name) return '';
  return [h.name, h.office, h.phone].filter(Boolean).join(' · ');
}
