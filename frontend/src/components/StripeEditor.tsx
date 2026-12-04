'use client';

import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { buildStripeSaveBody, joinStripe, splitStripe, stripeHidden, type StripeVals } from '@/lib/stripe';
import { Notice } from '@/components/ui/Bits';

const DEF = { red: '#e3242b', navy: '#1f3a8a', sky: '#2b9fe0', leaf: '#3fa34d' };
type Colours = { red: string; navy: string; sky: string; leaf: string };
const KEYS = ['red', 'navy', 'sky', 'leaf'] as const;

function Editor({
  title,
  hint,
  initial,
  allowInherit,
  platformOn,
  fallback,
  scope,
  onSave,
}: {
  title: string;
  hint: string;
  initial: StripeVals;
  allowInherit: boolean;
  platformOn?: boolean;
  fallback?: Colours;
  scope: 'agency' | 'platform';
  onSave: (body: Record<string, string | boolean | null>) => Promise<any>;
}) {
  const [v, setV] = useState<StripeVals>(initial);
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
    if (scope === 'agency' && o) setV({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
    else if (saved && 'stripeEnabled' in saved) {
      setV({ enabled: saved.stripeEnabled ?? null, red: saved.stripeRed || '', navy: saved.stripeNavy || '', sky: saved.stripeSky || '', leaf: saved.stripeLeaf || '' });
    }
  }
  function successText(reset: boolean, inherit: boolean, enabled: boolean | null) {
    if (scope === 'platform') {
      if (reset) return 'Reset to the built-in colours. The stripe stays hidden until you choose Show.';
      return enabled
        ? 'Saved. Agencies that have not set their own stripe will show this.'
        : 'Saved. Agencies that have not set their own stripe will not show a stripe.';
    }
    if (inherit) {
      return platformOn
        ? 'Saved. This agency now uses the platform default.'
        : 'Saved. This agency now uses the platform default, which is currently off, so the stripe stays hidden until that default is turned on or you choose Show.';
    }
    return enabled ? 'Saved. This stripe is on for your agency.' : 'Saved. The stripe is hidden for your agency.';
  }
  async function save(reset = false) {
    setBusy(true);
    setMsg(null);
    const inherit = allowInherit && (reset || v.enabled === null);
    const body = buildStripeSaveBody(v, { reset, allowInherit });
    try {
      const saved = await onSave(body);
      applySaved(saved);
      setMsg({ tone: 'success', text: successText(reset, inherit, body.stripeEnabled as boolean | null) });
      window.dispatchEvent(new Event('vicit-brand-updated'));
    } catch (e: any) {
      setMsg({ tone: 'error', text: e?.message || 'Could not save' });
    } finally {
      setBusy(false);
    }
  }
  const shown = (k: (typeof KEYS)[number]) => v[k] || fallback?.[k] || DEF[k];
  // editing a colour while following the platform default switches to Show, so the change is saved as this agency's stripe
  const setColour = (k: (typeof KEYS)[number], val: string) => setV((p) => ({ ...p, [k]: val, enabled: p.enabled === null ? true : p.enabled }));
  const setOpacity = (k: (typeof KEYS)[number], pct: number) => setColour(k, joinStripe(splitStripe(v[k], shown(k)).rgb, pct));
  return (
    <section className="surface mt-4 space-y-3 p-4" data-testid="stripe-editor" data-stripe-scope={scope}>
      <div>
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">
          {hint}
          {allowInherit && v.enabled === null ? ` Platform default is ${platformOn ? 'on' : 'off'}.` : ''}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name={`stripe-visibility-${scope}`} checked={v.enabled === true} onChange={() => setV({ ...v, enabled: true })} /> Show
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name={`stripe-visibility-${scope}`} checked={v.enabled === false} onChange={() => setV({ ...v, enabled: false })} /> Hide
        </label>
        {allowInherit && (
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name={`stripe-visibility-${scope}`}
              data-testid="stripe-use-platform"
              checked={v.enabled === null}
              onChange={() => setV({ enabled: null, red: '', navy: '', sky: '', leaf: '' })}
            />{' '}
            Use platform default
          </label>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {KEYS.map((k) => {
          const sp = splitStripe(v[k], shown(k));
          return (
            <div key={k} className="text-xs font-semibold capitalize text-slate-600">
              {k === 'leaf' ? 'Leaf line' : k}
              <span className="mt-1 flex items-center gap-2">
                <input type="color" aria-label={`${k} colour`} value={sp.rgb} onChange={(e) => setColour(k, joinStripe(e.target.value, sp.pct))} className="h-9 w-10 rounded border border-slate-200" />
                <input className="input !py-1.5 font-mono text-xs" value={v[k]} placeholder={shown(k)} maxLength={9} onChange={(e) => setColour(k, e.target.value.trim())} />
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
            {(['red', 'navy', 'sky'] as const).filter((k) => !stripeHidden(shown(k))).map((k) => (
              <div key={k} style={{ flex: 1, background: shown(k) }} />
            ))}
          </div>
        )}
        {!stripeHidden(shown('leaf')) && <div style={{ height: 15, background: shown('leaf') }} />}
      </div>
      {allowInherit && v.enabled === null && !platformOn && (
        <p className="text-xs text-slate-500">The platform default is off, so people in this agency will not see a stripe until a super admin turns it on, or you choose Show.</p>
      )}
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary !py-2 text-sm" disabled={busy} onClick={() => save(false)}>
          {busy ? 'Saving…' : 'Save stripe'}
        </button>
        <button type="button" className="btn-ghost !py-2 text-sm" disabled={busy} onClick={() => save(true)}>
          Reset
        </button>
      </div>
      {msg && (
        <div className="fixed inset-x-0 bottom-20 z-[80] flex justify-center px-4 lg:bottom-8">
          <div className="w-full max-w-md">
            <Notice tone={msg.tone} onClose={() => setMsg(null)}>
              {msg.text}
            </Notice>
          </div>
        </div>
      )}
    </section>
  );
}

function coloursOf(src: any): Colours {
  return {
    red: src?.red || DEF.red,
    navy: src?.navy || DEF.navy,
    sky: src?.sky || DEF.sky,
    leaf: src?.leaf || DEF.leaf,
  };
}

/**
 * Agency admins edit their own agency's stripe (Show, Hide, or use the platform default).
 * Super Admin edits one stripe: the platform default used by agencies that have not set their own.
 */
export default function StripeEditor() {
  const role = getUser()?.role;
  const isSa = role === 'SUPER_ADMIN';
  const isAdmin = role === 'ADMIN';
  const [own, setOwn] = useState<StripeVals | null>(null);
  const [plat, setPlat] = useState<StripeVals | null>(null);
  const [platOn, setPlatOn] = useState(false);
  const [fallback, setFallback] = useState<Colours>(DEF);

  useEffect(() => {
    if (isSa) {
      api
        .platformBranding()
        .then((s: any) => {
          setPlatOn(!!s?.stripeEnabled);
          setPlat({ enabled: !!s?.stripeEnabled, red: s?.stripeRed || '', navy: s?.stripeNavy || '', sky: s?.stripeSky || '', leaf: s?.stripeLeaf || '' });
        })
        .catch(() => {});
      return;
    }
    if (!isAdmin) return;
    api
      .branding()
      .then((b: any) => {
        const o = b?.stripeOwn || {};
        setPlatOn(!!b?.stripePlatformEnabled);
        setFallback(coloursOf(b?.stripePlatform));
        setOwn({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
      })
      .catch(() => {});
  }, [isSa, isAdmin]);

  if (isSa && plat) {
    return (
      <Editor
        title="Top stripe"
        hint="Platform default. Any agency that has not set its own stripe uses this."
        initial={plat}
        allowInherit={false}
        scope="platform"
        onSave={async (body) => {
          const s = await api.updatePlatformBranding(body);
          setPlatOn(!!s?.stripeEnabled);
          setPlat({ enabled: !!s?.stripeEnabled, red: s?.stripeRed || '', navy: s?.stripeNavy || '', sky: s?.stripeSky || '', leaf: s?.stripeLeaf || '' });
          return s;
        }}
      />
    );
  }
  if (isAdmin && own) {
    return (
      <Editor
        title="Top stripe"
        hint="Your agency's stripe, shown to everyone in this agency. Leave a colour blank to keep the platform default for that band."
        initial={own}
        allowInherit
        platformOn={platOn}
        fallback={fallback}
        scope="agency"
        onSave={async (body) => {
          const saved = await api.updateBranding(body);
          const o = saved?.stripeOwn || {};
          if (typeof saved?.stripePlatformEnabled === 'boolean') setPlatOn(!!saved.stripePlatformEnabled);
          if (saved?.stripePlatform) setFallback(coloursOf(saved.stripePlatform));
          setOwn({ enabled: o.enabled ?? null, red: o.red || '', navy: o.navy || '', sky: o.sky || '', leaf: o.leaf || '' });
          return saved;
        }}
      />
    );
  }
  return null;
}
