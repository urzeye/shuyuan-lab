<template>
  <div class="settings-scroll">
    <div class="settings-container">
      <!-- Section 1: Local Agent & .env Config -->
      <section
        class="settings-card"
        aria-labelledby="sec-agent-heading"
      >
        <div class="card-head">
          <div class="card-head-main">
            <h2
              id="sec-agent-heading"
              class="card-title"
            >
              本地 Agent 与 .env 配置
            </h2>
            <p class="card-desc">
              直接管理项目根目录的 <code>{{ settings.envPath }}</code>，保存后除端口外立即热生效，无需重启服务。
            </p>
          </div>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            :disabled="settings.probing"
            @click="reprobe"
          >
            <Icon
              name="refresh-cw"
              :size="13"
              :class="{ 'icon-spin': settings.probing }"
            />
            {{ settings.probing ? "检测中…" : "重新检测服务" }}
          </button>
        </div>

        <!-- Runtime Status Banner -->
        <div
          class="status-banner"
          :class="`status-${settings.runtimeMode}`"
        >
          <span
            class="status-dot"
            :class="`dot-${settings.runtimeMode}`"
          />
          <div class="status-text">
            <strong>{{ runtimeStatusLabel }}</strong>
            <span class="status-sub">{{ runtimeStatusSub }}</span>
          </div>
          <span
            v-if="settings.isLocalMode"
            class="env-pill"
            :class="settings.envExists ? 'env-exists' : 'env-new'"
          >
            {{
              settings.envExists
                ? `${settings.envPath} 已创建`
                : `首次保存将创建 ${settings.envPath}`
            }}
          </span>
        </div>

        <!-- Local editable form -->
        <div
          v-if="settings.isLocalMode"
          class="card-body"
        >
          <!-- Provider quick presets -->
          <div class="preset-row">
            <span class="preset-label">接口预设</span>
            <div
              class="preset-pills"
              role="group"
              aria-label="供应商预设"
            >
              <button
                v-for="p in PROVIDER_PRESETS"
                :key="p.id"
                type="button"
                class="pill-btn"
                :class="{ active: activePresetId === p.id }"
                @click="applyPreset(p)"
              >
                {{ p.label }}
              </button>
            </div>
          </div>

          <div class="form-grid">
            <!-- Base URL -->
            <div class="field">
              <div class="field-top">
                <label
                  for="cfg-base-url"
                  class="field-label"
                >
                  API Base URL
                </label>
                <span class="source-tag">
                  {{ formatSourceTag(settings.configSources.baseUrl) }}
                </span>
              </div>
              <input
                id="cfg-base-url"
                v-model.trim="form.baseUrl"
                type="url"
                class="text-input mono"
                placeholder="https://api.anthropic.com"
                autocomplete="off"
              />
            </div>

            <!-- Model -->
            <div class="field">
              <div class="field-top">
                <label
                  for="cfg-model"
                  class="field-label"
                >
                  模型名称
                </label>
                <span class="source-tag">
                  {{ formatSourceTag(settings.configSources.model) }}
                </span>
              </div>
              <input
                id="cfg-model"
                v-model.trim="form.model"
                list="recommended-models"
                class="text-input mono"
                placeholder="claude-sonnet-4-6"
                autocomplete="off"
              />
              <datalist id="recommended-models">
                <option value="claude-sonnet-4-6" />
                <option value="claude-opus-4-6" />
                <option value="claude-haiku-4-5" />
                <option value="deepseek-chat" />
                <option value="deepseek-reasoner" />
              </datalist>
            </div>

            <!-- API Key (full width) -->
            <div class="field field-full">
              <div class="field-top">
                <label
                  for="cfg-api-key"
                  class="field-label"
                >
                  API Key
                  <span
                    v-if="pendingClearKey"
                    class="key-state key-clearing"
                  >
                    保存后将清空密钥
                  </span>
                  <span
                    v-else-if="settings.localConfig.apiKeyConfigured"
                    class="key-state key-set"
                  >
                    已配置：<code>{{ settings.localConfig.apiKeyMasked }}</code>
                  </span>
                  <span
                    v-else
                    class="key-state key-empty"
                  >
                    未配置
                  </span>
                </label>
                <span class="source-tag">
                  {{ formatSourceTag(settings.configSources.apiKey) }}
                </span>
              </div>
              <div class="key-input-row">
                <div class="password-wrap">
                  <input
                    id="cfg-api-key"
                    v-model="form.apiKey"
                    :type="showApiKey ? 'text' : 'password'"
                    class="text-input mono"
                    :placeholder="
                      settings.localConfig.apiKeyConfigured && !pendingClearKey
                        ? '留空保持当前密钥不变，输入新密钥将覆盖'
                        : '请输入 sk-ant-... 或兼容接口 API Key'
                    "
                    autocomplete="new-password"
                    spellcheck="false"
                    @input="onApiKeyInput"
                  />
                  <button
                    type="button"
                    class="eye-toggle"
                    :aria-label="showApiKey ? '隐藏 API Key' : '显示 API Key'"
                    :title="showApiKey ? '隐藏' : '显示'"
                    @click="showApiKey = !showApiKey"
                  >
                    <Icon
                      :name="showApiKey ? 'eye-off' : 'eye'"
                      :size="15"
                    />
                  </button>
                </div>
                <button
                  v-if="settings.localConfig.apiKeyConfigured && !pendingClearKey"
                  type="button"
                  class="btn btn-sm btn-muted clear-key-btn"
                  @click="confirmClearKeyOpen = true"
                >
                  清空密钥
                </button>
                <button
                  v-else-if="pendingClearKey"
                  type="button"
                  class="btn btn-sm btn-muted clear-key-btn"
                  @click="pendingClearKey = false"
                >
                  撤销清空
                </button>
              </div>
            </div>

            <!-- Reasoning Effort -->
            <div class="field field-full">
              <div class="field-top">
                <span class="field-label">推理强度</span>
                <span class="source-tag">
                  {{ formatSourceTag(settings.configSources.reasoningEffort) }}
                </span>
              </div>
              <div
                class="segmented"
                role="radiogroup"
                aria-label="推理强度"
              >
                <button
                  type="button"
                  role="radio"
                  :aria-checked="form.reasoningEffort === 'high'"
                  class="seg-btn"
                  :class="{ active: form.reasoningEffort === 'high' }"
                  @click="form.reasoningEffort = 'high'"
                >
                  <strong>high</strong>
                  <span>标准深度（推荐）</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  :aria-checked="form.reasoningEffort === 'max'"
                  class="seg-btn"
                  :class="{ active: form.reasoningEffort === 'max' }"
                  @click="form.reasoningEffort = 'max'"
                >
                  <strong>max</strong>
                  <span>最高深度（复杂反爬站）</span>
                </button>
              </div>
            </div>
          </div>

          <hr class="section-divider" />

          <!-- Browser collector sub-block -->
          <div class="sub-block">
            <h3 class="sub-title">浏览器采集参数</h3>

            <div class="toggle-row">
              <div class="toggle-info">
                <div class="toggle-label">
                  Headless 无头模式
                  <span class="source-tag">
                    {{ formatSourceTag(settings.configSources.headless) }}
                  </span>
                </div>
                <div class="toggle-hint">
                  关闭时将显示真实浏览器窗口，有助于提高 Cloudflare 过盾成功率。
                </div>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="form.headless"
                aria-label="Headless 无头模式"
                class="switch"
                :class="{ on: form.headless }"
                @click="form.headless = !form.headless"
              >
                <span class="switch-thumb" />
              </button>
            </div>

            <div class="select-row">
              <div class="toggle-info">
                <label
                  for="cfg-browser-channel"
                  class="toggle-label"
                >
                  浏览器通道
                  <span class="source-tag">
                    {{ formatSourceTag(settings.configSources.browserChannel) }}
                  </span>
                </label>
                <div class="toggle-hint">
                  默认自动选择已安装的 Chrome / Chromium；若需指定可在此锁定。
                </div>
              </div>
              <select
                id="cfg-browser-channel"
                v-model="form.browserChannel"
                class="select-input"
              >
                <option value="">自动检测</option>
                <option value="chrome">Google Chrome</option>
                <option value="chromium">Chromium</option>
              </select>
            </div>

            <div class="toggle-row">
              <div class="toggle-info">
                <div class="toggle-label">
                  外部发现兜底
                  <span class="source-tag">
                    {{ formatSourceTag(settings.configSources.externalDiscovery) }}
                  </span>
                </div>
                <div class="toggle-hint">
                  站内搜索不可用时，允许采集脚本通过外部索引兜底定位测试书页。
                </div>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="form.externalDiscovery"
                aria-label="外部发现兜底"
                class="switch"
                :class="{ on: form.externalDiscovery }"
                @click="form.externalDiscovery = !form.externalDiscovery"
              >
                <span class="switch-thumb" />
              </button>
            </div>
          </div>

          <hr class="section-divider" />

          <!-- Advanced Ports (collapsible) -->
          <div class="advanced-wrap">
            <button
              type="button"
              class="advanced-trigger"
              :aria-expanded="portsExpanded"
              @click="portsExpanded = !portsExpanded"
            >
              <Icon
                :name="portsExpanded ? 'chevron-down' : 'chevron-right'"
                :size="14"
              />
              <span>高级 / 服务端口设置</span>
              <span class="advanced-meta">
                Agent {{ form.agentPort }} · Web {{ form.webPort }}
              </span>
            </button>

            <div
              v-if="portsExpanded"
              class="advanced-body"
            >
              <p class="advanced-note">
                端口写入 <code>.env</code> 后需要重新执行 <code>pnpm dev</code> 才会生效，且两端口不能相同。
              </p>
              <div class="form-grid">
                <div class="field">
                  <div class="field-top">
                    <label
                      for="cfg-agent-port"
                      class="field-label"
                    >
                      Agent 后端端口（AGENT_PORT）
                    </label>
                    <span class="source-tag">
                      {{ formatSourceTag(settings.configSources.agentPort) }}
                    </span>
                  </div>
                  <input
                    id="cfg-agent-port"
                    v-model.number="form.agentPort"
                    type="number"
                    min="1024"
                    max="65535"
                    class="text-input mono num-input"
                  />
                </div>
                <div class="field">
                  <div class="field-top">
                    <label
                      for="cfg-web-port"
                      class="field-label"
                    >
                      前端开发端口（WEB_PORT）
                    </label>
                    <span class="source-tag">
                      {{ formatSourceTag(settings.configSources.webPort) }}
                    </span>
                  </div>
                  <input
                    id="cfg-web-port"
                    v-model.number="form.webPort"
                    type="number"
                    min="1024"
                    max="65535"
                    class="text-input mono num-input"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- Inline test / save feedback -->
          <div
            v-if="feedback"
            class="feedback-bar"
            :class="`fb-${feedback.kind}`"
            role="status"
          >
            <Icon
              :name="
                feedback.kind === 'ok'
                  ? 'check-circle'
                  : feedback.kind === 'warn'
                    ? 'alert-triangle'
                    : 'x-circle'
              "
              :size="15"
            />
            <span>{{ feedback.message }}</span>
          </div>

          <!-- Action footer -->
          <div class="card-foot">
            <div class="foot-left">
              <span
                v-if="isDirty"
                class="dirty-indicator"
              >
                <span class="dirty-dot" />
                有未保存的更改
              </span>
              <span
                v-else
                class="synced-indicator"
              >
                已与本地配置同步
              </span>
            </div>
            <div class="foot-actions">
              <button
                type="button"
                class="btn btn-sm btn-muted"
                :disabled="testing || settings.configSaving"
                @click="runTestConnection"
              >
                <Icon
                  name="zap"
                  :size="14"
                />
                {{ testing ? "测试连接中…" : "测试连接" }}
              </button>
              <button
                type="button"
                class="btn btn-sm btn-primary"
                :disabled="settings.configSaving || !isDirty"
                @click="saveConfig"
              >
                <Icon
                  name="check"
                  :size="14"
                />
                {{ settings.configSaving ? "保存中…" : "保存到 .env" }}
              </button>
            </div>
          </div>
        </div>

        <!-- Static mode readonly instructions -->
        <div
          v-else
          class="static-box"
        >
          <p class="static-lead">
            当前页面运行在纯静态托管环境，或本地 Agent 后端尚未启动。浏览器端无法直接读写本地 <code>.env</code> 文件；格式转换、书源编辑与浏览器直连测活仍可正常使用。
          </p>
          <div class="code-snippet">
            <div class="code-snippet-head">
              <span>本地启动与 .env 配置模板</span>
              <button
                type="button"
                class="terminal-copy-btn"
                :class="{ copied: templateCopied }"
                @click="copyLocalTemplate"
              >
                <Icon
                  :name="templateCopied ? 'check' : 'copy'"
                  :size="12"
                />
                {{ templateCopied ? "已复制" : "复制命令" }}
              </button>
            </div>
            <pre class="code-pre"><code>{{ LOCAL_SETUP_SNIPPET }}</code></pre>
          </div>
          <div class="static-links">
            <a
              class="btn btn-sm btn-primary"
              href="https://github.com/urzeye/shuyuan-lab?tab=readme-ov-file#%E6%9C%AC%E5%9C%B0%E8%BF%90%E8%A1%8C"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon
                name="external-link"
                :size="13"
              />
              查看本地运行指南
            </a>
            <button
              type="button"
              class="btn btn-sm btn-muted"
              :disabled="settings.probing"
              @click="reprobe"
            >
              <Icon
                name="refresh-cw"
                :size="13"
              />
              重新检测本地服务
            </button>
          </div>
        </div>
      </section>

      <!-- Section 2: Source Checker Preferences -->
      <section
        class="settings-card"
        aria-labelledby="sec-checker-heading"
      >
        <div class="card-head">
          <div class="card-head-main">
            <h2
              id="sec-checker-heading"
              class="card-title"
            >
              书源有效性检测偏好
            </h2>
            <p class="card-desc">
              保存在浏览器本地，批量测活与单条检测自动沿用以下默认参数。
            </p>
          </div>
        </div>

        <div class="card-body">
          <div class="form-grid form-grid-3">
            <div class="field">
              <label
                for="pref-keyword"
                class="field-label"
              >
                默认测试书名
              </label>
              <input
                id="pref-keyword"
                v-model="settings.checker.defaultKeyword"
                type="text"
                maxlength="60"
                class="text-input"
                placeholder="斗破苍穹"
              />
            </div>

            <div class="field">
              <label
                for="pref-concurrency"
                class="field-label"
              >
                默认并发数（1–15）
              </label>
              <input
                id="pref-concurrency"
                v-model.number="settings.checker.concurrency"
                type="number"
                min="1"
                max="15"
                class="text-input num-input"
              />
            </div>

            <div class="field">
              <label
                for="pref-timeout"
                class="field-label"
              >
                默认超时（3–30 秒）
              </label>
              <input
                id="pref-timeout"
                v-model.number="settings.checker.timeoutSec"
                type="number"
                min="3"
                max="30"
                class="text-input num-input"
              />
            </div>
          </div>

          <div class="field">
            <span class="field-label">测活通道策略</span>
            <div
              class="mode-grid"
              role="radiogroup"
              aria-label="测活通道策略"
            >
              <button
                v-for="opt in CHECKER_MODE_OPTIONS"
                :key="opt.value"
                type="button"
                role="radio"
                :aria-checked="settings.checker.mode === opt.value"
                class="mode-option"
                :class="{ active: settings.checker.mode === opt.value }"
                @click="settings.checker.mode = opt.value"
              >
                <div class="mode-opt-head">
                  <strong>{{ opt.label }}</strong>
                  <span
                    v-if="opt.badge"
                    class="mode-badge"
                  >
                    {{ opt.badge }}
                  </span>
                </div>
                <span class="mode-opt-desc">{{ opt.desc }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="settings.checker.mode === 'cf-worker'"
            class="field"
          >
            <label
              for="pref-cf-url"
              class="field-label"
            >
              自定义 Cloudflare Worker URL
            </label>
            <input
              id="pref-cf-url"
              v-model.trim="settings.checker.cfWorkerUrl"
              type="url"
              class="text-input mono"
              placeholder="https://your-proxy.workers.dev"
            />
            <span
              v-if="
                settings.checker.cfWorkerUrl &&
                !isValidHttpUrl(settings.checker.cfWorkerUrl)
              "
              class="field-error"
            >
              请输入以 http:// 或 https:// 开头的有效地址
            </span>
          </div>
        </div>
      </section>

      <!-- Section 3: UI & Editor Preferences -->
      <section
        class="settings-card"
        aria-labelledby="sec-ui-heading"
      >
        <div class="card-head">
          <div class="card-head-main">
            <h2
              id="sec-ui-heading"
              class="card-title"
            >
              界面与编辑器偏好
            </h2>
            <p class="card-desc">
              实时同步至全站配色、CodeMirror 代码编辑器与书源列表。
            </p>
          </div>
        </div>

        <div class="card-body">
          <!-- Theme -->
          <div class="pref-row">
            <div class="toggle-info">
              <div class="toggle-label">外观主题</div>
              <div class="toggle-hint">
                切换浅色、深色或跟随操作系统外观，JSON 编辑器同步切换配色。
              </div>
            </div>
            <div
              class="segmented-compact"
              role="radiogroup"
              aria-label="外观主题"
            >
              <button
                v-for="t in THEME_OPTIONS"
                :key="t.value"
                type="button"
                role="radio"
                :aria-checked="settings.theme === t.value"
                class="seg-compact-btn"
                :class="{ active: settings.theme === t.value }"
                @click="settings.theme = t.value"
              >
                <Icon
                  :name="t.icon"
                  :size="13"
                />
                {{ t.label }}
              </button>
            </div>
          </div>

          <!-- Editor font size -->
          <div class="pref-row">
            <div class="toggle-info">
              <div class="toggle-label">JSON 编辑器字号</div>
              <div class="toggle-hint">
                同时应用于「格式转换」与书源编辑抽屉中的代码编辑器。
              </div>
            </div>
            <div
              class="segmented-compact"
              role="radiogroup"
              aria-label="JSON 编辑器字号"
            >
              <button
                v-for="size in FONT_SIZES"
                :key="size"
                type="button"
                role="radio"
                :aria-checked="settings.editor.fontSize === size"
                class="seg-compact-btn num-tab"
                :class="{ active: settings.editor.fontSize === size }"
                @click="settings.editor.fontSize = size"
              >
                {{ size }}px
              </button>
            </div>
          </div>

          <!-- Word wrap -->
          <div class="pref-row">
            <div class="toggle-info">
              <div class="toggle-label">编辑器自动换行</div>
              <div class="toggle-hint">
                开启后长 XPath 与 @js 规则自动折行展示，无需横向滚动。
              </div>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="settings.editor.wordWrap"
              aria-label="编辑器自动换行"
              class="switch"
              :class="{ on: settings.editor.wordWrap }"
              @click="settings.editor.wordWrap = !settings.editor.wordWrap"
            >
              <span class="switch-thumb" />
            </button>
          </div>

          <!-- Page size -->
          <div class="pref-row">
            <div class="toggle-info">
              <div class="toggle-label">书源表格默认每页条数</div>
              <div class="toggle-hint">
                控制「书源管理」每页默认展示的书源行数。
              </div>
            </div>
            <div
              class="segmented-compact"
              role="radiogroup"
              aria-label="默认每页条数"
            >
              <button
                v-for="ps in PAGE_SIZES"
                :key="ps"
                type="button"
                role="radio"
                :aria-checked="settings.editor.pageSize === ps"
                class="seg-compact-btn num-tab"
                :class="{ active: settings.editor.pageSize === ps }"
                @click="settings.editor.pageSize = ps"
              >
                {{ ps }} 条
              </button>
            </div>
          </div>

          <div class="card-foot">
            <span class="synced-indicator">
              仅重置浏览器本地偏好，不影响 <code>.env</code> 文件。
            </span>
            <button
              type="button"
              class="btn btn-sm btn-muted"
              @click="onResetPrefs"
            >
              <Icon
                name="rotate-ccw"
                :size="13"
              />
              恢复默认偏好
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>

  <!-- Confirm clear API key -->
  <ConfirmDialog
    :open="confirmClearKeyOpen"
    title="清空已保存的 API Key"
    message="确认标记清空本地 .env 中的 ANTHROPIC_API_KEY 吗？点击「保存到 .env」后立即生效，AI 书源生成将暂不可用直到重新填写。"
    confirm-text="标记清空"
    :danger="true"
    @confirm="markClearKey"
    @cancel="confirmClearKeyOpen = false"
  />
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from "vue";
import { useSettingsStore } from "@/stores/settings";
import { useEditorStore } from "@/stores/editor";
import { copyText, isValidHttpUrl } from "@/lib/utils";
import Icon from "@/components/Icon.vue";
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import type {
  BrowserChannel,
  CheckerMode,
  ConfigSavePatch,
  ConfigValueSource,
  EditorFontSize,
  ReasoningEffort,
  TablePageSize,
  ThemeMode,
} from "@/lib/types";

const settings = useSettingsStore();
const editorStore = useEditorStore();

interface ProviderPreset {
  id: string;
  label: string;
  baseUrl?: string;
  model?: string;
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "anthropic",
    label: "Anthropic 官方",
    baseUrl: "https://api.anthropic.com",
    model: "claude-sonnet-4-6",
  },
  {
    id: "deepseek",
    label: "DeepSeek 兼容",
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
  },
  {
    id: "custom",
    label: "自定义",
  },
];

