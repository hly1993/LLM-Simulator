/**
 * 可信代理后的真实客户端 IP 解析。
 * - 永远信任 loopback（127.0.0.0/8、::1）与显式配置的 `TRUSTED_PROXIES`（IP 或 CIDR）；
 * - 仅当直连对端是受信代理时才读取 `X-Forwarded-For` / `X-Real-IP`；
 * - XFF 从右向左跳过受信代理取第一个非代理地址，客户端预置的左侧伪造项不会被选中；
 * - 非法转发头整头忽略，回退直连地址。
 */
import { isIP } from 'node:net';

export type HeaderMap = Record<string, string | string[] | undefined>;

export function headerValue(headers: HeaderMap | undefined, name: string): string {
  if (!headers) return '';
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name) continue;
    if (Array.isArray(value)) return value.join(',').trim();
    return (value ?? '').trim();
  }
  return '';
}

/** 归一化 IP：去掉首尾空白/方括号、IPv4-mapped IPv6 折叠为 IPv4、IPv6 小写；非法返回 null。 */
export function normalizeIp(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(value);
  if (mapped) value = mapped[1]!;
  const family = isIP(value);
  if (family === 4) return value;
  if (family === 6) return value.toLowerCase();
  return null;
}

function isLoopbackIp(ip: string): boolean {
  if (ip.startsWith('127.')) return true;
  return ip === '::1' || ip === '0:0:0:0:0:0:0:1';
}

function ipv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let out = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    out = (out << 8n) | BigInt(value);
  }
  return out;
}

function ipv6ToBigInt(ip: string): bigint | null {
  const expanded = ip.toLowerCase();
  if (isIP(expanded) !== 6) return null;
  const halves = expanded.split('::');
  if (halves.length > 2) return null;
  const parseGroups = (part: string): string[] | null => {
    if (part === '') return [];
    const groups = part.split(':');
    return groups.every((group) => /^[0-9a-f]{1,4}$/.test(group)) ? groups : null;
  };
  const left = parseGroups(halves[0] ?? '');
  const right = halves.length === 2 ? parseGroups(halves[1] ?? '') : [];
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...left, ...Array.from({ length: halves.length === 2 ? missing : 0 }, () => '0'), ...right];
  if (groups.length !== 8) return null;
  let out = 0n;
  for (const group of groups) {
    out = (out << 16n) | BigInt(Number.parseInt(group, 16));
  }
  return out;
}

function matchesCidr(ip: string, entry: string): boolean {
  const slash = entry.lastIndexOf('/');
  if (slash <= 0) return false;
  const base = normalizeIp(entry.slice(0, slash));
  const prefixText = entry.slice(slash + 1).trim();
  if (!base || !/^\d+$/.test(prefixText)) return false;
  const prefix = Number.parseInt(prefixText, 10);
  const ipFamily = isIP(ip);
  const baseFamily = isIP(base);
  if (ipFamily !== baseFamily) return false;
  if (ipFamily === 4) {
    if (prefix < 1 || prefix > 32) return false;
    const ipValue = ipv4ToBigInt(ip);
    const baseValue = ipv4ToBigInt(base);
    if (ipValue === null || baseValue === null) return false;
    const mask = ((1n << BigInt(prefix)) - 1n) << BigInt(32 - prefix);
    return (ipValue & mask) === (baseValue & mask);
  }
  if (prefix < 1 || prefix > 128) return false;
  const ipValue = ipv6ToBigInt(ip);
  const baseValue = ipv6ToBigInt(base);
  if (ipValue === null || baseValue === null) return false;
  const mask = ((1n << BigInt(prefix)) - 1n) << BigInt(128 - prefix);
  return (ipValue & mask) === (baseValue & mask);
}

export function parseTrustedProxies(raw: string | undefined): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function isTrustedProxy(
  remoteAddress: string | undefined,
  trustedProxies: readonly string[] = [],
): boolean {
  const ip = normalizeIp(remoteAddress);
  if (!ip) return false;
  if (isLoopbackIp(ip)) return true;
  for (const entry of trustedProxies) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (trimmed.includes('/')) {
      if (matchesCidr(ip, trimmed)) return true;
    } else {
      const normalized = normalizeIp(trimmed);
      if (normalized && normalized === ip) return true;
    }
  }
  return false;
}

/**
 * 解析限流与日志使用的客户端地址。无 `remoteAddress`（内存测试）时不信任任何转发头，
 * 返回 `unknown`，保持既有直连/CLI/测试行为。
 */
export function resolveClientIp(
  remoteAddress: string | undefined,
  headers: HeaderMap | undefined,
  trustedProxies: readonly string[] = [],
): string {
  const remote = normalizeIp(remoteAddress);
  if (!remote) {
    const fallback = (remoteAddress ?? '').trim();
    return fallback || 'unknown';
  }
  if (!isTrustedProxy(remote, trustedProxies)) return remote;

  const xff = headerValue(headers, 'x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((part) => part.trim());
    const normalized = parts.map((part) => normalizeIp(part));
    if (normalized.length > 0 && normalized.every((value): value is string => value !== null)) {
      const chain = normalized as string[];
      for (let index = chain.length - 1; index >= 0; index -= 1) {
        const candidate = chain[index]!;
        if (!isTrustedProxy(candidate, trustedProxies)) return candidate;
      }
      return chain[0] ?? remote;
    }
  }
  const realIp = normalizeIp(headerValue(headers, 'x-real-ip'));
  if (realIp) return realIp;
  return remote;
}

/** 仅受信代理的 X-Forwarded-Proto 生效；多跳取第一跳，非法值按 http。 */
export function resolveRequestProtocol(headers: HeaderMap | undefined, trustedProxy: boolean): 'http' | 'https' {
  if (!trustedProxy) return 'http';
  const raw = headerValue(headers, 'x-forwarded-proto');
  const first = raw.split(',')[0]?.trim().toLowerCase();
  return first === 'https' || first === 'http' ? first : 'http';
}
