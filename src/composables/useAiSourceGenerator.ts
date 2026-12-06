import { ref } from "vue";

export interface GenerateStep {
  id: string;
  label: string;
  status: "pending" | "running" | "done" | "error";
  detail?: string;
}

export interface SelectorCheckItem {
  rule: string;
  role: string;
  xpath: string;
  count: number;
  sample?: string;
}

export interface GeneratedSource {
  raw: Record<string, unknown>;
  taskId?: string;
  warning?: string;
  evidence?: {
    chain: Record<string, string>;
    challenge_detected: boolean;
    challenge_cleared: boolean;
    selector_checks: SelectorCheckItem[];
  };
  summary?: string;
  cost?: number;
  duration?: number;
}

type AgentEvent = {
  type: "step" | "log" | "tool" | "result" | "error" | "meta";
  step?: string;
  status?: "running" | "done" | "error";
  detail?: string;
  content?: string;
  toolName?: string;
  toolInput?: { command?: string; file_path?: string };
  taskId?: string;
  result?: {
    source_json: Record<string, unknown>;
    evidence: GeneratedSource["evidence"];
    warnings: string[];
    summary: string;
  };
  cost?: number;
  duration?: number;
};

const initialSteps = (): GenerateStep[] => [
  { id: "service", label: "连接本地 Agent 服务", status: "pending" },
  { id: "skill", label: "加载 XBS 生成 Skill", status: "pending" },
  { id: "collect", label: "浏览器采集并处理 Cloudflare", status: "pending" },
  { id: "analyze", label: "Agent 分析页面与生成规则", status: "pending" },
  { id: "verify", label: "实测 XPath 与证据链", status: "pending" },
  { id: "result", label: "校验并返回书源 JSON", status: "pending" },
];

function parseFrames(buffer: string): { frames: AgentEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const chunks = normalized.split("\n\n");
  const rest = chunks.pop() || "";
  const frames: AgentEvent[] = [];

  for (const chunk of chunks) {
    const lines = chunk.split("\n");
    const dataLines = lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length === 0) continue; // ignore comment/heartbeat frames like ": ping"
    const payload = dataLines.join("\n").trim();
    if (!payload) continue;
    try {
      const parsed = JSON.parse(payload) as AgentEvent;
      if (parsed && typeof parsed === "object" && "type" in parsed) {
        frames.push(parsed);
      }
    } catch {
      // 容错跳过损坏帧，避免打断整个 SSE 流
    }
  }
  return { frames, rest };
}

const TASK_KEY = "shuyuan_lab_task";

export interface StoredAgentTask {
  taskId: string;
  status: "done" | "evidence_ready" | "collecting" | "not_found";
  siteUrl: string;
  testBook: string;
  result?: {
    source_json: Record<string, unknown>;
    evidence?: GeneratedSource["evidence"];
    warnings?: string[];
    summary?: string;
  };
  cost?: number;
  duration?: number;
}

