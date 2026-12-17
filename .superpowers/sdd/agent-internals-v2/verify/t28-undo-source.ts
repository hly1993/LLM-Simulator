/**
 * t28 独立探针：F-25-02 撤回回合 objective sourceEventId + EffectWindow 详细模式。
 * 运行：npx tsx .superpowers/sdd/agent-internals-v2/verify/t28-undo-source.ts
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildTurnEffect } from '../../../../src/engine/effect';
import { applyAction, createGame } from '../../../../src/engine/engine';
import { undoLastAction } from '../../../../src/engine/undo';
import { EffectWindow } from '../../../../src/ui/components/EffectWindow';
import { LEVELS } from '../../../../src/levels/index';

type Check = { id: string; ok: boolean; detail: string };
const checks: Check[] = [];
function ck(id: string, ok: boolean, detail = ''): void {
  checks.push({ id, ok, detail });
}
function safe(label: string, fn: () => void): void {
  try {
    fn();
  } catch (error) {
    checks.push({ id: label, ok: false, detail: `抛错: ${error instanceof Error ? error.message : String(error)}` });
  }
}
function sourceOf(report: ReturnType<typeof buildTurnEffect>, objectiveId: string) {
  return report.rows.find((row) => row.id === `objective:${objectiveId}`)?.sourceEventId;
}

safe('F-25-02.undoTurn', () => {
  const level = LEVELS['level-1'];
  let state = createGame(level);
  state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: JSON.stringify({ query: '灰度' }) }).state;
  state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。' }).state;
  const beforeUndo = state;
  const undone = undoLastAction(state);
  ck('F-25-02.undo.ok', undone.ok === true, `ok=${undone.ok}`);
  if (!undone.ok) return;
  const afterUndo = undone.state;
  const undoEvent = afterUndo.events.find((event) => event.type === 'undo_applied');
  ck('F-25-02.undo.eventPresent', undoEvent !== undefined, JSON.stringify(afterUndo.events.filter((e) => e.type === 'undo_applied')));
  if (!undoEvent) return;

  const report = buildTurnEffect(beforeUndo, afterUndo, {
    action: 'focus',
    detailMode: true,
    undo: { step: afterUndo.step, refundedTokens: 7 },
  });
  const changed = report.rows.filter((row) => row.id.startsWith('objective:'));
  ck('F-25-02.objectiveRows', changed.length > 0, JSON.stringify(changed.map((row) => row.id)));
  ck(
    'F-25-02.undo.sourcePointsToUndo',
    sourceOf(report, 'L1-O1') === undoEvent.id,
    JSON.stringify({ source: sourceOf(report, 'L1-O1'), undoEventId: undoEvent.id }),
  );
  ck(
    'F-25-02.undo.allObjectiveSourcesUndo',
    changed.every((row) => row.sourceEventId === undoEvent.id && row.raw !== undefined),
    JSON.stringify(changed.map((row) => ({ id: row.id, source: row.sourceEventId, raw: row.raw }))),
  );

  const html = renderToStaticMarkup(
    React.createElement(EffectWindow, {
      report,
      detailMode: true,
      reducedMotion: false,
      undoInfo: { step: afterUndo.step, refundedTokens: 7 },
    }),
  );
  ck(
    'F-25-02.detailRendersSource',
    html.includes(`data-testid="delta-source-objective:L1-O1"`) &&
      html.includes(`源：${undoEvent.id}`) &&
      html.includes('raw='),
    html.includes(`data-testid="delta-source-objective:L1-O1"`)
      ? `source element present; undo id=${undoEvent.id}`
      : html.slice(0, 300),
  );
});

safe('F-25-02.normalTurn', () => {
  const before = createGame(LEVELS['level-1']);
  const after = applyAction(before, {
    kind: 'tool',
    tool: 'search_docs',
    argsText: JSON.stringify({ query: '灰度' }),
  }).state;
  const report = buildTurnEffect(before, after, { action: 'tool', detailMode: true });
  const source = sourceOf(report, 'L1-O3');
  const event = after.events.find((item) => item.id === source);
  ck(
    'F-25-02.normal.sourceDefined',
    typeof source === 'string' && source.startsWith('evt-') && event !== undefined,
    JSON.stringify({ source, event: event?.type, step: event?.step }),
  );
  ck(
    'F-25-02.normal.sourceNotUndo',
    event !== undefined && event.type !== 'undo_applied',
    JSON.stringify(event),
  );
  ck(
    'F-25-02.normal.noUndoEvents',
    after.events.every((item) => item.type !== 'undo_applied'),
    JSON.stringify(after.events.filter((item) => item.type === 'undo_applied')),
  );
  const html = renderToStaticMarkup(
    React.createElement(EffectWindow, {
      report,
      detailMode: true,
      reducedMotion: false,
      undoInfo: null,
    }),
  );
  ck(
    'F-25-02.normal.detailRendersSource',
    typeof source === 'string' && html.includes(`源：${source}`),
    `source=${String(source)}`,
  );
});

for (const check of checks) console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
const failed = checks.filter((check) => !check.ok);
console.log('---');
console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((check) => check.id) }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
