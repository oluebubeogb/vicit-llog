'use client';

import { useEffect } from 'react';
import { useBrand } from '@/components/BrandProvider';

/** v36: four-band top stripe, per organisation (own colours, platform default). Off unless enabled. */
export default function TopStripe() {
  const { brand } = useBrand();
  const on = !!(brand as any)?.stripeEnabled;
  useEffect(() => {
    document.documentElement.style.setProperty('--stripe-total', on ? '45px' : '0px');
    return () => { document.documentElement.style.setProperty('--stripe-total', '0px'); };
  }, [on]);
  if (!on) return null;
  const b: any = brand;
  return (
    <div
      className="vicit-stripe"
      aria-hidden="true"
      data-testid="top-stripe"
      style={{
        background: `linear-gradient(90deg, ${b.stripeRed} 0 33.4%, ${b.stripeNavy} 33.4% 66.7%, ${b.stripeSky} 66.7% 100%)`,
        borderBottom: `15px solid ${b.stripeLeaf}`,
      }}
    />
  );
}