const CHECKER_MODE_OPTIONS: Array<{
  value: CheckerMode;
  label: string;
  badge?: string;
  desc: string;
}> = [
  {
    value: "auto",
    label: "自动选择",
    badge: "推荐",
    desc: "本地服务在线走后端真实探测，静态环境自动降级浏览器直连。",
  },
  {
    value: "local-proxy",
    label: "本地后端代理",
    desc: "经本地 /api/sources/check 获取真实 HTTP 状态码，无跨域盲区。",
  },
  {
    value: "browser",
    label: "浏览器直连",
    desc: "纯前端 no-cors 探测连通性，无法区分 403/404 与 200。",
  },
  {
    value: "cf-worker",
    label: "自定义 CF Worker",
    desc: "使用自建 Cloudflare Worker 转发探测请求。",
  },
];

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: string }> =
  [
    { value: "system", label: "跟随系统", icon: "monitor" },
    { value: "light", label: "浅色", icon: "sun" },
    { value: "dark", label: "深色", icon: "moon" },
  ];

const FONT_SIZES: EditorFontSize[] = [12, 13, 14, 15];
const PAGE_SIZES: TablePageSize[] = [20, 50, 100];

const LOCAL_SETUP_SNIPPET = `git clone https://github.com/urzeye/shuyuan-lab.git
cd shuyuan-lab
pnpm install
cp .env.example .env
# 在 .env 中填入 ANTHROPIC_API_KEY，或启动后直接在本页图形化填写
pnpm dev`;

