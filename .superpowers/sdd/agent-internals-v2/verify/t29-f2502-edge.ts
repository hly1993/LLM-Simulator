import { applyAction, createGame } from '../../../../src/engine/engine';
import { undoLastAction } from '../../../../src/engine/undo';
import { buildTurnEffect } from '../../../../src/engine/effect';
import { level1 } from '../../../../src/levels/level1-qa';
import type { GameEvent, GameState } from '../../../../src/engine/types';

type Check = { id: string; ok: boolean; detail: string };
const checks: Check[] = [];
const ck = (id: string, ok: boolean, detail = '') => checks.push({ id, ok, detail });

const s0 = createGame(level1);
const applied = applyAction(s0, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' });
if (!applied.ok) throw new Error('apply failed');
const s1 = applied.state;
const u = undoLastAction(s1);
if (!u.ok) throw new Error('undo failed');
const undoEvent = u.state.events.find((e) => e.type === 'undo_applied');
ck('F25-02.undo.event', Boolean(undoEvent), JSON.stringify(undoEvent));
const undoReport = buildTurnEffect(s1, u.state, { action: 'focus', detailMode: true, undo: { step: u.state.step, refundedTokens: 7 } });
const undoRows = undoReport.rows.filter((r) => r.id.startsWith('objective:'));
ck('F25-02.undo.allRowsSourceUndo', undoRows.length > 0 && undoRows.every((r) => r.sourceEventId === undoEvent?.id && r.raw !== undefined), JSON.stringify(undoRows.map((r) => ({ id: r.id, src: r.sourceEventId }))));
ck('F25-02.undo.stepMatches', undoEvent?.step === u.state.step, JSON.stringify({ evtStep: undoEvent?.step, stateStep: u.state.step }));
const undoSection = undoReport.sections.find((s) => s.field === 'objectives');
ck('F25-02.undo.sectionAllUndo', Boolean(undoSection) && undoSection!.rows.every((r) => r.sourceEventId === undoEvent?.id), JSON.stringify(undoSection?.rows.map((r) => ({ id: r.id, src: r.sourceEventId }))));

const normalReport = buildTurnEffect(s0, s1, { action: 'tool', detailMode: true });
const normalRow = normalReport.rows.find((r) => r.id === 'objective:L1-O3');
const normalEvent = s1.events.find((e) => e.id === normalRow?.sourceEventId);
ck('F25-02.normal.sourceRealNonUndo', Boolean(normalRow?.sourceEventId) && Boolean(normalEvent) && normalEvent!.type !== 'undo_applied', JSON.stringify({ src: normalRow?.sourceEventId, type: normalEvent?.type }));
ck('F25-02.normal.noUndoEvents', s1.events.every((e) => e.type !== 'undo_applied'), JSON.stringify(s1.events.filter((e) => e.type === 'undo_applied')));

// 对抗：普通回合 after.events 里有人为塞入 undo_applied，但调用方未传 opts.undo → 不得取它。
const injected: GameEvent = { id: 'evt-99-99', step: s1.step, type: 'undo_applied', refundedTokens: 0, undoneStep: s1.step } as GameEvent;
const poisoned: GameState = { ...s1, events: [...s1.events, injected] };
const poisonedReport = buildTurnEffect(s0, poisoned, { action: 'tool', detailMode: true });
const poisonedObjectives = poisonedReport.rows.filter((r) => r.id.startsWith('objective:'));
ck('F25-02.normal.guardRejectsInjectedUndo', poisonedObjectives.every((r) => r.sourceEventId !== injected.id), JSON.stringify(poisonedObjectives.map((r) => ({ id: r.id, src: r.sourceEventId }))));
ck('F25-02.normal.injectedParsed', poisoned.events.some((e) => e.id === injected.id), 'injected present in state');

// 对抗：opts.undo 但 after 没有 undo_applied → 不得伪造来源。
const truncated: GameState = { ...s1, events: s1.events.slice(0, 2) };
const fakeUndoReport = buildTurnEffect(s1, truncated, { action: 'focus', detailMode: true, undo: { step: s1.step, refundedTokens: 0 } });
const fakeRows = fakeUndoReport.rows.filter((r) => r.id.startsWith('objective:'));
ck('F25-02.undo.noFabricatedSource', fakeRows.every((r) => r.sourceEventId === undefined), JSON.stringify(fakeRows.map((r) => ({ id: r.id, src: r.sourceEventId }))));

// 对抗：撤回后的状态若调用方未传 opts.undo（异常/未来调用方），不得把旧 undo_applied 当普通来源。
const noOptsUndo = buildTurnEffect(s1, u.state, { action: 'focus', detailMode: true });
const noOptsRows = noOptsUndo.rows.filter((r) => r.id.startsWith('objective:'));
ck('F25-02.undo.guardRequiresOptsUndo', noOptsRows.every((r) => r.sourceEventId === undefined), JSON.stringify(noOptsRows.map((r) => ({ id: r.id, src: r.sourceEventId }))));
console.log(checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'}\t${c.id}\t${c.detail}`).join('\n'));
console.log(JSON.stringify({ total: checks.length, failed: checks.filter((c) => !c.ok).length }));
process.exit(checks.every((c) => c.ok) ? 0 : 1);
