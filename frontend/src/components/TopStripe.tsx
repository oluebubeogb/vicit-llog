'use client';

import { useEffect } from 'react';
import { useBrand } from '@/components/BrandProvider';
import { STRIPE_DEFAULTS, stripeHidden } from '@/lib/stripe';

/**
 * v36: four-band top stripe, per organisation (own colours, else platform default). Off unless enabled.
 * v36.1: a colour with opacity 0 (#RRGGBB00) is not rendered and takes no height.
 */
export default function TopStripe() {
  const { brand } = useBrand();
  const b: any = brand || {};
  const enabled = !!b.stripeEnabled;
  const bands = ([
    b.stripeRed || STRIPE_DEFAULTS.red,
    b.stripeNavy || STRIPE_DEFAULTS.navy,
    b.stripeSky || STRIPE_DEFAULTS.sky,
  ] as string[]).filter((c) => !stripeHidden(c));
  const leaf: string = b.stripeLeaf || STRIPE_DEFAULTS.leaf;
  const leafOn = !stripeHidden(leaf);
  const bandH = enabled && bands.length ? 30 : 0;
  const leafH = enabled && leafOn ? 15 : 0;
  const total = bandH + leafH;
  useEffect(() => {
    document.documentElement.style.setProperty('--stripe-total', `${total}px`);
    return () => { document.documentElement.style.setProperty('--stripe-total', '0px'); };
  }, [total]);
  if (!total) return null;
  return (
    <div
      className="vicit-stripe"
      aria-hidden="true"
      data-testid="top-stripe"
      style={{ height: total }}
    >
      {bandH > 0 && (
        <div style={{ display: 'flex', height: bandH }}>
          {bands.map((c, i) => <div key={i} style={{ flex: 1, background: c }} />)}
        </div>
      )}
      {leafH > 0 && <div style={{ height: leafH, background: leaf }} />}
    </div>
  );
}
