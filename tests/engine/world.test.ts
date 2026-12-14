import { createGame } from '../../src/engine/engine';
import { selectErrorRule } from '../../src/engine/world';
import { level2 } from '../../src/levels/level2-doc';

describe('world.matchesWhen.flagAbsent（v3 G-03）', () => {
  it('曲线球前读新模板 → not_found；曲线球后可读', () => {
    const state = createGame(level2);
    const read = level2.tools.find((tool) => tool.id === 'read_file');
    expect(read).toBeDefined();
    if (!read) return;
    const before = selectErrorRule(read, { path: 'docs/template-v2.md' }, state.world);
    expect(before?.code).toBe('not_found');
    const after = selectErrorRule(
      read,
      { path: 'docs/template-v2.md' },
      { ...state.world, flags: [...state.world.flags, 'template_v2'] },
    );
    expect(after).toBeNull();
  });
});
