'use client';

import { useEffect, useState } from 'react';
import { Check, IdCard, Loader2, Tag, Ban, Nfc } from 'lucide-react';
import { api } from '@/lib/api';
import { useBrand } from '@/components/BrandProvider';
import { PROTOCOL_OPTIONS, type GatePassProtocol } from '@/components/GatePass';

const ICON: Record<GatePassProtocol, any> = { PLAIN_TAGS: Tag, PRINTED_PASS: IdCard, NONE: Ban, RFID_TAGS: Nfc };

/** Gate pass protocol (one platform-wide choice; Super Admin edits, others read).
 *  `bare` drops the card + heading so it can sit inside a Branding <Section>. */
export default function GatePassProtocolSetting({ editable, bare = false }: { editable: boolean; bare?: boolean }) {
  const { brand } = useBrand();
  const rfidOn = (brand as any)?.features?.rfid === true;
  const [current, setCurrent] = useState<GatePassProtocol | null>(null);
  const [pick, setPick] = useState<GatePassProtocol | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  useEffect(() => { api.passProtocol().then((r: any) => { setCurrent(r.protocol); setPick(r.protocol); }).catch(() => setCurrent('NONE')); }, []);
  const save = async () => {
    if (!pick) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.setPassProtocol(pick);
      setCurrent(r.protocol);
      setMsg({ tone: 'ok', text: `Saved. All gates now use ${PROTOCOL_OPTIONS.find((o) => o.v === r.protocol)?.short.toLowerCase()}.${r.outstanding ? ` ${r.outstanding} still to be returned.` : ''}` });
    } catch (e: any) { setMsg({ tone: 'err', text: e?.message || 'Could not save' }); }
    finally { setBusy(false); }
  };
  return (
    <section className={bare ? 'space-y-3' : 'surface animate-in space-y-3'} data-testid="gate-pass-protocol-setting">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {!bare && <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><IdCard size={16} className="text-brand-600" /> Gate pass</h2>}
          <p className="mt-0.5 text-xs text-slate-500">Applies to all agencies.</p>
        </div>
        {current && <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700">Live: {PROTOCOL_OPTIONS.find((o) => o.v === current)?.short}</span>}
      </div>
      {!current ? <div className="flex justify-center py-6"><Loader2 className="animate-spin text-slate-400" /></div> : (
        <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label="Gate pass protocol">
          {PROTOCOL_OPTIONS.filter((o) => o.v !== 'RFID_TAGS' || rfidOn || current === 'RFID_TAGS').map((o) => {
            const Icon = ICON[o.v];
            const on = pick === o.v;
            return (
              <button key={o.v} type="button" role="radio" aria-checked={on} disabled={!editable} onClick={() => setPick(o.v)}
                className={`group relative flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left transition ${on ? 'border-brand-400 bg-gradient-to-br from-brand-50 to-white shadow-soft ring-2 ring-brand-200' : 'border-slate-200 bg-white hover:border-slate-300'} ${editable ? '' : 'cursor-default'}`}>
                <span className="flex w-full items-center gap-2">
                  <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}><Icon size={17} /></span>
                  <b className="flex-1 text-sm text-slate-900">{o.title}</b>
                  {on && <Check size={16} className="text-brand-600" />}
                </span>
                <span className="text-[11.5px] leading-relaxed text-slate-600">{o.body}</span>
              </button>
            );
          })}
        </div>
      )}
      {msg && <p className={`rounded-xl px-3 py-2 text-xs font-medium ${msg.tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</p>}
      {editable ? (
        <div className="flex items-center justify-end gap-2">
          {pick !== current && <button type="button" className="btn-quiet !py-2 text-xs" onClick={() => setPick(current)}>Cancel</button>}
          <button type="button" className="btn-primary !py-2 text-sm" disabled={busy || !pick || pick === current} onClick={save} data-testid="save-pass-protocol">{busy ? 'Saving…' : 'Save gate pass'}</button>
        </div>
      ) : <p className="text-[11px] text-slate-400">Set by Super Admin.</p>}
    </section>
  );
}
