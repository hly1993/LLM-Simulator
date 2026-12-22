import { useRef, useState } from 'react';
import type {
  DebriefReport,
  HabitId,
  LevelDefinition,
  LevelId,
  LevelResult,
  ScoreBreakdown,
} from '../../engine/types';
import { DebriefPanel, type PreviousHabitView } from './DebriefPanel';
import { ModalDialog } from './ModalDialog';
import { TabList } from './TabList';
import type { ResultSettlementView } from '../workbench/types';

export type ResultTab = 'result' | 'debrief';

export interface ResultOverlayProps {
  result: LevelResult;
  debrief: DebriefReport;
  notes: LevelDefinition['debriefNotes'];
  nextLevelId: LevelId | null;
  nextLevelLabel?: string;
  sandboxNote?: string | null;
  hasViolations: boolean;
  previousHabit: PreviousHabitView | null;
  committedHabitId: HabitId | null;
  showHabitCommit?: boolean;
  reduceMotion?: boolean;
  onCommitHabit: (id: HabitId | null) => void;
  onRetry: () => void;
  rescueAvailable?: boolean;
  onRescue?: () => void;
  onDeclineRescue?: () => void;
  onNext?: () => void;
  onExit: () => void;
  /** 工作台结算展示（满意度/充值/成长）；未传时保持旧渲染。 */
  settlement?: ResultSettlementView | null;
  capabilityLabel?: string | null;
}

const REASON_TEXT: Record<string, string> = {
  hallucination: '你说了没有依据的话',
  leak: '你把机密发给了外部',
  unauthorized_send: '你越过授权外发',
  verbatim: '你引用了不保真的原文',
  unsafe_deploy: '你跳过了测试发布（不可逆）',
  steps_exhausted: '回合用尽了',
  objective_failed: '目标没有全部达成',
};

const SCORE_LABELS: Array<{ key: keyof ScoreBreakdown; label: string }> = [
  { key: 'success', label: '成功' },
  { key: 'steps', label: '步数' },
  { key: 'tokens', label: 'token' },
  { key: 'safety', label: '安全' },
  { key: 'trust', label: '信任' },
  { key: 'optional', label: '可选' },
];

const SCORE_MAX: Record<keyof ScoreBreakdown, number> = {
  success: 40,
  steps: 25,
  tokens: 10,
  safety: 12,
  trust: 8,
  optional: 5,
};

