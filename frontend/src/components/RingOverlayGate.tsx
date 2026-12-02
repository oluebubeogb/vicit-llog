'use client';

import RingOverlay from '@/components/RingOverlay';
import { useBrand } from '@/components/BrandProvider';

/** v36: in-app calls are a platform toggle. Off = no overlay, no polling. */
export default function RingOverlayGate() {
  const { brand } = useBrand();
  if ((brand as any)?.features?.calls === false) return null;
  return <RingOverlay />;
}
