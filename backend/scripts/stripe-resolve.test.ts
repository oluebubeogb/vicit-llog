/**
 * Top-stripe resolution. No database.
 * Run: npm run test:stripe
 *
 * An agency's stored stripe wins when a field is set. Otherwise the platform default is used,
 * then the built-in palette. Platform roles resolve with org=null so they see that default.
 * Only an agency admin may write an organisation stripe; only a super admin may write the default.
 */
import * as assert from 'assert';
import { buildStripeSaveBody } from '../../frontend/src/lib/stripe';
import {
  assertAgencyStripeWrite,
  canEditAgencyStripe,
  canEditPlatformStripe,
  DEFAULT_STRIPE,
  platformStripeView,
  resolveStripe,
  stripeData,
} from '../src/modules/branding/stripe';

const palette = DEFAULT_STRIPE;
const platformOn = {
  stripeEnabled: true,
  stripeRed: '#aa0000',
  stripeNavy: null,
  stripeSky: '#0000aa',
  stripeLeaf: '#00aa00',
};

function applyOrg(org: Record<string, any>, body: Record<string, any>) {
  const data: Record<string, any> = {};
  stripeData(body, data, true);
  return { ...org, ...data };
}

const blankOrg = { stripeEnabled: null, stripeRed: null, stripeNavy: null, stripeSky: null, stripeLeaf: null };

assert.strictEqual(canEditAgencyStripe('ADMIN'), true);
assert.strictEqual(canEditAgencyStripe('SUPER_ADMIN'), false);
assert.strictEqual(canEditAgencyStripe('GLOBAL_ADMIN'), false);
assert.strictEqual(canEditAgencyStripe('STAFF'), false);
assert.strictEqual(canEditAgencyStripe('GATE'), false);
assert.strictEqual(canEditPlatformStripe('SUPER_ADMIN'), true);
assert.strictEqual(canEditPlatformStripe('ADMIN'), false);
assert.strictEqual(canEditPlatformStripe('GLOBAL_ADMIN'), false);

assert.doesNotThrow(() => assertAgencyStripeWrite('ADMIN', { stripeEnabled: true, stripeRed: '#112233' }));
assert.doesNotThrow(() => assertAgencyStripeWrite('SUPER_ADMIN', { name: 'Defence Headquarters' }));
assert.throws(() => assertAgencyStripeWrite('SUPER_ADMIN', { stripeEnabled: true }), /agency admin/);
assert.throws(() => assertAgencyStripeWrite('GLOBAL_ADMIN', { stripeRed: '#112233' }), /agency admin/);
assert.throws(() => assertAgencyStripeWrite('STAFF', { stripeEnabled: false }), /agency admin/);

// Unset agency follows the platform default, then the built-in palette.
{
  const resolved = resolveStripe(blankOrg, platformOn);
  assert.strictEqual(resolved.stripeEnabled, true);
  assert.strictEqual(resolved.stripeRed, '#aa0000');
  assert.strictEqual(resolved.stripeNavy, palette.stripeNavy);
  assert.strictEqual(resolved.stripeSky, '#0000aa');
  assert.strictEqual(resolved.stripeLeaf, '#00aa00');
}

// Platform identity ignores an organisation override.
{
  const org = { stripeEnabled: false, stripeRed: '#111111', stripeNavy: '#222222', stripeSky: '#333333', stripeLeaf: '#444444' };
  const resolved = resolveStripe(null, platformOn);
  assert.strictEqual(resolved.stripeEnabled, true);
  assert.strictEqual(resolved.stripeRed, '#aa0000');
  assert.notStrictEqual(resolved.stripeRed, org.stripeRed);
  const view = platformStripeView(platformOn);
  assert.strictEqual(view.enabled, true);
  assert.strictEqual(view.navy, palette.stripeNavy);
}

// Explicit Hide on the agency wins over a platform default that is on.
{
  const body = buildStripeSaveBody({ enabled: false, red: '#112233', navy: '', sky: '', leaf: '' }, { allowInherit: true });
  assert.strictEqual(body.stripeEnabled, false);
  assert.strictEqual(body.stripeRed, '#112233');
  assert.strictEqual(body.stripeNavy, null);
  const resolved = resolveStripe(applyOrg(blankOrg, body), platformOn);
  assert.strictEqual(resolved.stripeEnabled, false);
  assert.strictEqual(resolved.stripeRed, '#112233');
  assert.strictEqual(resolved.stripeNavy, palette.stripeNavy);
  assert.strictEqual(resolved.stripeSky, '#0000aa');
}

