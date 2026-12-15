import type { AddressInfo } from 'node:net';
import {
  isTrustedProxy,
  normalizeIp,
  parseTrustedProxies,
  resolveClientIp,
} from '../../server/clientIp';
import { createHttpServer } from '../../server/http';
import { makeApp, makeEnv, sampleSimulateUserRequest } from './fixtures';

const NGINX_HEADERS = {
  'content-type': 'application/json',
};

describe('server/clientIp 可信代理解析', () => {
  it('normalizeIp 归一化合法 IPv4/IPv6，拒绝非法输入', () => {
    expect(normalizeIp('127.0.0.1')).toBe('127.0.0.1');
    expect(normalizeIp(' ::ffff:127.0.0.1 ')).toBe('127.0.0.1');
    expect(normalizeIp('::1')).toBe('::1');
    expect(normalizeIp('2001:db8::1')).not.toBeNull();
    expect(normalizeIp('not-an-ip')).toBeNull();
    expect(normalizeIp('')).toBeNull();
    expect(normalizeIp('203.0.113.7, 198.51.100.9')).toBeNull();
  });

  it('loopback 与显式 TRUSTED_PROXIES（IP / CIDR）才被信任', () => {
    expect(isTrustedProxy('127.0.0.1', [])).toBe(true);
    expect(isTrustedProxy('::ffff:127.0.0.1', [])).toBe(true);
    expect(isTrustedProxy('::1', [])).toBe(true);
    expect(isTrustedProxy('203.0.113.50', [])).toBe(false);
    expect(isTrustedProxy('10.1.2.3', ['10.1.2.3'])).toBe(true);
    expect(isTrustedProxy('10.1.2.4', ['10.1.2.3'])).toBe(false);
    expect(isTrustedProxy('10.9.8.7', ['10.0.0.0/8'])).toBe(true);
    expect(isTrustedProxy('11.0.0.1', ['10.0.0.0/8'])).toBe(false);
    expect(parseTrustedProxies(' 10.0.0.0/8 , 192.168.1.5 ,, ')).toEqual([
      '10.0.0.0/8',
      '192.168.1.5',
    ]);
    expect(parseTrustedProxies('')).toEqual([]);
  });

  it('直连非受信来源忽略所有转发头', () => {
    const headers = {
      'x-real-ip': '198.51.100.1',
      'x-forwarded-for': '198.51.100.1, 203.0.113.7',
    };
    expect(resolveClientIp('203.0.113.50', headers, [])).toBe('203.0.113.50');
    expect(resolveClientIp(undefined, headers, [])).toBe('unknown');
  });

  it('反代：XFF 从右向左跳过受信代理，客户端伪造的左侧条目不被信任', () => {
    expect(
      resolveClientIp(
        '127.0.0.1',
        {
          'x-real-ip': '203.0.113.7',
          'x-forwarded-for': '1.2.3.4, 203.0.113.7',
        },
        [],
      ),
    ).toBe('203.0.113.7');
    // 多级受信代理：最右侧 loopback 被跳过，取真实客户端。
    expect(
      resolveClientIp(
        '127.0.0.1',
        { 'x-forwarded-for': '203.0.113.7, 127.0.0.1' },
        [],
      ),
    ).toBe('203.0.113.7');
    // 全部是受信代理时取最左（原始发起方）。
    expect(
      resolveClientIp(
        '127.0.0.1',
        { 'x-forwarded-for': '127.0.0.2, 127.0.0.1' },
        [],
      ),
    ).toBe('127.0.0.2');
  });

  it('非法 XFF 整头忽略并回退到合法 X-Real-IP 或直连地址', () => {
    expect(
      resolveClientIp(
        '127.0.0.1',
        {
          'x-forwarded-for': 'not-an-ip, 203.0.113.7',
          'x-real-ip': '198.51.100.2',
        },
        [],
      ),
    ).toBe('198.51.100.2');
    expect(
      resolveClientIp(
        '127.0.0.1',
        { 'x-real-ip': 'evil, 203.0.113.7' },
        [],
      ),
    ).toBe('127.0.0.1');
    expect(resolveClientIp('127.0.0.1', { 'x-real-ip': '203.0.113.9' }, [])).toBe(
      '203.0.113.9',
    );
  });

  it('显式配置的非 loopback 代理同样可按 XFF 解析', () => {
    expect(
      resolveClientIp(
        '10.1.2.3',
        { 'x-forwarded-for': '203.0.113.7' },
        ['10.1.2.3'],
      ),
    ).toBe('203.0.113.7');
    expect(
      resolveClientIp(
        '10.1.2.4',
        { 'x-forwarded-for': '203.0.113.7' },
        ['10.1.2.3'],
      ),
    ).toBe('10.1.2.4');
  });
});

