import { render, screen } from '@testing-library/react';
import { PipelineRail } from '../../src/ui/components/PipelineRail';
import { stageForAction } from '../../src/ui/pipelineStage';

describe('stageForAction', () => {
  it('五个动作与提交的管线映射正确', () => {
    expect(stageForAction('focus')).toBe('assemble');
    expect(stageForAction('think')).toBe('assemble');
    expect(stageForAction('memory')).toBe('assemble');
    expect(stageForAction('speak')).toBe('output');
    expect(stageForAction('tool')).toBe('tool');
    expect(stageForAction('submit')).toBe('output');
    expect(stageForAction(null)).toBe('core');
  });
});

describe('PipelineRail', () => {
  it('渲染五个阶段并高亮当前阶段', () => {
    render(<PipelineRail stage="tool" />);
    const stages = screen.getAllByRole('listitem');
    expect(stages).toHaveLength(5);
    expect(screen.getByText('工具路由').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('输入').closest('li')).not.toHaveAttribute('aria-current');
  });

  it('默认高亮模型核心', () => {
    render(<PipelineRail stage={stageForAction(null)} />);
    expect(screen.getByText('模型核心').closest('li')).toHaveAttribute('aria-current', 'step');
  });
});