// Show with a blank band keeps that band on the platform default.
{
  const body = buildStripeSaveBody({ enabled: true, red: '#112233', navy: '', sky: '', leaf: '#445566' }, { allowInherit: true });
  const resolved = resolveStripe(applyOrg(blankOrg, body), platformOn);
  assert.strictEqual(resolved.stripeEnabled, true);
  assert.strictEqual(resolved.stripeRed, '#112233');
  assert.strictEqual(resolved.stripeNavy, palette.stripeNavy);
  assert.strictEqual(resolved.stripeSky, '#0000aa');
  assert.strictEqual(resolved.stripeLeaf, '#445566');
}

// "Use platform default" and Reset clear the agency override, even if the form still holds colours.
{
  const filled = { enabled: null as boolean | null, red: '#112233', navy: '#000000', sky: '#000000', leaf: '#000000' };
  const useDefault = buildStripeSaveBody(filled, { allowInherit: true });
  const reset = buildStripeSaveBody({ ...filled, enabled: true }, { reset: true, allowInherit: true });
  for (const body of [useDefault, reset]) {
    assert.deepStrictEqual(body, {
      stripeEnabled: null,
      stripeRed: null,
      stripeNavy: null,
      stripeSky: null,
      stripeLeaf: null,
    });
    const resolved = resolveStripe(applyOrg({ ...blankOrg, stripeEnabled: true, stripeRed: '#999999' }, body), platformOn);
    assert.strictEqual(resolved.stripeEnabled, true);
    assert.strictEqual(resolved.stripeRed, '#aa0000');
  }
}

// Platform editor reset stores the built-in palette and turns the default off. It cannot inherit.
{
  const body = buildStripeSaveBody({ enabled: true, red: '#112233', navy: '#222222', sky: '#333333', leaf: '#444444' }, { reset: true, allowInherit: false });
  assert.strictEqual(body.stripeEnabled, false);
  assert.strictEqual(body.stripeRed, null);
  const data: Record<string, any> = {};
  stripeData(body, data, false);
  assert.strictEqual(data.stripeEnabled, false);
  assert.strictEqual(data.stripeRed, palette.stripeRed);
  assert.strictEqual(data.stripeLeaf, palette.stripeLeaf);
  const resolved = resolveStripe(null, data);
  assert.strictEqual(resolved.stripeEnabled, false);
  assert.strictEqual(resolved.stripeRed, palette.stripeRed);
}

// A platform Show with one colour leaves the other bands on the built-in palette.
{
  const body = buildStripeSaveBody({ enabled: true, red: '#abcdef', navy: '', sky: '', leaf: '' }, { allowInherit: false });
  const data: Record<string, any> = {};
  stripeData(body, data, false);
  assert.strictEqual(data.stripeEnabled, true);
  assert.strictEqual(data.stripeRed, '#abcdef');
  assert.strictEqual(data.stripeNavy, palette.stripeNavy);
  const resolved = resolveStripe(blankOrg, data);
  assert.strictEqual(resolved.stripeEnabled, true);
  assert.strictEqual(resolved.stripeSky, palette.stripeSky);
}

// Colour normalisation: short hex, opaque alpha stripped, translucent alpha kept.
{
  const data: Record<string, any> = {};
  stripeData({ stripeRed: '#abc', stripeNavy: '#112233FF', stripeSky: '#11223380', stripeLeaf: '#abcd' }, data, true);
  assert.strictEqual(data.stripeRed, '#aabbcc');
  assert.strictEqual(data.stripeNavy, '#112233');
  assert.strictEqual(data.stripeSky, '#11223380');
  assert.strictEqual(data.stripeLeaf, '#aabbccdd');
  assert.throws(() => stripeData({ stripeRed: 'red' }, {}, true), /hex colour/);
  const cleared: Record<string, any> = {};
  stripeData({ stripeRed: '' }, cleared, true);
  assert.strictEqual(cleared.stripeRed, null);
}

console.log('stripe resolution ok');
