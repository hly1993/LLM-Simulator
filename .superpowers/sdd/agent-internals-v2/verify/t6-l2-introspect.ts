import { createGame, applyAction } from '../../../../src/engine/engine';
import { level2 } from '../../../../src/levels/level2-doc';
const s0 = createGame(level2);
console.log('INITIAL_SLOTS', s0.context.slots.map((s) => `${s.id}:${s.factIds.join('+')}`), 'capacity', s0.context.capacity);
const readNotes = applyAction(s0, { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path: 'docs/notes.md' }) });
console.log('READ_NOTES', readNotes.ok, readNotes.ok ? readNotes.state.context.slots.map((s) => `${s.id}:${s.factIds.join('+')}`) : readNotes.rejection);
if (readNotes.ok) {
  const st = readNotes.state;
  console.log('TOOL_LOG', JSON.stringify(st.toolLog.map((r) => ({ tool: r.tool, step: r.step, ok: r.ok, factIds: r.factIds }))));
  console.log('STATS', JSON.stringify(st.stats), 'tokens', st.resources.tokensSpent);
}
