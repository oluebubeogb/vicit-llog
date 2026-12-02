// v35 pair-exit unit test: node scripts/gate-pairs.test.js (after npm run build)
const assert = require('assert/strict');
const { pairExitBlock, canReleaseAt } = require('../dist/common/utils/gate-pairs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const N = 'north', S = 'south';
ok(pairExitBlock([], S) === null, 'nothing held: exit at paired gate allowed');
ok(pairExitBlock([], N) === null, 'nothing held: exit at entry gate allowed');
const held = [{ description: 'Laptop', gateId: N, gateName: 'North Gate' }];
ok(/Belongings held at North Gate/.test(pairExitBlock(held, S)), 'held at North: South blocked');
ok(/Return "Laptop" held at North Gate/.test(pairExitBlock(held, N)), 'held at North: North must return first');
ok(canReleaseAt(N, [N]) && !canReleaseAt(N, [S]), 'only North releases North items');
console.log(JSON.stringify({ ok: true, assertions: n }));
