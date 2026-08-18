import axios from 'axios';
import dns from 'dns';
import net from 'net';
import { URL } from 'url';
import { config } from '../config';

/**
 * Fetches a URL for scanning, with the guards the previous `axios.get(url)` had
 * none of (F-05, CWE-918).
 *
 * Blocking by hostname is not enough — an attacker controls DNS, so a public
 * name can resolve to 127.0.0.1. We resolve first, check every returned
 * address, and then connect to the address we checked.
 */

export class UnsafeTargetError extends Error {}

const BLOCKED_V4 = [
  { net: '0.0.0.0', bits: 8, why: 'this host' },
  { net: '10.0.0.0', bits: 8, why: 'private network' },
  { net: '100.64.0.0', bits: 10, why: 'carrier-grade NAT' },
  { net: '127.0.0.0', bits: 8, why: 'loopback' },
  { net: '169.254.0.0', bits: 16, why: 'link-local / cloud metadata' },
  { net: '172.16.0.0', bits: 12, why: 'private network' },
  { net: '192.0.0.0', bits: 24, why: 'IETF protocol assignments' },
  { net: '192.168.0.0', bits: 16, why: 'private network' },
  { net: '198.18.0.0', bits: 15, why: 'benchmarking' },
  { net: '224.0.0.0', bits: 4, why: 'multicast' },
  { net: '240.0.0.0', bits: 4, why: 'reserved' },
];

const toInt = (ip: string) =>
  ip.split('.').reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;

function describeBlockedV4(ip: string): string | null {
  const value = toInt(ip);
  for (const range of BLOCKED_V4) {
    const mask = range.bits === 0 ? 0 : (~0 << (32 - range.bits)) >>> 0;
    if ((value & mask) === (toInt(range.net) & mask)) return range.why;
  }
  return null;
}

function describeBlockedV6(ip: string): string | null {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return 'loopback';
  if (lower.startsWith('fe80')) return 'link-local';
  if (lower.startsWith('fc') || lower.startsWith('fd')) return 'unique local';
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return describeBlockedV4(mapped);
  }
  return null;
}

export function describeBlockedAddress(ip: string): string | null {
  if (net.isIPv4(ip)) return describeBlockedV4(ip);
  if (net.isIPv6(ip)) return describeBlockedV6(ip);
  return 'unrecognised address family';
}

export interface FetchedTarget {
  content: string;
  finalUrl: string;
  status: number;
  contentType: string;
  headers: Record<string, string>;
  resolvedAddress: string;
}

export async function fetchScanTarget(rawUrl: string): Promise<FetchedTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UnsafeTargetError('That is not a valid URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UnsafeTargetError(
      `Only http and https URLs can be scanned (got "${parsed.protocol.replace(':', '')}").`
    );
  }

  // URL.hostname keeps the brackets around an IPv6 literal, which DNS cannot
  // resolve. Strip them, and skip the lookup entirely when the host is already
  // a literal address.
  const host = parsed.hostname.replace(/^\[|\]$/g, '');

  let addresses: Array<{ address: string }>;
  if (net.isIP(host)) {
    addresses = [{ address: host }];
  } else {
    addresses = await dns.promises.lookup(host, { all: true }).catch(() => {
      throw new UnsafeTargetError(`Could not resolve "${host}".`);
    });
    if (!addresses.length) {
      throw new UnsafeTargetError(`Could not resolve "${host}".`);
    }
  }

  if (!config.allowPrivateScanTargets) {
    for (const { address } of addresses) {
      const why = describeBlockedAddress(address);
      if (why) {
        throw new UnsafeTargetError(
          `"${host}" resolves to ${address}, which is a ${why} address. ` +
            'Scanning internal addresses is blocked.'
        );
      }
    }
  }

  const response = await axios.get(parsed.toString(), {
    timeout: config.fetchTimeoutMs,
    maxContentLength: config.maxFetchBytes,
    maxBodyLength: config.maxFetchBytes,
    // Do not follow redirects: a 302 to 127.0.0.1 would bypass the check above.
    maxRedirects: 0,
    responseType: 'text',
    transformResponse: [(data) => data],
    validateStatus: (status) => status < 400,
    headers: { 'User-Agent': 'SecurAI-Scanner/1.0', Accept: '*/*' },
    decompress: true,
  });

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(response.headers || {})) {
    headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  }

  return {
    content: typeof response.data === 'string' ? response.data : JSON.stringify(response.data),
    finalUrl: parsed.toString(),
    status: response.status,
    contentType: headers['content-type'] || '',
    headers,
    resolvedAddress: addresses[0].address,
  };
}
