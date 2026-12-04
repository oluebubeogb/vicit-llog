'use client';

import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { joinStripe, splitStripe, stripeHidden } from '@/lib/stripe';
import { Notice } from '@/components/ui/Bits';

const DEF = { red: '#e3242b', navy: '#1f3a8a', sky: '#2b9fe0', leaf: '#3fa34d' };
type Vals = { enabled: boolean | null; red: string; navy: string; sky: string; leaf: string };
const KEYS = ['red', 'navy', 'sky', 'leaf'] as const;
const cap = (k: string) => 'stripe' + k[0].toUpperCase() + k.slice(1);

function Editor({ title, hint, initial, allowInherit, platformOn, onSave }: { title: string; hint: string; initial: Vals; allowInherit: boolean; platformOn?: boolean; onSave: (body: any) => Promise<any> }) {
  const [v, setV] = useState<Vals>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'warn'; text: string } | null>(null);
  useEffect(() => setV(initial), [initial.enabled, initial.red, initial.navy, initial.sky, initial.leaf]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!msg || msg.tone === 'error') return;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);
  function applySaved(saved: any) {
    const o = saved?.stripeOwn;
    if (o) setV({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
    else if (saved && 'stripeEnabled' in saved) {
      setV({ enabled: saved.stripeEnabled ?? null, red: saved.stripeRed || '', navy: saved.stripeNavy || '', sky: saved.stripeSky || '', leaf: saved.stripeLeaf || '' });
    }
  }
  async function save(reset = false) {
    setBusy(true); setMsg(null);
    const enabled = reset ? (allowInherit ? null : false) : v.enabled;
    if (!reset && allowInherit && enabled === null) {
      setMsg({ tone: 'warn', text: platformOn ? 'Already using the platform default.' : 'Platform default is off. Choose Show to turn the stripe on for this agency.' });
      setBusy(false);
      return;
    }
    try {
      const body: any = { stripeEnabled: enabled };
      for (const k of KEYS) body[cap(k)] = reset ? null : (v[k] || null);
      const saved = await onSave(body);
      applySaved(saved);
      const on = enabled === true || (enabled === null && !!platformOn);
      setMsg({
        tone: 'success',
        text: reset
          ? (platformOn ? 'Reset to the platform default.' : 'Reset to the platform default. The stripe stays hidden until that default is on, or you choose Show.')
          : (on ? 'Saved. The stripe is on for this agency.' : 'Saved. The stripe is hidden.'),
      });
      window.dispatchEvent(new Event('vicit-brand-updated'));
    } catch (e: any) { setMsg({ tone: 'error', text: e?.message || 'Could not save' }); }
    finally { setBusy(false); }
  }
  const shown = (k: typeof KEYS[number]) => v[k] || DEF[k];
  // editing a colour on an org that follows the platform default switches it to Show, so the change is visible
  const setColour = (k: typeof KEYS[number], val: string) => setV((p) => ({ ...p, [k]: val, enabled: p.enabled === null ? true : p.enabled }));
  const setOpacity = (k: typeof KEYS[number], pct: number) => setColour(k, joinStripe(splitStripe(v[k], DEF[k]).rgb, pct));
  return (
    <section className="surface mt-4 space-y-3 p-4" data-testid="stripe-editor">
      <div>
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{hint}{allowInherit && v.enabled === null ? ` Platform default is ${platformOn ? 'on' : 'off'}.` : ''}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={v.enabled === true} onChange={() => setV({ ...v, enabled: true })} /> Show</label>
        <label className="flex items-center gap-2"><input type="radio" checked={v.enabled === false} onChange={() => setV({ ...v, enabled: false })} /> Hide</label>
        {allowInherit && <label className="flex items-center gap-2"><input type="radio" checked={v.enabled === null} onChange={() => setV({ ...v, enabled: null })} /> Use platform default</label>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {KEYS.map((k) => {
          const sp = splitStripe(v[k], DEF[k]);
          return (
            <div key={k} className="text-xs font-semibold capitalize text-slate-600">
              {k === 'leaf' ? 'Leaf line' : k}
              <span className="mt-1 flex items-center gap-2">
                <input type="color" aria-label={`${k} colour`} value={sp.rgb} onChange={(e) => setColour(k, joinStripe(e.target.value, sp.pct))} className="h-9 w-10 rounded border border-slate-200" />
                <input className="input !py-1.5 font-mono text-xs" value={v[k]} placeholder={DEF[k]} maxLength={9} onChange={(e) => setColour(k, e.target.value.trim())} />
              </span>
              <span className="mt-1 flex items-center gap-2 normal-case">
                <input type="range" min={0} max={100} aria-label={`${k} opacity`} value={sp.pct} onChange={(e) => setOpacity(k, Number(e.target.value))} className="w-full" />
                <span className="w-10 text-right font-mono">{sp.pct}%</span>
              </span>
              {sp.pct === 0 && <span className="block font-normal normal-case text-slate-400">Hidden</span>}
            </div>
          );
        })}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-200" aria-hidden="true">
        {(['red', 'navy', 'sky'] as const).some((k) => !stripeHidden(shown(k))) && (
          <div style={{ display: 'flex', height: 30 }}>
            {(['red', 'navy', 'sky'] as const).filter((k) => !stripeHidden(shown(k))).map((k) => <div key={k} style={{ flex: 1, background: shown(k) }} />)}
          </div>
        )}
        {!stripeHidden(shown('leaf')) && <div style={{ height: 15, background: shown('leaf') }} />}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary !py-2 text-sm" disabled={busy} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save stripe'}</button>
        <button type="button" className="btn-ghost !py-2 text-sm" disabled={busy} onClick={() => save(true)}>Reset</button>
      </div>
      {msg && (
        <div className="fixed inset-x-0 bottom-20 z-[80] flex justify-center px-4 lg:bottom-8">
          <div className="w-full max-w-md">
            <Notice tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Notice>
          </div>
        </div>
      )}
    </section>
  );
}

/** v36: top stripe colours for this organisation; Super Admin also sets the platform default. */
export default function StripeEditor() {
  const isSa = getUser()?.role === 'SUPER_ADMIN';
  const [own, setOwn] = useState<Vals | null>(null);
  const [plat, setPlat] = useState<Vals | null>(null);
  const [platOn, setPlatOn] = useState(false);
  const load = () => {
    api.branding().then((b: any) => {
      const o = b?.stripeOwn || {};
      setPlatOn(!!b?.stripePlatformEnabled);
      setOwn({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
    }).catch(() => {});
    if (isSa) api.platformBranding().then((s: any) => setPlat({ enabled: !!s?.stripeEnabled, red: s?.stripeRed || '', navy: s?.stripeNavy || '', sky: s?.stripeSky || '', leaf: s?.stripeLeaf || '' })).catch(() => {});
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {own && <Editor title="Top stripe" hint="Your organisation's own stripe. Leave a colour blank to use the platform default." initial={own} allowInherit platformOn={platOn} onSave={async (b) => {
        const saved = await api.updateBranding(b);
        const o = saved?.stripeOwn || {};
        setOwn({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
        if (typeof saved?.stripePlatformEnabled === 'boolean') setPlatOn(!!saved.stripePlatformEnabled);
        return saved;
      }} />}
      {isSa && plat && <Editor title="Top stripe: platform default" hint="Used by organisations that do not set their own." initial={plat} allowInherit={false} onSave={async (b) => {
        const s = await api.updatePlatformBranding(b);
        setPlat({ enabled: !!s?.stripeEnabled, red: s?.stripeRed || '', navy: s?.stripeNavy || '', sky: s?.stripeSky || '', leaf: s?.stripeLeaf || '' });
        setPlatOn(!!s?.stripeEnabled);
        return s;
      }} />}
    </>
  );
}
