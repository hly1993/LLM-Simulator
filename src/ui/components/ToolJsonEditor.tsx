import { useMemo } from 'react';
import { TOOL_RESPONSE_SECONDS } from '../../engine/responseTime';
import { parseToolCall, toolJsonSchema } from '../../engine/toolSchema';
import type { LevelDefinition, ToolCallRecord, ToolId, ToolSpec } from '../../engine/types';
import { isImeComposing } from '../keyboard';
import { TabList } from './TabList';

export interface ToolJsonEditorProps {
  /** 可选工具 specs（运行阶段=已挂载工具；准备阶段不会渲染可执行编辑器）。 */
  tools: ToolSpec[];
  toolId: ToolId | null;
  onToolChange: (id: ToolId) => void;
  argsText: string;
  onArgsTextChange: (text: string) => void;
  onExecute: () => void;
  history: ToolCallRecord[];
  disabled: boolean;
  disabledReason?: string | null;
}

/** 生成工具示例参数：choice 默认留空由玩家判断，作者可用 param.example 显式指定或跳过。 */
export function toolExampleText(spec: ToolSpec | null): string {
  if (!spec) return '{}';
  const args: Record<string, string | number | boolean> = {};
  for (const param of spec.params) {
    if (param.example === null) continue;
    if (param.example !== undefined) {
      args[param.name] = param.example;
      continue;
    }
    if (param.required === false) continue;
    if (param.kind === 'choice') {
      if (param.choices?.length === 1 && param.choices[0]) args[param.name] = param.choices[0].value;
      continue;
    }
    if (param.kind === 'number') args[param.name] = param.min ?? 1;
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

/**
 * JSON 工具编辑器（工作台 §6.4）：只展示已挂载工具页签，含成本/预计响应秒/子 Agent 标记；
 * 保留 schema 卡、内联校验、示例与历史回填。
 */
export function ToolJsonEditor({
  tools,
  toolId,
  onToolChange,
  argsText,
  onArgsTextChange,
  onExecute,
  history,
  disabled,
  disabledReason = null,
}: ToolJsonEditorProps): JSX.Element {
  const tool = useMemo(
    () => (toolId ? tools.find((item) => item.id === toolId) ?? null : null),
    [tools, toolId],
  );
  // parseToolCall 只读取 level.tools；这里用已挂载工具列表构造最小解析上下文。
  const parseContext = useMemo(
    () => ({ tools } as unknown as LevelDefinition),
    [tools],
  );
  const parsed = tool ? parseToolCall(parseContext, tool.id, argsText) : null;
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

  const tabs = tools.map((entry) => {
    const active = entry.id === toolId;
    const response = TOOL_RESPONSE_SECONDS[entry.id];
    return {
      id: entry.id,
      testId: `tool-tab-${entry.id}`,
      title: `${entry.label} · ${entry.tokens}T · 预计响应 ${response.toFixed(1)} 秒`,
      className: `tool-editor__tab${active ? ' is-active' : ''}`,
      label: (
        <>
          <span className="tool-editor__tab-name">{entry.label}</span>
          <span className="tool-editor__tab-meta">
            {entry.tokens}T · {response.toFixed(1)}s
          </span>
          {entry.kind === 'subagent' ? (
            <span className="tool-editor__subagent" data-testid="tool-subagent-badge">
              子 Agent
            </span>
          ) : null}
        </>
      ),
    };
  });

  return (
    <div className="tool-editor" data-testid="tool-json-editor">
      {tools.length === 0 ? (
        <p className="tool-editor__empty" role="status" data-testid="tool-empty">
          本局没有挂载工具：在准备阶段勾选要用的工具后才能调用。
        </p>
      ) : (
        <TabList
          className="tool-editor__tabs"
          idPrefix="tool-tab"
          label="已挂载工具"
          tabs={tabs}
          selected={tool?.id ?? null}
          onSelect={onToolChange}
        />
      )}
      <div
        role="tabpanel"
        id="tool-tab-panel"
        aria-labelledby={tool ? `tool-tab-${tool.id}` : undefined}
      >
        {tools.length === 0 ? null : tool ? (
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
                    {param.help ? (
                      <span className="tool-editor__param-help">{param.help}</span>
                    ) : null}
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
                    <span className="json-line__no">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="json-line__code">{highlightJsonLine(line)}</span>
                  </div>
                ))}
              </div>
            </div>
            <textarea
              id="tool-args"
              className="tool-editor__input"
              data-testid="tool-args"
              data-focus-target="tool-args"
              value={argsText}
              rows={4}
              spellCheck={false}
              disabled={disabled}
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
                  将调用 {tool.label}：
                  {Object.entries(parsed.args)
                    .map(([key, value]) => `${key} = ${String(value)}`)
                    .join('，') || '无参数'}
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
                disabled={disabled}
                onClick={() => onArgsTextChange(toolExampleText(tool))}
              >
                插入示例
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={disabled || parsed === null || !parsed.ok}
                title={disabledReason ?? undefined}
                onClick={onExecute}
              >
                执行 ▸
              </button>
            </div>
          </>
        ) : (
          <p className="tool-editor__hint" role="status" data-testid="tool-not-mounted">
            {toolId
              ? '当前工具未挂载：请从已挂载工具页签中选择，或重新进入准备阶段挂载。'
              : '请选择一个已挂载工具开始。'}
          </p>
        )}
      </div>
      {disabled && disabledReason ? (
        <p className="tool-editor__reason" role="status" data-testid="tool-disabled-reason">
          {disabledReason}
        </p>
      ) : null}
      {!tool ? (
        <div className="tool-editor__actions">
          <button type="button" className="btn btn--tiny" disabled>
            插入示例
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled
            title={disabledReason ?? (tools.length === 0 ? '本局没有挂载工具' : '当前工具未挂载')}
          >
            执行 ▸
          </button>
        </div>
      ) : null}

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
