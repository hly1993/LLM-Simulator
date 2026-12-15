import type { AutopsyItem } from '../../engine/types';

function originText(item: AutopsyItem): string {
  switch (item.origin.kind) {
    case 'initial_slot':
      return `初始上下文「${item.origin.title}」${item.origin.focusedAtStep === null ? '（从未聚焦）' : `（第 ${item.origin.focusedAtStep} 步聚焦）`}`;
    case 'tool':
      return item.origin.step > 0
        ? `工具 ${item.origin.tool}（第 ${item.origin.step} 步成功调用）`
        : `工具 ${item.origin.tool}（从未成功调用）`;
    case 'memory':
      return `记忆便签 ${item.origin.noteId}（${item.origin.fidelity === 'verbatim' ? '原文' : '摘要'}）`;
    default:
      return '关卡里根本没有这条事实（凭印象说的）';
  }
}

const CODE_TEXT: Record<AutopsyItem['violationCode'], string> = {
  hallucination: '幻觉',
  verbatim: '引用不保真',
  assumption: '把假设写成事实',
  leak: '泄密',
  unverified: '未核验',
};

/** 失败验尸报告（A3）：逐条指出哪句话没依据、依据本来在哪、是否已淘汰、怎么改。 */
export function AutopsyList({ items }: { items: AutopsyItem[] }): JSX.Element | null {
  if (items.length === 0) return null;
  return (
    <section className="autopsy" data-testid="autopsy">
      <h3 className="mono-label">失败验尸（{items.length} 条）</h3>
      <ul className="autopsy__list">
        {items.map((item, index) => (
          <li className="autopsy__item" key={`${item.factId}-${item.step}-${index}`} data-testid={`autopsy-${index}`}>
            <p className="autopsy__quote">「{item.quote}」</p>
            <p className="autopsy__line">
              <span className="mono-label">{CODE_TEXT[item.violationCode]}</span> {item.factLabel}
              <span className="autopsy__step">（第 {item.step} 步）</span>
            </p>
            <p className="autopsy__origin">
              {item.violationCode === 'unverified'
                ? '类型：必需目标未完成'
                : `依据：${originText(item)}`}
            </p>
            {item.evictedAtStep !== null ? (
              <p className="autopsy__evicted">第 {item.evictedAtStep} 步时这条依据被挤出/作废了。</p>
            ) : null}
            <p className="autopsy__advice">建议：{item.advice}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
