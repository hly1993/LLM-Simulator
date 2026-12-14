import { TOOL_COST } from '../../engine/constants';
import type { VectorView } from '../../engine/view';

export interface VectorCandidatesProps {
  vector: VectorView;
  disabled: boolean;
  onView: (chunkId: string) => void;
}

/**
 * 候选答案面板（第 6 关）：排名 / 标题 / 来源 / preview / 相似度数值与分数条 / 查看成本。
 * 相似度只是排序线索：面板同时显示来源，提醒玩家「像 ≠ 对」。
 */
export function VectorCandidates({
  vector,
  disabled,
  onView,
}: VectorCandidatesProps): JSX.Element {
  const hasIndex = vector.indexedChunkIds.length > 0;

  return (
    <section
      className="panel vector-panel"
      aria-label="候选答案"
      data-testid="vector-candidates"
    >
      <header className="panel__head">
        <span className="mono-label">VECTOR // 候选答案</span>
        <span className="mono-label" data-testid="vector-indexed-count">
          {vector.indexedChunkIds.length} CHUNKS
        </span>
      </header>
      <p className="vector-panel__status" data-testid="vector-status">
        索引 {vector.indexedChunkIds.length} 个 chunk
        {vector.indexedSources.length > 0 ? ` · ${vector.indexedSources.join('、')}` : ''}
        <span className="vector-panel__query"> · 最近检索：{vector.lastQuery ?? '—'}</span>
      </p>

      {!vector.available ? (
        <p className="vector-panel__hint" data-testid="vector-empty">
          本关没有知识库。
        </p>
      ) : vector.candidates.length === 0 ? (
        <p className="vector-panel__hint" data-testid="vector-empty">
          {hasIndex
            ? '还没有候选：用 vector_search 检索一次。'
            : '还没有索引：在工具 JSON 里用 build_index 选择来源。'}
        </p>
      ) : (
        <ol className="vector-list" data-testid="vector-candidate-list">
          {vector.candidates.map((candidate, index) => {
            const percent = Math.max(0, Math.min(100, Math.round(candidate.score * 100)));
            const cost = TOOL_COST.view_chunk + candidate.tokens;
            return (
              <li
                key={candidate.chunkId}
                className={`vector-item${candidate.viewed ? ' is-viewed' : ''}`}
                data-testid={`vector-candidate-${candidate.chunkId}`}
                aria-label={`候选 ${index + 1}：${candidate.title}，相似度 ${candidate.score.toFixed(3)}`}
              >
                <div className="vector-item__head">
                  <span className="vector-item__rank mono-label">#{index + 1}</span>
                  <span className="vector-item__title">{candidate.title}</span>
                  <span
                    className="vector-item__score mono-label"
                    data-testid={`vector-similarity-${candidate.chunkId}`}
                  >
                    {candidate.score.toFixed(3)}
                  </span>
                </div>
                <span className="vector-item__source mono-label">{candidate.source}</span>
                <p className="vector-item__preview">{candidate.preview}</p>
                <div className="vector-item__bar" aria-hidden="true">
                  <span
                    className="vector-item__bar-fill"
                    style={{ width: `${percent}%` }}
                    data-testid={`vector-bar-${candidate.chunkId}`}
                  />
                </div>
                <div className="vector-item__actions">
                  <span className="vector-item__cost mono-label">查看 {cost}T</span>
                  <button
                    type="button"
                    className="btn btn--tiny"
                    data-testid={`view-chunk-${candidate.chunkId}`}
                    disabled={disabled || candidate.viewed}
                    onClick={() => onView(candidate.chunkId)}
                  >
                    {candidate.viewed ? '已查看 ✓' : '查看答案'}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="vector-panel__note">
        相似度高只说明「像问题」，不说明「是现行答案」；看来源与版本再回答。
      </p>
    </section>
  );
}