const form = reactive({
  apiKey: "",
  baseUrl: settings.localConfig.baseUrl,
  model: settings.localConfig.model,
  reasoningEffort: settings.localConfig.reasoningEffort as ReasoningEffort,
  headless: settings.localConfig.headless,
  browserChannel: settings.localConfig.browserChannel as BrowserChannel,
  externalDiscovery: settings.localConfig.externalDiscovery,
  agentPort: settings.localConfig.agentPort,
  webPort: settings.localConfig.webPort,
});

const showApiKey = ref(false);
const pendingClearKey = ref(false);
const confirmClearKeyOpen = ref(false);
const portsExpanded = ref(false);
const testing = ref(false);
const templateCopied = ref(false);
const feedback = ref<{ kind: "ok" | "warn" | "err"; message: string } | null>(
  null,
);

function syncFormFromStore() {
  const cfg = settings.localConfig;
  form.apiKey = "";
  form.baseUrl = cfg.baseUrl;
  form.model = cfg.model;
  form.reasoningEffort = cfg.reasoningEffort;
  form.headless = cfg.headless;
  form.browserChannel = cfg.browserChannel;
  form.externalDiscovery = cfg.externalDiscovery;
  form.agentPort = cfg.agentPort;
  form.webPort = cfg.webPort;
  pendingClearKey.value = false;
}

