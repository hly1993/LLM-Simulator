import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyAction, createGame } from '../../src/engine/engine';
import { level6 } from '../../src/levels/level6-knowledge';
import type { Action, GameState } from '../../src/engine/types';
import type { VectorView } from '../../src/engine/view';
import { VectorCandidates } from '../../src/ui/components/VectorCandidates';
import { renderGame } from './helpers';

const vectorView: VectorView = {
  available: true,
  indexedChunkIds: ['policy-v2', 'policy-old'],
  indexedSources: ['docs/policy-v2.md', 'docs/policy-v0.9-archive.md'],
  lastQuery: '灰度比例 发布负责人',
  viewedChunkIds: [],
  candidates: [
    {
      chunkId: 'policy-v2',
      title: '发布政策 v2.1（现行）',
      source: 'docs/policy-v2.md',
      preview: '灰度 5%，负责人林岚。',
      score: 0.812,
      tokens: 96,
      viewed: false,
    },
    {
      chunkId: 'policy-old',
      title: '发布政策 v0.9（已归档）',
      source: 'docs/policy-v0.9-archive.md',
      preview: '旧版灰度 20%。',
      score: 0.404,
      tokens: 88,
      viewed: true,
    },
  ],
};

const build = (sources: string): Action => ({
  kind: 'tool',
  tool: 'build_index',
  argsText: JSON.stringify({ sources }),
});
const search = (): Action => ({
  kind: 'tool',
  tool: 'vector_search',
  argsText: JSON.stringify({ query: '灰度比例 发布负责人' }),
});

function searchedState(): GameState {
  const indexed = applyAction(
    createGame(level6),
    build('docs/policy-v2.md,docs/policy-v0.9-archive.md'),
  ).state;
  return applyAction(indexed, search()).state;
}

describe('VectorCandidates', () => {
  it('显示排名/标题/来源/preview/相似度数值与分数条/token 成本', () => {
    render(<VectorCandidates vector={vectorView} disabled={false} onView={() => undefined} />);
    const panel = screen.getByTestId('vector-candidates');
    expect(panel).toHaveTextContent('候选答案');
    expect(screen.getByTestId('vector-similarity-policy-v2')).toHaveTextContent('0.812');
    expect(screen.getByTestId('vector-similarity-policy-old')).toHaveTextContent('0.404');
    expect(screen.getByTestId('vector-candidate-policy-v2')).toHaveTextContent('docs/policy-v2.md');
    expect(screen.getByTestId('vector-candidate-policy-v2')).toHaveTextContent('灰度 5%');
    expect(screen.getByTestId('vector-candidate-policy-v2')).toHaveTextContent('查看 106T');
    expect(screen.getByTestId('vector-bar-policy-v2').getAttribute('style')).toContain('width: 81%');
  });

  it('点击「查看答案」回调 chunkId；已查看的显示状态且不可再点', async () => {
    const onView = vi.fn();
    render(<VectorCandidates vector={vectorView} disabled={false} onView={onView} />);
    await userEvent.click(screen.getByTestId('view-chunk-policy-v2'));
    expect(onView).toHaveBeenCalledWith('policy-v2');
    expect(screen.getByTestId('view-chunk-policy-old')).toBeDisabled();
    expect(screen.getByTestId('view-chunk-policy-old')).toHaveTextContent('已查看');
  });

  it('无索引 / 无候选时有明确提示', () => {
    render(
      <VectorCandidates
        vector={{
          ...vectorView,
          indexedChunkIds: [],
          indexedSources: [],
          lastQuery: null,
          candidates: [],
        }}
        disabled={false}
        onView={() => undefined}
      />,
    );
    expect(screen.getByTestId('vector-empty')).toHaveTextContent(/build_index/);
  });
});

describe('GameScreen 知识库集成', () => {
  it('第 6 关渲染候选面板；查看答案后进入上下文并标记已查看', async () => {
    renderGame({ level: level6, initialState: searchedState() });
    expect(screen.getByTestId('vector-candidates')).toBeInTheDocument();
    expect(screen.getByTestId('vector-similarity-policy-v2')).toHaveTextContent(/0\.\d{3}/);

    const before = screen.getByTestId('slot-bay').textContent ?? '';
    await userEvent.click(screen.getByTestId('view-chunk-policy-v2'));
    expect(await screen.findByText('已查看 ✓')).toBeInTheDocument();
    const after = screen.getByTestId('slot-bay').textContent ?? '';
    expect(after).not.toBe(before);
    expect(after).toContain('发布政策 v2.1（现行）');
  });

  it('非知识库关卡不渲染候选面板', () => {
    renderGame();
    expect(screen.queryByTestId('vector-candidates')).toBeNull();
  });
});
