import { useMemo } from 'react';
import { TOOL_LABELS, TOOL_ORDER, TOOL_UNLOCK } from '../../engine/constants';
import { parseToolCall, toolJsonSchema } from '../../engine/toolSchema';
import type { LevelDefinition, ToolCallRecord, ToolId } from '../../engine/types';
import { isImeComposing } from '../keyboard';
import { TabList } from './TabList';

export interface ToolJsonEditorProps {
  level: LevelDefinition;
  toolId: ToolId | null;
  onToolChange: (id: ToolId) => void;
  argsText: string;
  onArgsTextChange: (text: string) => void;
  onExecute: () => void;
  history: ToolCallRecord[];
  disabled: boolean;
}

export function toolExampleText(level: LevelDefinition, toolId: ToolId): string {
  const tool = level.tools.find((item) => item.id === toolId);
  if (!tool) return '{}';
  const args: Record<string, string | number | boolean> = {};
  for (const param of tool.params) {
    if (param.required === false) continue;
    if (param.kind === 'choice') args[param.name] = param.choices?.[0]?.value ?? '';
    else if (param.kind === 'number') args[param.name] = param.min ?? 1;
    else if (param.kind === 'boolean') args[param.name] = false;
    else args[param.name] = param.placeholder ?? '示例';
  }
  return JSON.stringify(args, null, 2);
}

/** 终端预览里的轻量 JSON 语法着色（不参与校验，只做视觉）。 */
function highlightJsonLine(line: string): JSX.Element[] {
  const parts: JSX.Element[] = [];
  const pattern = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?)|\b(true|false|null)\b/g;
  let last = 0;
  let match: RegExpExecArray | null = pattern.exec(line);
  let key = 0;
  while (match) {
    if (match.index > last) {
      parts.push(
        <span key={`plain-${key++}`} className="json-plain">
          {line.slice(last, match.index)}
        </span>,
      );
    }
    if (match[2] !== undefined) {
      parts.push(
        <span key={`key-${key++}`} className="json-key">
          {match[1]}
        </span>,
        <span key={`punct-${key++}`} className="json-punct">
          {match[2]}
        </span>,
      );
    } else if (match[1] !== undefined) {
      parts.push(
        <span key={`str-${key++}`} className="json-string">
          {match[1]}
        </span>,
      );
    } else if (match[3] !== undefined) {
      parts.push(
        <span key={`num-${key++}`} className="json-number">
          {match[3]}
        </span>,
      );
    } else {
      parts.push(
        <span key={`bool-${key++}`} className="json-boolean">
          {match[4]}
        </span>,
      );
    }
    last = pattern.lastIndex;
    match = pattern.exec(line);
  }
  if (last < line.length) {
    parts.push(
      <span key={`tail-${key++}`} className="json-plain">
        {line.slice(last)}
      </span>,
    );
  }
  return parts.length > 0 ? parts : [<span key="empty" className="json-plain"> </span>];
}

