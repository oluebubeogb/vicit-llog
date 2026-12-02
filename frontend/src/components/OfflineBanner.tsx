'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { api } from '@/lib/api';

/** v35.2: fixed 100px badge, top-right below the stripe, until the server is reachable again. */
export default function OfflineBanner() {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const onApi = (e: Event) => setDown(!(e as CustomEvent).detail?.up);
    const onOffline = () => setDown(true);
    const onOnline = () => { api.health().catch(() => {}); };
    window.addEventListener('vicit:api', onApi);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setDown(true);
    return () => {
      window.removeEventListener('vicit:api', onApi);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);
  // While down, retry quietly every 10 s so the badge clears by itself.
  useEffect(() => {
    if (!down) return;
    const t = window.setInterval(() => { api.health().then(() => setDown(false)).catch(() => {}); }, 10000);
    return () => window.clearInterval(t);
  }, [down]);
  if (!down) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="pointer-events-none fixed z-[80] flex h-[100px] w-[100px] flex-col items-center justify-center rounded-full bg-slate-900/85 text-white shadow-[0_10px_28px_-8px_rgb(15_23_42/0.55)] ring-1 ring-white/15 backdrop-blur-md"
      style={{ top: 'calc(var(--stripe-total,0px) + env(safe-area-inset-top, 0px) + 5.25rem)', right: 16 }}
    >
      <WifiOff size={32} strokeWidth={2.25} aria-hidden="true" />
      <span className="mt-1 text-[11px] font-semibold tracking-wide">Offline</span>
    </div>
  );
}
