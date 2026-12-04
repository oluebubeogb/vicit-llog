const API_URL =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
  'http://localhost:4000';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('vicit_token');
  } catch {
    return null;
  }
}

export function setToken(token: string) {
  if (typeof window === 'undefined') return;
  localStorage.setItem('vicit_token', token);
}

const PUSH_TOKEN_KEY = 'vicit_push_token';

export function clearToken() {
  if (typeof window === 'undefined') return;
  // Best-effort: detach this device's push token from the account before the JWT goes away.
  try {
    const push = localStorage.getItem(PUSH_TOKEN_KEY);
    const jwt = localStorage.getItem('vicit_token');
    if (push && jwt) {
      fetch(`${API_URL}/notifications/push-token`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ token: push }),
        keepalive: true,
      }).catch(() => {});
    }
    localStorage.removeItem(PUSH_TOKEN_KEY);
  } catch {
    /* ignore */
  }
  localStorage.removeItem('vicit_token');
  localStorage.removeItem('vicit_user');
  window.dispatchEvent(new Event('vicit-auth-updated'));
}

export function getUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('vicit_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setUser(user: any) {
  if (typeof window === 'undefined') return;
  localStorage.setItem('vicit_user', JSON.stringify(user));
  window.dispatchEvent(new Event('vicit-auth-updated'));
}

function toQuery(params: Record<string, string | number | undefined | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  return q.toString();
}

async function request(path: string, options: RequestInit = {}) {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    cache: 'no-store',
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    let msg = err?.message || err?.error || res.statusText || 'Request failed';
    if (Array.isArray(msg)) msg = msg.filter(Boolean).join('. ');
    if (typeof msg !== 'string') msg = res.status === 403 ? 'You do not have permission to save this.' : 'Request failed';
    else if (res.status === 403 && /forbidden/i.test(msg)) msg = 'You do not have permission to save this.';
    throw new Error(msg);
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('text/csv')) {
    return res.text();
  }

  return res.json();
}

let locationsOrg: string | null = null;
const lq = (path: string) => (locationsOrg ? `${path}${path.includes('?') ? '&' : '?'}orgId=${encodeURIComponent(locationsOrg)}` : path);

