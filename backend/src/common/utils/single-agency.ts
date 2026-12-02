/**
 * Deployment mode. Multi-organisation is the default.
 * DEPLOYMENT_MODE=SINGLE_AGENCY turns on the standalone (one agency) behaviour: no creating agencies,
 * no shared sites, no agency switcher on the login page, lists scoped to the one agency.
 * The agency is SINGLE_AGENCY_CODE (falls back to ORGANIZATION_CODE, but only in SINGLE_AGENCY mode).
 * ORGANIZATION_CODE alone never switches the app to single-agency.
 */
export function deploymentMode(): 'MULTI_ORG' | 'SINGLE_AGENCY' {
  return String(process.env.DEPLOYMENT_MODE || 'MULTI_ORG').trim().toUpperCase() === 'SINGLE_AGENCY' ? 'SINGLE_AGENCY' : 'MULTI_ORG';
}

export function singleAgencyCode(): string | null {
  if (deploymentMode() !== 'SINGLE_AGENCY') return null;
  const v = String(process.env.SINGLE_AGENCY_CODE || process.env.ORGANIZATION_CODE || '').trim().toUpperCase().slice(0, 16);
  return v || null;
}

export function isSingleAgency() {
  return !!singleAgencyCode();
}
