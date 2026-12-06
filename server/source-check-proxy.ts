import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export interface SourceCheckRequest {
  url: string;
  method?: string;
  body?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export type SourceCheckErrorKind =
  | null
  | "http"
  | "timeout"
  | "network"
  | "blocked";

export interface SourceCheckResult {
  ok: true;
  reachable: boolean;
  status: number | null;
  finalUrl: string;
  latencyMs: number;
  contentLength: number;
  contentType: string;
  errKind: SourceCheckErrorKind;
  error: string | null;
}

const ALLOWED_METHODS = new Set(["GET", "POST", "HEAD"]);
const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_REQUEST_BODY_BYTES = 64 * 1024;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 30000;
const DEFAULT_TIMEOUT_MS = 10000;

const BLOCKED_REQUEST_HEADERS = new Set([
  "host",
  "cookie",
  "set-cookie",
  "authorization",
  "proxy-authorization",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "keep-alive",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "forwarded",
]);

const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function stripIpv6Brackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

function stripIpv6Zone(address: string): string {
  const percentIndex = address.indexOf("%");
  return percentIndex >= 0 ? address.slice(0, percentIndex) : address;
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isBlockedIpv4Octets([a, b, c]: [number, number, number, number]): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved/broadcast
  return false;
}

function expandIpv6(address: string): number[] | null {
  const clean = stripIpv6Zone(stripIpv6Brackets(address)).toLowerCase();
  if (!clean) return null;

  let working = clean;
  // 处理末尾嵌入 IPv4，如 ::ffff:127.0.0.1
  if (working.includes(".")) {
    const lastColon = working.lastIndexOf(":");
    if (lastColon === -1) return null;
    const ipv4Part = working.slice(lastColon + 1);
    const octets = parseIpv4Octets(ipv4Part);
    if (!octets) return null;
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${high}:${low}`;
  }

  const doubleColonParts = working.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(":");
    const values: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      values.push(parseInt(token, 16));
    }
    return values;
  };

  if (doubleColonParts.length === 2) {
    const left = parseSegment(doubleColonParts[0]);
    const right = parseSegment(doubleColonParts[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    return [...left, ...new Array<number>(missing).fill(0), ...right];
  }

  const full = parseSegment(working);
  if (!full || full.length !== 8) return null;
  return full;
}

export function isBlockedIp(rawAddress: string): boolean {
  const ip = stripIpv6Zone(stripIpv6Brackets(rawAddress.trim()));
  const version = net.isIP(ip);
  if (version === 4) {
    const octets = parseIpv4Octets(ip);
    return octets ? isBlockedIpv4Octets(octets) : true;
  }
  if (version === 6) {
    const groups = expandIpv6(ip);
    if (!groups) return true;

    const allZeroPrefix6 =
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0;
    const allZeroPrefix5 =
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0;

    // ::/128 (unspecified) & ::1/128 (loopback)
    if (allZeroPrefix6 && groups[6] === 0 && (groups[7] === 0 || groups[7] === 1)) {
      return true;
    }

    // ::ffff:0:0/96 (IPv4-mapped IPv6) & ::/96 (deprecated IPv4-compatible)
    if (allZeroPrefix5 && (groups[5] === 0xffff || groups[5] === 0)) {
      const octets: [number, number, number, number] = [
        (groups[6] >> 8) & 0xff,
        groups[6] & 0xff,
        (groups[7] >> 8) & 0xff,
        groups[7] & 0xff,
      ];
      return isBlockedIpv4Octets(octets);
    }

    // ::ffff:0:0:0/96 (IPv4-translated)
    if (
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0xffff &&
      groups[5] === 0
    ) {
      const octets: [number, number, number, number] = [
        (groups[6] >> 8) & 0xff,
        groups[6] & 0xff,
        (groups[7] >> 8) & 0xff,
        groups[7] & 0xff,
      ];
      return isBlockedIpv4Octets(octets);
    }

    // 64:ff9b::/96 & 64:ff9b:1::/48 (NAT64)
    if (groups[0] === 0x0064 && groups[1] === 0xff9b) {
      return true;
    }
    // 100::/64 (discard-only)
    if (
      groups[0] === 0x0100 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0
    ) {
      return true;
    }
    // 2001:db8::/32 (documentation) & 2001::/32 (Teredo)
    if (
      groups[0] === 0x2001 &&
      (groups[1] === 0x0db8 || groups[1] === 0x0000)
    ) {
      return true;
    }
    // 2002::/16 (6to4)
    if (groups[0] === 0x2002) {
      const octets: [number, number, number, number] = [
        (groups[1] >> 8) & 0xff,
        groups[1] & 0xff,
        (groups[2] >> 8) & 0xff,
        groups[2] & 0xff,
      ];
      if (isBlockedIpv4Octets(octets)) return true;
    }
    // fc00::/7 (ULA unique local)
    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (link-local) & fec0::/10 (deprecated site-local)
    if ((groups[0] & 0xffc0) === 0xfe80 || (groups[0] & 0xffc0) === 0xfec0) {
      return true;
    }
    // ff00::/8 (multicast)
    if ((groups[0] & 0xff00) === 0xff00) return true;

    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = stripIpv6Brackets(hostname).toLowerCase().replace(/\.$/, "");
  if (!lower) return true;
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  return false;
}

interface ResolvedTarget {
  address: string;
  family: 4 | 6;
}

async function resolveAndValidateTarget(
  url: URL,
): Promise<
  | { ok: true; target: ResolvedTarget }
  | { ok: false; errKind: "blocked" | "network"; error: string }
> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return {
      ok: false,
      errKind: "blocked",
      error: "仅允许 http/https 协议",
    };
  }
  if (url.username || url.password) {
    return {
      ok: false,
      errKind: "blocked",
      error: "目标 URL 不能包含认证凭据",
    };
  }

  const rawHost = stripIpv6Brackets(url.hostname);
  if (isBlockedHostname(rawHost)) {
    return {
      ok: false,
      errKind: "blocked",
      error: "目标地址被安全策略拦截（禁止访问本地或内网地址）",
    };
  }

  const ipVersion = net.isIP(rawHost);
  if (ipVersion === 4 || ipVersion === 6) {
    if (isBlockedIp(rawHost)) {
      return {
        ok: false,
        errKind: "blocked",
        error: "目标地址被安全策略拦截（禁止访问环回、私网或保留 IP）",
      };
    }
    return { ok: true, target: { address: rawHost, family: ipVersion } };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(rawHost, { all: true, verbatim: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return {
      ok: false,
      errKind: "network",
      error: code ? `域名解析失败 (${code})` : "域名解析失败",
    };
  }

  if (!records.length) {
    return {
      ok: false,
      errKind: "network",
      error: "域名未解析到任何 IP 地址",
    };
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      return {
        ok: false,
        errKind: "blocked",
        error: "目标域名解析到受限内网或保留地址，已拦截",
      };
    }
  }

  const first = records[0];
  return {
    ok: true,
    target: {
      address: first.address,
      family: first.family === 6 ? 6 : 4,
    },
  };
}

function sanitizeHeaders(
  rawHeaders: unknown,
): Record<string, string> {
  const sanitized: Record<string, string> = {
    "user-agent": DEFAULT_USER_AGENT,
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
  };
  if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) {
    return sanitized;
  }
  for (const [rawKey, rawValue] of Object.entries(
    rawHeaders as Record<string, unknown>,
  )) {
    const key = rawKey.trim().toLowerCase();
    if (!key || BLOCKED_REQUEST_HEADERS.has(key)) continue;
    if (!/^[a-z0-9-]+$/.test(key)) continue;
    if (typeof rawValue !== "string") continue;
    if (/[\r\n\0]/.test(rawValue)) continue;
    sanitized[key] = rawValue.trim().slice(0, 1024);
  }
  return sanitized;
}

interface SingleHopResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  contentLength: number;
  contentType: string;
}

function executeSingleHop(
  url: URL,
  target: ResolvedTarget,
  method: string,
  headers: Record<string, string>,
  body: string | undefined,
  timeoutMs: number,
): Promise<SingleHopResult> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const mod = isHttps ? https : http;
    const reqHeaders: Record<string, string> = { ...headers };
    const bodyBuf =
      method === "POST" && typeof body === "string"
        ? Buffer.from(body, "utf8")
        : null;
    if (bodyBuf) {
      reqHeaders["content-length"] = String(bodyBuf.length);
      if (!reqHeaders["content-type"]) {
        reqHeaders["content-type"] = "application/x-www-form-urlencoded";
      }
    }

    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };

    const req = mod.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        headers: reqHeaders,
        timeout: timeoutMs,
        servername: isHttps && !net.isIP(url.hostname) ? url.hostname : undefined,
        lookup: (_hostname, options, callback) => {
          if (options && typeof options === "object" && options.all) {
            (
              callback as unknown as (
                err: null,
                addresses: Array<{ address: string; family: 4 | 6 }>,
              ) => void
            )(null, [{ address: target.address, family: target.family }]);
          } else {
            callback(null, target.address, target.family);
          }
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] || "");
        const declaredLength = Number(res.headers["content-length"]);
        let bytesRead = 0;

        // 重定向或 HEAD 无需消费正文
        if (
          method === "HEAD" ||
          (status >= 300 && status < 400 && res.headers.location)
        ) {
          res.destroy();
          finish(() =>
            resolve({
              status,
              headers: res.headers,
              contentLength:
                Number.isFinite(declaredLength) && declaredLength >= 0
                  ? declaredLength
                  : 0,
              contentType,
            }),
          );
          return;
        }

        res.on("data", (chunk: Buffer) => {
          bytesRead += chunk.length;
          if (bytesRead >= MAX_RESPONSE_BYTES) {
            res.destroy();
            finish(() =>
              resolve({
                status,
                headers: res.headers,
                contentLength:
                  Number.isFinite(declaredLength) && declaredLength > bytesRead
                    ? declaredLength
                    : bytesRead,
                contentType,
              }),
            );
          }
        });

        res.on("end", () => {
          finish(() =>
            resolve({
              status,
              headers: res.headers,
              contentLength:
                Number.isFinite(declaredLength) && declaredLength > bytesRead
                  ? declaredLength
                  : bytesRead,
              contentType,
            }),
          );
        });

        res.on("close", () => {
          finish(() =>
            resolve({
              status,
              headers: res.headers,
              contentLength:
                Number.isFinite(declaredLength) && declaredLength > bytesRead
                  ? declaredLength
                  : bytesRead,
              contentType,
            }),
          );
        });

        res.on("error", (err) => {
          finish(() => reject(err));
        });
      },
    );

    req.on("timeout", () => {
      const timeoutErr = Object.assign(new Error("请求超时"), {
        code: "ETIMEDOUT",
      });
      req.destroy(timeoutErr);
    });

    req.on("error", (err) => {
      finish(() => reject(err));
    });

    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

export async function checkSourceUrl(
  input: SourceCheckRequest,
): Promise<SourceCheckResult> {
  const startedAt = Date.now();
  const rawUrl = typeof input.url === "string" ? input.url.trim() : "";

  let currentUrl: URL;
  try {
    currentUrl = new URL(rawUrl);
  } catch {
    return {
      ok: true,
      reachable: false,
      status: null,
      finalUrl: rawUrl,
      latencyMs: Date.now() - startedAt,
      contentLength: 0,
      contentType: "",
      errKind: "blocked",
      error: "无效的目标 URL",
    };
  }

  let method = (input.method || "GET").trim().toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    return {
      ok: true,
      reachable: false,
      status: null,
      finalUrl: currentUrl.href,
      latencyMs: Date.now() - startedAt,
      contentLength: 0,
      contentType: "",
      errKind: "blocked",
      error: `不支持的 HTTP 方法: ${method}`,
    };
  }

  let body = typeof input.body === "string" ? input.body : undefined;
  if (body && Buffer.byteLength(body, "utf8") > MAX_REQUEST_BODY_BYTES) {
    return {
      ok: true,
      reachable: false,
      status: null,
      finalUrl: currentUrl.href,
      latencyMs: Date.now() - startedAt,
      contentLength: 0,
      contentType: "",
      errKind: "blocked",
      error: "请求体超出 64KB 限制",
    };
  }

  const rawTimeout = Number(input.timeoutMs);
  const timeoutMs = Number.isFinite(rawTimeout)
    ? Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.round(rawTimeout)))
    : DEFAULT_TIMEOUT_MS;
  const deadline = startedAt + timeoutMs;
  const headers = sanitizeHeaders(input.headers);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const validation = await resolveAndValidateTarget(currentUrl);
    if (!validation.ok) {
      return {
        ok: true,
        reachable: false,
        status: null,
        finalUrl: currentUrl.href,
        latencyMs: Date.now() - startedAt,
        contentLength: 0,
        contentType: "",
        errKind: validation.errKind,
        error: validation.error,
      };
    }

    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      return {
        ok: true,
        reachable: false,
        status: null,
        finalUrl: currentUrl.href,
        latencyMs: Date.now() - startedAt,
        contentLength: 0,
        contentType: "",
        errKind: "timeout",
        error: "请求超时",
      };
    }

    let hopResult: SingleHopResult;
    try {
      hopResult = await executeSingleHop(
        currentUrl,
        validation.target,
        method,
        headers,
        body,
        remainingMs,
      );
    } catch (error) {
      const errObj = error as NodeJS.ErrnoException;
      const isTimeout =
        errObj?.code === "ETIMEDOUT" || /timeout|超时/i.test(errObj?.message || "");
      return {
        ok: true,
        reachable: false,
        status: null,
        finalUrl: currentUrl.href,
        latencyMs: Date.now() - startedAt,
        contentLength: 0,
        contentType: "",
        errKind: isTimeout ? "timeout" : "network",
        error: isTimeout
          ? "请求超时"
          : errObj?.code
            ? `网络错误 (${errObj.code})`
            : errObj?.message || "网络不可达",
      };
    }

    const isRedirect =
      [301, 302, 303, 307, 308].includes(hopResult.status) &&
      typeof hopResult.headers.location === "string" &&
      hopResult.headers.location.trim().length > 0;

    if (isRedirect) {
      if (hop === MAX_REDIRECTS) {
        return {
          ok: true,
          reachable: false,
          status: hopResult.status,
          finalUrl: currentUrl.href,
          latencyMs: Date.now() - startedAt,
          contentLength: hopResult.contentLength,
          contentType: hopResult.contentType,
          errKind: "network",
          error: `重定向次数超过上限 (${MAX_REDIRECTS})`,
        };
      }
      try {
        currentUrl = new URL(hopResult.headers.location!, currentUrl);
      } catch {
        return {
          ok: true,
          reachable: false,
          status: hopResult.status,
          finalUrl: currentUrl.href,
          latencyMs: Date.now() - startedAt,
          contentLength: hopResult.contentLength,
          contentType: hopResult.contentType,
          errKind: "network",
          error: "重定向目标地址无效",
        };
      }
      if (
        hopResult.status === 303 ||
        ((hopResult.status === 301 || hopResult.status === 302) &&
          method === "POST")
      ) {
        method = "GET";
        body = undefined;
      }
      continue;
    }

    const reachable = hopResult.status >= 200 && hopResult.status < 400;
    return {
      ok: true,
      reachable,
      status: hopResult.status,
      finalUrl: currentUrl.href,
      latencyMs: Date.now() - startedAt,
      contentLength: hopResult.contentLength,
      contentType: hopResult.contentType,
      errKind: reachable ? null : "http",
      error: reachable ? null : `HTTP ${hopResult.status}`,
    };
  }

  return {
    ok: true,
    reachable: false,
    status: null,
    finalUrl: currentUrl.href,
    latencyMs: Date.now() - startedAt,
    contentLength: 0,
    contentType: "",
    errKind: "network",
    error: "重定向异常结束",
  };
}
