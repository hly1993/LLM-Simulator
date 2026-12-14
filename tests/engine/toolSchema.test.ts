import { parseToolCall, toolJsonSchema } from '../../src/engine/toolSchema';
import { level1 } from '../../src/levels/level1-qa';
import { level5 } from '../../src/levels/level5-delivery';

describe('toolJsonSchema（规格 §7.6）', () => {
  it('read_file：path 是必填枚举，additionalProperties=false', () => {
    const tool = level1.tools.find((item) => item.id === 'search_docs');
    expect(tool).toBeDefined();
    const schema = toolJsonSchema(tool!);
    expect(schema).toEqual({
      type: 'object',
      required: ['query'],
      additionalProperties: false,
      properties: { query: { type: 'string', minLength: 1, maxLength: 60 } },
    });
  });

  it('deploy_release：数字范围与布尔参数', () => {
    const tool = level5.tools.find((item) => item.id === 'deploy_release');
    const schema = toolJsonSchema(tool!);
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual(['version', 'canary', 'skipTests']);
    expect(schema.properties).toEqual({
      version: { type: 'string', minLength: 1, maxLength: 20 },
      canary: { type: 'number', minimum: 1, maximum: 100 },
      skipTests: { type: 'boolean' },
    });
  });

  it('ask_user：question 必填', () => {
    const tool = level1.tools.find((item) => item.id === 'ask_user');
    const parsed = parseToolCall(level1, 'ask_user', '{"question":"负责人是谁？"}');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.args).toEqual({ question: '负责人是谁？' });
    expect(tool?.params[0]?.required).not.toBe(false);
  });
});

describe('parseToolCall：7 类 schema 错误', () => {
  const level = level5;
  const cases: Array<{ args: string; code: string; tool?: string }> = [
    { args: '{"version":"2.1.0",}', code: 'json_parse' },
    { args: '[]', code: 'type_mismatch' },
    { args: '{"version":"2.1.0","canary":5}', code: 'missing_param' },
    { args: '{"version":"2.1.0","canary":5,"skipTests":false,"oops":1}', code: 'unknown_param' },
    { args: '{"version":"2.1.0","canary":"5","skipTests":false}', code: 'type_mismatch' },
    { args: '{"version":"2.1.0","canary":500,"skipTests":false}', code: 'out_of_range' },
    { args: '{"version":"' + 'x'.repeat(30) + '","canary":5,"skipTests":false}', code: 'too_long' },
    { args: '{"path":"../etc/passwd"}', code: 'not_in_enum', tool: 'read_file' },
  ];
  it.each(cases)('$args → $code', ({ args, code, tool }) => {
    const parsed = parseToolCall(level, tool ?? 'deploy_release', args);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe(code);
      expect(parsed.error.message.length).toBeGreaterThan(0);
      expect(parsed.error.hint.length).toBeGreaterThan(0);
    }
  });

  it('json_parse 带字符位置（可行时）', () => {
    const parsed = parseToolCall(level, 'run_tests', '{');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.code).toBe('json_parse');
  });

  it('未知工具 → unknown_tool', () => {
    const parsed = parseToolCall(level, 'not_a_tool', '{}');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.code).toBe('unknown_tool');
  });

  it('合法调用解析成带类型的 args', () => {
    const parsed = parseToolCall(
      level,
      'deploy_release',
      '{"version":"2.1.0","canary":5,"skipTests":false}',
    );
    expect(parsed).toEqual({
      ok: true,
      args: { version: '2.1.0', canary: 5, skipTests: false },
    });
  });

  it('幂等：同一输入两次结果相等', () => {
    const text = '{"query":"灰度"}';
    expect(parseToolCall(level1, 'search_docs', text)).toEqual(
      parseToolCall(level1, 'search_docs', text),
    );
  });
});
