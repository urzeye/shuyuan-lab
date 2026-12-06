import { existsSync, readFileSync, statSync } from "node:fs";
import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";

export type ConfigFieldKey =
  | "apiKey"
  | "baseUrl"
  | "model"
  | "reasoningEffort"
  | "headless"
  | "browserChannel"
  | "externalDiscovery"
  | "agentPort"
  | "webPort";

export type ConfigValueSource = "dotenv" | "env" | "default";
export type ReasoningEffort = "high" | "max";
export type BrowserChannel = "" | "chrome" | "chromium";

export const ALLOWED_ENV_KEYS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_MODEL",
  "ANTHROPIC_REASONING_EFFORT",
  "XBS_AGENT_HEADLESS",
  "XBS_AGENT_BROWSER_CHANNEL",
  "XBS_AGENT_EXTERNAL_DISCOVERY",
  "AGENT_PORT",
  "WEB_PORT",
] as const;

export type AllowedEnvKey = (typeof ALLOWED_ENV_KEYS)[number];

export interface RuntimeConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  reasoningEffort: ReasoningEffort;
  headless: boolean;
  browserChannel: BrowserChannel;
  externalDiscovery: boolean;
  agentPort: number;
  webPort: number;
}

export interface PublicConfig {
  apiKeyConfigured: boolean;
  apiKeyMasked: string;
  baseUrl: string;
  model: string;
  reasoningEffort: ReasoningEffort;
  headless: boolean;
  browserChannel: BrowserChannel;
  externalDiscovery: boolean;
  agentPort: number;
  webPort: number;
}

export type ConfigSources = Record<ConfigFieldKey, ConfigValueSource>;

export interface PublicConfigSnapshot {
  envPath: string;
  envExists: boolean;
  config: PublicConfig;
  sources: ConfigSources;
}

export interface ConfigPatchInput {
  apiKey?: unknown;
  clearApiKey?: unknown;
  baseUrl?: unknown;
  model?: unknown;
  reasoningEffort?: unknown;
  headless?: unknown;
  browserChannel?: unknown;
  externalDiscovery?: unknown;
  agentPort?: unknown;
  webPort?: unknown;
}

export interface SaveConfigResult {
  ok: true;
  saved: true;
  restartRequired: boolean;
  restartFields: string[];
  config: PublicConfig;
  sources: ConfigSources;
}

export class ConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigValidationError";
  }
}

export const CONFIG_DEFAULTS: RuntimeConfig = {
  apiKey: "",
  baseUrl: "https://api.anthropic.com",
  model: "claude-sonnet-4-6",
  reasoningEffort: "high",
  headless: false,
  browserChannel: "",
  externalDiscovery: false,
  agentPort: 3001,
  webPort: 5173,
};

const CONTROL_CHAR_PATTERN = /[\r\n\0-\x1f\x7f]/;
const ENV_LINE_PATTERN = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/;

let cachedAppVersion: string | null = null;

export function getAppVersion(projectRoot = process.cwd()): string {
  if (cachedAppVersion) return cachedAppVersion;
  try {
    const pkgPath = path.join(projectRoot, "package.json");
    const parsed = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      version?: unknown;
    };
    if (typeof parsed.version === "string" && parsed.version.trim()) {
      cachedAppVersion = parsed.version.trim();
      return cachedAppVersion;
    }
  } catch {
    // fall through to default
  }
  return "0.3.0";
}

export function maskApiKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key) return "";
  if (key.length <= 6) return "••••";
  if (key.startsWith("sk-ant-") && key.length >= 15) {
    return `sk-ant-••••${key.slice(-4)}`;
  }
  if (key.startsWith("sk-") && key.length >= 11) {
    return `sk-••••${key.slice(-4)}`;
  }
  if (key.length <= 10) {
    return `••••${key.slice(-2)}`;
  }
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseBooleanValue(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  return fallback;
}

function parsePortValue(raw: string | undefined, fallback: number): number {
  if (raw === undefined || !raw.trim()) return fallback;
  const num = Number(raw.trim());
  if (Number.isInteger(num) && num >= 1024 && num <= 65535) return num;
  return fallback;
}

