import { defineStore } from "pinia";
import { ref, reactive, computed, watch } from "vue";
import type {
  CheckerMode,
  ConfigSavePatch,
  ConfigSaveResponse,
  ConfigSnapshotResponse,
  ConfigSources,
  ConfigTestRequest,
  ConfigTestResponse,
  EditorFontSize,
  EffectiveCheckerMode,
  HealthResponse,
  LocalConfig,
  ResolvedTheme,
  RuntimeMode,
  TablePageSize,
  ThemeMode,
} from "@/lib/types";

export const SETTINGS_STORAGE_KEY = "shuyuan_lab_settings_v1";

export interface ClientEditorPrefs {
  fontSize: EditorFontSize;
  wordWrap: boolean;
  pageSize: TablePageSize;
}

export interface ClientCheckerPrefs {
  defaultKeyword: string;
  concurrency: number;
  timeoutSec: number;
  mode: CheckerMode;
  cfWorkerUrl: string;
}

interface StoredSettingsPayload {
  theme: ThemeMode;
  editor: ClientEditorPrefs;
  checker: ClientCheckerPrefs;
}

const VALID_THEMES: ThemeMode[] = ["system", "light", "dark"];
const VALID_FONT_SIZES: EditorFontSize[] = [12, 13, 14, 15];
const VALID_PAGE_SIZES: TablePageSize[] = [20, 50, 100];
const VALID_CHECKER_MODES: CheckerMode[] = [
  "auto",
  "local-proxy",
  "browser",
  "cf-worker",
];

