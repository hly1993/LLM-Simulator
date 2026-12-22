import { render, screen } from '@testing-library/react';
import { App } from '../src/App';

it('渲染标题与副标题', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AGENT INTERNALS');
  expect(screen.getByText(/AGENT INTERNALS 2.0/)).toBeInTheDocument();
});

it('标题屏提供开始与关卡选择入口', () => {
  render(<App />);
  expect(screen.getByRole('button', { name: /开始主线任务/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /选择关卡/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /LLM 辅助/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /详细模式/ })).toBeInTheDocument();
});
