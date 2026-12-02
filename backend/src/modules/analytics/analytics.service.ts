import { Injectable } from '@nestjs/common';
import { dayDateFromKey, localDayKey, attendanceTimeZone } from '../../common/utils/attendance-day';
import { roleLabel } from '../../common/utils/role-labels';
import { PrismaService } from '../../common/prisma/prisma.service';
import { inviteHostBucket } from '../../common/utils/invite-host';

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Full analytics for a date range (default: last `days` days), with the previous
   * period of equal length for comparison. Aggregation is done in memory from one
   * visitor query so it works on any Postgres without extra indexes.
   */
  async platformDashboard(days = 30, fromIso?: string, toIso?: string) {
    const organisations = await this.prisma.organisation.findMany({
      select: { id: true, name: true, code: true, logoUrl: true },
      orderBy: { name: 'asc' },
    });
    const agencies = await Promise.all(organisations.map(async (agency) => ({
      agency,
      analytics: await this.dashboard(agency.id, days, fromIso, toIso),
    })));
    const totals = agencies.reduce((acc: any, item: any) => {
      const k = item.analytics?.kpis || {};
      for (const key of ['totalVisits', 'arrived', 'exited', 'denied', 'invitesCreated']) acc[key] = (acc[key] || 0) + (k[key] || 0);
      return acc;
    }, { totalVisits: 0, arrived: 0, exited: 0, denied: 0, invitesCreated: 0 });
    return { totals, agencies };
  }

  async dashboard(orgId: string | null, days = 30, fromIso?: string, toIso?: string) {
    const to = toIso ? endOfDay(new Date(toIso)) : new Date();
    let from: Date;
    if (fromIso) from = startOfDay(new Date(fromIso));
    else {
      from = startOfDay(new Date(to));
      from.setDate(from.getDate() - (Math.max(1, days) - 1));
    }
    if (isNaN(+from) || isNaN(+to) || from > to) {
      from = startOfDay(new Date());
      from.setDate(from.getDate() - 29);
    }
    const spanMs = +to - +from;
    const prevFrom = new Date(+from - spanMs - 1);
    const prevTo = new Date(+from - 1);
    const periodDays = Math.max(1, Math.round(spanMs / 86400000));

    const inRange = (d: Date | null | undefined, a: Date, b: Date) => !!d && d >= a && d <= b;

    const [visitors, invites, activeNow, blacklist, locations, gates] = await Promise.all([
      this.prisma.visitor.findMany({
        where: {
          invite: { ...(orgId ? { organisationId: orgId } : {}) },
          OR: [
            { createdAt: { gte: prevFrom, lte: to } },
            { enteredAt: { gte: prevFrom, lte: to } },
            { exitedAt: { gte: prevFrom, lte: to } },
            { deniedAt: { gte: prevFrom, lte: to } },
          ],
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          idNumber: true,
          email: true,
          photoPath: true,
          status: true,
          entryMode: true,
          gateId: true,
          entryById: true,
          createdAt: true,
          enteredAt: true,
          exitedAt: true,
          deniedAt: true,
          invite: {
            select: {
              purpose: true,
              category: true,
              locationId: true,
              organisationId: true,
              organisation: { select: { id: true, name: true, code: true } },
              hostName: true,
              hostOffice: true,
              host: { select: { id: true, fullName: true, portfolio: true } },
            },
          },
        },
        take: 20000,
      }),
      this.prisma.invite.findMany({
        where: { ...(orgId ? { organisationId: orgId } : {}), createdAt: { gte: prevFrom, lte: to } },
        select: { id: true, status: true, createdAt: true, isOffline: true, approvedById: true },
        take: 20000,
      }),
      this.prisma.visitor.count({ where: { invite: { ...(orgId ? { organisationId: orgId } : {}) }, status: 'ARRIVED' } }),
      this.prisma.blacklistEntry.findMany({
        where: { OR: [...(orgId ? [{ organisationId: orgId }] : []), { isGlobal: true }], isActive: true },
        select: { id: true, fullName: true, phone: true, idNumber: true, reason: true },
      }),
      this.prisma.location.findMany({ where: orgId ? { OR: [{ organisationId: orgId }, { isShared: true }] } : {}, select: { id: true, name: true, organisationId: true, organisation: { select: { name: true } } } }),
      this.prisma.gate.findMany({
        where: orgId ? { location: { OR: [{ organisationId: orgId }, { isShared: true }] } } : {},
        select: { id: true, name: true, location: { select: { name: true } } },
      }),
    ]);

    const metrics = (a: Date, b: Date) => {
      const registered = visitors.filter((v) => inRange(v.createdAt, a, b));
      const entered = visitors.filter((v) => inRange(v.enteredAt, a, b));
      const exitedL = visitors.filter((v) => inRange(v.exitedAt, a, b) && v.status === 'EXITED');
      const deniedL = visitors.filter((v) => inRange(v.deniedAt, a, b) && v.status === 'DENIED');
      const durations = exitedL
        .filter((v) => v.enteredAt && v.exitedAt)
        .map((v) => (+v.exitedAt! - +v.enteredAt!) / 60000)
        .filter((m) => m >= 0);
      const invs = invites.filter((i) => inRange(i.createdAt, a, b));
      const decided = entered.length + deniedL.length;
      return {
        registered,
        entered,
        exitedL,
        deniedL,
        durations,
        invs,
        kpi: {
          totalVisits: registered.length,
          arrived: entered.length,
          exited: exitedL.length,
          denied: deniedL.length,
          invitesCreated: invs.length,
          avgDurationMinutes: durations.length
            ? Math.round(durations.reduce((x, y) => x + y, 0) / durations.length)
            : 0,
          admitRate: decided ? Math.round((entered.length / decided) * 100) : 0,
          denialRate: decided ? Math.round((deniedL.length / decided) * 100) : 0,
          showRate: registered.length
            ? Math.round((registered.filter((v) => v.enteredAt).length / registered.length) * 100)
            : 0,
        },
      };
    };

    const cur = metrics(from, to);
    const prev = metrics(prevFrom, prevTo);

    // Daily series (gap-filled)
    const series: Array<{ day: string; registered: number; entries: number; exits: number; denied: number }> = [];
    const idx: Record<string, number> = {};
    for (let d = startOfDay(new Date(from)); d <= to; d.setDate(d.getDate() + 1)) {
      const key = dayKey(d);
      idx[key] = series.length;
      series.push({ day: key, registered: 0, entries: 0, exits: 0, denied: 0 });
    }
    const bump = (d: Date | null | undefined, field: 'registered' | 'entries' | 'exits' | 'denied') => {
      if (!d) return;
      const i = idx[dayKey(d)];
      if (i !== undefined) series[i][field]++;
    };
    cur.registered.forEach((v) => bump(v.createdAt, 'registered'));
    cur.entered.forEach((v) => bump(v.enteredAt, 'entries'));
    cur.exitedL.forEach((v) => bump(v.exitedAt, 'exits'));
    cur.deniedL.forEach((v) => bump(v.deniedAt, 'denied'));

    // Hour-of-day and weekday × hour heatmap (entries)
    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0 }));
    const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
    for (const v of cur.entered) {
      const d = new Date(v.enteredAt!);
      hourly[d.getHours()].count++;
      heatmap[d.getDay()][d.getHours()]++;
    }

    const countBy = <T>(xs: T[], key: (x: T) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const x of xs) {
        const k = key(x);
        if (!k) continue;
        m.set(k, (m.get(k) || 0) + 1);
      }
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };

    const locName = Object.fromEntries(locations.map((l) => [l.id, l.name]));
    const gateName = Object.fromEntries(
      gates.map((g) => [g.id, g.location?.name ? `${g.name} · ${g.location.name}` : g.name]),
    );

    const byPurpose = countBy(cur.registered, (v) => v.invite?.purpose?.trim() || 'Unspecified')
      .slice(0, 10)
      .map(([purpose, count]) => ({ purpose, count }));
    const byCategory = countBy(cur.registered, (v) => v.invite?.category || 'OFFICIAL').map(
      ([category, count]) => ({ category, count }),
    );
    const byMode = countBy(cur.entered, (v) => v.entryMode || 'PEDESTRIAN').map(([mode, count]) => ({
      mode,
      count,
    }));
    // keyed by id ('none' = not set) so every row can drill down to its records
    const byLocation = countBy(cur.registered, (v) => v.invite?.locationId || 'none').map(([id, count]) => ({
      id,
      location: id === 'none' ? 'Main site' : locName[id] || 'Unknown location',
      count,
    }));
    const byGate = countBy(cur.entered, (v) => v.gateId || 'none').map(([id, count]) => ({
      id,
      gate: id === 'none' ? 'Main gate' : gateName[id] || 'Gate',
      count,
    }));
    // Official vs Personal (free-text descriptions are mostly unique, so purpose = category)
    const categoryDetail = ['OFFICIAL', 'PERSONAL'].map((category) => {
      const of = (xs: typeof visitors) => xs.filter((v) => (v.invite?.category || 'OFFICIAL') === category).length;
      return {
        category,
        registered: of(cur.registered),
        entries: of(cur.entered),
        denied: of(cur.deniedL),
        previous: of(prev.registered),
      };
    });

    const hostMap = new Map<string, { id: string; name: string; portfolio?: string | null; count: number; onSite: number }>();
    for (const v of cur.registered) {
      const h = inviteHostBucket(v.invite);
      if (!h) continue;
      const e = hostMap.get(h.id) || { id: h.id, name: h.name, portfolio: h.portfolio, count: 0, onSite: 0 };
      e.count++;
      if (v.status === 'ARRIVED') e.onSite++;
      hostMap.set(h.id, e);
    }
    const byHost = [...hostMap.values()].sort((a, b) => b.count - a.count).slice(0, 8);

    // Returning / top visitors keyed by phone, else normalised name
    const vKey = (v: any) =>
      (v.phone && v.phone.replace(/\D/g, '').slice(-10)) || (v.fullName || '').trim().toLowerCase();
    const visitorMap = new Map<string, { key: string; name: string; phone?: string | null; photoPath?: string | null; visits: number; lastVisit: Date }>();
    for (const v of cur.registered) {
      if (/^guest \d+$/i.test(v.fullName || '')) continue;
      const k = vKey(v);
      if (!k) continue;
      const e = visitorMap.get(k) || { key: k, name: v.fullName, phone: v.phone, photoPath: v.photoPath, visits: 0, lastVisit: v.createdAt };
      e.visits++;
      if (v.createdAt > e.lastVisit) e.lastVisit = v.createdAt;
      if (!e.photoPath && v.photoPath) e.photoPath = v.photoPath;
      visitorMap.set(k, e);
    }
    const topVisitors = [...visitorMap.values()].sort((a, b) => b.visits - a.visits).slice(0, 8);
    const returningVisitors = [...visitorMap.values()].filter((v) => v.visits > 1).length;

    // Duration distribution
    const buckets = [
      { label: '< 30m', max: 30 },
      { label: '30–60m', max: 60 },
      { label: '1–2h', max: 120 },
      { label: '2–4h', max: 240 },
      { label: '4h+', max: Infinity },
    ].map((b) => ({ ...b, count: 0 }));
    for (const m of cur.durations) buckets.find((b) => m < b.max)!.count++;

    // Blacklist hits: visitors in range matching an active entry by phone / ID / exact name
    const norm = (s?: string | null) => (s || '').trim().toLowerCase();
    const digits = (s?: string | null) => (s || '').replace(/\D/g, '').slice(-10);
    const hits: Array<{ visitor: string; reason: string; status: string; at: Date }> = [];
    for (const v of cur.registered) {
      const b = blacklist.find(
        (e) =>
          (e.phone && v.phone && digits(e.phone) && digits(e.phone) === digits(v.phone)) ||
          (e.idNumber && v.idNumber && norm(e.idNumber) === norm(v.idNumber)) ||
          (e.fullName && norm(e.fullName) === norm(v.fullName)),
      );
      if (b) hits.push({ visitor: v.fullName, reason: b.reason, status: v.status, at: v.createdAt });
    }

    const inviteStatus = countBy(cur.invs, (i) => i.status).map(([status, count]) => ({ status, count }));
    const approvals = cur.invs.filter((i) => i.approvedById).length;

    const peakHours = [...hourly].sort((a, b) => b.count - a.count).filter((h) => h.count > 0).slice(0, 5);

    const byAgency = countBy(cur.registered, (v) => v.invite?.organisationId || 'none').map(([id, count]) => {
      const sample = cur.registered.find((x) => x.invite?.organisationId === id);
      return { id, organisation: sample?.invite?.organisation?.name || id, count };
    });

    return {
      range: { from: from.toISOString(), to: to.toISOString(), prevFrom: prevFrom.toISOString(), prevTo: prevTo.toISOString() },
      periodDays,
      // legacy top-level fields (kept for compatibility)
      totalVisits: cur.kpi.totalVisits,
      arrived: cur.kpi.arrived,
      exited: cur.kpi.exited,
      denied: cur.kpi.denied,
      activeNow,
      kpis: { ...cur.kpi, activeNow, returningVisitors, blacklistHits: hits.length, approvals },
      previous: prev.kpi,
      series,
      byDay: series.map((s) => ({ day: s.day, count: s.entries })),
      hourly,
      heatmap,
      peakHours,
      byPurpose,
      byCategory,
      categoryDetail,
      byMode,
      byLocation,
      byGate,
      byHost,
      topVisitors,
      durationBuckets: buckets.map(({ label, count }) => ({ label, count })),
      blacklistHits: hits.slice(0, 20),
      inviteStatus,
      scope: orgId ? 'agency' : 'platform',
      organisationId: orgId,
      byAgency,
    };
  }


  /**
   * Staff attendance insights for an agency (or all agencies when organisationId is omitted for platform roles).
   * Late = arrived after 09:00 local; absent = active staff with no row that day (only computed for single-day ranges).
   */
  async attendanceInsights(orgId: string | null, days = 30, from?: string, to?: string) {
    const periodDays = Math.min(366, Math.max(1, days || 30));
    let rangeTo = to ? new Date(to) : new Date();
    let rangeFrom = from ? new Date(from) : new Date(rangeTo.getTime() - (periodDays - 1) * 86400000);
    if (isNaN(+rangeFrom) || isNaN(+rangeTo)) throw new Error('Invalid date range');
    // Expand to full days in attendance TZ via day keys
    const fromKey = localDayKey(rangeFrom);
    const toKey = localDayKey(rangeTo);
    const dayFrom = dayDateFromKey(fromKey);
    const dayTo = dayDateFromKey(toKey);

    const where: any = { day: { gte: dayFrom, lte: dayTo } };
    if (orgId) where.organisationId = orgId;

    const rows = await this.prisma.staffAttendance.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true, role: true, organisationId: true } },
        organisation: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ day: 'desc' }, { arrivedAt: 'desc' }],
      take: 5000,
    });

    const byDayMap = new Map<string, { day: string; arrivals: number; exits: number; totalMinutes: number; timed: number }>();
    const byStaffMap = new Map<string, { id: string; name: string; role: string; roleLabel: string; organisationId: string; organisationName: string; days: number; late: number; totalMinutes: number; timed: number }>();
    let lateCount = 0;
    let withExit = 0;
    let totalMinutes = 0;

    for (const r of rows) {
      const key = localDayKey(r.day);
      const dayBucket = byDayMap.get(key) || { day: key, arrivals: 0, exits: 0, totalMinutes: 0, timed: 0 };
      dayBucket.arrivals += 1;
      if (r.exitedAt) {
        dayBucket.exits += 1;
        withExit += 1;
        const mins = Math.max(0, (r.exitedAt.getTime() - r.arrivedAt.getTime()) / 60000);
        dayBucket.totalMinutes += mins;
        dayBucket.timed += 1;
        totalMinutes += mins;
      }
      byDayMap.set(key, dayBucket);

      // Late if local arrival hour >= 9
      const hourStr = new Intl.DateTimeFormat('en-GB', { timeZone: attendanceTimeZone(), hour: '2-digit', hour12: false }).format(r.arrivedAt);
      const hour = parseInt(hourStr, 10);
      const late = Number.isFinite(hour) && hour >= 9;
      if (late) lateCount += 1;

      const sid = r.userId;
      const staff = byStaffMap.get(sid) || {
        id: sid,
        name: r.user.fullName,
        role: r.user.role,
        roleLabel: roleLabel(r.user.role),
        organisationId: r.organisationId,
        organisationName: r.organisation?.name || '',
        days: 0,
        late: 0,
        totalMinutes: 0,
        timed: 0,
      };
      staff.days += 1;
      if (late) staff.late += 1;
      if (r.exitedAt) {
        const mins = Math.max(0, (r.exitedAt.getTime() - r.arrivedAt.getTime()) / 60000);
        staff.totalMinutes += mins;
        staff.timed += 1;
      }
      byStaffMap.set(sid, staff);
    }

    const byDay = [...byDayMap.values()].sort((a, b) => a.day.localeCompare(b.day));
    const byStaff = [...byStaffMap.values()]
      .map((s) => ({
        ...s,
        avgMinutes: s.timed ? Math.round(s.totalMinutes / s.timed) : null,
      }))
      .sort((a, b) => b.days - a.days);

    return {
      timezone: attendanceTimeZone(),
      range: { from: fromKey, to: toKey },
      kpis: {
        arrivals: rows.length,
        completed: withExit,
        stillIn: rows.length - withExit,
        late: lateCount,
        avgStayMinutes: withExit ? Math.round(totalMinutes / withExit) : null,
        uniqueStaff: byStaffMap.size,
      },
      byDay,
      byStaff: byStaff.slice(0, 100),
    };
  }

  async attendanceDrill(orgId: string | null, opts: { staffId?: string; day?: string; days?: number; from?: string; to?: string }) {
    const insights = await this.attendanceInsights(orgId, opts.days || 30, opts.from, opts.to);
    let rows = await this.prisma.staffAttendance.findMany({
      where: {
        ...(orgId ? { organisationId: orgId } : {}),
        ...(opts.staffId ? { userId: opts.staffId } : {}),
        ...(opts.day ? { day: dayDateFromKey(opts.day) } : {
          day: { gte: dayDateFromKey(insights.range.from), lte: dayDateFromKey(insights.range.to) },
        }),
      },
      include: {
        user: { select: { id: true, fullName: true, role: true } },
        organisation: { select: { id: true, name: true, code: true } },
        scannedBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ day: 'desc' }, { arrivedAt: 'desc' }],
      take: 200,
    });

    return {
      timezone: attendanceTimeZone(),
      total: rows.length,
      rows: rows.map((r) => {
        const mins = r.exitedAt ? Math.max(0, Math.round((r.exitedAt.getTime() - r.arrivedAt.getTime()) / 60000)) : null;
        const hourStr = new Intl.DateTimeFormat('en-GB', { timeZone: attendanceTimeZone(), hour: '2-digit', hour12: false }).format(r.arrivedAt);
        const hour = parseInt(hourStr, 10);
        return {
          id: r.id,
          day: localDayKey(r.day),
          arrivedAt: r.arrivedAt,
          exitedAt: r.exitedAt,
          durationMinutes: mins,
          late: Number.isFinite(hour) && hour >= 9,
          staff: { id: r.user.id, fullName: r.user.fullName, role: r.user.role, roleLabel: roleLabel(r.user.role) },
          organisation: r.organisation,
          scannedBy: r.scannedBy,
        };
      }),
    };
  }

}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function dayKey(d: Date) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