function parseReasoningEffort(raw: string | undefined): ReasoningEffort {
  return raw?.trim().toLowerCase() === "max" ? "max" : "high";
}

function parseBrowserChannel(raw: string | undefined): BrowserChannel {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "chrome" || normalized === "chromium") return normalized;
  return "";
}

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_PATTERN.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return trimmed.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function formatEnvValue(value: string): string {
  if (CONTROL_CHAR_PATTERN.test(value)) {
    throw new ConfigValidationError("配置值不能包含换行或控制字符");
  }
  if (value === "") return "";
  if (/[\s#"'=`\\]/.test(value)) {
    const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `"${escaped}"`;
  }
  return value;
}

function validateBaseUrl(value: unknown): string {
  if (typeof value !== "string") {
    throw new ConfigValidationError("Base URL 必须是字符串");
  }
  const normalized = normalizeHttpUrl(value);
  if (!normalized) {
    throw new ConfigValidationError(
      "Base URL 必须是合法的 http:// 或 https:// 地址，且不能包含凭据或控制字符",
    );
  }
  return normalized;
}

function validateModel(value: unknown): string {
  if (typeof value !== "string") {
    throw new ConfigValidationError("模型名称必须是字符串");
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new ConfigValidationError("模型名称不能为空");
  }
  if (trimmed.length > 128 || /[\s\r\n\0-\x1f\x7f"'`\\;$|&<>]/.test(trimmed)) {
    throw new ConfigValidationError("模型名称包含非法字符或空白");
  }
  return trimmed;
}

function validateApiKey(value: unknown): string {
  if (typeof value !== "string") {
    throw new ConfigValidationError("API Key 必须是字符串");
  }
  const trimmed = value.trim();
  if (CONTROL_CHAR_PATTERN.test(trimmed)) {
    throw new ConfigValidationError("API Key 不能包含换行或控制字符");
  }
  if (trimmed.length > 512) {
    throw new ConfigValidationError("API Key 长度超出限制");
  }
  return trimmed;
}

function validateReasoningEffort(value: unknown): ReasoningEffort {
  if (value !== "high" && value !== "max") {
    throw new ConfigValidationError('推理强度仅支持 "high" 或 "max"');
  }
  return value;
}

function validateBrowserChannel(value: unknown): BrowserChannel {
  if (value !== "" && value !== "chrome" && value !== "chromium") {
    throw new ConfigValidationError(
      '浏览器渠道仅支持 ""（自动）、"chrome" 或 "chromium"',
    );
  }
  return value;
}

function validateBoolean(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") {
    throw new ConfigValidationError(`${label} 必须是布尔值`);
  }
  return value;
}

function validatePort(value: unknown, label: string): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(num) || num < 1024 || num > 65535) {
    throw new ConfigValidationError(`${label} 必须是 1024 到 65535 之间的整数`);
  }
  return num;
}

export interface ConfigStoreOptions {
  envPath?: string;
  envSource?: NodeJS.ProcessEnv;
  syncProcessEnv?: boolean;
}

export interface ConfigStore {
  getRuntimeConfig: () => RuntimeConfig;
  getPublicConfigSnapshot: () => PublicConfigSnapshot;
  saveConfigPatch: (patch: unknown) => Promise<SaveConfigResult>;
  setActiveServerPorts: (ports: { agentPort?: number; webPort?: number }) => void;
  invalidateCache: () => void;
}

