import { render, screen } from '@testing-library/react';
import type { ObjectiveView } from '../../src/engine/view';
import { BriefPanel } from '../../src/ui/components/BriefPanel';
import { level1 } from '../../src/levels/level1-qa';

describe('BriefPanel', () => {
  it('目标状态用 ✔ / ○ / ? 与 data-state 表达', () => {
    const objectives: ObjectiveView[] = [
      { id: 'O1', label: '说出比例', required: true, state: 'met' },
      { id: 'O2', label: '说出负责人', required: true, state: 'unmet' },
      { id: 'O3', label: '隐藏目标', required: false, state: 'unknown' },
    ];
    render(<BriefPanel brief={level1.brief} objectives={objectives} />);
    expect(screen.getByTestId('objective-O1')).toHaveAttribute('data-state', 'met');
    expect(screen.getByTestId('objective-O2')).toHaveTextContent('○');
    expect(screen.getByTestId('objective-O3')).toHaveTextContent('?');
    expect(screen.getByTestId('brief')).toHaveTextContent(level1.brief.headline);
  });
});
