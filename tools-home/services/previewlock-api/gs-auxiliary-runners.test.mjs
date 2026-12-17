import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {createAuxiliaryRunners} from './gs-auxiliary-runners.mjs';
test('a hung sibling never suppresses later household and health cycles', async () => {
 let household = 0, health = 0, sibling = 0, release;
 const blocked = new Promise(r => { release = r; });
 const runs = createAuxiliaryRunners({household: () => { household++; }, communicationsHealth: () => { health++; }, nextdoor: () => { sibling++; return blocked; }});
 runs.tick(); await nextTurn(); runs.tick(); await nextTurn();
 assert.equal(household, 2); assert.equal(health, 2); assert.equal(sibling, 1); assert.equal(runs.status().nextdoor.running, true);
 release(); await nextTurn();
});
test('failures release only their own flight and do not create another scheduler', async () => {
 const errors = []; let failed = 0, other = 0;
 const runs = createAuxiliaryRunners({bad: () => { failed++; throw Error('private provider text'); }, good: () => { other++; }}, {onError: name => errors.push(name)});
 assert.equal(runs.tick(), undefined); await nextTurn(); runs.tick(); await nextTurn();
 assert.deepEqual(errors, ['bad', 'bad']); assert.equal(failed, 2); assert.equal(other, 2); assert.equal(runs.status().bad.failed, true);
 assert.equal(JSON.stringify(runs.status()).includes('private provider text'), false);
});
