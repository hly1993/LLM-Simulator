import { useEffect, useRef, useState } from 'react';
import type { Coach, CoachAction } from '../../engine/coach';
import type { DeltaRow, EffectReport } from '../../engine/types';
import type { UndoInfo } from '../hooks/useGame';

export interface EffectWindowProps {
  report: EffectReport | null;
  detailMode: boolean;
  reducedMotion: boolean;
  undoInfo: UndoInfo | null;
  budgetText?: string | null;
  efficiencyText?: string | null;
  coach?: Coach | null;
  onCoach?: (action: CoachAction) => void;
  quickMode?: boolean;
}

function toneOf(row: DeltaRow): 'good' | 'bad' | 'flat' {
  if (row.good === true) return 'good';
  if (row.good === false) return 'bad';
  return 'flat';
}

function Row({
  row,
  animate,
  showSource,
}: {
  row: DeltaRow;
  animate: boolean;
  showSource: boolean;
}): JSX.Element {
  const tone = toneOf(row);
  const directionChar = row.direction === 'up' ? '↑' : row.direction === 'down' ? '↓' : '→';
  return (
    <li
      className={`delta delta--${tone}${animate ? ' delta--animate' : ''}`}
      data-delta-id={row.id}
      data-good={row.good === null ? 'none' : String(row.good)}
    >
      <span className="delta__label">{row.label}</span>
      {' '}
      <span className="delta__before">{row.before}</span>
      {' '}
      <span className="delta__arrow" aria-hidden="true">
        →
      </span>
      {' '}
      <span className="delta__after">{row.after}</span>
      {row.delta !== null ? (
        <>
          {' '}
          <span className="delta__change">
            ({row.delta > 0 ? '+' : '−'}
            {Math.abs(row.delta)})
          </span>
        </>
      ) : null}
      {' '}
      <span className="delta__direction" aria-label={`方向：${directionChar}`}>
        {directionChar}
      </span>
      {row.note ? <span className="delta__note">{row.note}</span> : null}
      {showSource && (row.sourceEventId !== undefined || row.raw !== undefined) ? (
        <span className="delta__source" data-testid={`delta-source-${row.id}`}>
          源：{row.sourceEventId ?? '—'}
          {row.raw !== undefined ? ` · raw=${JSON.stringify(row.raw)}` : ''}
        </span>
      ) : null}
    </li>
  );
}

function summaryOf(report: EffectReport): string {
  const parts = report.rows.map((row) => {
    if (row.delta === null) return `${row.label} ${row.before} 到 ${row.after}`;
    if (row.delta > 0) return `${row.label} ${row.before} 升到 ${row.after}`;
    if (row.delta < 0) return `${row.label} ${row.before} 降到 ${row.after}`;
    return `${row.label} 还是 ${row.after}`;
  });
  const bad = report.output?.asserted.filter((line) => line.ground === 'none') ?? [];
  if (bad.length > 0) parts.push('有无依据的断言');
  if (report.tips.length > 0) parts.push(report.tips[0] ?? '');
  return parts.join('，');
}

/**
 * 效果窗（A2）：Before → After 差异卡。
 * 紧凑模式最多 6 行；「展开详细」显示全部 section；减少动效时不做计数动画。
 */