watch(
  () => settings.localConfig,
  () => {
    syncFormFromStore();
  },
  { deep: true },
);

const isDirty = computed(() => {
  const cfg = settings.localConfig;
  if (form.apiKey.trim().length > 0) return true;
  if (pendingClearKey.value) return true;
  return (
    form.baseUrl.trim() !== cfg.baseUrl ||
    form.model.trim() !== cfg.model ||
    form.reasoningEffort !== cfg.reasoningEffort ||
    form.headless !== cfg.headless ||
    form.browserChannel !== cfg.browserChannel ||
    form.externalDiscovery !== cfg.externalDiscovery ||
    Number(form.agentPort) !== cfg.agentPort ||
    Number(form.webPort) !== cfg.webPort
  );
});

const activePresetId = computed(() => {
  const normalizedUrl = form.baseUrl.trim().replace(/\/+$/, "");
  if (normalizedUrl === "https://api.anthropic.com") return "anthropic";
  if (normalizedUrl === "https://api.deepseek.com/anthropic") return "deepseek";
  return "custom";
});

const runtimeStatusLabel = computed(() => {
  switch (settings.runtimeMode) {
    case "checking":
      return "正在检测本地服务…";
    case "local-ready":
      return "本地服务在线 · 已就绪";
    case "local-unconfigured":
      return "本地服务在线 · 尚未配置 API Key";
    case "static":
      return "静态模式或本地后端未启动";
  }
});