function normalizeSiteUrl(value: string): string | null {
  try {
    const url = new URL(value);
    url.hash = "";
    if (url.pathname !== "/") {
      url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}

export function useAiSourceGenerator() {
  const steps = ref<GenerateStep[]>([]);
  const running = ref(false);
  const streamText = ref("");
  const result = ref<GeneratedSource | null>(null);
  const error = ref<string | null>(null);
  const errorCode = ref<string | null>(null);
  const activeTaskId = ref<string | null>(loadTaskId());
  let controller: AbortController | null = null;

  function loadTaskId(): string | null {
    try {
      return localStorage.getItem(TASK_KEY) || null;
    } catch {
      return null;
    }
  }
  function saveTaskId(id: string) {
    try {
      localStorage.setItem(TASK_KEY, id);
    } catch {
      /* noop */
    }
  }
  function clearTaskId() {
    activeTaskId.value = null;
    try {
      localStorage.removeItem(TASK_KEY);
    } catch {
      /* noop */
    }
  }

  async function getStoredTask(): Promise<StoredAgentTask | null> {
    const taskId = activeTaskId.value || loadTaskId();
    if (!taskId) return null;
    activeTaskId.value = taskId;
    try {
      const res = await fetch(`/api/agent/tasks/${encodeURIComponent(taskId)}`);
      if (!res.ok) return null;
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) return null;
      const data = (await res.json()) as StoredAgentTask;
      if (data.status === "not_found") {
        clearTaskId();
        return null;
      }
      return data;
    } catch {
      return null;
    }
  }

  async function findRestorableTask(
    siteUrl: string,
    testBook?: string,
  ): Promise<StoredAgentTask | null> {
    const task = await getStoredTask();
    const requested = normalizeSiteUrl(siteUrl);
    const stored = task ? normalizeSiteUrl(task.siteUrl || "") : null;
    if (!task || !requested || !stored || requested !== stored) return null;
    const reqBook = (testBook || "").trim();
    const storedBook = (task.testBook || "").trim();
    // 切换了测试书名时，不强制复用旧书名任务
    if (reqBook && storedBook && reqBook !== storedBook) {
      return null;
    }
    return task;
  }

  function setStep(id: string, patch: Partial<GenerateStep>) {
    const step = steps.value.find((item) => item.id === id);
    if (step) Object.assign(step, patch);
  }

  function completeBefore(id: string) {
    const index = steps.value.findIndex((step) => step.id === id);
    if (index <= 0) return;
    steps.value.slice(0, index).forEach((step) => {
      if (step.status !== "error") step.status = "done";
    });
  }

  function appendLog(text: string) {
    const sanitized = text
      .replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-***")
      .replace(/([?&](?:token|key|api_key)=)[^&\s]+/gi, "$1***");
    const trimmed = sanitized.trim();
    if (!trimmed) return;
    streamText.value += `${trimmed}\n`;
    if (streamText.value.length > 24_000) {
      streamText.value = streamText.value.slice(-24_000);
    }
  }

  function handleEvent(event: AgentEvent) {
    if (event.type === "meta" && event.taskId) {
      activeTaskId.value = event.taskId;
      saveTaskId(event.taskId);
      return;
    }

    if (event.type === "step") {
      const targetId =
        event.step && steps.value.some((s) => s.id === event.step)
          ? event.step
          : "skill";
      completeBefore(targetId);
      setStep(targetId, {
        status: event.status || "running",
        detail: event.detail,
      });
      // 如果后端发出的 skill 步显式完成且已进入结果阶段，推进前置步骤
      if (targetId === "result" && event.status === "running") {
        completeBefore("result");
      }
      return;
    }

    if (event.type === "tool") {
      const command = event.toolInput?.command || "";
      if (command.includes(" collect ")) {
        completeBefore("collect");
        setStep("collect", {
          status: "running",
          detail: "启动浏览器采集并处理验证",
        });
      } else if (command.includes(" inspect ")) {
        completeBefore("verify");
        setStep("verify", {
          status: "running",
          detail: "对捕获快照实测 XPath",
        });
      } else if (event.toolName === "Read") {
        const collectStep = steps.value.find((s) => s.id === "collect");
        if (collectStep?.status === "running") {
          setStep("collect", { status: "done", detail: "页面链采集完成" });
        }
        const verifyStep = steps.value.find((s) => s.id === "verify");
        if (verifyStep?.status !== "running") {
          completeBefore("analyze");
          setStep("analyze", {
            status: "running",
            detail: "读取页面证据与推导规则",
          });
        }
      }
      appendLog(`[${event.toolName || "Tool"}] ${event.content || "执行中"}`);
      return;
    }

    if (event.type === "log" && event.content) {
      appendLog(event.content);
      return;
    }

    if (event.type === "error") {
      throw new Error(event.content || "Agent 执行失败");
    }

    if (event.type === "result" && event.result) {
      steps.value.forEach((step) => {
        step.status = "done";
      });
      const warnings = event.result.warnings || [];
      result.value = {
        raw: event.result.source_json,
        taskId: event.taskId || activeTaskId.value || undefined,
        warning: warnings.length ? warnings.join("；") : undefined,
        evidence: event.result.evidence,
        summary: event.result.summary,
        cost: event.cost,
        duration: event.duration,
      };
    }
  }

  async function generate(
    siteUrl: string,
    testBook: string,
    options: { taskId?: string; forceNew?: boolean } = {},
  ): Promise<GeneratedSource | null> {
    reset();
    running.value = true;
    steps.value = initialSteps();
    setStep("service", { status: "running", detail: "检查本地 Agent 状态" });
    controller = new AbortController();

    try {
      const health = await fetch("/api/agent/health", {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      }).catch(() => null);
      if (!health?.ok) {
        throw new Error(
          "无法连接本地 Agent 服务，请使用 pnpm dev 同时启动前后端",
        );
      }

      const response = await fetch("/api/agent/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          siteUrl,
          testBook: testBook.trim() || "斗罗大陆",
          taskId: options.forceNew ? undefined : options.taskId || undefined,
          forceNew: Boolean(options.forceNew),
        }),
      });

      if (!response.ok || !response.body) {
        let serverMsg = `Agent 服务请求失败 (HTTP ${response.status})`;
        const ct = response.headers.get("content-type") || "";
        if (ct.includes("application/json")) {
          const errBody = (await response.json().catch(() => null)) as {
            error?: string;
            code?: string;
          } | null;
          if (errBody?.code) errorCode.value = errBody.code;
          if (errBody?.error) serverMsg = errBody.error;
        }
        throw new Error(serverMsg);
      }

      const headerTaskId = response.headers.get("X-Task-Id");
      if (headerTaskId) {
        activeTaskId.value = headerTaskId;
        saveTaskId(headerTaskId);
      }
      setStep("service", { status: "done", detail: "SSE 流已连接" });
      setStep("skill", { status: "running", detail: "初始化项目 Skill" });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const parsed = parseFrames(buffer);
        buffer = parsed.rest;
        for (const event of parsed.frames) handleEvent(event);
        if (done) break;
      }
      if (buffer.trim()) {
        const parsed = parseFrames(`${buffer}\n\n`);
        parsed.frames.forEach(handleEvent);
      }
      if (!result.value) {
        throw new Error("Agent 流已结束，但没有返回有效的书源结果");
      }
      return result.value;
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : String(caught);
      if (message.includes("abort") || controller?.signal.aborted) {
        error.value = "生成任务已停止";
      } else {
        error.value = message;
      }
      const active = steps.value.find((step) => step.status === "running");
      if (active) {
        active.status = "error";
        active.detail = error.value;
      }
      return null;
    } finally {
      running.value = false;
      controller = null;
    }
  }

  function stop() {
    controller?.abort();
  }

  function reset() {
    controller?.abort();
    controller = null;
    steps.value = [];
    running.value = false;
    streamText.value = "";
    result.value = null;
    error.value = null;
    errorCode.value = null;
  }

  function applyStoredResult(task: StoredAgentTask): boolean {
    if (task.status !== "done" || !task.result) return false;
    const warnings = task.result.warnings || [];
    result.value = {
      raw: task.result.source_json,
      taskId: task.taskId,
      warning: warnings.length ? warnings.join("；") : undefined,
      evidence: task.result.evidence,
      summary: task.result.summary,
      cost: task.cost,
      duration: task.duration,
    };
    steps.value = initialSteps().map((step) => ({ ...step, status: "done" }));
    return true;
  }

  async function restoreTask(): Promise<{
    siteUrl: string;
    testBook: string;
    resume: boolean;
  } | null> {
    const task = await getStoredTask();
    if (!task) return null;
    if (applyStoredResult(task)) {
      return { siteUrl: task.siteUrl, testBook: task.testBook, resume: false };
    }
    if (task.status === "evidence_ready" || task.status === "collecting") {
      return { siteUrl: task.siteUrl, testBook: task.testBook, resume: true };
    }
    return null;
  }

  async function generateForSite(
    siteUrl: string,
    testBook: string,
  ): Promise<GeneratedSource | null> {
    const requestedBook = testBook.trim() || "斗罗大陆";
    const task = await findRestorableTask(siteUrl, testBook);
    if (task && applyStoredResult(task)) return result.value;
    const canResume =
      task?.status === "evidence_ready" || task?.status === "collecting";
    return generate(siteUrl, requestedBook, {
      taskId: canResume ? task.taskId : undefined,
      forceNew: false,
    });
  }

  async function regenerateForSite(
    siteUrl: string,
    testBook: string,
  ): Promise<GeneratedSource | null> {
    clearTaskId();
    reset();
    return generate(siteUrl, testBook.trim() || "斗罗大陆", {
      forceNew: true,
    });
  }

  return {
    steps,
    running,
    streamText,
    result,
    error,
    errorCode,
    activeTaskId,
    clearTaskId,
    generate,
    generateForSite,
    regenerateForSite,
    findRestorableTask,
    restoreTask,
    stop,
    reset,
  };
}
