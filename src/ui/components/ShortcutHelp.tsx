export interface ShortcutHelpProps {
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: '1 – 5', desc: '选中对应动作卡（输入框聚焦时无效）' },
  { keys: 'Enter', desc: '说话输入框 = 发送；工具 JSON = 执行（输入框内）' },
  { keys: 'Shift+Enter', desc: '输入框内换行' },
  { keys: 'Alt+1 / Alt+2', desc: '切换「说话」/「工具 JSON」页签' },
  { keys: 'Alt+D', desc: '切换详细模式（效果窗全字段）' },
  { keys: 'u', desc: '撤回一步（需确认，每局一次）' },
  { keys: 's', desc: '提交（再按一次确认）' },
  { keys: 'Esc', desc: '取消选择 / 关闭弹层' },
  { keys: '?', desc: '打开或关闭这个面板' },
  { keys: 't', desc: '跳到事件时间线' },
  { keys: '← / →', desc: '在槽卡片之间移动焦点' },
];

/** 快捷键面板（? 开关）。 */
export function ShortcutHelp({ onClose }: ShortcutHelpProps): JSX.Element {
  return (
    <div className="help" data-testid="shortcut-help" role="dialog" aria-label="快捷键">
      <header className="panel__head">
        <span className="mono-label">键盘</span>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          关闭
        </button>
      </header>
      <dl className="help__list">
        {SHORTCUTS.map((item) => (
          <div className="help__row" key={item.keys}>
            <dt>
              <kbd>{item.keys}</kbd>
            </dt>
            <dd>{item.desc}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