const runtimeStatusSub = computed(() => {
  switch (settings.runtimeMode) {
    case "checking":
      return "正在探测 /api/agent/health";
    case "local-ready":
      return `模型 ${settings.localConfig.model} · 支持 AI 书源生成与本地真实测活`;
    case "local-unconfigured":
      return "请在下方填写 API Key 并保存，即可免重启启用 AI 书源生成";
    case "static":
      return "纯浏览器离线工作模式，无法在线读写本地 .env";
  }
});

function formatSourceTag(src?: ConfigValueSource): string {
  if (src === "dotenv") return "来自 .env";
  if (src === "env") return "来自环境变量";
  return "默认值";
}

function applyPreset(p: ProviderPreset) {
  if (p.baseUrl) form.baseUrl = p.baseUrl;
  if (p.model) form.model = p.model;
  feedback.value = null;
}

function onApiKeyInput() {
  if (form.apiKey.trim().length > 0 && pendingClearKey.value) {
    pendingClearKey.value = false;
  }
}

function markClearKey() {
  form.apiKey = "";
  pendingClearKey.value = true;
  confirmClearKeyOpen.value = false;
  feedback.value = {
    kind: "warn",
    message: "已标记清空 API Key，点击「保存到 .env」后生效。",
  };
}

async function reprobe() {
  feedback.value = null;
  const mode = await settings.probeRuntime();
  syncFormFromStore();
  if (mode === "local-ready") {
    editorStore.toast("本地服务在线，配置已同步", "ok");
  } else if (mode === "local-unconfigured") {
    editorStore.toast("本地服务在线，尚未配置 API Key", "warn");
  } else {
    editorStore.toast("未检测到本地 Agent 服务（当前为静态模式）", "info");
  }
}

