import { applyAction, createGame } from '../../../../src/engine/engine';
import { undoLastAction } from '../../../../src/engine/undo';
import { buildTurnEffect } from '../../../../src/engine/effect';
import { level1 } from '../../../../src/levels/level1-qa';

const s0 = createGame(level1);
const r = applyAction(s0, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' });
if (!r.ok) throw new Error('apply failed');
const u = undoLastAction(r.state);
if (!u.ok) throw new Error('undo failed');
console.log('UNDO_EVENTS_DELTA', JSON.stringify({ before: r.state.events.length, after: u.state.events.length }));
const effect = buildTurnEffect(r.state, u.state, { action: 'focus', detailMode: true, undo: { step: 1, refundedTokens: 15 } });
const objRows = effect.rows.filter((row) => row.id.startsWith('objective:'));
console.log('UNDO_OBJECTIVE_ROWS', JSON.stringify(objRows.map((row) => ({ id: row.id, before: row.before, after: row.after, src: row.sourceEventId }))));
const sections = effect.sections.find((s) => s.field === 'objectives');
console.log('UNDO_SECTION_SRCS', JSON.stringify(sections?.rows.map((row) => ({ id: row.id, src: row.sourceEventId }))));
console.log('UNDO_NEW_EVENTS', JSON.stringify(effect.steps ?? null));
