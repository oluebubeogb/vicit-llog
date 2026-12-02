import { fmtDate } from '@/lib/format';

export function officerName(event?: any): string {
  return String(event?.officer?.fullName || event?.officerName || '').trim();
}

function byTime(visits: any[] = []) {
  return [...visits].sort((a, b) => new Date(a.occurredAt || 0).getTime() - new Date(b.occurredAt || 0).getTime());
}

/** Officer on the first entry pass, the final exit pass, or the latest denial. Falls back to entryBy/exitBy. */
export function checkOfficer(visitor: any, kind: 'in' | 'out' | 'denied'): string {
  const visits = byTime(visitor?.gateVisits);
  if (kind === 'in') {
    const ev = visits.find((e) => (e.direction || 'ENTRY') === 'ENTRY' && e.decision === 'PASSED');
    return officerName(ev) || visitor?.entryBy?.fullName || visitor?.entryByName || '';
  }
  if (kind === 'out') {
    const ev = [...visits].reverse().find((e) => e.direction === 'EXIT' && e.decision === 'PASSED');
    return officerName(ev) || visitor?.exitBy?.fullName || visitor?.exitByName || '';
  }
  const ev = [...visits].reverse().find((e) => e.decision === 'DENIED');
  return officerName(ev) || visitor?.entryBy?.fullName || visitor?.entryByName || '';
}

/** “Passed by Emeka Nwosu, Mon 30 Nov, 13:32”. Empty for pending rows. */
export function checkpointByLine(event: any): string {
  if (!event || (event.decision !== 'PASSED' && event.decision !== 'DENIED')) return '';
  const denied = event.decision === 'DENIED';
  const who = officerName(event);
  const when = fmtDate(event.occurredAt);
  const time = when && when !== '—' ? when : '';
  if (who && time) return `${denied ? 'Declined by' : 'Passed by'} ${who}, ${time}`;
  if (who) return `${denied ? 'Declined by' : 'Passed by'} ${who}`;
  if (time) return `${denied ? 'Declined' : 'Passed'}, ${time}`;
  return '';
}