function validateForm(): string | null {
  if (!isValidHttpUrl(form.baseUrl)) {
    return "API Base URL 必须为合法的 http:// 或 https:// 地址";
  }
  if (!form.model.trim()) {
    return "模型名称不能为空";
  }
  const ap = Number(form.agentPort);
  const wp = Number(form.webPort);
  if (!Number.isInteger(ap) || ap < 1024 || ap > 65535) {
    return "AGENT_PORT 需为 1024–65535 之间的整数";
  }
  if (!Number.isInteger(wp) || wp < 1024 || wp > 65535) {
    return "WEB_PORT 需为 1024–65535 之间的整数";
  }
  if (ap === wp) {
    return "AGENT_PORT 与 WEB_PORT 不能相同";
  }
  return null;
}

async function runTestConnection() {
  feedback.value = null;
  if (!isValidHttpUrl(form.baseUrl)) {
    feedback.value = {
      kind: "err",
      message: "请先输入合法的 API Base URL",
    };
    return;
  }
  if (!form.model.trim()) {
    feedback.value = {
      kind: "err",
      message: "请先填写模型名称",
    };
    return;
  }
  if (
    !form.apiKey.trim() &&
    (!settings.localConfig.apiKeyConfigured || pendingClearKey.value)
  ) {
    feedback.value = {
      kind: "err",
      message: "请先输入或保存 API Key 后再测试连接",
    };
    return;
  }

  testing.value = true;
  try {
    const res = await settings.testConnection({
      apiKey: form.apiKey.trim() || undefined,
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
    });
    if (res.ok) {
      const msg =
        res.message ||
        (typeof res.latencyMs === "number"
          ? `连接成功（${res.latencyMs}ms）`
          : "连接成功");
      feedback.value = { kind: "ok", message: msg };
      editorStore.toast(msg, "ok");
    } else {
      const errMsg = res.error || "连接测试失败，请检查接口地址、模型名与密钥";
      feedback.value = { kind: "err", message: errMsg };
      editorStore.toast(errMsg, "err");
    }
  } finally {
    testing.value = false;
  }
}

