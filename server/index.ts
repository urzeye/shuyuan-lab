import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { assertGenerateInput, runSourceAgent } from "./agent-runner.js";
import type { AgentEvent, GenerateRequest } from "./agent-runner.js";
import {
  ConfigValidationError,
  getAppVersion,
  getPublicConfigSnapshot,
  getRuntimeConfig,
  saveConfigPatch,
  setActiveServerPorts,
} from "./config-store.js";
import type { ConfigStore } from "./config-store.js";
import { checkSourceUrl } from "./source-check-proxy.js";
import type { SourceCheckRequest } from "./source-check-proxy.js";
import {
  isTaskMatchingInput,
  readStoredTask,
  TASK_ID_PATTERN,
} from "./task-store.js";

const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CONTROL_CHAR_PATTERN = /[\r\n\0-\x1f\x7f]/;

const activeTaskIds = new Set<string>();
const activeHostLocks = new Set<string>();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isLoopbackOrigin(originHeader: string): boolean {
  try {
    const parsed = new URL(originHeader);
    return LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function createLoopbackGuard(): express.RequestHandler {
  return (req, res, next) => {
    const remoteAddress = req.socket.remoteAddress || "";
    if (!LOOPBACK_ADDRESSES.has(remoteAddress)) {
      res.status(403).json({
        ok: false,
        error: "仅允许本机回环地址访问本地服务接口",
      });
      return;
    }

    if (!READ_ONLY_METHODS.has(req.method.toUpperCase())) {
      const origin = req.headers.origin;
      if (typeof origin === "string" && origin.trim() !== "") {
        if (!isLoopbackOrigin(origin.trim())) {
          res.status(403).json({
            ok: false,
            error: "拒绝非本机 Origin 的写操作请求",
          });
          return;
        }
      }
    }

    next();
  };
}

function buildMessagesEndpoint(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, "");
  if (normalized.endsWith("/v1")) {
    return `${normalized}/messages`;
  }
  return `${normalized}/v1/messages`;
}

function extractUpstreamErrorMessage(bodyText: string): string {
  if (!bodyText) return "";
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string") return parsed.error.slice(0, 160);
    if (parsed.error && typeof parsed.error.message === "string") {
      return parsed.error.message.slice(0, 160);
    }
    if (typeof parsed.message === "string") return parsed.message.slice(0, 160);
  } catch {
    // ignore non-json upstream body
  }
  return "";
}

function diagnoseApiFailure(
  status: number,
  model: string,
  detail: string,
): string {
  const suffix = detail ? `：${detail}` : "";
  if (status === 401) {
    return `密钥无效或已过期（HTTP 401）${suffix}`;
  }
  if (status === 403) {
    return `权限不足或账户受限（HTTP 403）${suffix}`;
  }
  if (status === 404) {
    return `模型「${model}」不存在或接口地址错误（HTTP 404）${suffix}`;
  }
  if (status === 429) {
    return `请求频率受限或账户余额不足（HTTP 429）${suffix}`;
  }
  if (status === 400) {
    return `请求参数或模型名称不被接口接受（HTTP 400）${suffix}`;
  }
  if (status >= 500) {
    return `上游接口服务端异常（HTTP ${status}）${suffix}`;
  }
  return `接口连接失败（HTTP ${status}）${suffix}`;
}