export function EffectWindow({
  report,
  detailMode,
  reducedMotion,
  undoInfo,
  budgetText,
  efficiencyText,
  coach,
  onCoach,
  quickMode = false,
}: EffectWindowProps): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setExpanded(false);
  }, [report?.turnId]);

  if (!report) {
    return (
      <section
        className="panel effect effect--holo effect--empty"
        aria-label="本回合效果"
        data-testid="effect-window"
      >
        <header className="panel__head">
          <span className="mono-label">HOLO // 本回合效果</span>
        </header>
        <p className="effect__empty">做完一个动作，这里会显示「之前 → 之后」发生了什么。</p>
      </section>
    );
  }

  const fields = report.fields;
  const showDetails = !quickMode && (detailMode || expanded);
  const animate = !reducedMotion && !quickMode;
  const sectionRows = report.sections.flatMap((section) => section.rows);
  const compactRows = report.rows.slice(0, 6);
  const displayRows = showDetails ? sectionRows : compactRows;
  const canExpand = !quickMode && !detailMode && sectionRows.length > compactRows.length;

  return (
    <section
      className={`panel effect effect--holo${reducedMotion ? ' is-static' : ''}`}
      aria-label="本回合效果"
      data-testid="effect-window"
      data-holo="true"
      ref={cardRef}
    >
      <header className="panel__head">
        <span className="mono-label">HOLO // 本回合效果 · 第 {report.step} 步</span>
        <span className={`effect__action effect__action--${report.action}`}>{report.action}</span>
      </header>
      <h3 className="effect__headline" data-testid="effect-headline">
        {report.headline}
      </h3>
      <ul className="effect__rows" data-testid="effect-rows">
        {displayRows.map((row, index) => (
          <Row
            key={`${row.id}-${index}`}
            row={row}
            animate={animate}
            showSource={showDetails}
          />
        ))}
      </ul>
      <p className="visually-hidden" aria-live="polite" data-testid="effect-live-summary">
        {summaryOf(report)}
      </p>

      {canExpand ? (
        <button
          type="button"
          className="btn btn--tiny btn--ghost"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? '收起' : '展开详细'}
        </button>
      ) : null}

      {!quickMode && report.output ? (
        <div className="effect__section" data-testid="effect-output">
          <span className="mono-label">输出</span>
          <p className="effect__quote">{report.output.text.slice(0, 120)}</p>
          {report.output.asserted.length > 0 ? (
            <p className="effect__facts">
              {report.output.asserted.map((line) => (
                <span key={line.factId} className={`claim claim--${line.ground}`}>
                  {line.label}（{line.ground === 'none' ? '无依据' : line.ground === 'verbatim' ? '原文' : '摘要'}）
                </span>
              ))}
            </p>
          ) : null}
          {report.output.unverified.length > 0 ? (
            <p className="effect__unverified" data-testid="effect-unverified">
              未核验 {report.output.unverified.length} 句
            </p>
          ) : null}
          {report.output.denied.length > 0 ? (
            <p className="effect__denied">被否定挡掉：{report.output.denied.join('、')}</p>
          ) : null}
        </div>
      ) : null}

      {!quickMode && report.userReaction ? (
        <div className="effect__section" data-testid="effect-user-reaction">
          <span className="mono-label">用户反应</span>
          <p>
            {report.userReaction.text}
            <span className="effect__meta">
              {' '}
              · {report.userReaction.intent} ·{' '}
              {report.userReaction.source === 'llm' ? '真实 LLM' : '脚本台词'}
            </span>
          </p>
        </div>
      ) : null}

      {!quickMode && report.tool ? (
        <div className="effect__section" data-testid="effect-tool">
          <span className="mono-label">工具结果</span>
          <p>
            {report.tool.tool} {report.tool.ok ? '✔' : '✘'}
            {report.tool.code ? ` ${report.tool.code}` : ''} — {report.tool.title}
            {report.tool.enteredContext ? '（占 1 格上下文）' : '（未入上下文）'}
          </p>
        </div>
      ) : null}

      {report.curveball ? (
        <div className="effect__section effect__section--curveball" data-testid="effect-curveball">
          <span className="mono-label">世界变了 · {report.curveball.kind}</span>
          <p>{report.curveball.text}</p>
          {report.curveball.invalidated.length > 0 ? (
            <p className="effect__invalidated">
              已失效：{report.curveball.invalidated.join('、')}
            </p>
          ) : null}
        </div>
      ) : null}

      {!quickMode && undoInfo ? (
        <div className="effect__section" data-testid="effect-undo">
          <span className="mono-label">撤回</span>
          <p>
            撤回：第 {undoInfo.step} 步 · 退回 {undoInfo.refundedTokens} token · 步数不退
          </p>
        </div>
      ) : null}

      {!quickMode && fields.includes('efficiency') && efficiencyText ? (
        <p className="effect__meta" data-testid="effect-efficiency">
          token 效率：{efficiencyText}
        </p>
      ) : null}
      {!quickMode && fields.includes('budget') && budgetText ? (
        <p className="effect__meta" data-testid="effect-budget">
          预算余量：{budgetText}
        </p>
      ) : null}

      {!quickMode && coach && onCoach ? (
        <div className="effect__coach" data-testid="effect-coach">
          <p>{coach.reason}</p>
          <button type="button" className="btn btn--tiny btn--primary" onClick={() => onCoach(coach.action)}>
            {coach.label}
          </button>
        </div>
      ) : null}

      {report.tips.length > 0 ? (
        <ul className="effect__tips" aria-label="教学提示">
          {report.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