async function saveConfig() {
  feedback.value = null;
  const err = validateForm();
  if (err) {
    feedback.value = { kind: "err", message: err };
    return;
  }

  const patch: ConfigSavePatch = {
    baseUrl: form.baseUrl.trim(),
    model: form.model.trim(),
    reasoningEffort: form.reasoningEffort,
    headless: form.headless,
    browserChannel: form.browserChannel,
    externalDiscovery: form.externalDiscovery,
    agentPort: Number(form.agentPort),
    webPort: Number(form.webPort),
  };

  if (pendingClearKey.value) {
    patch.clearApiKey = true;
  } else if (form.apiKey.trim()) {
    patch.apiKey = form.apiKey.trim();
  }

  const res = await settings.saveLocalConfig(patch);
  if (!res.ok) {
    const msg = res.error || "保存失败";
    feedback.value = { kind: "err", message: msg };
    editorStore.toast(msg, "err");
    return;
  }

  syncFormFromStore();
  if (res.restartRequired) {
    const fields = (res.restartFields || []).join("、") || "服务端口";
    const msg = `已保存到 .env（${fields} 已变更，请重启 pnpm dev 使新端口生效）`;
    feedback.value = { kind: "warn", message: msg };
    editorStore.toast(msg, "warn", 5000);
  } else {
    const msg = "已保存到 .env，配置已免重启立即生效";
    feedback.value = { kind: "ok", message: msg };
    editorStore.toast(msg, "ok");
  }
}

async function copyLocalTemplate() {
  const ok = await copyText(LOCAL_SETUP_SNIPPET);
  if (ok) {
    templateCopied.value = true;
    editorStore.toast("已复制本地启动命令", "ok");
    setTimeout(() => {
      templateCopied.value = false;
    }, 1800);
  } else {
    editorStore.toast("复制失败，请手动选中复制", "err");
  }
}

function onResetPrefs() {
  settings.resetClientPrefs();
  editorStore.toast("已恢复默认界面与检测偏好", "info");
}

onMounted(() => {
  settings.probeRuntime().then(() => {
    syncFormFromStore();
  });
});
</script>

<style scoped>
.settings-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 0 32px;
}
.settings-container {
  max-width: 820px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.settings-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}
.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}
.card-head-main {
  min-width: 0;
  flex: 1;
}
.card-title {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--text);
  letter-spacing: -0.01em;
}
.card-desc {
  font-size: 12.5px;
  color: var(--text3);
  margin-top: 4px;
  line-height: 1.55;
}
.card-desc code,
.advanced-note code,
.static-lead code,
.synced-indicator code,
.key-state code {
  font-family: "JetBrains Mono", "Fira Code", ui-monospace, monospace;
  font-size: max(11px, 0.92em);
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 0 5px;
  color: var(--text);
}

/* Status Banner */
.status-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 22px;
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  flex-wrap: wrap;
}
.status-banner.status-local-ready {
  background: var(--green-soft);
  border-bottom-color: var(--green-border);
}
.status-banner.status-local-unconfigured {
  background: var(--amber-soft);
  border-bottom-color: var(--amber-border);
}
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--text3);
}
.dot-local-ready {
  background: var(--green);
}
.dot-local-unconfigured {
  background: var(--amber);
}
.dot-checking {
  background: var(--blue);
}
.status-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 180px;
}
.status-text strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.status-sub {
  font-size: 12px;
  color: var(--text2);
}
.env-pill {
  font-size: 11.5px;
  font-weight: 500;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text2);
  white-space: nowrap;
}
.env-pill.env-exists {
  color: var(--green);
  border-color: var(--green-border);
}
.env-pill.env-new {
  color: var(--amber-text);
  border-color: var(--amber-border);
}

.card-body {
  padding: 18px 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* Presets */
.preset-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.preset-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text2);
}
.preset-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.pill-btn {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface2);
  color: var(--text2);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background 0.14s,
    border-color 0.14s,
    color 0.14s;
}
.pill-btn:hover {
  color: var(--text);
  border-color: var(--border-strong);
}
.pill-btn.active {
  background: var(--accent);
  color: var(--accent-fg);
  border-color: var(--accent);
}

/* Form grid */
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
}
.form-grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.field-full {
  grid-column: 1 / -1;
}
.field-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.source-tag {
  font-size: 11px;
  font-weight: 500;
  color: var(--text3);
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 1px 6px;
}
.key-state {
  font-size: 11.5px;
  font-weight: 500;
}
.key-set {
  color: var(--green);
}
.key-empty {
  color: var(--amber-text);
}
.key-clearing {
  color: var(--red);
}

.text-input,
.select-input {
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--bg);
  color: var(--text);
  font-size: 13px;
  font-family: inherit;
  transition:
    border-color 0.14s,
    background 0.14s;
}
.text-input:focus,
.select-input:focus {
  outline: none;
  border-color: var(--border-focus);
  background: var(--surface);
}
.text-input.mono {
  font-family: "JetBrains Mono", "Fira Code", ui-monospace, monospace;
  font-size: 12.5px;
}
.num-input {
  font-variant-numeric: tabular-nums;
}
.select-input {
  width: auto;
  min-width: 152px;
  cursor: pointer;
}
.field-error {
  font-size: 12px;
  color: var(--red);
}

/* API Key input row */
.key-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.password-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
}
.password-wrap .text-input {
  padding-right: 38px;
}
.eye-toggle {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color 0.14s, background 0.14s;
}
.eye-toggle:hover {
  color: var(--text);
  background: var(--surface2);
}
.clear-key-btn {
  flex-shrink: 0;
  height: 36px;
}

