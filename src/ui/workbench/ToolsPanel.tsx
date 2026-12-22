import { VectorCandidates } from '../components/VectorCandidates';
import type { ToolId } from '../../engine/types';
import type { WorkbenchToolEntry, WorkbenchViewModel } from './types';

export interface ToolsPanelProps {
  vm: WorkbenchViewModel;
  /** 运行阶段且未等待/未结束才可调用工具/查看答案。 */
  interactive: boolean;
  onToggleMount: (toolId: ToolId) => void;
  onStartMission: () => void;
  onCallTool: (entry: WorkbenchToolEntry) => void;
  onViewChunk: (chunkId: string) => void;
}

function mountLabel(entry: WorkbenchToolEntry): string {
  const reason = entry.mountable ? '' : `（${entry.lockedReason ?? '不可挂载'}）`;
  return `${entry.label}：${entry.tokens} Token，预计响应 ${entry.responseSeconds.toFixed(1)} 秒${reason}`;
}

/** 右列工具区：准备阶段可挂载 / 运行阶段只读（已挂载工具、历史、子 Agent、L6 候选答案）。 */
export function ToolsPanel({
  vm,
  interactive,
  onToggleMount,
  onStartMission,
  onCallTool,
  onViewChunk,
}: ToolsPanelProps): JSX.Element {
  if (vm.phase === 'prep' && vm.prep) {
    const prep = vm.prep;
    const remaining = prep.remainingCapacity;
    const capacityFull = remaining <= 0;
    const availableEntries = vm.toolLibrary.filter((entry) => entry.mountable || entry.mounted);
    const lockedEntries = vm.toolLibrary.filter((entry) => !(entry.mountable || entry.mounted));
    const renderEntry = (entry: (typeof vm.toolLibrary)[number]): JSX.Element => {
      const capacityReason =
        capacityFull && !entry.mounted ? '上下文已满：先卸载其他工具' : null;
      const mountDisabled = !entry.mountable || capacityReason !== null;
      return (
        <li
          className={`wb-tool-item${entry.mounted ? ' is-mounted' : ''}${
            entry.mountable && capacityReason === null ? '' : ' is-locked'
          }`}
          key={entry.id}
          data-testid={`tool-library-item-${entry.id}`}
          data-mountable={entry.mountable ? 'true' : 'false'}
          data-mounted={entry.mounted ? 'true' : 'false'}
        >
          <div className="wb-tool-item__head">
            <label className="wb-tool-item__check">
              <input
                type="checkbox"
                data-testid={`mount-toggle-${entry.id}`}
                checked={entry.mounted}
                disabled={mountDisabled}
                aria-label={
                  capacityReason
                    ? `${entry.label}：${capacityReason}`
                    : mountLabel(entry)
                }
                onChange={() => {
                  if (!mountDisabled) onToggleMount(entry.id);
                }}
              />
              <span className="wb-tool-item__label">{entry.label}</span>
            </label>
            {entry.kind === 'subagent' ? (
              <span
                className="wb-tag wb-tag--subagent"
                data-testid={`subagent-tag-${entry.id}`}
              >
                子 Agent
              </span>
            ) : null}
            <span className="wb-tool-item__cost mono-label">
              {entry.tokens}T · {entry.responseSeconds.toFixed(1)}s
            </span>
          </div>
          {entry.hint ? <p className="wb-tool-item__hint">{entry.hint}</p> : null}
          {entry.schemaText ? (
            <details className="wb-tool-item__schema">
              <summary className="mono-label">schema 摘要</summary>
              <pre>{entry.schemaText}</pre>
            </details>
          ) : null}
          {!entry.mountable ? (
            <p
              className="wb-tool-item__locked mono-label"
              data-testid={`tool-library-locked-${entry.id}`}
            >
              {entry.lockedReason ?? '不可挂载'}
            </p>
          ) : capacityReason ? (
            <p
              className="wb-tool-item__locked mono-label"
              data-testid={`tool-library-locked-${entry.id}`}
            >
              {capacityReason}
            </p>
          ) : (
            <p className="wb-tool-item__slot mono-label">占 1 格上下文 · 进关后固定</p>
          )}
        </li>
      );
    };
    return (
      <>
        <header className="wb-right__head">
          <h2 className="mono-label">TOOLS // 工具区</h2>
          <span className="mono-label" data-testid="tool-library-mode">
            准备阶段 · 可挂载
          </span>
        </header>
        <section className="panel wb-tools" aria-label="工具库">
          <header className="panel__head">
            <span className="mono-label">工具库（本关可挂载）</span>
            <span className="panel__count">{availableEntries.length}</span>
          </header>
          <ul className="wb-tool-list">
            {availableEntries.map((entry) => renderEntry(entry))}
          </ul>
          {lockedEntries.length > 0 ? (
            <details className="wb-tool-locked" data-testid="tool-library-locked-group">
              <summary className="mono-label">
                本关不可用 / 未解锁工具（{lockedEntries.length}）
              </summary>
              <ul className="wb-tool-list">
                {lockedEntries.map((entry) => renderEntry(entry))}
              </ul>
            </details>
          ) : null}
          <div className="wb-prep-summary">
            <p className="mono-label" data-testid="prep-capacity">
              已选 {prep.mountedCount} 件 / 动态容量 {prep.dynamicCapacity} 格 · 剩余 {remaining} 格
              {remaining < 0 ? ` · 超出 ${Math.abs(remaining)} 格` : ''}
            </p>
            {prep.overCapacity ? (
              <p className="wb-prep-warning" role="alert" data-testid="prep-capacity-warning">
                {prep.capacityMessage ?? '上下文超出容量，无法开始任务。'}
              </p>
            ) : null}
            <p className="mono-label" data-testid="prep-token-start">
              起始 Token {prep.tokenStart}（
              {prep.tokenMode === 'wallet'
                ? '钱包余额'
                : vm.modeKind === 'expert'
                  ? '专家紧预算'
                  : '建议预算'}
              ；钱包 {prep.tokenWallet}
              {prep.tokenMode === 'wallet'
                ? `；保底 ${prep.tokenFloor}${prep.tokenAdvanced > 0 ? `；用户预支 ${prep.tokenAdvanced}` : ''}`
                : ''}
              ）
            </p>
            <p className="mono-label" data-testid="prep-speed">
              推理速度 {vm.player.reasoningSpeed.toFixed(1)}x
            </p>
            <p className="mono-label" data-testid="prep-intelligence">
              知识收藏 {vm.player.intelligence}/{vm.player.maxIntelligence}（不计分）
            </p>
            <button
              type="button"
              className="btn btn--primary"
              data-testid="start-mission"
              disabled={!prep.startEnabled}
              title={prep.startDisabledReason ?? undefined}
              onClick={() => {
                if (prep.startEnabled) onStartMission();
              }}
            >
              开始任务
            </button>
            {prep.startDisabledReason ? (
              <p className="wb-prep-reason" role="status" data-testid="prep-start-reason">
                {prep.startDisabledReason}
              </p>
            ) : null}
          </div>
        </section>
      </>
    );
  }

  if (!vm.game) {
    return (
      <>
        <header className="wb-right__head">
          <h2 className="mono-label">TOOLS // 工具区</h2>
          <span className="mono-label" data-testid="tool-library-mode">
            运行阶段 · 只读
          </span>
        </header>
        <p className="wb-files__empty">开始任务后显示工具与调用历史。</p>
      </>
    );
  }

  const game = vm.game;
  const mountedIds = vm.mountedTools.length > 0 ? vm.mountedTools : game.mountedTools;
  const mountedEntries = mountedIds
    .map((id) => vm.toolLibrary.find((entry) => entry.id === id))
    .filter((entry): entry is WorkbenchToolEntry => entry !== undefined);
  const history = game.state.toolLog.slice(-5);
  const vectorAvailable = game.view.vector.available;
  const viewChunkMounted = mountedIds.includes('view_chunk');

  return (
    <>
      <header className="wb-right__head">
        <h2 className="mono-label">TOOLS // 工具区</h2>
        <span className="mono-label" data-testid="tool-library-mode">
          运行阶段 · 只读
        </span>
      </header>
      <section className="panel wb-tools" aria-label="已挂载工具">
        <header className="panel__head">
          <span className="mono-label">已挂载工具 · 固定</span>
          <span className="panel__count">{mountedEntries.length}</span>
        </header>
        {mountedEntries.length === 0 ? (
          <p className="wb-files__empty" data-testid="mounted-tools-empty">
            本局没有挂载工具。
          </p>
        ) : (
          <ul className="wb-mounted-list">
            {mountedEntries.map((entry) => (
              <li
                className="wb-mounted"
                key={entry.id}
                data-testid={`mounted-tool-${entry.id}`}
              >
                <div className="wb-mounted__head">
                  <span className="wb-mounted__label">{entry.label}</span>
                  {entry.kind === 'subagent' ? (
                    <span
                      className="wb-tag wb-tag--subagent"
                      data-testid={`subagent-tag-${entry.id}`}
                    >
                      子 Agent
                    </span>
                  ) : null}
                  <span className="mono-label">
                    {entry.tokens}T · {entry.responseSeconds.toFixed(1)}s
                  </span>
                </div>
                {entry.hint ? <p className="wb-tool-item__hint">{entry.hint}</p> : null}
                {entry.schemaText ? (
                  <details className="wb-tool-item__schema">
                    <summary className="mono-label">schema（只读）</summary>
                    <pre>{entry.schemaText}</pre>
                  </details>
                ) : null}
                <button
                  type="button"
                  className="btn btn--tiny"
                  data-testid={`tool-call-${entry.id}`}
                  disabled={!interactive}
                  onClick={() => {
                    if (interactive) onCallTool(entry);
                  }}
                >
                  调用
                </button>
              </li>
            ))}
          </ul>
        )}

        <details className="wb-library-readonly" data-testid="tool-library-readonly">
          <summary className="mono-label">工具库（只读）</summary>
          <ul className="wb-library-readonly__list">
            {vm.toolLibrary.map((entry) => (
              <li
                key={entry.id}
                className="wb-library-readonly__item"
                data-testid={`tool-library-readonly-${entry.id}`}
              >
                <span className={entry.mounted ? 'is-mounted' : undefined}>{entry.label}</span>
                {entry.kind === 'subagent' ? <span className="wb-tag">子 Agent</span> : null}
                <span className="mono-label">
                  {entry.mounted ? '已挂载' : (entry.lockedReason ?? '未挂载')}
                </span>
              </li>
            ))}
          </ul>
        </details>

        <div className="wb-history" data-testid="tool-history">
          <h3 className="mono-label">调用历史</h3>
          {history.length === 0 ? (
            <p className="wb-files__empty" data-testid="tool-history-empty">
              还没有工具调用。
            </p>
          ) : (
            <ol className="wb-history__list">
              {history.map((record, index) => (
                <li
                  className="wb-history__item"
                  key={`${record.step}-${record.tool}-${index}`}
                  data-testid={`tool-panel-history-${index}`}
                >
                  <span className="mono-label">第 {record.step} 步</span>{' '}
                  <span className="wb-history__tool">{record.tool}</span>{' '}
                  <span className={record.ok ? 'wb-ok' : 'wb-bad'}>
                    {record.ok ? '✔' : '✘'}
                  </span>{' '}
                  <span>{record.resultTitle}</span>
                  {record.errorCode ? (
                    <span className="mono-label">（{record.errorCode}）</span>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </div>

        {vectorAvailable ? (
          <>
            {!viewChunkMounted ? (
              <p className="mono-label wb-vector-reason" data-testid="vector-disabled-reason">
                查看答案需要先挂载 view_chunk。
              </p>
            ) : null}
            <VectorCandidates
              vector={game.view.vector}
              disabled={!interactive || !viewChunkMounted}
              onView={(chunkId) => {
                if (interactive && viewChunkMounted) onViewChunk(chunkId);
              }}
            />
          </>
        ) : null}
      </section>
    </>
  );
}
