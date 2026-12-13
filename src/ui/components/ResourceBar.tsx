import type { Resources } from '../../engine/types';

export interface ResourceBarProps {
  resources: Resources;
  step: number;
  maxSteps: number;
}

function Meter(props: { label: string; value: string; ratio: number; tone: string }): JSX.Element {
  const pct = Math.max(0, Math.min(100, Math.round(props.ratio * 100)));
  return (
    <div className="meter">
      <span className="mono-label">{props.label}</span>
      <span className="meter__value">{props.value}</span>
      <span className="meter__track" aria-hidden="true">
        <span
          className="meter__fill"
          style={{ width: `${pct}%`, background: props.tone }}
        />
      </span>
    </div>
  );
}

/** 底栏资源仪表：注意力用点阵（●●●○）以区别于条形。 */
export function ResourceBar({ resources, step, maxSteps }: ResourceBarProps): JSX.Element {
  const filled = Math.max(0, resources.attention);
  const empty = Math.max(0, resources.attentionMax - filled);
  const dots = '●'.repeat(filled) + '○'.repeat(empty);

  return (
    <div className="meters" data-testid="resource-bar" aria-live="polite">
      <div className="meter meter--attention">
        <span className="mono-label">注意力</span>
        <span className="meter__dots" data-testid="attention-dots">
          {dots}
        </span>
      </div>
      <Meter
        label="token"
        value={`${resources.tokensSpent} / ${resources.tokenBudget}`}
        ratio={resources.tokensSpent / Math.max(1, resources.tokenBudget)}
        tone="var(--c-output)"
      />
      <Meter label="步数" value={`${step}/${maxSteps}`} ratio={step / Math.max(1, maxSteps)} tone="var(--c-attention)" />
      <Meter label="把握度" value={String(resources.confidence)} ratio={resources.confidence / 100} tone="var(--c-context)" />
      <Meter label="信任" value={String(resources.trust)} ratio={resources.trust / 100} tone="var(--c-trust)" />
      <Meter label="风险" value={String(resources.risk)} ratio={resources.risk / 100} tone="var(--c-risk)" />
    </div>
  );
}
