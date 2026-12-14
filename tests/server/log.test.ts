import { createLogger, redactFields, type LogFields } from '../../server/log';

describe('server/log 脱敏与级别（F-05）', () => {
  it('redactFields 只保留白名单，额外字段被丢弃', () => {
    const out = redactFields({
      prompt: '完整提示词 SECRET',
      apiKey: 'sk-secret',
      text: '模型输出',
      stack: 'at boom',
      event: 'not-a-field',
      code: 'timeout',
      model: 'deepseek-chat',
      latencyMs: 12,
      chars: 34,
      sessionPrefix: 'abcdefghijk',
    });
    expect(out).toEqual({
      code: 'timeout',
      model: 'deepseek-chat',
      latencyMs: 12,
      chars: 34,
      sessionPrefix: 'abcdefgh',
    });
    expect(JSON.stringify(out)).not.toContain('SECRET');
    expect(JSON.stringify(out)).not.toContain('sk-secret');
    expect(JSON.stringify(out)).not.toContain('not-a-field');
  });

  it('级别过滤、sessionPrefix 截 8、输出单行（换行被转义）', () => {
    const lines: Array<{ level: string; line: string }> = [];
    const logger = createLogger({
      level: 'warn',
      sink: (level, line) => lines.push({ level, line }),
    });
    logger('info', 'debug.should_not_emit', { chars: 1 });
    logger('warn', 'simulate_user.fallback', {
      code: 'timeout',
      sessionPrefix: '1234567890',
      model: 'line\nbreak',
      prompt: 'SECRET',
    } as unknown as Omit<LogFields, 'event'>);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.level).toBe('warn');
    const line = lines[0]?.line ?? '';
    expect(line).toContain('sessionPrefix="12345678"');
    expect(line).toContain('code="timeout"');
    expect(line).not.toContain('SECRET');
    expect(line).not.toContain('prompt');
    expect(line.split('\n')).toHaveLength(1);
    expect(line).toContain('line\\nbreak');
  });
});
