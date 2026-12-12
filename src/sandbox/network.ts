/**
 * Network egress policy.
 *
 * The sandbox already removes the network in the default profile. This module is the second
 * layer for the `online` profile: it stops the model (or a prompt-injected page) from using the
 * toolbox to reach loopback services, the host's metadata endpoint, or private networks.
 *
 * Only http/https is allowed. DNS is resolved before the request and every redirect target is
 * re-checked, so a public URL cannot bounce onto 127.0.0.1.
 */

import * as dns from 'dns';
import * as net from 'net';

export class EgressDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EgressDeniedError';
  }
}

export interface EgressOptions {
  /** Permit loopback — only used by the local secondary-agent client, never by web tools. */
  allowLoopback?: boolean;
  /** Maximum redirects to follow. */
  maxRedirects?: number;
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

function inCidr4(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

/** True for addresses that must never be reached by a web tool. */
export function isBlockedAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) {
    const blocked: Array<[string, number]> = [
      ['0.0.0.0', 8],
      ['10.0.0.0', 8],
      ['100.64.0.0', 10], // CGNAT
      ['127.0.0.0', 8],
      ['169.254.0.0', 16], // link-local + cloud metadata
      ['172.16.0.0', 12],
      ['192.0.0.0', 24],
      ['192.0.2.0', 24],
      ['192.168.0.0', 16],
      ['198.18.0.0', 15],
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4], // multicast
      ['240.0.0.0', 4], // reserved
    ];
    return blocked.some(([base, bits]) => inCidr4(address, base, bits));
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true; // link-local
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
    if (lower.startsWith('ff')) return true; // multicast
    // IPv4-mapped IPv6 (::ffff:127.0.0.1)
    const mapped = lower.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedAddress(mapped[1]);
    return false;
  }
  return true; // not an IP at all — refuse rather than guess
}

function isLoopbackAddress(address: string): boolean {
  return address === '::1' || address.startsWith('127.');
}

/**
 * Validate a URL (scheme, hostname, resolved addresses). Throws EgressDeniedError.
 * Returns the parsed URL.
 */
export async function assertUrlAllowed(rawUrl: string, opts: EgressOptions = {}): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new EgressDeniedError(`Invalid URL: ${rawUrl}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EgressDeniedError(`Only http/https URLs are allowed (got ${url.protocol})`);
  }
  if (url.username || url.password) {
    throw new EgressDeniedError('URL credentials are not allowed');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) throw new EgressDeniedError('URL has no hostname');
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    if (!opts.allowLoopback) throw new EgressDeniedError(`Local hostnames are blocked: ${hostname}`);
  }

  if (net.isIP(hostname)) {
    if (isBlockedAddress(hostname) && !(opts.allowLoopback && isLoopbackAddress(hostname))) {
      throw new EgressDeniedError(`Blocked address: ${hostname}`);
    }
    return url;
  }

  let results: dns.LookupAddress[];
  try {
    results = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new EgressDeniedError(`DNS lookup failed for ${hostname}`);
  }
  if (results.length === 0) throw new EgressDeniedError(`DNS returned no addresses for ${hostname}`);
  for (const result of results) {
    const address = result.address;
    if (isBlockedAddress(address) && !(opts.allowLoopback && isLoopbackAddress(address))) {
      throw new EgressDeniedError(`${hostname} resolves to a blocked address: ${address}`);
    }
  }
  return url;
}

/**
 * fetch() with SSRF protection and redirect re-validation. Behaves like fetch for callers.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  opts: EgressOptions = {},
): Promise<Response> {
  let url = await assertUrlAllowed(rawUrl, opts);
  const maxRedirects = opts.maxRedirects ?? 5;
  let current = init;

  for (let hop = 0; ; hop++) {
    const response = await fetch(url.toString(), { ...current, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return response;
      if (hop >= maxRedirects) throw new EgressDeniedError('Too many redirects');
      const next = new URL(location, url);
      url = await assertUrlAllowed(next.toString(), opts);
      // A redirect changes method semantics; keep it simple and safe.
      current = { ...current, method: 'GET', body: undefined };
      continue;
    }
    return response;
  }
}

/** Convenience wrapper for text endpoints. */
export async function safeFetchText(rawUrl: string, init: RequestInit = {}, opts: EgressOptions = {}): Promise<{ response: Response; text: string }> {
  const response = await safeFetch(rawUrl, init, opts);
  return { response, text: await response.text() };
}