export const api = {
  login: (email: string, password: string) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request('/users/me'),
  publicProfile: (id: string) => request(`/users/public/${id}`),
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return request('/users/me/avatar', { method: 'POST', body: form });
  },
  createInvite: (data: any) =>
    request('/invites', { method: 'POST', body: JSON.stringify(data) }),
  myInvites: () => request('/invites/mine'),
  allInvites: () => request('/invites'),
  publicInvite: (token: string) => request(`/invites/public/${token}`),
  resendInviteEmails: (id: string) => request(`/invites/${id}/resend-emails`, { method: 'POST' }),
  reviveInvite: (id: string) =>
    request(`/invites/${id}/revive`, { method: 'POST' }),
  approveOffline: (id: string) =>
    request(`/invites/${id}/approve-offline`, { method: 'POST' }),
  uploadPhoto: async (token: string, visitorId: string, file: File) => {
    const form = new FormData();
    form.append('photo', file);
    return request(`/visitors/${token}/${visitorId}/photo`, {
      method: 'POST',
      body: form,
    });
  },
  /** v24: stage a photo for review (no QR yet), then confirm with "Proceed to QR code". */
  stagePhoto: async (token: string, visitorId: string, file: File) => {
    const form = new FormData();
    form.append('photo', file);
    return request(`/visitors/${token}/${visitorId}/photo/preview`, { method: 'POST', body: form });
  },
  confirmPhoto: (token: string, visitorId: string, pendingId: string) =>
    request(`/visitors/${token}/${visitorId}/photo/confirm`, { method: 'POST', body: JSON.stringify({ pendingId }) }),
  gateLookup: (code: string, atGateId?: string) =>
    request(`/gate/lookup?code=${encodeURIComponent(code)}${atGateId ? `&atGateId=${encodeURIComponent(atGateId)}` : ''}`),
  gateVisits: (filter?: string, q?: string) => {
    const p = new URLSearchParams();
    if (filter) p.set('filter', filter);
    if (q) p.set('q', q);
    const s = p.toString();
    return request(`/gate/visits${s ? `?${s}` : ''}`);
  },
  recordEntry: (data: any) =>
    request('/gate/entry', { method: 'POST', body: JSON.stringify(data) }),
  recordExit: (visitorId: string, notes?: string) =>
    request(`/gate/exit/${visitorId}`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  denyEntry: (visitorId: string, reason: string) =>
    request(`/gate/deny/${visitorId}`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  notifications: () => request('/notifications'),
  markRead: (id: string) =>
    request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () =>
    request('/notifications/read-all', { method: 'PATCH' }),
  registerPushToken: (token: string, platform = 'web', userAgent?: string) =>
    request('/notifications/push-token', {
      method: 'POST',
      body: JSON.stringify({ token, platform, ...(userAgent ? { userAgent: userAgent.slice(0, 500) } : {}) }),
    }),
  unregisterPushToken: (token: string) =>
    request('/notifications/push-token', { method: 'DELETE', body: JSON.stringify({ token }) }),
  pushStatus: (): Promise<{ enabled: boolean; publicKey?: string; transport?: string }> => request('/notifications/push-status'),
  pushConfig: (): Promise<{ enabled: boolean; publicKey?: string; transport?: string }> => request('/notifications/push-config'),
  users: () => request('/users'),
  createUser: (data: any) =>
    request('/users', { method: 'POST', body: JSON.stringify(data) }),
  audit: () => request('/audit'),
  analytics: (days = 30, from?: string, to?: string, organisationId?: string) => {
    const q = new URLSearchParams();
    if (days) q.set('days', String(days));
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    if (organisationId) q.set('organisationId', organisationId);
    return request(`/analytics/dashboard?${q.toString()}`);
  },
  analyticsVisitors: (params: {
    days?: number;
    metric?: string;
    purpose?: string;
    entryMode?: string;
    status?: string;
    from?: string;
    to?: string;
  }) => {
    const q = new URLSearchParams();
    if (params.days) q.set('days', String(params.days));
    if (params.from) q.set('from', params.from);
    if (params.to) q.set('to', params.to);
    if (params.metric) q.set('metric', params.metric);
    if (params.purpose) q.set('purpose', params.purpose);
    if (params.entryMode) q.set('entryMode', params.entryMode);
    if (params.status) q.set('status', params.status);
    return request(`/analytics/visitors?${q.toString()}`);
  },
  /** Newest 100 records behind any analytics number, plus the real total. */
  analyticsDrill: (params: Record<string, string | number | undefined | null>) =>
    request(`/analytics/drill?${toQuery(params)}`),
  /** Full CSV (server-capped) of a drill-down; returns the file plus cap info from headers. */
  analyticsExport: async (params: Record<string, string | number | undefined | null>) => {
    const token = getToken();
    const res = await fetch(`${API_URL}/analytics/drill/export?${toQuery(params)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || 'Export failed');
    }
    const cd = res.headers.get('content-disposition') || '';
    const name = /filename="?([^";]+)"?/i.exec(cd)?.[1] || 'vicit-export.csv';
    return {
      blob: await res.blob(),
      name,
      total: Number(res.headers.get('x-export-total') || 0),
      cap: Number(res.headers.get('x-export-cap') || 0),
      truncated: res.headers.get('x-export-truncated') === 'true',
    };
  },
  /** Ranked multi-word search across invites and their visitors (server-side). */
  searchInvites: (q: string, page = 1, pageSize = 30) =>
    request(`/invites/search?${toQuery({ q, page, pageSize })}`),
  blacklist: () => request('/blacklist'),
  addBlacklist: (data: any) =>
    request('/blacklist', { method: 'POST', body: JSON.stringify(data) }),
  deactivateBlacklist: (id: string) =>
    request(`/blacklist/${id}/deactivate`, { method: 'PATCH' }),
  checkBlacklist: (params: {
    fullName?: string;
    idNumber?: string;
    phone?: string;
  }) => {
    const q = new URLSearchParams(params as any).toString();
    return request(`/blacklist/check?${q}`);
  },
  platformAgencies: () => request('/platform/agencies'),
  platformPeople: (page = 1, pageSize = 50) => request(`/platform/people?${toQuery({ page, pageSize })}`),
  platformBulkPeople: (rows: any[]) => request('/platform/people/bulk', { method: 'POST', body: JSON.stringify({ rows }) }),
  platformAnalytics: (days = 30, from?: string, to?: string) => request(`/analytics/platform?${toQuery({ days, from, to })}`),
  platformAudit: (page = 1, pageSize = 40) => request(`/platform/audit?${toQuery({ page, pageSize })}`),
  platformInvites: (page = 1, pageSize = 30, q = '') => request(`/platform/invites?${toQuery({ page, pageSize, q })}`),
  createAgency: (data: any) => request('/platform/agencies', { method: 'POST', body: JSON.stringify(data) }),
  updateAgency: (id: string, data: any) => request(`/platform/agencies/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updatePlatformPerson: (id: string, data: any) => request(`/platform/people/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  resetPlatformPersonPassword: (id: string) => request(`/platform/people/${id}/reset-password`, { method: 'POST' }),
  uploadAgencyLogo: async (agencyId: string, file: File) => { const form = new FormData(); form.append('logo', file); return request(`/platform/agencies/${agencyId}/logo`, { method: 'POST', body: form }); },
  createAgencyUser: (agencyId: string, data: any) => request(`/platform/agencies/${agencyId}/users`, { method: 'POST', body: JSON.stringify(data) }),
  platformAdministrators: () => request('/platform/administrators'),
  profileBuilder: () => request('/branding/platform/profile-builder'),
  profileBuilderSample: (userId: string) => request(`/branding/platform/profile-builder/sample/${userId}`),
  platformLocations: () => request('/platform/locations'),
  setPlatformLocationShared: (id: string, isShared: boolean) => request(`/platform/locations/${id}/shared`, { method: 'PATCH', body: JSON.stringify({ isShared }) }),
  platformGates: () => request('/platform/gates'),
  assignGlobalGate: (gateId: string, userId: string) => request(`/platform/gates/${gateId}/global-officers/${userId}`, { method: 'POST' }),
  createPlatformAdministrator: (data: any) => request('/platform/administrators', { method: 'POST', body: JSON.stringify(data) }),
  platformGlobalGateOfficers: () => request('/platform/global-gate-officers'),
  createGlobalGateOfficer: (data: any) => request('/platform/global-gate-officers', { method: 'POST', body: JSON.stringify(data) }),
  setPlatformUserStatus: (id: string, isActive: boolean) => request(`/platform/administrators/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
  /** v25: Super Admin works on one agency's locations at a time (?orgId=). Agency admins ignore it. */
  setLocationsOrg: (orgId: string | null) => { locationsOrg = orgId; },
  locations: () => request(lq('/locations')),
  locationSettings: () => request(lq('/locations/settings')),
  locationOfficers: () => request(lq('/locations/officers')),
  updateLocationSettings: (data: any) => request(lq('/locations/settings'), { method: 'PATCH', body: JSON.stringify(data) }),
  updateGateSettings: (id: string, data: any) => request(lq(`/locations/gates/${id}`), { method: 'PATCH', body: JSON.stringify(data) }),
  updateGate: (id: string, data: any) => request(lq(`/locations/gates/${id}`), { method: 'PATCH', body: JSON.stringify(data) }),
  updateLocation: (id: string, data: any) => request(lq(`/locations/${id}`), { method: 'PATCH', body: JSON.stringify(data) }),
  createLocation: (data: any) =>
    request(lq('/locations'), { method: 'POST', body: JSON.stringify(data) }),
  addGate: (locationId: string, data: any) =>
    request(lq(`/locations/${locationId}/gates`), {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  gates: () => request('/locations/gates/all'),
  assignGateOfficer: (gateId: string, userId: string) => request(lq(`/locations/gates/${gateId}/officers/${userId}`), { method: 'POST' }),
  unassignGateOfficer: (gateId: string, userId: string) => request(lq(`/locations/gates/${gateId}/officers/${userId}`), { method: 'DELETE' }),

  staffQrStatus: () => request('/users/me/staff-qr/status'),
  setStaffPin: (pin: string, confirmPin: string) => request('/users/me/staff-qr/pin', { method: 'POST', body: JSON.stringify({ pin, confirmPin }) }),
  unlockStaffQr: (pin: string) => request('/users/me/staff-qr/unlock', { method: 'POST', body: JSON.stringify({ pin }) }),
  resetStaffPin: (password: string, newPin?: string, confirmPin?: string) => request('/users/me/staff-qr/reset-pin', { method: 'POST', body: JSON.stringify({ password, newPin, confirmPin }) }),
  uploadStaffBadgePhoto: async (blob: Blob, filename = 'badge.jpg') => {
    const form = new FormData();
    form.append('photo', blob, filename);
    return request('/users/me/staff-qr/badge-photo', { method: 'POST', body: form });
  },
  clearStaffPin: (userId: string) => request(`/users/${userId}/clear-staff-pin`, { method: 'POST' }),
  attendanceAnalytics: (days?: number, from?: string, to?: string, organisationId?: string) => {
    const q = new URLSearchParams();
    if (days) q.set('days', String(days));
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    if (organisationId) q.set('organisationId', organisationId);
    return request(`/analytics/attendance?${q.toString()}`);
  },
  attendanceDrill: (params: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
    return request(`/analytics/attendance/drill?${q.toString()}`);
  },
  attendanceRegister: (params: Record<string, string | number | undefined | null>) =>
    request(`/analytics/attendance/register?${toQuery(params)}`),
  attendanceRegisterStaff: (id: string, params: Record<string, string | number | undefined | null> = {}) =>
    request(`/analytics/attendance/register/staff/${id}?${toQuery(params)}`),
  attendanceRegisterExport: async (params: Record<string, string | number | undefined | null>) => {
    const token = getToken();
    const res = await fetch(`${API_URL}/analytics/attendance/register/export?${toQuery(params)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || 'Export failed');
    }
    const cd = res.headers.get('content-disposition') || '';
    const name = /filename="?([^";]+)"?/i.exec(cd)?.[1] || 'vicit-attendance-register.csv';
    return { blob: await res.blob(), name };
  },
  reorderGate: (gateId: string, sequence: number) => request(lq(`/locations/gates/${gateId}/order`), { method: 'PATCH', body: JSON.stringify({ sequence }) }),
  checkpoints: () => request('/gate/checkpoints'),
  // v22 gate pass protocol
  passProtocol: () => request('/gate/pass-protocol'),
  setPassProtocol: (protocol: string) => request('/gate/pass-protocol', { method: 'PATCH', body: JSON.stringify({ protocol }) }),
  issuePassItem: (data: { visitorId: string; gateId?: string; tagNumber?: string; destination?: string; rfidUid?: string }) => request('/gate/pass-items', { method: 'POST', body: JSON.stringify(data) }),
  closePassItem: (id: string, status: 'RETURNED' | 'LOST', reason?: string) => request(`/gate/pass-items/${id}`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),
  outstandingPassItems: (gateId?: string) => request(`/gate/pass-items/outstanding${gateId ? `?gateId=${encodeURIComponent(gateId)}` : ''}`),
  passItemsForVisitors: (visitorIds: string[]) => request('/gate/pass-items/for-visitors', { method: 'POST', body: JSON.stringify({ visitorIds }) }),
  previewPasses: (visitorIds: string[]) => request('/gate/passes/preview', { method: 'POST', body: JSON.stringify({ visitorIds }) }),
  passesPdf: async (visitorIds: string[], mode: 'print' | 'download', destination?: string): Promise<{ blob: Blob; filename: string }> => {
    const token = getToken();
    const res = await fetch(`${API_URL}/gate/passes/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ visitorIds, mode, destination }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || 'Could not build the pass PDF');
    }
    const cd = res.headers.get('content-disposition') || '';
    const filename = /filename="([^"]+)"/.exec(cd)?.[1] || 'vicit-passes.pdf';
    return { blob: await res.blob(), filename };
  },
  uploadParticularImage: async (file: File) => { const form = new FormData(); form.append('image', file); return request('/gate/particular-image', { method: 'POST', body: form }); },
  checkpointHistory: (visitorId: string) => request(`/gate/history/${visitorId}`),
  returnParticular: (id: string) => request(`/gate/particulars/${id}/return`, { method: 'POST' }),
  resolveParticular: (id: string, data: any) => request(`/gate/particulars/${id}/resolve`, { method: 'POST', body: JSON.stringify(data) }),
  recordCheckpoint: (data: any) => request('/gate/checkpoint', { method: 'POST', body: JSON.stringify(data) }),
  hostArrivalResponse: (visitorId: string, available: boolean, waitMinutes?: number) => request(`/gate/host-response/${visitorId}`, { method: 'PATCH', body: JSON.stringify({ available, waitMinutes }) }),
  requestHostAvailability: (visitorId: string) => request(`/gate/host-prompt/${visitorId}`, { method: 'POST' }),
  startRing: (visitorId: string, direction: 'GATE_TO_HOST' | 'HOST_TO_GATE') =>
    request('/rings', { method: 'POST', body: JSON.stringify({ visitorId, direction }) }),
  startDispatchRing: (dispatchId: string, hostId: string, direction: 'GATE_TO_HOST' | 'HOST_TO_GATE' = 'GATE_TO_HOST') =>
    request('/rings', { method: 'POST', body: JSON.stringify({ dispatchId, hostId, direction }) }),
  ringSignal: (id: string, payload: any) => request(`/rings/${id}/signal`, { method: 'POST', body: JSON.stringify(payload) }),
  ringIceServers: () => request('/rings/ice-servers'),
  ringAction: (id: string, action: 'accept' | 'decline' | 'busy' | 'cancel' | 'hangup') =>
    request(`/rings/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
  ring: (id: string) => request(`/rings/${id}`),
  activeRing: () => request('/rings/active'),
  recentRings: () => request('/rings/recent'),
  ringCallback: (callId: string) => request('/rings/callback', { method: 'POST', body: JSON.stringify({ callId }) }),
  markExited: (visitorId: string, note: string) => request(`/gate/visitors/${visitorId}/mark-exited`, { method: 'POST', body: JSON.stringify({ note }) }),
  removeGatePoint: (gateId: string) => request(lq(`/locations/gates/${gateId}`), { method: 'DELETE' }),
  notificationStreamUrl: () => `${API_URL}/notifications/stream?token=${encodeURIComponent(getToken() || '')}`,
  setMyPreferences: (body: { notificationSound?: boolean }) => request('/users/me/preferences', { method: 'PATCH', body: JSON.stringify(body) }),
  ringStreamUrl: () => `${API_URL}/rings/stream?token=${encodeURIComponent(getToken() || '')}`,
  platformInvite: (id: string) => request(`/platform/invites/${id}`),
  exportCsv: (from?: string, to?: string, columns?: string[]) => {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    if (columns?.length) q.set('columns', columns.join(','));
    return request(`/reports/visits.csv?${q.toString()}`);
  },
  visitorHistory: (q: string) =>
    request(`/reports/history?q=${encodeURIComponent(q)}`),
  branding: () => request('/branding'),
  publicBranding: () => request('/branding/public'),
  updateBranding: (data: any) =>
    request('/branding', { method: 'PATCH', body: JSON.stringify(data) }),
  health: () => request('/health'),
  cleanupPhotos: () => request('/health/cleanup-photos', { method: 'POST' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  requestProfileEdit: (data: any) =>
    request('/users/me/profile-edit', { method: 'POST', body: JSON.stringify(data) }),
  listProfileEdits: (status?: string) => request(`/users/profile-edits${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  approvalsSummary: () => request('/users/approvals/summary'),
  myCustomFields: () => request('/users/custom-fields'),
  agencyCustomFields: (agencyId: string) => request(`/platform/agencies/${agencyId}/custom-fields`),
  createCustomField: (agencyId: string, data: any) => request(`/platform/agencies/${agencyId}/custom-fields`, { method: 'POST', body: JSON.stringify(data) }),
  updateCustomField: (id: string, data: any) => request(`/platform/custom-fields/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteCustomField: (id: string) => request(`/platform/custom-fields/${id}`, { method: 'DELETE' }),
  cancelInvite: (id: string, reason?: string) => request(`/invites/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
  postponeInvite: (id: string, expectedAt: string, note?: string) => request(`/invites/${id}/postpone`, { method: 'POST', body: JSON.stringify({ expectedAt, note }) }),
  confirmAvailability: (id: string) => request(`/invites/${id}/confirm-availability`, { method: 'POST' }),
  pendingIdentity: () => request('/invites/identity/pending'),
  reviewIdentity: (visitorId: string, confirm: boolean) => request(`/invites/visitors/${visitorId}/identity`, { method: 'POST', body: JSON.stringify({ confirm }) }),
  uploadGatePhoto: async (visitorId: string, blob: Blob) => { const form = new FormData(); form.append('photo', blob, 'gate-photo.jpg'); return request(`/gate/visitors/${visitorId}/gate-photo`, { method: 'POST', body: form }); },
  saveGateComment: (inviteId: string, comment: string) => request(`/gate/invites/${inviteId}/comment`, { method: 'PATCH', body: JSON.stringify({ comment }) }),
  requestIdentity: (visitorIds: string[]) => request('/gate/identity-request', { method: 'POST', body: JSON.stringify({ visitorIds }) }),
  reviewProfileEdit: (id: string, approve: boolean, note?: string) =>
    request(`/users/profile-edits/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ approve, note }),
    }),
  bulkReviewProfileEdits: (ids: string[], approve: boolean, note?: string) =>
    request('/users/profile-edits/bulk-review', {
      method: 'POST',
      body: JSON.stringify({ ids, approve, note }),
    }),
  unreadNotificationsCount: async () => {
    const list = await request('/notifications');
    return Array.isArray(list) ? list.filter((n: any) => !n.isRead).length : 0;
  },
  bulkUsers: (rows: any[]) =>
    request('/users/bulk', { method: 'POST', body: JSON.stringify({ rows }) }),
  resetUserPassword: (id: string) =>
    request(`/users/${id}/reset-password`, { method: 'POST' }),
  updateUser: (id: string, data: any) =>
    request(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  getUserById: (id: string) => request(`/users/${id}`),
  uploadLogo: async (file: File) => {
    const form = new FormData();
    form.append('logo', file);
    return request('/branding/logo', { method: 'POST', body: form });
  },
  platformBranding: () => request('/branding/platform'),
  updatePlatformBranding: (data: any) => request('/branding/platform', { method: 'PATCH', body: JSON.stringify(data) }),
  uploadLoginLogo: async (file: File) => { const form = new FormData(); form.append('logo', file); return request('/branding/login-logo', { method: 'POST', body: form }); },
  uploadLoginWatermark: async (file: File) => { const form = new FormData(); form.append('watermark', file); return request('/branding/login-watermark', { method: 'POST', body: form }); },
  directoryAgencies: () => request('/directory/agencies'),
  directoryHosts: (organisationId?: string, q?: string, contractorId?: string) =>
    request(`/directory/hosts?${toQuery({ organisationId, q, contractorId })}`),
  updateLoginAgencies: (agencies: any[]) => request('/branding/platform/agencies', { method: 'PATCH', body: JSON.stringify({ agencies }) }),
  contractors: (params: Record<string, string | number | undefined | null> = {}) => request(`/contractors?${toQuery(params)}`),
  contractor: (token: string) => request(`/contractors/by-token/${encodeURIComponent(token)}`),
  createContractor: (data: any) => request('/contractors', { method: 'POST', body: JSON.stringify(data) }),
  updateContractor: (id: string, data: any) => request(`/contractors/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  renewContractor: (id: string, data: any = {}) => request(`/contractors/${id}/renew`, { method: 'POST', body: JSON.stringify(data) }),
  terminateContractor: (id: string, data: any) => request(`/contractors/${id}/terminate`, { method: 'POST', body: JSON.stringify(data) }),
  reprintContractor: (id: string, email = false) => request(`/contractors/${id}/reprint`, { method: 'POST', body: JSON.stringify({ email }) }),
  uploadContractorPhoto: async (id: string, blob: Blob, filename = 'photo.jpg') => {
    const form = new FormData();
    form.append('photo', blob, filename);
    return request(`/contractors/${id}/photo`, { method: 'POST', body: form });
  },
  contractorCheckIn: (data: any) => request('/gate/contractor-entry', { method: 'POST', body: JSON.stringify(data) }),
  contractorCheckOut: (data: any) => request('/gate/contractor-exit', { method: 'POST', body: JSON.stringify(data) }),
  dispatches: (status?: string) => request(`/dispatches${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  dispatch: (id: string) => request(`/dispatches/${id}`),
  createDispatch: (data: any) => request('/dispatches', { method: 'POST', body: JSON.stringify(data) }),
  decideDispatch: (id: string, data: any) => request(`/dispatches/${id}/decide`, { method: 'POST', body: JSON.stringify(data) }),
  markDispatch: (id: string, status: string) => request(`/dispatches/${id}/mark`, { method: 'POST', body: JSON.stringify({ status }) }),
  uploadDispatchPhoto: async (blob: Blob, filename = 'photo.jpg') => {
    const form = new FormData();
    form.append('photo', blob, filename);
    return request('/dispatches/photo', { method: 'POST', body: form });
  },
  transferVisit: (visitorId: string, data: any) => request(`/invites/visitors/${visitorId}/transfer`, { method: 'POST', body: JSON.stringify(data) }),
  dispatchInbox: () => request('/dispatches/inbox'),
  acknowledgeDispatch: (id: string, data: any = {}) => request(`/dispatches/${id}/acknowledge`, { method: 'POST', body: JSON.stringify(data) }),
};

