'use client';

import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';

const DEF = { red: '#e3242b', navy: '#1f3a8a', sky: '#2b9fe0', leaf: '#3fa34d' };
type Vals = { enabled: boolean | null; red: string; navy: string; sky: string; leaf: string };
const KEYS = ['red', 'navy', 'sky', 'leaf'] as const;
const cap = (k: string) => 'stripe' + k[0].toUpperCase() + k.slice(1);

function Editor({ title, hint, initial, allowInherit, onSave }: { title: string; hint: string; initial: Vals; allowInherit: boolean; onSave: (body: any) => Promise<void> }) {
  const [v, setV] = useState<Vals>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => setV(initial), [initial.enabled, initial.red, initial.navy, initial.sky, initial.leaf]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(reset = false) {
    setBusy(true); setMsg('');
    try {
      const body: any = { stripeEnabled: reset ? (allowInherit ? null : false) : v.enabled };
      for (const k of KEYS) body[cap(k)] = reset ? null : (v[k] || null);
      await onSave(body);
      setMsg('Saved');
      window.dispatchEvent(new Event('vicit-brand-updated'));
    } catch (e: any) { setMsg(e?.message || 'Could not save'); }
    finally { setBusy(false); }
  }
  const shown = (k: typeof KEYS[number]) => v[k] || DEF[k];
  return (
    <section className="surface mt-4 space-y-3 p-4" data-testid="stripe-editor">
      <div>
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={v.enabled === true} onChange={() => setV({ ...v, enabled: true })} /> Show</label>
        <label className="flex items-center gap-2"><input type="radio" checked={v.enabled === false} onChange={() => setV({ ...v, enabled: false })} /> Hide</label>
        {allowInherit && <label className="flex items-center gap-2"><input type="radio" checked={v.enabled === null} onChange={() => setV({ ...v, enabled: null })} /> Use platform default</label>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {KEYS.map((k) => (
          <label key={k} className="text-xs font-semibold capitalize text-slate-600">
            {k === 'leaf' ? 'Leaf line' : k}
            <span className="mt-1 flex items-center gap-2">
              <input type="color" value={shown(k)} onChange={(e) => setV({ ...v, [k]: e.target.value })} className="h-9 w-10 rounded border border-slate-200" />
              <input className="input !py-1.5 font-mono text-xs" value={v[k]} placeholder={DEF[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
            </span>
          </label>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-200" aria-hidden="true">
        <div style={{ height: 30, background: `linear-gradient(90deg, ${shown('red')} 0 33.4%, ${shown('navy')} 33.4% 66.7%, ${shown('sky')} 66.7% 100%)` }} />
        <div style={{ height: 15, background: shown('leaf') }} />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary !py-2 text-sm" disabled={busy} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save stripe'}</button>
        <button type="button" className="btn-ghost !py-2 text-sm" disabled={busy} onClick={() => save(true)}>Reset</button>
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
      </div>
    </section>
  );
}

/** v36: top stripe colours for this organisation; Super Admin also sets the platform default. */
export default function StripeEditor() {
  const isSa = getUser()?.role === 'SUPER_ADMIN';
  const [own, setOwn] = useState<Vals | null>(null);
  const [plat, setPlat] = useState<Vals | null>(null);
  const load = () => {
    api.branding().then((b: any) => {
      const o = b?.stripeOwn || {};
      setOwn({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
    }).catch(() => {});
    if (isSa) api.platformBranding().then((s: any) => setPlat({ enabled: !!s?.stripeEnabled, red: s?.stripeRed || '', navy: s?.stripeNavy || '', sky: s?.stripeSky || '', leaf: s?.stripeLeaf || '' })).catch(() => {});
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {own && <Editor title="Top stripe" hint="Your organisation's own stripe. Leave a colour blank to use the platform default." initial={own} allowInherit onSave={async (b) => { await api.updateBranding(b); load(); }} />}
      {isSa && plat && <Editor title="Top stripe: platform default" hint="Used by organisations that do not set their own." initial={plat} allowInherit={false} onSave={async (b) => { await api.updatePlatformBranding(b); load(); }} />}
    </>
  );
}