export interface CreateAppOptions {
  configStore?: Pick<
    ConfigStore,
    "getRuntimeConfig" | "getPublicConfigSnapshot" | "saveConfigPatch"
  >;
  version?: string;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const store = options.configStore ?? {
    getRuntimeConfig,
    getPublicConfigSnapshot,
    saveConfigPatch,
  };
  const pkgVersion = options.version ?? getAppVersion();

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "128kb" }));

  // Express JSON 解析 / 请求体大小错误处理，避免回传 HTML 报错页
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (!err) {
        next();
        return;
      }
      const typed = err as { type?: string; status?: number; message?: string };
      if (
        typed.type === "entity.parse.failed" ||
        (err instanceof SyntaxError && "body" in err)
      ) {
        res.status(400).json({ ok: false, error: "请求体 JSON 格式无效" });
        return;
      }
      if (typed.type === "entity.too.large") {
        res.status(413).json({ ok: false, error: "请求体超过大小限制" });
        return;
      }
      res.status(typed.status && typed.status >= 400 ? typed.status : 500).json({
        ok: false,
        error: typed.message || "服务器内部错误",
      });
    },
  );

  app.use("/api", createLoopbackGuard());

  app.get("/api/agent/health", (_req, res) => {
    const snapshot = store.getPublicConfigSnapshot();
    res.json({
      ok: true,
      version: pkgVersion,
      mode: "local",
      credentials: "dotenv",
      hasApiKey: snapshot.config.apiKeyConfigured,
      apiKeyMasked: snapshot.config.apiKeyMasked,
      configWritable: true,
      sourceCheckProxy: true,
      model: snapshot.config.model,
      baseUrl: snapshot.config.baseUrl,
      reasoningEffort: snapshot.config.reasoningEffort,
      headless: snapshot.config.headless,
      browserChannel: snapshot.config.browserChannel,
      externalDiscovery: snapshot.config.externalDiscovery,
      agentPort: snapshot.config.agentPort,
      webPort: snapshot.config.webPort,
    });
  });

  app.get("/api/config", (_req, res) => {
    res.json(store.getPublicConfigSnapshot());
  });

  app.put("/api/config", async (req, res) => {
    try {
      const saved = await store.saveConfigPatch(req.body);
      res.json(saved);
    } catch (error) {
      if (error instanceof ConfigValidationError) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      const message =
        error instanceof Error ? error.message : "保存配置文件失败";
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post("/api/config/test", async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ ok: false, error: "请求体必须是 JSON 对象" });
      return;
    }

    const runtime = store.getRuntimeConfig();
    const rawApiKey =
      typeof req.body.apiKey === "string" && req.body.apiKey.trim() !== ""
        ? req.body.apiKey.trim()
        : runtime.apiKey;
    if (!rawApiKey) {
      res.status(400).json({ ok: false, error: "请先填写或保存 API Key" });
      return;
    }
    if (CONTROL_CHAR_PATTERN.test(rawApiKey)) {
      res.status(400).json({ ok: false, error: "API Key 包含非法控制字符" });
      return;
    }

    const rawBaseUrl =
      typeof req.body.baseUrl === "string" && req.body.baseUrl.trim() !== ""
        ? req.body.baseUrl.trim()
        : runtime.baseUrl;
    if (CONTROL_CHAR_PATTERN.test(rawBaseUrl)) {
      res.status(400).json({ ok: false, error: "Base URL 包含非法控制字符" });
      return;
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawBaseUrl);
    } catch {
      res.status(400).json({ ok: false, error: "Base URL 格式无效" });
      return;
    }
    if (
      (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      res
        .status(400)
        .json({ ok: false, error: "Base URL 仅允许合法的 http/https 地址" });
      return;
    }

    const rawModel =
      typeof req.body.model === "string" && req.body.model.trim() !== ""
        ? req.body.model.trim()
        : runtime.model;
    if (!rawModel || CONTROL_CHAR_PATTERN.test(rawModel)) {
      res.status(400).json({ ok: false, error: "模型名称无效" });
      return;
    }

    const endpoint = buildMessagesEndpoint(rawBaseUrl);
    const startedAt = Date.now();
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": rawApiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: rawModel,
          max_tokens: 1,
          messages: [{ role: "user", content: "hi" }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const latencyMs = Date.now() - startedAt;

      if (response.status === 200) {
        // 消费完响应体释放连接
        await response.arrayBuffer().catch(() => {});
        res.json({
          ok: true,
          latencyMs,
          status: response.status,
          model: rawModel,
          message: `连接成功（${latencyMs}ms）`,
        });
        return;
      }

      const errorText = (await response.text().catch(() => "")).slice(0, 2048);
      const detail = extractUpstreamErrorMessage(errorText);
      res.json({
        ok: false,
        latencyMs,
        status: response.status,
        error: diagnoseApiFailure(response.status, rawModel, detail),
      });
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      const errObj = error as {
        name?: string;
        message?: string;
        cause?: { code?: string; message?: string };
      };
      const isTimeout =
        errObj?.name === "TimeoutError" || errObj?.name === "AbortError";
      const causeCode = errObj?.cause?.code;
      res.json({
        ok: false,
        latencyMs,
        status: null,
        error: isTimeout
          ? "连接超时（超过 10 秒），请检查接口地址或网络代理"
          : `网络不可达${causeCode ? `（${causeCode}）` : ""}：${errObj?.cause?.message || errObj?.message || "无法连接到目标接口"}`,
      });
    }
  });

  app.post("/api/sources/check", async (req, res) => {
    if (!isPlainObject(req.body) || typeof req.body.url !== "string") {
      res.status(400).json({ ok: false, error: "请求体必须包含 url 字符串" });
      return;
    }
    const payload: SourceCheckRequest = {
      url: req.body.url,
      method:
        typeof req.body.method === "string" ? req.body.method : undefined,
      body: typeof req.body.body === "string" ? req.body.body : undefined,
      headers: isPlainObject(req.body.headers)
        ? (req.body.headers as Record<string, string>)
        : undefined,
      timeoutMs:
        typeof req.body.timeoutMs === "number" ? req.body.timeoutMs : undefined,
    };
    const result = await checkSourceUrl(payload);
    res.json(result);
  });

  app.get("/api/agent/tasks/:taskId", async (req, res) => {
    const taskId = req.params.taskId;
    if (!TASK_ID_PATTERN.test(taskId)) {
      res.status(400).json({ error: "invalid taskId" });
      return;
    }

    const task = await readStoredTask(taskId);
    if (task.status === "done" && task.cached) {
      res.json({
        status: task.status,
        taskId,
        siteUrl: task.siteUrl,
        testBook: task.testBook,
        result: task.cached.result,
        cost: task.cached.cost,
        duration: task.cached.duration,
      });
      return;
    }

    res.json({
      status: task.status,
      taskId,
      siteUrl: task.siteUrl,
      testBook: task.testBook,
      chain: task.evidence?.chain || {},
    });
  });

  app.post("/api/agent/generate", async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: "请求体必须是 JSON 对象" });
      return;
    }

    const input: GenerateRequest = {
      siteUrl: typeof req.body.siteUrl === "string" ? req.body.siteUrl : "",
      testBook: typeof req.body.testBook === "string" ? req.body.testBook : "",
      taskId: typeof req.body.taskId === "string" ? req.body.taskId : undefined,
      forceNew: req.body.forceNew === true,
    };

    let requestedUrl: URL;
    try {
      requestedUrl = assertGenerateInput(input);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "请求参数无效",
      });
      return;
    }

    const runtimeConfig = store.getRuntimeConfig();
    if (!runtimeConfig.apiKey) {
      res.status(400).json({
        error: "尚未配置 ANTHROPIC_API_KEY，请前往「系统设置」填写并保存",
        code: "MISSING_API_KEY",
      });
      return;
    }

    let taskId: string;
    if (input.forceNew) {
      taskId = randomUUID();
    } else if (input.taskId && TASK_ID_PATTERN.test(input.taskId)) {
      const existing = await readStoredTask(input.taskId);
      taskId = isTaskMatchingInput(existing, requestedUrl, input.testBook)
        ? input.taskId
        : randomUUID();
    } else {
      taskId = randomUUID();
    }

    const hostKey = requestedUrl.hostname.toLowerCase();
    if (activeTaskIds.has(taskId) || activeHostLocks.has(hostKey)) {
      res.status(409).json({
        error: "该站点已有正在进行的生成任务，请等待完成或取消后重试",
      });
      return;
    }

    activeTaskIds.add(taskId);
    activeHostLocks.add(hostKey);

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Task-Id", taskId);
    res.flushHeaders();

    const safeWrite = (chunk: string) => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(chunk);
      }
    };

    const sendEvent = (event: AgentEvent) => {
      safeWrite(`data: ${JSON.stringify(event)}\n\n`);
    };

    const abortController = new AbortController();
    let finished = false;
    const heartbeat = setInterval(() => {
      safeWrite(": ping\n\n");
    }, 15_000);
    heartbeat.unref?.();

    const clearHeartbeat = () => {
      clearInterval(heartbeat);
    };

    res.on("close", () => {
      clearHeartbeat();
      if (!finished) abortController.abort();
    });
    res.on("finish", () => {
      clearHeartbeat();
    });

    try {
      for await (const event of runSourceAgent(
        { ...input, taskId },
        abortController,
      )) {
        sendEvent(event);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendEvent({ type: "error", content: message });
    } finally {
      finished = true;
      clearHeartbeat();
      activeTaskIds.delete(taskId);
      activeHostLocks.delete(hostKey);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
  });

  const distRoot = path.resolve(process.cwd(), "dist");
  const webBase = (process.env.VITE_BASE || "/shuyuan-lab/").replace(/\/+$/, "");
  if (existsSync(path.join(distRoot, "index.html"))) {
    if (webBase) {
      app.use(webBase, express.static(distRoot));
      app.get("/", (_req, res) => res.redirect(`${webBase}/`));
      app.get(`${webBase}/{*path}`, (_req, res) => {
        res.sendFile(path.join(distRoot, "index.html"));
      });
    } else {
      app.use("/", express.static(distRoot));
      app.get("/{*path}", (_req, res) => {
        res.sendFile(path.join(distRoot, "index.html"));
      });
    }
  }

  return app;
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const initialConfig = getRuntimeConfig();
  setActiveServerPorts({
    agentPort: initialConfig.agentPort,
    webPort: initialConfig.webPort,
  });

  const app = createApp();
  const distRoot = path.resolve(process.cwd(), "dist");
  const webBase = (process.env.VITE_BASE || "/shuyuan-lab/").replace(/\/+$/, "");

  app.listen(initialConfig.agentPort, "127.0.0.1", () => {
    console.log(
      `[xbs-agent] listening on http://127.0.0.1:${initialConfig.agentPort}`,
    );
    if (existsSync(path.join(distRoot, "index.html"))) {
      console.log(
        `[xbs-agent] web UI: http://127.0.0.1:${initialConfig.agentPort}${webBase}/`,
      );
    }
  });
}
