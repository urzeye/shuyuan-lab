export interface BookSource {
  _key: string;
  sourceName: string;
  sourceUrl: string;
  enable: boolean;
  weight: number;
  lastModifyTime: string | number;
  _raw: Record<string, unknown>;
}

export type ToastType = "ok" | "err" | "info" | "warn";

export interface ToastItem {
  id: number;
  msg: string;
  type: ToastType;
  duration?: number;
}

export type EditorTab = "editor" | "sources" | "ai" | "docs" | "settings";

export type SyncState = "empty" | "synced" | "invalid";

export type ThemeMode = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export type EditorFontSize = 12 | 13 | 14 | 15;
export type TablePageSize = 20 | 50 | 100;

export type CheckerMode = "auto" | "local-proxy" | "browser" | "cf-worker";
export type EffectiveCheckerMode = "local-proxy" | "browser" | "cf-worker";

export type ReasoningEffort = "high" | "max";
export type BrowserChannel = "" | "chrome" | "chromium";

export type ConfigValueSource = "dotenv" | "env" | "default";

export type ConfigSourceKey =
  | "apiKey"
  | "baseUrl"
  | "model"
  | "reasoningEffort"
  | "headless"
  | "browserChannel"
  | "externalDiscovery"
  | "agentPort"
  | "webPort";

export interface LocalConfig {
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

export type ConfigSources = Record<ConfigSourceKey, ConfigValueSource>;

export type RuntimeMode =
  | "checking"
  | "local-ready"
  | "local-unconfigured"
  | "static";

export interface HealthResponse {
  ok: boolean;
  version?: string;
  mode?: "local" | string;
  credentials?: string;
  hasApiKey?: boolean;
  apiKeyMasked?: string;
  configWritable?: boolean;
  sourceCheckProxy?: boolean;
  model?: string;
  baseUrl?: string;
  reasoningEffort?: ReasoningEffort;
  headless?: boolean;
  browserChannel?: BrowserChannel;
  externalDiscovery?: boolean;
  agentPort?: number;
  webPort?: number;
}

export interface ConfigSnapshotResponse {
  envPath: string;
  envExists: boolean;
  config: LocalConfig;
  sources: ConfigSources;
}

export interface ConfigSavePatch {
  apiKey?: string;
  clearApiKey?: boolean;
  baseUrl?: string;
  model?: string;
  reasoningEffort?: ReasoningEffort;
  headless?: boolean;
  browserChannel?: BrowserChannel;
  externalDiscovery?: boolean;
  agentPort?: number;
  webPort?: number;
}

export interface ConfigSaveResponse {
  ok: boolean;
  saved?: boolean;
  restartRequired?: boolean;
  restartFields?: string[];
  config?: LocalConfig;
  sources?: ConfigSources;
  error?: string;
}

export interface ConfigTestRequest {
  apiKey?: string;
  baseUrl: string;
  model: string;
}

export interface ConfigTestResponse {
  ok: boolean;
  latencyMs?: number;
  status?: number;
  model?: string;
  message?: string;
  error?: string;
}

export interface SourceCheckProxyRequest {
  url: string;
  method?: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface SourceCheckProxyResponse {
  ok: boolean;
  reachable: boolean;
  status: number | null;
  finalUrl: string;
  latencyMs: number;
  contentLength: number;
  contentType: string;
  errKind: null | "http" | "timeout" | "network" | "blocked";
  error: string | null;
}
