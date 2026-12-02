'use client';

import type { ReactNode } from 'react';
import { checkpointByLine } from '@/lib/gateOfficers';

export { checkpointByLine, checkpointByLine as checkpointStamp } from '@/lib/gateOfficers';

export default function CheckpointRows({
  visits,
  renderExtra,
}: {
  visits?: any[];
  renderExtra?: (event: any) => ReactNode;
}) {
  if (!visits?.length) return null;
  return (
    <div className="space-y-2">
      {visits.map((event: any) => {
        const denied = event.decision === 'DENIED';
        const line = checkpointByLine(event);
        return (
          <div key={event.id || `${event.gateId}-${event.direction}-${event.occurredAt}`} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
            <b className="block text-xs text-slate-700">{event.gate?.name || 'Checkpoint'} · {event.direction === 'EXIT' ? 'Exit' : 'Entry'}</b>
            {line ? <p className={`mt-1 text-[11px] font-medium leading-snug ${denied ? 'text-rose-700' : 'text-emerald-700/90'}`}>{line}</p> : null}
            {renderExtra ? renderExtra(event) : null}
          </div>
        );
      })}
    </div>
  );
}