/** JSON 工具编辑器（规格 §14.4）：工具 tab + schema 卡 + 内联校验 + 历史回填。 */
export function ToolJsonEditor({
  level,
  toolId,
  onToolChange,
  argsText,
  onArgsTextChange,
  onExecute,
  history,
  disabled,
}: ToolJsonEditorProps): JSX.Element {
  const catalog = useMemo(
    () =>
      TOOL_ORDER.map((id) => {
        const owned = level.tools.find((item) => item.id === id);
        return {
          id,
          label: owned?.label ?? TOOL_LABELS[id],
          unlockLevel: TOOL_UNLOCK[id],
          locked: owned === undefined,
          tokens: owned?.tokens ?? 0,
        };
      }),
    [level],
  );
  const tool = toolId ? level.tools.find((item) => item.id === toolId) ?? null : null;
  const locked = toolId !== null && tool === null;
  const parsed = tool ? parseToolCall(level, tool.id, argsText) : null;
  const schemaText = tool ? JSON.stringify(toolJsonSchema(tool), null, 2) : '';
  const recent = history.slice(-3).reverse();
  const errorLine = (() => {
    if (!parsed || parsed.ok) return null;
    const { position, field } = parsed.error;
    if (position !== undefined && position >= 0) {
      return argsText.slice(0, position).split('\n').length;
    }
    if (field) {
      const lines = argsText.split('\n');
      const index = lines.findIndex((line) => line.includes(`"${field}"`));
      return index >= 0 ? index + 1 : null;
    }
    // 部分运行时的 JSON.parse 不带 position（如 Unexpected end of JSON input）：
    // 仍高亮最后一行，提示错误落点；校验结果不变。
    return parsed.error.code === 'json_parse' ? argsText.split('\n').length : null;
  })();

  return (
    <div className="tool-editor" data-testid="tool-json-editor">
      <TabList
        className="tool-editor__tabs"
        idPrefix="tool-tab"
        label="工具"
        tabs={catalog.map((entry) => {
          const active = entry.id === toolId;
          return {
            id: entry.id,
            disabled: entry.locked,
            dataLocked: entry.locked,
            testId: `tool-tab-${entry.id}`,
            title: entry.locked ? `第 ${entry.unlockLevel} 关解锁` : `${entry.label} · ${entry.tokens}T`,
            className: `tool-editor__tab${active ? ' is-active' : ''}${
              entry.locked ? ' is-locked' : ''
            }`,
            label: (
              <>
                <span className="tool-editor__tab-name">{entry.label}</span>
                <span className="tool-editor__tab-meta">
                  {entry.locked ? `▣ 第 ${entry.unlockLevel} 关解锁` : `${entry.tokens}T`}
                </span>
              </>
            ),
          };
        })}
        selected={toolId}
        onSelect={onToolChange}
      />
      <div
        role="tabpanel"
        id="tool-tab-panel"
        aria-labelledby={toolId ? `tool-tab-${toolId}` : undefined}
      >
      {tool ? (
        <>
          <p className="tool-editor__hint">{tool.hint}</p>
          <details className="tool-editor__schema">
            <summary className="mono-label">schema（只读）</summary>
            <pre>{schemaText}</pre>
          </details>
          <div className="tool-editor__params" data-testid="tool-params">
            <span className="mono-label">参数说明</span>
            <ul>
              {tool.params.map((param) => (
                <li key={param.name} data-param={param.name}>
                  <code>{param.name}</code>
                  <span>{param.label}</span>
                  <span className="tool-editor__param-type">
                    {param.kind === 'choice'
                      ? (param.choices ?? []).map((choice) => choice.label).join(' / ')
                      : param.kind}
                  </span>
                  <span className="tool-editor__param-req">
                    {param.required === false ? '可选' : '必填'}
                  </span>
                  {param.help ? <span className="tool-editor__param-help">{param.help}</span> : null}
                </li>
              ))}
            </ul>
          </div>
          <label className="mono-label" htmlFor="tool-args">
            调用参数（JSON）
          </label>
          <div className="tool-editor__terminal" data-testid="json-terminal">
            <div className="tool-editor__terminal-head mono-label">
              <span>JSON // TOOL CALL</span>
              {errorLine ? (
                <span className="json-line-badge" data-testid="json-error-line">
                  LINE {errorLine}
                </span>
              ) : (
                <span className="json-line-badge json-line-badge--ok" data-testid="json-line-ok">
                  SYNTAX
                </span>
              )}
            </div>
            <div className="json-syntax" aria-hidden="true" data-testid="json-syntax">
              {argsText.split('\n').map((line, index) => (
                <div
                  className={`json-line${errorLine === index + 1 ? ' is-error' : ''}`}
                  data-line={index + 1}
                  key={`line-${index}`}
                >
                  <span className="json-line__no">{String(index + 1).padStart(2, '0')}</span>
                  <span className="json-line__code">{highlightJsonLine(line)}</span>
                </div>
              ))}
            </div>
          </div>
          <textarea
            id="tool-args"
            className="tool-editor__input"
            value={argsText}
            rows={4}
            spellCheck={false}
            aria-label="工具调用参数（JSON）"
            aria-invalid={parsed !== null && !parsed.ok}
            aria-describedby="tool-args-status"
            onChange={(event) => onArgsTextChange(event.target.value)}
            onKeyDown={(event) => {
              if (isImeComposing(event) || event.repeat) return;
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (parsed?.ok && !disabled) onExecute();
              }
            }}
          />
          <div id="tool-args-status" className="tool-editor__status" data-testid="tool-status">
            {parsed === null ? null : parsed.ok ? (
              <p className="tool-editor__ok" data-testid="tool-parse-ok">
                将调用 {tool.label}：{Object.entries(parsed.args).map(([key, value]) => `${key} = ${String(value)}`).join('，') || '无参数'}
              </p>
            ) : (
              <p className="tool-editor__error" role="alert" data-testid="tool-error">
                <strong>{parsed.error.code}</strong>：{parsed.error.message} {parsed.error.hint}
              </p>
            )}
          </div>
          <div className="tool-editor__actions">
            <button
              type="button"
              className="btn btn--tiny"
              onClick={() => onArgsTextChange(toolExampleText(level, tool.id))}
            >
              插入示例
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={disabled || parsed === null || !parsed.ok}
              onClick={onExecute}
            >
              执行 ▸
            </button>
          </div>
        </>
      ) : locked ? (
        <p className="tool-editor__locked" role="status" data-testid="tool-locked">
          ▣ 这个工具还没解锁：第 {toolId ? TOOL_UNLOCK[toolId] : '?'} 关可用。先按当前关卡流程走。
        </p>
      ) : (
        <p className="tool-editor__hint">选一个工具开始。</p>
      )}
      </div>

      {recent.length > 0 ? (
        <div className="tool-editor__history">
          <span className="mono-label">最近调用</span>
          {recent.map((record, index) => (
            <button
              key={`${record.step}-${record.tool}-${index}`}
              type="button"
              className="chip chip--mono"
              data-testid={`tool-history-${index}`}
              onClick={() => {
                onToolChange(record.tool);
                onArgsTextChange(JSON.stringify(record.args, null, 2));
              }}
            >
              {record.step}. {record.tool} {record.ok ? '✔' : '✘'}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
