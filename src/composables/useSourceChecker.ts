import { ref, computed } from "vue";
import { useSettingsStore } from "@/stores/settings";
import { isValidHttpUrl } from "@/lib/utils";
import type {
  BookSource,
  EffectiveCheckerMode,
  SourceCheckProxyResponse,
} from "@/lib/types";

export type CheckStatus = "pending" | "checking" | "ok" | "err" | "skip";
// err 细分：network/timeout = 站点不可达（可禁用）；http = 服务器可达但搜索异常（如 403/404，可能只是规则或防爬问题）
export type CheckErrKind = "network" | "timeout" | "http";

export interface CheckResult {
  key: string;
  name: string;
  sourceUrl: string;
  status: CheckStatus;
  detail: string;
  ms?: number;
  httpStatus?: number | null;
  errKind?: CheckErrKind;
  via?: EffectiveCheckerMode;
}

interface ParsedSearchRequest {
  url: string;
  method: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
  degraded?: string;
}

function normalizeHttpBase(rawUrl: unknown): string {
  const str = String(rawUrl || "").trim();
  if (!str) return "";
  if (isValidHttpUrl(str)) return str.replace(/\/+$/, "");
  return "";
}

function resolveWithHost(pathOrUrl: string, host: string): string | null {
  const candidate = pathOrUrl.trim();
  if (!candidate) return null;
  if (isValidHttpUrl(candidate)) return candidate;
  if (!host) return null;
  try {
    const resolved = new URL(candidate, `${host}/`).href;
    return isValidHttpUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * 纯静态安全解析香色闺阁 searchBook.requestInfo（严禁执行任何动态 JS 代码）。
 * 1. 支持标准 URL / 相对路径 + %@keyWord / {{key}} 占位符替换；
 * 2. 对 @js: 规则仅做安全正则提取（host 拼接路径、简单 POST/GET 参数键），提取不到则降级根站探测并注明。
 */
function buildSearchRequest(
  raw: Record<string, unknown>,
  keyword: string,
): ParsedSearchRequest | null {
  const sb = raw.searchBook as Record<string, unknown> | undefined;
  const host = normalizeHttpBase(sb?.host || raw.sourceUrl);
  const reqInfo = typeof sb?.requestInfo === "string" ? sb.requestInfo.trim() : "";

  if (!reqInfo) {
    if (host) {
      return {
        url: host,
        method: "GET",
        degraded: "无搜索规则，探测根站",
      };
    }
    return null;
  }

  // 非 @js: 模板字符串
  if (!reqInfo.startsWith("@js:")) {
    const replaced = reqInfo
      .replace(/%@keyWord/g, encodeURIComponent(keyword))
      .replace(/\{\{key\}\}/g, encodeURIComponent(keyword));
    const url = resolveWithHost(replaced, host);
    if (url) {
      return { url, method: "GET" };
    }
    if (host) {
      return {
        url: host,
        method: "GET",
        degraded: "搜索模板未识别，探测根站",
      };
    }
    return null;
  }

  // @js: 静态安全提取（绝不执行 new Function / eval）
  const code = reqInfo.slice(4);
  const isPost = /\bPOST\s*:\s*true\b/i.test(code);
  const method: "GET" | "POST" = isPost ? "POST" : "GET";

  // 尝试提取 config.host + '/path' 或 "https://..."
  let extractedUrl: string | null = null;
  const hostConcatMatch = code.match(
    /config\.host\s*\+\s*(['"`])([^'"`]+)\1/,
  );
  if (hostConcatMatch && host) {
    extractedUrl = resolveWithHost(hostConcatMatch[2], host);
  }

  if (!extractedUrl) {
    const directUrlMatch = code.match(/(['"`])(https?:\/\/[^'"`\s]+)\1/);
    if (directUrlMatch) {
      extractedUrl = resolveWithHost(directUrlMatch[2], host);
    }
  }

  if (!extractedUrl) {
    const relPathMatch = code.match(/url\s*[:=]\s*(['"`])(\/[^'"`\s]+)\1/i);
    if (relPathMatch && host) {
      extractedUrl = resolveWithHost(relPathMatch[2], host);
    }
  }

  if (!extractedUrl) {
    if (host) {
      return {
        url: host,
        method: "GET",
        degraded: "根站探测（安全跳过 @js）",
      };
    }
    return null;
  }

  // 替换路径中可能出现的占位符
  extractedUrl = extractedUrl
    .replace(/%@keyWord/g, encodeURIComponent(keyword))
    .replace(/\$\{params\.keyWord\}/g, encodeURIComponent(keyword));

  // 尝试提取最常见的 {'searchKey': params.keyWord} 静态参数键
  const paramKeyMatch = code.match(
    /['"]([A-Za-z0-9_.-]{1,40})['"]\s*:\s*params\.keyWord\b/,
  );
  if (paramKeyMatch) {
    const paramKey = paramKeyMatch[1];
    if (method === "GET") {
      const qs = new URLSearchParams({ [paramKey]: keyword }).toString();
      extractedUrl += (extractedUrl.includes("?") ? "&" : "?") + qs;
      return { url: extractedUrl, method: "GET" };
    }
    const body = new URLSearchParams({ [paramKey]: keyword }).toString();
    return {
      url: extractedUrl,
      method: "POST",
      body,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    };
  }

  return { url: extractedUrl, method };
}

function createLinkedController(
  timeoutMs: number,
  outerSignal: AbortSignal,
): {
  controller: AbortController;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onOuterAbort = () => controller.abort();
  if (outerSignal.aborted) {
    controller.abort();
  } else {
    outerSignal.addEventListener("abort", onOuterAbort, { once: true });
  }

  return {
    controller,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      outerSignal.removeEventListener("abort", onOuterAbort);
    },
  };
}

async function checkViaLocalProxy(
  req: ParsedSearchRequest,
  timeoutSec: number,
  outerSignal: AbortSignal,
): Promise<Omit<CheckResult, "key" | "name" | "sourceUrl">> {
  const timeoutMs = timeoutSec * 1000;
  const { controller, cleanup, didTimeout } = createLinkedController(
    timeoutMs + 2000,
    outerSignal,
  );
  const t0 = performance.now();

  try {
    const res = await fetch("/api/sources/check", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        url: req.url,
        method: req.method,
        body: req.body,
        headers: req.headers,
        timeoutMs,
      }),
    });

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return {
        status: "err",
        detail: "本地测活代理未就绪",
        ms: Math.round(performance.now() - t0),
        errKind: "network",
        via: "local-proxy",
      };
    }

    const data = (await res.json()) as SourceCheckProxyResponse;
    const ms =
      typeof data.latencyMs === "number"
        ? Math.round(data.latencyMs)
        : Math.round(performance.now() - t0);

    if (data.errKind === "blocked") {
      return {
        status: "skip",
        detail: data.error || "已拦截内网或受限地址",
        ms,
        via: "local-proxy",
      };
    }

    if (data.reachable) {
      const code = data.status ? `HTTP ${data.status}` : "可达";
      const suffix = req.degraded ? " · 根站" : "";
      return {
        status: "ok",
        detail: `${code}${suffix}`,
        httpStatus: data.status,
        ms,
        via: "local-proxy",
      };
    }

    if (data.errKind === "http") {
      return {
        status: "err",
        detail: data.status ? `HTTP ${data.status}` : data.error || "HTTP 异常",
        httpStatus: data.status,
        ms,
        errKind: "http",
        via: "local-proxy",
      };
    }

    if (data.errKind === "timeout") {
      return {
        status: "err",
        detail: "连接超时",
        ms,
        errKind: "timeout",
        via: "local-proxy",
      };
    }

    return {
      status: "err",
      detail: data.error || "网络不可达",
      ms,
      errKind: "network",
      via: "local-proxy",
    };
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    if (outerSignal.aborted) {
      return { status: "err", detail: "已中断", ms, via: "local-proxy" };
    }
    if (didTimeout() || (e as Error).name === "AbortError") {
      return {
        status: "err",
        detail: "连接超时",
        ms,
        errKind: "timeout",
        via: "local-proxy",
      };
    }
    return {
      status: "err",
      detail: "本地代理请求失败",
      ms,
      errKind: "network",
      via: "local-proxy",
    };
  } finally {
    cleanup();
  }
}

async function checkViaCfWorker(
  req: ParsedSearchRequest,
  workerUrl: string,
  timeoutSec: number,
  outerSignal: AbortSignal,
): Promise<Omit<CheckResult, "key" | "name" | "sourceUrl">> {
  if (!isValidHttpUrl(workerUrl)) {
    return {
      status: "skip",
      detail: "未配置有效的 CF Worker 地址",
      via: "cf-worker",
    };
  }

  const { controller, cleanup, didTimeout } = createLinkedController(
    timeoutSec * 1000,
    outerSignal,
  );
  const t0 = performance.now();

  try {
    const target = `${workerUrl.replace(/\/+$/, "")}/?url=${encodeURIComponent(req.url)}`;
    const resp = await fetch(target, {
      method: "GET",
      signal: controller.signal,
    });
    const ms = Math.round(performance.now() - t0);

    if (resp.ok) {
      return {
        status: "ok",
        detail: `HTTP ${resp.status}${req.degraded ? " · 根站" : ""}`,
        httpStatus: resp.status,
        ms,
        via: "cf-worker",
      };
    }
    return {
      status: "err",
      detail: `HTTP ${resp.status}`,
      httpStatus: resp.status,
      ms,
      errKind: "http",
      via: "cf-worker",
    };
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    if (outerSignal.aborted) {
      return { status: "err", detail: "已中断", ms, via: "cf-worker" };
    }
    if (didTimeout() || (e as Error).name === "AbortError") {
      return {
        status: "err",
        detail: "连接超时",
        ms,
        errKind: "timeout",
        via: "cf-worker",
      };
    }
    return {
      status: "err",
      detail: "Worker 请求不可达",
      ms,
      errKind: "network",
      via: "cf-worker",
    };
  } finally {
    cleanup();
  }
}

async function checkViaBrowser(
  req: ParsedSearchRequest,
  timeoutSec: number,
  outerSignal: AbortSignal,
): Promise<Omit<CheckResult, "key" | "name" | "sourceUrl">> {
  if (location.protocol === "https:" && req.url.startsWith("http:")) {
    return {
      status: "skip",
      detail: "HTTP 源在 HTTPS 页面无法直连检测",
      via: "browser",
    };
  }

  const { controller, cleanup, didTimeout } = createLinkedController(
    timeoutSec * 1000,
    outerSignal,
  );
  const t0 = performance.now();

  try {
    const resp = await fetch(req.url, {
      method: req.method,
      mode: "no-cors",
      body: req.method === "POST" ? req.body : undefined,
      signal: controller.signal,
    });
    const ms = Math.round(performance.now() - t0);
    if (resp.type === "opaque") {
      return {
        status: "ok",
        detail: req.degraded
          ? "浏览器直连（仅探测连通性·根站）"
          : "浏览器直连（仅探测连通性）",
        ms,
        via: "browser",
      };
    }
    if (resp.ok) {
      return {
        status: "ok",
        detail: `HTTP ${resp.status}`,
        httpStatus: resp.status,
        ms,
        via: "browser",
      };
    }
    return {
      status: "err",
      detail: `HTTP ${resp.status}`,
      httpStatus: resp.status,
      ms,
      errKind: "http",
      via: "browser",
    };
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    if (outerSignal.aborted) {
      return { status: "err", detail: "已中断", ms, via: "browser" };
    }
    if (didTimeout() || (e as Error).name === "AbortError") {
      return {
        status: "err",
        detail: "连接超时",
        ms,
        errKind: "timeout",
        via: "browser",
      };
    }
    return {
      status: "err",
      detail: "网络不可达",
      ms,
      errKind: "network",
      via: "browser",
    };
  } finally {
    cleanup();
  }
}

async function checkOne(
  source: BookSource,
  keyword: string,
  timeoutSec: number,
  mode: EffectiveCheckerMode,
  cfWorkerUrl: string,
  outerSignal: AbortSignal,
): Promise<Omit<CheckResult, "key" | "name" | "sourceUrl">> {
  const req = buildSearchRequest(source._raw, keyword);
  if (!req) {
    return { status: "skip", detail: "缺少可用网址或搜索配置", via: mode };
  }

  if (mode === "local-proxy") {
    return checkViaLocalProxy(req, timeoutSec, outerSignal);
  }
  if (mode === "cf-worker") {
    return checkViaCfWorker(req, cfWorkerUrl, timeoutSec, outerSignal);
  }
  return checkViaBrowser(req, timeoutSec, outerSignal);
}

async function withConcurrency<T>(
  tasks: (() => Promise<T>)[],
  rawLimit: number,
): Promise<T[]> {
  const limit = Math.max(1, Math.min(15, Math.floor(rawLimit) || 5));
  const results: T[] = new Array(tasks.length);
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const i = idx++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, worker),
  );
  return results;
}

export function useSourceChecker() {
  const settings = useSettingsStore();

  const results = ref<CheckResult[]>([]);
  const running = ref(false);
  const keyword = ref(settings.checker.defaultKeyword || "斗破苍穹");
  const concurrency = ref(settings.checker.concurrency || 5);
  const timeout = ref(settings.checker.timeoutSec || 10);

  let batchController: AbortController | null = null;
  let runToken = 0;
  const singleControllers = new Map<string, AbortController>();

  const effectiveMode = computed(() => settings.effectiveCheckerMode);

  const summary = computed(() => {
    const total = results.value.length;
    const ok = results.value.filter((r) => r.status === "ok").length;
    const skip = results.value.filter((r) => r.status === "skip").length;
    const err = results.value.filter((r) => r.status === "err").length;
    const unreachable = results.value.filter(
      (r) =>
        r.status === "err" &&
        (r.errKind === "network" || r.errKind === "timeout"),
    ).length;
    const httpErr = results.value.filter(
      (r) => r.status === "err" && r.errKind === "http",
    ).length;
    const interrupted = results.value.filter(
      (r) => r.status === "err" && !r.errKind,
    ).length;
    const done = ok + err + skip;
    return { total, ok, err, unreachable, httpErr, interrupted, skip, done };
  });

  function unreachableKeys(): string[] {
    return results.value
      .filter(
        (r) =>
          r.status === "err" &&
          (r.errKind === "network" || r.errKind === "timeout"),
      )
      .map((r) => r.key);
  }

  function clear() {
    stop();
    results.value = [];
  }

  async function start(sources: BookSource[]) {
    if (running.value) return;
    const kw = keyword.value.trim() || settings.checker.defaultKeyword || "斗破苍穹";
    if (!kw || sources.length === 0) return;

    // 取消任何正在进行的单条检测
    singleControllers.forEach((ctrl) => ctrl.abort());
    singleControllers.clear();

    const token = ++runToken;
    batchController = new AbortController();
    const signal = batchController.signal;
    running.value = true;

    const safeConcurrency = Math.max(
      1,
      Math.min(15, Math.floor(concurrency.value) || 5),
    );
    const safeTimeout = Math.max(
      3,
      Math.min(30, Math.floor(timeout.value) || 10),
    );
    const mode = effectiveMode.value;
    const workerUrl = settings.checker.cfWorkerUrl;

    results.value = sources.map((s) => ({
      key: s._key,
      name: s.sourceName,
      sourceUrl: s.sourceUrl,
      status: "pending" as CheckStatus,
      detail: "等待中",
      via: mode,
    }));

    const tasks = sources.map((source, i) => async () => {
      if (token !== runToken || signal.aborted) return;
      results.value[i] = {
        ...results.value[i],
        status: "checking",
        detail: "检测中…",
      };
      const r = await checkOne(
        source,
        kw,
        safeTimeout,
        mode,
        workerUrl,
        signal,
      );
      // 批次 token 或中止校验：防止 stop() 后在途请求覆写「已中断」
      if (token !== runToken || signal.aborted) return;
      results.value[i] = { ...results.value[i], ...r };
    });

    try {
      await withConcurrency(tasks, safeConcurrency);
    } finally {
      if (token === runToken) {
        running.value = false;
        batchController = null;
      }
    }
  }

  async function checkSingle(source: BookSource): Promise<CheckResult | null> {
    if (running.value) return null;

    const prev = singleControllers.get(source._key);
    if (prev) prev.abort();

    const ctrl = new AbortController();
    singleControllers.set(source._key, ctrl);

    const kw =
      keyword.value.trim() || settings.checker.defaultKeyword || "斗破苍穹";
    const safeTimeout = Math.max(
      3,
      Math.min(30, Math.floor(timeout.value) || 10),
    );
    const mode = effectiveMode.value;
    const workerUrl = settings.checker.cfWorkerUrl;

    const checkingEntry: CheckResult = {
      key: source._key,
      name: source.sourceName,
      sourceUrl: source.sourceUrl,
      status: "checking",
      detail: "检测中…",
      via: mode,
    };

    const existingIdx = results.value.findIndex((r) => r.key === source._key);
    if (existingIdx >= 0) {
      results.value[existingIdx] = checkingEntry;
    } else {
      results.value.push(checkingEntry);
    }

    const r = await checkOne(
      source,
      kw,
      safeTimeout,
      mode,
      workerUrl,
      ctrl.signal,
    );

    if (singleControllers.get(source._key) !== ctrl) {
      return null;
    }
    singleControllers.delete(source._key);

    const finalEntry: CheckResult = {
      key: source._key,
      name: source.sourceName,
      sourceUrl: source.sourceUrl,
      ...r,
    };
    const idx = results.value.findIndex((item) => item.key === source._key);
    if (idx >= 0) {
      results.value[idx] = finalEntry;
    } else {
      results.value.push(finalEntry);
    }
    return finalEntry;
  }

  function stop() {
    runToken++;
    batchController?.abort();
    batchController = null;
    singleControllers.forEach((ctrl) => ctrl.abort());
    singleControllers.clear();
    running.value = false;
    results.value = results.value.map((r) =>
      r.status === "pending" || r.status === "checking"
        ? { ...r, status: "err" as CheckStatus, detail: "已中断" }
        : r,
    );
  }

  return {
    results,
    running,
    keyword,
    concurrency,
    timeout,
    effectiveMode,
    summary,
    start,
    checkSingle,
    stop,
    unreachableKeys,
    clear,
  };
}
