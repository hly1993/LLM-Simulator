import fs from 'node:fs';
import { applyAction, createGame } from '../../../../src/engine/engine';
import { level1 } from '../../../../src/levels/level1-qa';
import { serializeRun } from '../../../../src/storage/save';
let state = createGame(level1);
state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' }).state;
state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' }).state;
state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
state = applyAction(state, { kind: 'submit' }).state;
const run = serializeRun(state, '2026-12-16T00:00:00.000Z');
fs.writeFileSync('.superpowers/sdd/animation-series/qa/settled-run-fixture.json', JSON.stringify(run, null, 2), 'utf8');
console.log('settled', JSON.stringify({ levelId: run.levelId, result: state.result ? true : false, keys: Object.keys(run) }));