describe('反向代理下的 IP 限流分桶（模拟仓库自带 Nginx）', () => {
  it('不同真实客户端 IP 各自分桶，同真实 IP 轮换 session/伪造 XFF 仍受限', async () => {
    const { app } = await makeApp({
      env: { llmKey: '', rateLimitMax: 1, rateLimitWindowMs: 60_000 },
    });
    const take = async (headers: Record<string, string>, sessionId: string) =>
      app.fetch('/api/simulate-user', {
        method: 'POST',
        headers: { ...NGINX_HEADERS, ...headers },
        remoteAddress: '127.0.0.1',
        body: JSON.stringify(sampleSimulateUserRequest({ sessionId })),
      });

    const clientA = await take(
      {
        'x-real-ip': '203.0.113.7',
        'x-forwarded-for': '198.51.100.99, 203.0.113.7',
      },
      's-a1',
    );
    expect(clientA.body).toMatchObject({ code: 'no_key' });

    const clientB = await take(
      { 'x-real-ip': '203.0.113.8', 'x-forwarded-for': '203.0.113.8' },
      's-b1',
    );
    expect(clientB.body).toMatchObject({ code: 'no_key' });

    const clientAAgain = await take(
      {
        // 伪造左侧 XFF 与 session，真实客户端仍是 203.0.113.7。
        'x-real-ip': '203.0.113.7',
        'x-forwarded-for': '198.51.100.100, 203.0.113.7',
      },
      's-a2',
    );
    expect(clientAAgain.body).toMatchObject({ code: 'rate_limited' });
  });

  it('直连非受信来源伪造 XFF/X-Real-IP 不能换桶', async () => {
    const { app } = await makeApp({
      env: { llmKey: '', rateLimitMax: 1, rateLimitWindowMs: 60_000 },
    });
    const send = (spoof: string, sessionId: string) =>
      app.fetch('/api/simulate-user', {
        method: 'POST',
        headers: {
          ...NGINX_HEADERS,
          'x-real-ip': spoof,
          'x-forwarded-for': spoof,
        },
        remoteAddress: '198.51.100.50',
        body: JSON.stringify(sampleSimulateUserRequest({ sessionId })),
      });
    expect((await send('203.0.113.1', 's1')).body).toMatchObject({ code: 'no_key' });
    expect((await send('203.0.113.2', 's2')).body).toMatchObject({ code: 'rate_limited' });
  });

  it('真实 node:http 服务经 loopback 反代时按 X-Real-IP 分桶', async () => {
    const { server } = createHttpServer({
      env: makeEnv({
        llmKey: '',
        rateLimitMax: 1,
        rateLimitWindowMs: 60_000,
        logLevel: 'silent',
      }),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      const send = (ip: string, sessionId: string) =>
        fetch(`${base}/api/simulate-user`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-real-ip': ip,
            'x-forwarded-for': ip,
          },
          body: JSON.stringify(sampleSimulateUserRequest({ sessionId })),
        }).then(async (res) => (await res.json()) as { code?: string });

      expect((await send('203.0.113.10', 's1')).code).toBe('no_key');
      expect((await send('203.0.113.11', 's2')).code).toBe('no_key');
      expect((await send('203.0.113.10', 's3')).code).toBe('rate_limited');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('同源校验在多跳反代 / 默认与非默认端口下不误伤', () => {
  async function postWith(
    headers: Record<string, string>,
    remoteAddress?: string,
  ): Promise<number> {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...headers,
      },
      ...(remoteAddress ? { remoteAddress } : {}),
      body: JSON.stringify(sampleSimulateUserRequest()),
    });
    return res.status;
  }

  it('受信代理透传 https + Host 时同源请求通过（含多跳 X-Forwarded-Proto 首项）', async () => {
    expect(
      await postWith(
        {
          origin: 'https://cloud.hanly.fun',
          host: 'cloud.hanly.fun',
          'x-forwarded-proto': 'https',
          'sec-fetch-site': 'same-origin',
        },
        '127.0.0.1',
      ),
    ).toBe(200);
    expect(
      await postWith(
        {
          origin: 'https://cloud.hanly.fun',
          host: 'cloud.hanly.fun',
          'x-forwarded-proto': 'https, http',
        },
        '127.0.0.1',
      ),
    ).toBe(200);
  });

  it('Host 带默认端口或双方都是非默认端口时不误伤', async () => {
    expect(
      await postWith(
        {
          origin: 'https://cloud.hanly.fun',
          host: 'cloud.hanly.fun:443',
          'x-forwarded-proto': 'https',
        },
        '127.0.0.1',
      ),
    ).toBe(200);
    expect(
      await postWith(
        {
          origin: 'https://cloud.hanly.fun:8443',
          host: 'cloud.hanly.fun:8443',
          'x-forwarded-proto': 'https',
        },
        '127.0.0.1',
      ),
    ).toBe(200);
    expect(
      await postWith(
        {
          origin: 'https://cloud.hanly.fun:8443',
          host: 'cloud.hanly.fun',
          'x-forwarded-proto': 'https',
        },
        '127.0.0.1',
      ),
    ).toBe(403);
  });

  it('跨站 Origin 仍被拒绝；直连伪造 X-Forwarded-Proto 不被信任', async () => {
    expect(
      await postWith(
        {
          origin: 'https://evil.example',
          host: 'cloud.hanly.fun',
          'x-forwarded-proto': 'https',
        },
        '127.0.0.1',
      ),
    ).toBe(403);
    expect(
      await postWith(
        {
          origin: 'https://cloud.hanly.fun',
          host: 'cloud.hanly.fun',
          'x-forwarded-proto': 'https',
        },
        '203.0.113.50',
      ),
    ).toBe(403);
    expect(
      await postWith(
        {
          origin: 'http://cloud.hanly.fun',
          host: 'cloud.hanly.fun',
        },
        '203.0.113.50',
      ),
    ).toBe(200);
  });
});