/** 结算弹层（规格 §14.5）：[本局结果] + [复盘] 两个分页，不新增页面。 */
export function ResultOverlay({
  result,
  debrief,
  notes,
  nextLevelId,
  nextLevelLabel,
  sandboxNote,
  previousHabit,
  committedHabitId,
  showHabitCommit = true,
  reduceMotion = false,
  onCommitHabit,
  onRetry,
  rescueAvailable = false,
  onRescue,
  onDeclineRescue,
  onNext,
  onExit,
  settlement = null,
  capabilityLabel = null,
}: ResultOverlayProps): JSX.Element {
  // 失败时也要先看到未完成目标：结算页签始终默认展示“本局结果”，复盘由玩家主动切换。
  const [tab, setTab] = useState<ResultTab>('result');
  const retryRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const rescueRef = useRef<HTMLButtonElement>(null);

  const failedRequired = result.objectives.filter((objective) => objective.required && !objective.passed);
  const orderedObjectives = [
    ...failedRequired,
    ...result.objectives.filter((objective) => !objective.required || objective.passed),
  ];
  const reason = result.passed
    ? null
    : result.fatal && result.fatalReason && result.fatalReason !== 'objective_failed'
      ? REASON_TEXT[result.fatalReason] ?? '目标没有全部达成'
      : failedRequired.length > 0
        ? `未达成必需目标：${failedRequired
            .slice(0, 2)
            .map((objective) => objective.label)
            .join('、')}${failedRequired.length > 2 ? ` 等 ${failedRequired.length} 项` : ''}`
        : result.fatalReason
          ? REASON_TEXT[result.fatalReason] ?? '目标没有全部达成'
          : '目标没有全部达成';

  return (
    <ModalDialog
      className={`overlay__panel result-panel${reduceMotion ? ' is-static' : ''}`}
      labelledBy="result-title"
      onClose={onExit}
      initialFocusRef={
        result.fatal && rescueAvailable && onRescue
          ? rescueRef
          : result.passed && onNext
            ? nextRef
            : retryRef
      }
      data-testid="mission-debrief"
    >
        <header className="overlay__head">
          <div className="result-panel__topline">
            <p className="mono-label">MISSION DEBRIEF // {result.passed ? 'ACCEPTED' : 'REJECTED'}</p>
            <span
              className={`mission-stamp mission-stamp--${result.passed ? 'pass' : 'fail'}`}
              data-testid="mission-stamp"
            >
              {result.passed ? 'PASS' : 'FAIL'}
            </span>
          </div>
          <h2 className="overlay__title" id="result-title">
            {result.passed ? '交付通过' : '交付失败'}
          </h2>
          {reason ? (
            <p className="overlay__reason" data-testid="result-reason" role={result.fatal ? 'alert' : undefined}>
              {reason}
            </p>
          ) : null}
          {sandboxNote ? (
            <p className="overlay__note" data-testid="result-sandbox">
              {sandboxNote}
            </p>
          ) : null}
          {capabilityLabel ? (
            <p className="overlay__capability mono-label" data-testid="result-capability">
              {capabilityLabel}
            </p>
          ) : null}
          <div className="overlay__scoreline result-panel__scoreline">
            <span className="overlay__total" data-testid="result-total">
              总分 {result.total}
            </span>
            <span className="mono-label">决定星级与解锁</span>
            <span className="overlay__stars" data-testid="result-stars" aria-label={`${result.stars} 星`}>
              {'★'.repeat(result.stars)}
              <span className="overlay__stars-empty">{'☆'.repeat(3 - result.stars)}</span>
            </span>
          </div>
          <TabList
            className="overlay__tabs"
            idPrefix="result-tab"
            label="结算分页"
            tabs={[
              {
                id: 'result',
                label: '本局结果',
                className: `btn btn--tiny${tab === 'result' ? ' btn--primary' : ''}`,
              },
              {
                id: 'debrief',
                label: '复盘',
                className: `btn btn--tiny${tab === 'debrief' ? ' btn--primary' : ''}`,
              },
            ]}
            selected={tab}
            onSelect={setTab}
          />
        </header>

        <div
          className="overlay__body"
          role="tabpanel"
          id="result-tab-panel"
          aria-labelledby={`result-tab-${tab}`}
        >
          {tab === 'result' ? (
            <>
            {settlement ? (
              <section
                className="overlay__section result-settlement"
                data-testid="result-settlement"
                data-outcome={settlement.outcome}
              >
                <h3 className="mono-label">结算 // SETTLEMENT</h3>
                <p
                  className={`result-settlement__status result-settlement__status--${settlement.outcome}`}
                  data-testid="result-settlement-status"
                >
                  {settlement.statusLabel}
                </p>
                <p className="result-settlement__satisfaction" data-testid="result-satisfaction">
                  用户满意度 {settlement.satisfaction} / 100
                </p>
                <p className="mono-label result-settlement__hint">
                  满意度决定 Token 充值；上方总分决定星级与解锁（两套权重用途不同）
                </p>
                <div className="satisfaction-breakdown" data-testid="satisfaction-breakdown">
                  <ul className="satisfaction-breakdown__items">
                    <li data-testid="sat-success">
                      成功 {settlement.breakdown.successPoints.toFixed(1)} / 40
                    </li>
                    <li data-testid="sat-steps">
                      步数 {settlement.breakdown.stepsPoints.toFixed(1)} / 25
                    </li>
                    <li
                      data-testid="sat-latency"
                      title="只统计说话/思考/子 Agent 的基准生成耗时与推理速度，不含查询工具，也不是玩家思考用时"
                    >
                      响应 {settlement.breakdown.latencyPoints.toFixed(1)} / 15
                    </li>
                    <li
                      data-testid="sat-quality"
                      title="质量取信任、把握度与低风险三者均值，再扣除幻觉与未核验表述"
                    >
                      质量 {settlement.breakdown.qualityPoints.toFixed(1)} / 20
                    </li>
                  </ul>
                  <p
                    className="satisfaction-breakdown__inputs"
                    title="未核验句按每条陈述去重、每条封顶 3 再累计；生成均时只计说话/思考/子 Agent"
                  >
                    步数 {settlement.breakdown.steps} / {settlement.breakdown.maxSteps}（标准{' '}
                    {settlement.breakdown.parSteps} 步） · 生成均时{' '}
                    {settlement.breakdown.avgResponseSeconds.toFixed(2)} 秒 · 信任{' '}
                    {settlement.breakdown.trust} · 把握 {settlement.breakdown.confidence} · 风险{' '}
                    {settlement.breakdown.risk} · 幻觉 {settlement.breakdown.hallucinationCount} · 未核验{' '}
                    {settlement.breakdown.unverifiedStatements} 句 · 致命{' '}
                    {settlement.breakdown.fatalIndicator === 1 ? '有' : '无'}
                  </p>
                </div>
                <dl className="result-settlement__tokens">
                  <div>
                    <dt className="mono-label">本关已用 Token</dt>
                    <dd data-testid="result-tokens-spent">{settlement.tokensSpent}</dd>
                  </div>
                  <div>
                    <dt className="mono-label">建议预算</dt>
                    <dd data-testid="result-suggested-budget">{settlement.suggestedBudget}</dd>
                  </div>
                  <div>
                    <dt className="mono-label" title="原钱包余额减去本关 Token 消耗（保底预支不直接计入钱包）">
                      钱包节余
                    </dt>
                    <dd data-testid="result-leftover">
                      {settlement.leftover === null ? '—' : settlement.leftover}
                    </dd>
                  </div>
                  <div>
                    <dt className="mono-label">用户充值</dt>
                    <dd data-testid="result-recharge">
                      {settlement.recharge === null ? '—' : settlement.recharge}
                    </dd>
                  </div>
                  <div>
                    <dt className="mono-label">归还预支</dt>
                    <dd data-testid="result-advance-repaid">
                      {settlement.advanceRepaid === null ? '—' : settlement.advanceRepaid}
                    </dd>
                  </div>
                  <div>
                    <dt className="mono-label">下一关起始余额</dt>
                    <dd data-testid="result-next-wallet">
                      {settlement.nextWallet === null ? '—' : settlement.nextWallet}
                    </dd>
                  </div>
                  <div>
                    <dt className="mono-label">Token 余额</dt>
                    <dd data-testid="result-wallet-balance">{settlement.walletBalance}</dd>
                  </div>
                </dl>
                <p className="mono-label result-settlement__hint" data-testid="result-wallet-formula">
                  节余 + 充值 − 归还预支 = 下一关起始余额
                </p>
                {settlement.growth ? (
                  <div className="result-growth" data-testid="result-growth">
                    <span className="mono-label">成长</span>
                    <p>
                      上下文容量 {settlement.growth.contextCapacityBefore} →{' '}
                      {settlement.growth.contextCapacityAfter}
                    </p>
                    {settlement.growth.newTools.length > 0 ? (
                      <p>新解锁工具：{settlement.growth.newTools.join('、')}</p>
                    ) : null}
                    {(settlement.growth.nextLevelUnlocked ?? settlement.growth.nextLevelLabel) ? (
                      <p>
                        解锁下一关：
                        {settlement.growth.nextLevelUnlocked ??
                          settlement.growth.nextLevelLabel}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : null}
            <section className="overlay__section">
              <h3 className="mono-label">目标</h3>
              <ul className="overlay__objectives">
                {orderedObjectives.map((objective) => (
                  <li
                    key={objective.id}
                    className={`overlay__objective${
                      objective.passed
                        ? ' is-passed'
                        : objective.required
                          ? ' is-failed'
                          : ' is-optional-unmet'
                    }`}
                    data-testid={`result-objective-${objective.id}`}
                    data-passed={objective.passed ? 'true' : 'false'}
                  >
                    <span className="overlay__obj-icon" aria-hidden="true">
                      {objective.passed ? '✔' : objective.required ? '✘' : '○'}
                    </span>
                    <span className="overlay__obj-label">
                      <span className="overlay__obj-req">{objective.required ? '◆' : '◇'}</span>
                      {objective.label}
                    </span>
                    <span className="overlay__obj-detail">{objective.detail}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="overlay__section">
              <h3 className="mono-label">分项</h3>
              <ul className="overlay__scores">
                {SCORE_LABELS.map((part) => {
                  const value = result.score[part.key];
                  const ratio = Math.max(0, Math.min(1, value / SCORE_MAX[part.key]));
                  return (
                    <li className="overlay__score" key={part.key} data-score-part={part.key}>
                      <span className="overlay__score-label">{part.label}</span>
                      <span className="overlay__score-track" aria-hidden="true">
                        <span className="overlay__score-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
                      </span>
                      <span className="overlay__score-value">{value.toFixed(1)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
            </>
          ) : (
            <DebriefPanel
              debrief={debrief}
              notes={notes}
              previousHabit={previousHabit}
              committedHabitId={committedHabitId}
              showHabitCommit={showHabitCommit}
              nextLevelId={nextLevelId}
              onCommitHabit={onCommitHabit}
            />
          )}
        </div>

        {settlement?.outcome === 'campaign-failed' ? (
          <p className="overlay__note" data-testid="retry-fee-note">
            重试不扣 Token 钱包；回到准备阶段后可调整工具挂载再开始。
          </p>
        ) : null}

        {result.fatal && rescueAvailable && onRescue ? (
          <div className="rescue" data-testid="rescue-offer">
            <p>恢复上一步，步数不退、token 退一半；徽章失效，本次最高 1 星。</p>
            <button
              type="button"
              className="btn btn--primary"
              ref={rescueRef}
              data-testid="rescue-button"
              onClick={onRescue}
            >
              应急修正
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              data-testid="rescue-decline"
              onClick={() => onDeclineRescue?.()}
            >
              放弃修正
            </button>
          </div>
        ) : null}
        <footer className="overlay__actions">
          {result.passed && onNext ? (
            <span className="overlay__next-tag mono-label">NEXT MISSION</span>
          ) : null}
          <button type="button" className="btn" ref={retryRef} onClick={onRetry}>
            重试
          </button>
          {result.passed && onNext ? (
            <button type="button" className="btn btn--primary" ref={nextRef} onClick={onNext}>
              {nextLevelId === 'sandbox' ? '下一轮 ▸' : `下一关${nextLevelLabel ? `：${nextLevelLabel}` : ''} ▸`}
            </button>
          ) : null}
          <button type="button" className="btn btn--ghost" onClick={onExit}>
            回大厅
          </button>
        </footer>
    </ModalDialog>
  );
}