function createDefaultPrefs(): StoredSettingsPayload {
  return {
    theme: "system",
    editor: {
      fontSize: 13,
      wordWrap: true,
      pageSize: 20,
    },
    checker: {
      defaultKeyword: "斗破苍穹",
      concurrency: 5,
      timeoutSec: 10,
      mode: "auto",
      cfWorkerUrl: "",
    },
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function loadPrefsFromStorage(): StoredSettingsPayload {
  const defaults = createDefaultPrefs();
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredSettingsPayload> | null;
    if (!parsed || typeof parsed !== "object") return defaults;

    const theme = VALID_THEMES.includes(parsed.theme as ThemeMode)
      ? (parsed.theme as ThemeMode)
      : defaults.theme;

    const rawEditor: Partial<ClientEditorPrefs> =
      parsed.editor && typeof parsed.editor === "object" ? parsed.editor : {};
    const fontSize = VALID_FONT_SIZES.includes(
      rawEditor.fontSize as EditorFontSize,
    )
      ? (rawEditor.fontSize as EditorFontSize)
      : defaults.editor.fontSize;
    const wordWrap =
      typeof rawEditor.wordWrap === "boolean"
        ? rawEditor.wordWrap
        : defaults.editor.wordWrap;
    const pageSize = VALID_PAGE_SIZES.includes(
      rawEditor.pageSize as TablePageSize,
    )
      ? (rawEditor.pageSize as TablePageSize)
      : defaults.editor.pageSize;

    const rawChecker: Partial<ClientCheckerPrefs> =
      parsed.checker && typeof parsed.checker === "object"
        ? parsed.checker
        : {};
    const defaultKeyword =
      typeof rawChecker.defaultKeyword === "string" &&
      rawChecker.defaultKeyword.trim().length <= 60
        ? rawChecker.defaultKeyword.trim() || defaults.checker.defaultKeyword
        : defaults.checker.defaultKeyword;
    const concurrency = clampInt(
      rawChecker.concurrency,
      1,
      15,
      defaults.checker.concurrency,
    );
    const timeoutSec = clampInt(
      rawChecker.timeoutSec,
      3,
      30,
      defaults.checker.timeoutSec,
    );
    const mode = VALID_CHECKER_MODES.includes(rawChecker.mode as CheckerMode)
      ? (rawChecker.mode as CheckerMode)
      : defaults.checker.mode;
    const cfWorkerUrl =
      typeof rawChecker.cfWorkerUrl === "string"
        ? rawChecker.cfWorkerUrl.trim()
        : "";

    return {
      theme,
      editor: { fontSize, wordWrap, pageSize },
      checker: {
        defaultKeyword,
        concurrency,
        timeoutSec,
        mode,
        cfWorkerUrl,
      },
    };
  } catch {
    return defaults;
  }
}

function createDefaultLocalConfig(): LocalConfig {
  return {
    apiKeyConfigured: false,
    apiKeyMasked: "",
    baseUrl: "https://api.anthropic.com",
    model: "claude-sonnet-4-6",
    reasoningEffort: "high",
    headless: false,
    browserChannel: "",
    externalDiscovery: false,
    agentPort: 3001,
    webPort: 5173,
  };
}

function createDefaultConfigSources(): ConfigSources {
  return {
    apiKey: "default",
    baseUrl: "default",
    model: "default",
    reasoningEffort: "default",
    headless: "default",
    browserChannel: "default",
    externalDiscovery: "default",
    agentPort: "default",
    webPort: "default",
  };
}

export const useSettingsStore = defineStore("settings", () => {
  const initial = loadPrefsFromStorage();

  // ── Client Preferences (persisted) ───────────────────────
  const theme = ref<ThemeMode>(initial.theme);
  const editor = reactive<ClientEditorPrefs>({ ...initial.editor });
  const checker = reactive<ClientCheckerPrefs>({ ...initial.checker });

  // System dark-mode media query tracking
  const systemDark = ref(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches,
  );

  if (typeof window !== "undefined" && window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMqChange = (e: MediaQueryListEvent) => {
      systemDark.value = e.matches;
    };
    mq.addEventListener("change", onMqChange);
  }

  const resolvedTheme = computed<ResolvedTheme>(() => {
    if (theme.value === "dark") return "dark";
    if (theme.value === "light") return "light";
    return systemDark.value ? "dark" : "light";
  });

  let hasAppliedInitialTheme = false;

  function applyThemeToDom(mode: ResolvedTheme) {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (hasAppliedInitialTheme) {
      root.classList.add("theme-switching");
      root.dataset.theme = mode;
      root.style.colorScheme = mode;
      // 强制同步样式重算后在下一帧恢复过渡，杜绝亮暗切换时控件白底白字撕裂
      void window.getComputedStyle(root).color;
      requestAnimationFrame(() => {
        root.classList.remove("theme-switching");
      });
    } else {
      hasAppliedInitialTheme = true;
      root.dataset.theme = mode;
      root.style.colorScheme = mode;
    }
  }

  watch(
    resolvedTheme,
    (val) => {
      applyThemeToDom(val);
    },
    { immediate: true },
  );

  function persistPrefs() {
    try {
      const payload: StoredSettingsPayload = {
        theme: theme.value,
        editor: {
          fontSize: editor.fontSize,
          wordWrap: editor.wordWrap,
          pageSize: editor.pageSize,
        },
        checker: {
          defaultKeyword: checker.defaultKeyword.trim() || "斗破苍穹",
          concurrency: clampInt(checker.concurrency, 1, 15, 5),
          timeoutSec: clampInt(checker.timeoutSec, 3, 30, 10),
          mode: checker.mode,
          cfWorkerUrl: checker.cfWorkerUrl.trim(),
        },
      };
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* ignore storage quota / private mode error */
    }
  }

  watch([theme, () => ({ ...editor }), () => ({ ...checker })], persistPrefs, {
    deep: true,
  });

  function cycleTheme() {
    const order: ThemeMode[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(theme.value) + 1) % order.length];
    theme.value = next;
  }

  function resetClientPrefs() {
    const defaults = createDefaultPrefs();
    theme.value = defaults.theme;
    Object.assign(editor, defaults.editor);
    Object.assign(checker, defaults.checker);
    persistPrefs();
  }

  // ── Runtime & Local Config State ─────────────────────────
  const runtimeMode = ref<RuntimeMode>("checking");
  const probing = ref(false);
  const configLoading = ref(false);
  const configSaving = ref(false);
  const health = ref<HealthResponse | null>(null);
  const envPath = ref(".env");
  const envExists = ref(false);
  const localConfig = ref<LocalConfig>(createDefaultLocalConfig());
  const configSources = ref<ConfigSources>(createDefaultConfigSources());
  const lastProbedAt = ref<number | null>(null);

  const isLocalMode = computed(
    () =>
      runtimeMode.value === "local-ready" ||
      runtimeMode.value === "local-unconfigured",
  );

  const needsApiKey = computed(
    () => runtimeMode.value === "local-unconfigured",
  );

  const effectiveCheckerMode = computed<EffectiveCheckerMode>(() => {
    if (checker.mode === "cf-worker") return "cf-worker";
    if (checker.mode === "browser") return "browser";
    if (checker.mode === "local-proxy") return "local-proxy";
    // auto
    if (isLocalMode.value && health.value?.sourceCheckProxy !== false) {
      return "local-proxy";
    }
    return "browser";
  });

  function syncRuntimeModeFromConfig() {
    if (!isLocalMode.value && runtimeMode.value !== "checking") return;
    runtimeMode.value = localConfig.value.apiKeyConfigured
      ? "local-ready"
      : "local-unconfigured";
  }

  async function probeRuntime(): Promise<RuntimeMode> {
    probing.value = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);

    try {
      const res = await fetch("/api/agent/health", {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) {
        runtimeMode.value = "static";
        health.value = null;
        return runtimeMode.value;
      }

      const data = (await res.json()) as HealthResponse;
      if (!data || data.ok !== true || data.mode !== "local") {
        runtimeMode.value = "static";
        health.value = null;
        return runtimeMode.value;
      }

      health.value = data;
      localConfig.value = {
        apiKeyConfigured: Boolean(data.hasApiKey),
        apiKeyMasked: data.apiKeyMasked || "",
        baseUrl: data.baseUrl || "https://api.anthropic.com",
        model: data.model || "claude-sonnet-4-6",
        reasoningEffort: data.reasoningEffort === "max" ? "max" : "high",
        headless: Boolean(data.headless),
        browserChannel:
          data.browserChannel === "chrome" || data.browserChannel === "chromium"
            ? data.browserChannel
            : "",
        externalDiscovery: Boolean(data.externalDiscovery),
        agentPort: Number(data.agentPort) || 3001,
        webPort: Number(data.webPort) || 5173,
      };
      runtimeMode.value = data.hasApiKey ? "local-ready" : "local-unconfigured";
      lastProbedAt.value = Date.now();

      // Hydrate full config + sources in background (non-fatal)
      await fetchLocalConfig().catch(() => null);
      return runtimeMode.value;
    } catch {
      runtimeMode.value = "static";
      health.value = null;
      return runtimeMode.value;
    } finally {
      clearTimeout(timer);
      probing.value = false;
    }
  }

  async function fetchLocalConfig(): Promise<ConfigSnapshotResponse | null> {
    configLoading.value = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch("/api/config", {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) return null;

      const data = (await res.json()) as ConfigSnapshotResponse;
      if (!data || !data.config) return null;

      envPath.value = data.envPath || ".env";
      envExists.value = Boolean(data.envExists);
      localConfig.value = {
        ...createDefaultLocalConfig(),
        ...data.config,
      };
      if (data.sources) {
        configSources.value = {
          ...createDefaultConfigSources(),
          ...data.sources,
        };
      }
      syncRuntimeModeFromConfig();
      return data;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      configLoading.value = false;
    }
  }

  async function saveLocalConfig(
    patch: ConfigSavePatch,
  ): Promise<ConfigSaveResponse> {
    configSaving.value = true;
    try {
      const res = await fetch("/api/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(patch),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return {
          ok: false,
          error: `服务返回异常响应 (HTTP ${res.status})`,
        };
      }
      const data = (await res.json()) as ConfigSaveResponse;
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          error: data.error || `保存失败 (HTTP ${res.status})`,
        };
      }

      if (data.config) {
        localConfig.value = {
          ...createDefaultLocalConfig(),
          ...data.config,
        };
      }
      if (data.sources) {
        configSources.value = {
          ...createDefaultConfigSources(),
          ...data.sources,
        };
      }
      envExists.value = true;
      runtimeMode.value = localConfig.value.apiKeyConfigured
        ? "local-ready"
        : "local-unconfigured";
      if (health.value) {
        health.value = {
          ...health.value,
          hasApiKey: localConfig.value.apiKeyConfigured,
          apiKeyMasked: localConfig.value.apiKeyMasked,
          model: localConfig.value.model,
          baseUrl: localConfig.value.baseUrl,
          reasoningEffort: localConfig.value.reasoningEffort,
          headless: localConfig.value.headless,
          browserChannel: localConfig.value.browserChannel,
          externalDiscovery: localConfig.value.externalDiscovery,
          agentPort: localConfig.value.agentPort,
          webPort: localConfig.value.webPort,
        };
      }
      return data;
    } catch (err) {
      return {
        ok: false,
        error: `无法连接本地服务：${(err as Error).message}`,
      };
    } finally {
      configSaving.value = false;
    }
  }

  async function testConnection(
    payload: ConfigTestRequest,
  ): Promise<ConfigTestResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/config/test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return {
          ok: false,
          error: `测试接口响应异常 (HTTP ${res.status})`,
        };
      }
      const data = (await res.json()) as ConfigTestResponse;
      return data;
    } catch (err) {
      const isAbort = (err as Error).name === "AbortError";
      return {
        ok: false,
        error: isAbort
          ? "连接测试超时（超过 15 秒），请检查网络或接口地址"
          : `无法连接本地服务：${(err as Error).message}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    theme,
    resolvedTheme,
    editor,
    checker,
    runtimeMode,
    probing,
    configLoading,
    configSaving,
    health,
    envPath,
    envExists,
    localConfig,
    configSources,
    lastProbedAt,
    isLocalMode,
    needsApiKey,
    effectiveCheckerMode,
    cycleTheme,
    resetClientPrefs,
    probeRuntime,
    fetchLocalConfig,
    saveLocalConfig,
    testConnection,
  };
});