/* Segmented controls */
.segmented {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.seg-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text2);
  cursor: pointer;
  text-align: left;
  transition:
    border-color 0.14s,
    background 0.14s,
    color 0.14s;
}
.seg-btn strong {
  font-size: 13px;
  font-family: "JetBrains Mono", ui-monospace, monospace;
  color: var(--text);
}
.seg-btn span {
  font-size: 12px;
  color: var(--text3);
}
.seg-btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-hover);
}
.seg-btn.active {
  border-color: var(--accent);
  background: var(--accent-light);
}

.segmented-compact {
  display: inline-flex;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 3px;
  gap: 2px;
  flex-shrink: 0;
}
.seg-compact-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text2);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background 0.14s,
    color 0.14s;
}
.seg-compact-btn:hover {
  color: var(--text);
}
.seg-compact-btn.active {
  background: var(--surface);
  color: var(--text);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}
.num-tab {
  font-variant-numeric: tabular-nums;
}

.section-divider {
  border: none;
  border-top: 1px solid var(--border);
  margin: 2px 0;
}

/* Sub-block & toggle rows */
.sub-block {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.sub-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text2);
}
.toggle-row,
.select-row,
.pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.pref-row {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.pref-row:last-of-type {
  padding-bottom: 0;
  border-bottom: none;
}
.toggle-info {
  min-width: 0;
  flex: 1;
}
.toggle-label {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toggle-hint {
  font-size: 12px;
  color: var(--text3);
  margin-top: 3px;
  line-height: 1.5;
}

/* Switch */
.switch {
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background: var(--surface2);
  cursor: pointer;
  padding: 0;
  transition:
    background 0.16s,
    border-color 0.16s;
  flex-shrink: 0;
}
.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
  transition: transform 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}
.switch.on {
  background: var(--green);
  border-color: var(--green);
}
.switch.on .switch-thumb {
  transform: translateX(16px);
}

/* Advanced ports */
.advanced-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.advanced-trigger {
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  padding: 4px 0;
  color: var(--text2);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  width: 100%;
}
.advanced-trigger:hover {
  color: var(--text);
}
.advanced-meta {
  margin-left: auto;
  font-size: 12px;
  color: var(--text3);
  font-family: "JetBrains Mono", ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}
.advanced-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--surface2);
  border: 1px solid var(--border);
}
.advanced-note {
  font-size: 12px;
  color: var(--text2);
  line-height: 1.5;
}

/* Mode grid */
.mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.mode-option {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 13px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.14s,
    background 0.14s;
}
.mode-option:hover {
  border-color: var(--border-strong);
  background: var(--surface-hover);
}
.mode-option.active {
  border-color: var(--accent);
  background: var(--accent-light);
}
.mode-opt-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mode-opt-head strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.mode-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--green-soft);
  color: var(--green);
  border: 1px solid var(--green-border);
}
.mode-opt-desc {
  font-size: 12px;
  color: var(--text3);
  line-height: 1.45;
}

/* Feedback bar */
.feedback-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.5;
  border: 1px solid var(--border);
}
.fb-ok {
  background: var(--green-soft);
  border-color: var(--green-border);
  color: var(--green);
}
.fb-warn {
  background: var(--amber-soft);
  border-color: var(--amber-border);
  color: var(--amber-text);
}
.fb-err {
  background: var(--red-soft);
  border-color: var(--red-border);
  color: var(--red);
}

/* Footer */
.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  flex-wrap: wrap;
}
.foot-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dirty-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--amber-text);
}
.dirty-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--amber);
}
.synced-indicator {
  font-size: 12px;
  color: var(--text3);
}
.foot-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Static mode card body */
.static-box {
  padding: 18px 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.static-lead {
  font-size: 13px;
  color: var(--text2);
  line-height: 1.65;
}
.code-snippet {
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--terminal-bg);
}
.code-snippet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--terminal-border);
  font-size: 12px;
  color: var(--terminal-muted);
}
.terminal-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: var(--terminal-text);
  font-size: 11.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s, color 0.14s;
}
.terminal-copy-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  border-color: rgba(255, 255, 255, 0.25);
}
.terminal-copy-btn.copied {
  color: #4ade80;
  border-color: rgba(74, 222, 128, 0.45);
}
.code-pre {
  margin: 0;
  padding: 12px 14px;
  overflow-x: auto;
  font-family: "JetBrains Mono", "Fira Code", ui-monospace, monospace;
  font-size: 12px;
  line-height: 1.7;
  color: var(--terminal-text);
}
.static-links {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.static-links a {
  text-decoration: none;
}

.icon-spin {
  animation: settings-spin 0.8s linear infinite;
}
@keyframes settings-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 720px) {
  .card-head,
  .card-body,
  .static-box {
    padding-left: 16px;
    padding-right: 16px;
  }
  .status-banner {
    padding-left: 16px;
    padding-right: 16px;
  }
  .form-grid,
  .form-grid-3,
  .mode-grid,
  .segmented {
    grid-template-columns: 1fr;
  }
  .pref-row,
  .select-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .select-input {
    width: 100%;
  }
  .key-input-row {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
