'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const ROWS: Array<{ key: string; column: string; label: string; hint: string }> = [
  { key: 'globalRoles', column: 'featureGlobalRoles', label: 'Super Admin II and Super Gate Officer', hint: 'Off: these accounts cannot sign in and none can be created.' },
  { key: 'calls', column: 'featureCalls', label: 'In-app calls', hint: 'Gate-to-host calls inside Vicit.' },
  { key: 'guestSelfRegistration', column: 'guestSelfRegistration', label: 'Guest self-registration', hint: 'Guest page, invite and QR emails, resend.' },
  { key: 'identityReview', column: 'identityReview', label: 'Guest identity review', hint: 'Host confirms gate photos of guests with no contact.' },
  { key: 'dispatch', column: 'featureDispatch', label: 'Dispatch', hint: 'Menu hidden and API blocked when off.' },
  { key: 'attendance', column: 'featureAttendance', label: 'Attendance', hint: 'Staff QR and attendance.' },
  { key: 'contractors', column: 'featureContractors', label: 'Contractors', hint: 'Contractor records and gate entry.' },
  { key: 'rfid', column: 'rfidEnabled', label: 'RFID badges', hint: 'Allows the RFID tags gate-pass protocol.' },
  { key: 'manualExit', column: 'allowManualExit', label: 'Mark guest exited by hand', hint: 'Officer can close a visit with a note.' },
];

/** v36: Super Admin, platform-wide feature toggles (applies to every organisation). */
export default function FeatureSettings() {
  const [vals, setVals] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    api.platformBranding().then((s: any) => {
      const v: Record<string, boolean> = {};
      for (const r of ROWS) v[r.key] = typeof s?.[r.column] === 'boolean' ? s[r.column] : r.key !== 'rfid';
      setVals(v);
    }).catch(() => {});
  }, []);
  async function flip(key: string) {
    const next = !vals[key];
    setBusy(key); setMsg('');
    try {
      await api.updatePlatformBranding({ features: { [key]: next } });
      setVals((v) => ({ ...v, [key]: next }));
      window.dispatchEvent(new Event('vicit-brand-updated'));
    } catch (e: any) { setMsg(e?.message || 'Could not save'); }
    finally { setBusy(null); }
  }
  return (
    <section className="surface mt-4 space-y-3 p-4" data-testid="feature-settings">
      <div>
        <h3 className="font-semibold text-slate-900">Features</h3>
        <p className="text-xs text-slate-500">Platform-wide. Applies to every organisation.</p>
      </div>
      <div className="divide-y divide-slate-100">
        {ROWS.map((r) => (
          <button key={r.key} type="button" role="switch" aria-checked={!!vals[r.key]} disabled={busy === r.key} onClick={() => flip(r.key)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
            <span>
              <span className="block text-sm font-medium text-slate-800">{r.label}</span>
              <span className="block text-[11px] text-slate-500">{r.hint}</span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${vals[r.key] ? 'bg-emerald-500' : 'bg-slate-300'}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${vals[r.key] ? 'left-5' : 'left-0.5'}`} />
            </span>
          </button>
        ))}
      </div>
      {msg && <p className="text-xs text-rose-600">{msg}</p>}
    </section>
  );
}