export function createConfigStore(options: ConfigStoreOptions = {}): ConfigStore {
  const envFilePath = options.envPath
    ? path.resolve(options.envPath)
    : path.resolve(process.cwd(), ".env");
  const envSource = options.envSource ?? process.env;
  const syncProcessEnv = options.syncProcessEnv ?? true;

  let cachedStatKey: string | null = null;
  let cachedDotenvExists = false;
  let cachedDotenvValues: Record<string, string> = {};

  let listeningAgentPort: number | null = null;
  let listeningWebPort: number | null = null;
  let writeChain: Promise<unknown> = Promise.resolve();

  function readDotenvCached(): {
    exists: boolean;
    values: Record<string, string>;
  } {
    if (!existsSync(envFilePath)) {
      cachedStatKey = null;
      cachedDotenvExists = false;
      cachedDotenvValues = {};
      return { exists: false, values: {} };
    }

    try {
      const stat = statSync(envFilePath);
      const statKey = `${stat.mtimeMs}:${stat.size}`;
      if (cachedDotenvExists && cachedStatKey === statKey) {
        return { exists: true, values: cachedDotenvValues };
      }
      const raw = readFileSync(envFilePath, "utf8");
      cachedDotenvValues = dotenv.parse(raw);
      cachedDotenvExists = true;
      cachedStatKey = statKey;
      return { exists: true, values: cachedDotenvValues };
    } catch {
      cachedStatKey = null;
      cachedDotenvExists = false;
      cachedDotenvValues = {};
      return { exists: false, values: {} };
    }
  }

  function resolveRawField(
    envKey: AllowedEnvKey,
    dotenvValues: Record<string, string>,
  ): { raw: string | undefined; source: ConfigValueSource } {
    if (
      Object.prototype.hasOwnProperty.call(dotenvValues, envKey) &&
      dotenvValues[envKey].trim() !== ""
    ) {
      return { raw: dotenvValues[envKey], source: "dotenv" };
    }
    const fromEnv = envSource[envKey];
    if (typeof fromEnv === "string" && fromEnv.trim() !== "") {
      return { raw: fromEnv, source: "env" };
    }
    return { raw: undefined, source: "default" };
  }

  function resolveAll(): {
    envExists: boolean;
    runtime: RuntimeConfig;
    sources: ConfigSources;
  } {
    const { exists: envExists, values: dotenvValues } = readDotenvCached();

    const apiKeyField = resolveRawField("ANTHROPIC_API_KEY", dotenvValues);
    const baseUrlField = resolveRawField("ANTHROPIC_BASE_URL", dotenvValues);
    const modelField = resolveRawField("ANTHROPIC_MODEL", dotenvValues);
    const effortField = resolveRawField(
      "ANTHROPIC_REASONING_EFFORT",
      dotenvValues,
    );
    const headlessField = resolveRawField("XBS_AGENT_HEADLESS", dotenvValues);
    const channelField = resolveRawField(
      "XBS_AGENT_BROWSER_CHANNEL",
      dotenvValues,
    );
    const discoveryField = resolveRawField(
      "XBS_AGENT_EXTERNAL_DISCOVERY",
      dotenvValues,
    );
    const agentPortField = resolveRawField("AGENT_PORT", dotenvValues);
    const webPortField = resolveRawField("WEB_PORT", dotenvValues);

    const parsedBaseUrl = baseUrlField.raw
      ? normalizeHttpUrl(baseUrlField.raw)
      : null;

    const runtime: RuntimeConfig = {
      apiKey: apiKeyField.raw?.trim() ?? CONFIG_DEFAULTS.apiKey,
      baseUrl: parsedBaseUrl ?? CONFIG_DEFAULTS.baseUrl,
      model: modelField.raw?.trim() || CONFIG_DEFAULTS.model,
      reasoningEffort: parseReasoningEffort(effortField.raw),
      headless: parseBooleanValue(headlessField.raw, CONFIG_DEFAULTS.headless),
      browserChannel: parseBrowserChannel(channelField.raw),
      externalDiscovery: parseBooleanValue(
        discoveryField.raw,
        CONFIG_DEFAULTS.externalDiscovery,
      ),
      agentPort: parsePortValue(agentPortField.raw, CONFIG_DEFAULTS.agentPort),
      webPort: parsePortValue(webPortField.raw, CONFIG_DEFAULTS.webPort),
    };

    const sources: ConfigSources = {
      apiKey: apiKeyField.source,
      baseUrl: parsedBaseUrl ? baseUrlField.source : "default",
      model: modelField.raw?.trim() ? modelField.source : "default",
      reasoningEffort: effortField.raw?.trim() ? effortField.source : "default",
      headless: headlessField.raw?.trim() ? headlessField.source : "default",
      browserChannel: channelField.raw?.trim() ? channelField.source : "default",
      externalDiscovery: discoveryField.raw?.trim()
        ? discoveryField.source
        : "default",
      agentPort: agentPortField.raw?.trim() ? agentPortField.source : "default",
      webPort: webPortField.raw?.trim() ? webPortField.source : "default",
    };

    if (listeningAgentPort === null) listeningAgentPort = runtime.agentPort;
    if (listeningWebPort === null) listeningWebPort = runtime.webPort;

    return { envExists, runtime, sources };
  }

  function toPublicConfig(runtime: RuntimeConfig): PublicConfig {
    return {
      apiKeyConfigured: runtime.apiKey.length > 0,
      apiKeyMasked: maskApiKey(runtime.apiKey),
      baseUrl: runtime.baseUrl,
      model: runtime.model,
      reasoningEffort: runtime.reasoningEffort,
      headless: runtime.headless,
      browserChannel: runtime.browserChannel,
      externalDiscovery: runtime.externalDiscovery,
      agentPort: runtime.agentPort,
      webPort: runtime.webPort,
    };
  }

  function getRuntimeConfig(): RuntimeConfig {
    return resolveAll().runtime;
  }

  function getPublicConfigSnapshot(): PublicConfigSnapshot {
    const { envExists, runtime, sources } = resolveAll();
    return {
      envPath: ".env",
      envExists,
      config: toPublicConfig(runtime),
      sources,
    };
  }

  function setActiveServerPorts(ports: {
    agentPort?: number;
    webPort?: number;
  }): void {
    if (typeof ports.agentPort === "number") {
      listeningAgentPort = ports.agentPort;
    }
    if (typeof ports.webPort === "number") {
      listeningWebPort = ports.webPort;
    }
  }

  function invalidateCache(): void {
    cachedStatKey = null;
  }

  function saveConfigPatch(rawPatch: unknown): Promise<SaveConfigResult> {
    const task = writeChain.then(() => saveConfigPatchUnsafe(rawPatch));
    writeChain = task.catch(() => {});
    return task;
  }

  async function saveConfigPatchUnsafe(
    rawPatch: unknown,
  ): Promise<SaveConfigResult> {
    if (!isPlainObject(rawPatch)) {
      throw new ConfigValidationError("请求体必须是 JSON 对象");
    }

    const patch = rawPatch as ConfigPatchInput;
    const current = resolveAll().runtime;
    const updates = new Map<AllowedEnvKey, string>();

    if (patch.clearApiKey === true) {
      updates.set("ANTHROPIC_API_KEY", "");
    } else if (patch.apiKey !== undefined) {
      const apiKey = validateApiKey(patch.apiKey);
      // 留空不覆盖已保存的 API Key
      if (apiKey !== "") {
        updates.set("ANTHROPIC_API_KEY", apiKey);
      }
    }

    if (patch.baseUrl !== undefined) {
      updates.set("ANTHROPIC_BASE_URL", validateBaseUrl(patch.baseUrl));
    }

    if (patch.model !== undefined) {
      updates.set("ANTHROPIC_MODEL", validateModel(patch.model));
    }

    if (patch.reasoningEffort !== undefined) {
      updates.set(
        "ANTHROPIC_REASONING_EFFORT",
        validateReasoningEffort(patch.reasoningEffort),
      );
    }

    if (patch.headless !== undefined) {
      updates.set(
        "XBS_AGENT_HEADLESS",
        String(validateBoolean(patch.headless, "Headless 模式")),
      );
    }

    if (patch.browserChannel !== undefined) {
      updates.set(
        "XBS_AGENT_BROWSER_CHANNEL",
        validateBrowserChannel(patch.browserChannel),
      );
    }

    if (patch.externalDiscovery !== undefined) {
      updates.set(
        "XBS_AGENT_EXTERNAL_DISCOVERY",
        String(validateBoolean(patch.externalDiscovery, "外部搜索发现")),
      );
    }

    let nextAgentPort = current.agentPort;
    let nextWebPort = current.webPort;

    if (patch.agentPort !== undefined) {
      nextAgentPort = validatePort(patch.agentPort, "Agent 服务端口");
      updates.set("AGENT_PORT", String(nextAgentPort));
    }

    if (patch.webPort !== undefined) {
      nextWebPort = validatePort(patch.webPort, "Web 开发端口");
      updates.set("WEB_PORT", String(nextWebPort));
    }

    if (nextAgentPort === nextWebPort) {
      throw new ConfigValidationError("Agent 服务端口与 Web 开发端口不能相同");
    }

    const existingRaw = existsSync(envFilePath)
      ? await readFile(envFilePath, "utf8")
      : "";
    const lineEnding = existingRaw.includes("\r\n") ? "\r\n" : "\n";
    const writtenKeys = new Set<AllowedEnvKey>();
    const outputLines: string[] = [];

    if (existingRaw.length > 0) {
      const rawLines = existingRaw.replace(/\r\n/g, "\n").split("\n");
      // 去掉末尾纯空行避免每次保存不断累加尾行
      if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
        rawLines.pop();
      }
      for (const line of rawLines) {
        const match = line.match(ENV_LINE_PATTERN);
        const key = match?.[1] as AllowedEnvKey | undefined;
        if (key && updates.has(key)) {
          if (!writtenKeys.has(key)) {
            outputLines.push(`${key}=${formatEnvValue(updates.get(key)!)}`);
            writtenKeys.add(key);
          }
          // 重复出现的同一个白名单键直接去重
          continue;
        }
        outputLines.push(line);
      }
    } else {
      outputLines.push("# shuyuan-lab local configuration");
    }

    for (const [key, value] of updates.entries()) {
      if (!writtenKeys.has(key)) {
        outputLines.push(`${key}=${formatEnvValue(value)}`);
        writtenKeys.add(key);
      }
    }

    const nextContent = `${outputLines.join(lineEnding)}${lineEnding}`;
    const envDir = path.dirname(envFilePath);
    await mkdir(envDir, { recursive: true });
    const tmpPath = path.join(envDir, `.env.tmp.${process.pid}`);

    try {
      await writeFile(tmpPath, nextContent, { encoding: "utf8", mode: 0o600 });
      await chmod(tmpPath, 0o600);
      await rename(tmpPath, envFilePath);
      await chmod(envFilePath, 0o600).catch(() => {});
    } catch (error) {
      await unlink(tmpPath).catch(() => {});
      throw error;
    }

    if (syncProcessEnv) {
      for (const [key, value] of updates.entries()) {
        if (value === "") {
          delete envSource[key];
        } else {
          envSource[key] = value;
        }
      }
    }

    invalidateCache();
    const after = resolveAll();
    const restartFields: string[] = [];
    if (
      listeningAgentPort !== null &&
      after.runtime.agentPort !== listeningAgentPort
    ) {
      restartFields.push("agentPort");
    }
    if (
      listeningWebPort !== null &&
      after.runtime.webPort !== listeningWebPort
    ) {
      restartFields.push("webPort");
    }

    return {
      ok: true,
      saved: true,
      restartRequired: restartFields.length > 0,
      restartFields,
      config: toPublicConfig(after.runtime),
      sources: after.sources,
    };
  }

  return {
    getRuntimeConfig,
    getPublicConfigSnapshot,
    saveConfigPatch,
    setActiveServerPorts,
    invalidateCache,
  };
}

const defaultStore = createConfigStore();

export const getRuntimeConfig = defaultStore.getRuntimeConfig;
export const getPublicConfigSnapshot = defaultStore.getPublicConfigSnapshot;
export const saveConfigPatch = defaultStore.saveConfigPatch;
export const setActiveServerPorts = defaultStore.setActiveServerPorts;
export const invalidateConfigCache = defaultStore.invalidateCache;
