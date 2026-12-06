<template>
  <div id="app-shell">
    <!-- Desktop / Tablet Sidebar -->
    <aside
      class="sidebar"
      aria-label="主导航"
    >
      <div class="logo">
        <span
          class="logo-mark"
          aria-hidden="true"
        >
          <Icon
            name="book-open"
            :size="15"
          />
        </span>
        <div class="logo-text">
          <div class="logo-main">书源工坊</div>
          <div class="logo-sub">XBS 书源编辑器</div>
        </div>
      </div>

      <nav class="nav">
        <button
          v-for="item in navItems"
          :key="item.key"
          type="button"
          class="nav-item"
          :class="{ active: store.activeTab === item.key }"
          :aria-current="store.activeTab === item.key ? 'page' : undefined"
          :title="item.label"
          @click="switchTab(item.key)"
        >
          <Icon
            :name="item.icon"
            :size="16"
            class="nav-icon"
          />
          <span class="nav-label">{{ item.label }}</span>
          <span
            v-if="item.key === 'sources' && store.sourceCount > 0"
            class="nav-badge"
          >
            {{ store.sourceCount }}
          </span>
          <span
            v-else-if="item.key === 'settings' && settings.needsApiKey"
            class="nav-dot-warn"
            title="本地服务尚未配置 API Key"
            aria-label="尚未配置 API Key"
          />
        </button>
      </nav>

      <div class="sidebar-footer">
        <div class="footer-row">
          <a
            href="https://github.com/urzeye/shuyuan-lab"
            target="_blank"
            rel="noopener noreferrer"
            class="footer-link"
          >
            <svg
              class="gh-icon"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
              />
            </svg>
            <span>GitHub</span>
          </a>
          <a
            href="https://github.com/urzeye/shuyuan-lab"
            target="_blank"
            rel="noopener noreferrer"
            class="star-btn"
            title="在 GitHub 上 Star 这个项目"
          >
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="currentColor"
              aria-hidden="true"
            >
              <polygon
                points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
              />
            </svg>
            Star
            <span
              v-if="starCount !== null"
              class="star-count"
            >
              {{ starCount.toLocaleString() }}
            </span>
          </a>
        </div>
        <button
          type="button"
          class="footer-status"
          :title="runtimeStatusTooltip"
          @click="switchTab('settings')"
        >
          <span
            class="status-led"
            :class="`led-${settings.runtimeMode}`"
          />
          <span class="footer-status-label">{{ footerStatusLabel }}</span>
        </button>
      </div>
    </aside>

    <!-- Main content -->
    <div class="main-area">
      <!-- Top bar -->
      <header class="topbar">
        <div class="topbar-title">
          <Icon
            v-if="currentNavItem"
            :name="currentNavItem.icon"
            :size="16"
          />
          <h1>{{ currentNavItem?.label }}</h1>
        </div>
        <div class="topbar-actions">
          <template v-if="store.activeTab === 'editor'">
            <label
              class="btn btn-sm btn-muted file-btn"
              tabindex="0"
              role="button"
              aria-label="导入 XBS 文件"
              @keydown.enter.prevent="triggerFileLabel"
              @keydown.space.prevent="triggerFileLabel"
            >
              <Icon
                name="file-lock"
                :size="14"
              />
              <span class="btn-label-full">导入 XBS</span>
              <span class="btn-label-short">XBS</span>
              <input
                type="file"
                accept=".xbs"
                tabindex="-1"
                @change="onXbsFile"
              />
            </label>
            <label
              class="btn btn-sm btn-muted file-btn"
              tabindex="0"
              role="button"
              aria-label="导入 JSON 文件"
              @keydown.enter.prevent="triggerFileLabel"
              @keydown.space.prevent="triggerFileLabel"
            >
              <Icon
                name="file-json"
                :size="14"
              />
              <span class="btn-label-full">导入 JSON</span>
              <span class="btn-label-short">JSON</span>
              <input
                type="file"
                accept=".json"
                tabindex="-1"
                @change="onJsonFile"
              />
            </label>
            <button
              type="button"
              class="btn btn-sm btn-muted"
              :disabled="!store.jsonText"
              @click="store.downloadJson()"
            >
              <Icon
                name="download"
                :size="14"
              />
              <span class="btn-label-full">导出 JSON</span>
              <span class="btn-label-short">JSON</span>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              :disabled="!store.jsonText"
              @click="store.downloadXbs()"
            >
              <Icon
                name="download"
                :size="14"
              />
              <span class="btn-label-full">导出 XBS</span>
              <span class="btn-label-short">XBS</span>
            </button>
          </template>

          <template
            v-if="store.activeTab === 'sources' && store.sourceCount > 0"
          >
            <!-- JSON Split Button (Secondary) -->
            <div
              ref="jsonRef"
              class="split-btn"
            >
              <button
                type="button"
                class="btn btn-sm btn-muted split-main"
                @click="store.downloadJson()"
              >
                <Icon
                  name="download"
                  :size="13"
                />
                JSON
              </button>
              <button
                type="button"
                class="btn btn-sm btn-muted split-arrow"
                aria-label="更多 JSON 导出选项"
                aria-haspopup="menu"
                :aria-expanded="jsonOpen"
                @click.stop="toggleJsonMenu"
              >
                <Icon
                  name="chevron-down"
                  :size="12"
                />
              </button>
              <div
                v-if="jsonOpen"
                class="split-menu"
                role="menu"
              >
                <button
                  type="button"
                  role="menuitem"
                  class="split-item"
                  @click="runJsonExportAll"
                >
                  全部导出（{{ store.sourceCount }} 条）
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="split-item"
                  :disabled="store.enabledCount === 0"
                  @click="runJsonExportEnabled"
                >
                  仅导出启用（{{ store.enabledCount }} 条）
                </button>
              </div>
            </div>

            <!-- XBS Split Button (Primary) -->
            <div
              ref="xbsRef"
              class="split-btn"
            >
              <button
                type="button"
                class="btn btn-sm btn-primary split-main"
                @click="store.downloadXbs()"
              >
                <Icon
                  name="download"
                  :size="13"
                />
                XBS
              </button>
              <button
                type="button"
                class="btn btn-sm btn-primary split-arrow"
                aria-label="更多 XBS 导出选项"
                aria-haspopup="menu"
                :aria-expanded="xbsOpen"
                @click.stop="toggleXbsMenu"
              >
                <Icon
                  name="chevron-down"
                  :size="12"
                />
              </button>
              <div
                v-if="xbsOpen"
                class="split-menu"
                role="menu"
              >
                <button
                  type="button"
                  role="menuitem"
                  class="split-item"
                  @click="runXbsExportAll"
                >
                  全部导出（{{ store.sourceCount }} 条）
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="split-item"
                  :disabled="store.enabledCount === 0"
                  @click="runXbsExportEnabled"
                >
                  仅导出启用（{{ store.enabledCount }} 条）
                </button>
              </div>
            </div>
          </template>

          <!-- Theme quick toggle -->
          <button
            type="button"
            class="icon-btn"
            :title="`切换主题（当前：${themeLabel}）`"
            :aria-label="`切换主题，当前为${themeLabel}`"
            @click="settings.cycleTheme()"
          >
            <Icon
              :name="themeIcon"
              :size="15"
            />
          </button>
        </div>
      </header>

      <!-- Tab content -->
      <main class="content">
        <EditorView v-show="store.activeTab === 'editor'" />

        <div
          v-show="store.activeTab === 'sources'"
          class="sources-wrap"
        >
          <SourceTable v-if="store.sourceCount > 0" />
          <div
            v-else
            class="empty-sources"
          >
            <div class="empty-icon-wrap">
              <Icon
                name="library"
                :size="26"
              />
            </div>
            <p class="empty-title">还没有书源</p>
            <p class="empty-hint">
              导入本地 XBS / JSON 文件，或先载入内置示例体验批量编辑与测活
            </p>
            <div class="empty-btn-row">
              <button
                type="button"
                class="btn btn-sm btn-primary"
                @click="switchTab('editor')"
              >
                去导入文件
              </button>
              <button
                type="button"
                class="btn btn-sm btn-muted"
                :disabled="store.isDemoLoading"
                @click="store.loadDemoSources()"
              >
                <Icon
                  name="sparkles"
                  :size="13"
                />
                {{ store.isDemoLoading ? "载入中…" : "载入示例书源" }}
              </button>
            </div>
          </div>
        </div>

        <div
          v-show="store.activeTab === 'ai'"
          class="ai-view"
        >
          <AiGeneratorPanel @added="switchTab('sources')" />
        </div>

        <DocsView v-show="store.activeTab === 'docs'" />

        <SettingsView v-if="store.activeTab === 'settings'" />
      </main>
    </div>

    <!-- Mobile Bottom 5-Tab Navigation (<= 640px) -->
    <nav
      class="mobile-nav"
      aria-label="底部导航"
    >
      <button
        v-for="item in navItems"
        :key="item.key"
        type="button"
        class="mobile-nav-item"
        :class="{ active: store.activeTab === item.key }"
        :aria-current="store.activeTab === item.key ? 'page' : undefined"
        @click="switchTab(item.key)"
      >
        <span class="mobile-nav-icon-wrap">
          <Icon
            :name="item.icon"
            :size="18"
          />
          <span
            v-if="item.key === 'sources' && store.sourceCount > 0"
            class="mobile-badge"
          >
            {{ store.sourceCount > 99 ? "99+" : store.sourceCount }}
          </span>
          <span
            v-else-if="item.key === 'settings' && settings.needsApiKey"
            class="mobile-dot-warn"
            aria-label="尚未配置 API Key"
          />
        </span>
        <span class="mobile-nav-label">{{ item.shortLabel }}</span>
      </button>
    </nav>

    <ToastContainer
      :toasts="store.toasts"
      @dismiss="store.dismissToast"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from "vue";
import { useEditorStore } from "@/stores/editor";
import { useSettingsStore } from "@/stores/settings";
import EditorView from "@/views/EditorView.vue";
import SourceTable from "@/components/SourceTable.vue";
import DocsView from "@/views/DocsView.vue";
import SettingsView from "@/views/SettingsView.vue";
import AiGeneratorPanel from "@/components/AiGeneratorPanel.vue";
import ToastContainer from "@/components/ToastContainer.vue";
import Icon from "@/components/Icon.vue";
import type { EditorTab } from "@/lib/types";

const store = useEditorStore();
const settings = useSettingsStore();

const xbsOpen = ref(false);
const jsonOpen = ref(false);
const xbsRef = ref<HTMLElement | null>(null);
const jsonRef = ref<HTMLElement | null>(null);

const navItems: Array<{
  key: EditorTab;
  icon: string;
  label: string;
  shortLabel: string;
}> = [
  { key: "editor", icon: "convert", label: "格式转换", shortLabel: "转换" },
  { key: "sources", icon: "library", label: "书源管理", shortLabel: "书源" },
  { key: "ai", icon: "sparkles", label: "AI 生成书源", shortLabel: "AI" },
  { key: "docs", icon: "book-open", label: "规则文档", shortLabel: "文档" },
  { key: "settings", icon: "settings", label: "系统设置", shortLabel: "设置" },
];

const currentNavItem = computed(() =>
  navItems.find((n) => n.key === store.activeTab),
);

const themeIcon = computed(() => {
  if (settings.theme === "dark") return "moon";
  if (settings.theme === "light") return "sun";
  return "monitor";
});

const themeLabel = computed(() => {
  if (settings.theme === "dark") return "深色";
  if (settings.theme === "light") return "浅色";
  return "跟随系统";
});

const footerStatusLabel = computed(() => {
  switch (settings.runtimeMode) {
    case "local-ready":
      return "本地服务在线";
    case "local-unconfigured":
      return "待配置 API Key";
    case "checking":
      return "检测本地服务…";
    case "static":
      return "纯浏览器本地处理";
  }
});

const runtimeStatusTooltip = computed(() => {
  switch (settings.runtimeMode) {
    case "local-ready":
      return "本地 Agent 与测活代理在线，点击前往系统设置";
    case "local-unconfigured":
      return "本地服务已启动但未配置 API Key，点击前往系统设置填写";
    case "checking":
      return "正在探测本地 Agent 服务";
    case "static":
      return "纯前端离线处理，数据不上传；点击查看本地运行配置";
  }
});

function switchTab(tab: EditorTab) {
  if (store.activeTab === "editor" && tab !== "editor") {
    store.flushJsonSync();
  }
  xbsOpen.value = false;
  jsonOpen.value = false;
  store.activeTab = tab;
}

function toggleXbsMenu() {
  xbsOpen.value = !xbsOpen.value;
  if (xbsOpen.value) jsonOpen.value = false;
}

function toggleJsonMenu() {
  jsonOpen.value = !jsonOpen.value;
  if (jsonOpen.value) xbsOpen.value = false;
}

function runXbsExportAll() {
  xbsOpen.value = false;
  store.downloadXbs();
}
function runXbsExportEnabled() {
  xbsOpen.value = false;
  store.downloadXbsEnabled();
}
function runJsonExportAll() {
  jsonOpen.value = false;
  store.downloadJson();
}
function runJsonExportEnabled() {
  jsonOpen.value = false;
  store.downloadJsonEnabled();
}

function onDocClick(e: MouseEvent) {
  if (xbsRef.value && !xbsRef.value.contains(e.target as Node))
    xbsOpen.value = false;
  if (jsonRef.value && !jsonRef.value.contains(e.target as Node))
    jsonOpen.value = false;
}

function onDocKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    xbsOpen.value = false;
    jsonOpen.value = false;
  }
}

function triggerFileLabel(e: Event) {
  const input = (e.currentTarget as HTMLElement)?.querySelector("input");
  input?.click();
}

function onXbsFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) {
    store.loadXbsFile(f);
    input.value = "";
  }
}

function onJsonFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) {
    store.loadJsonFile(f);
    input.value = "";
  }
}

// GitHub star count：仅作展示增强，限流/离线时静默降级
const starCount = ref<number | null>(null);

onMounted(() => {
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onDocKeydown);
  settings.probeRuntime();

  fetch("https://api.github.com/repos/urzeye/shuyuan-lab")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && typeof d.stargazers_count === "number") {
        starCount.value = d.stargazers_count;
      }
    })
    .catch(() => {
      /* 静默降级 */
    });
});

onUnmounted(() => {
  document.removeEventListener("click", onDocClick);
  document.removeEventListener("keydown", onDocKeydown);
});
</script>

<style>
/* ── Global Reset & Semantic Design Tokens (Light & Dark) ── */
:root {
  color-scheme: light;
  --bg: #f8f9fa;
  --surface: #ffffff;
  --surface2: #f3f4f6;
  --surface-hover: #f5f6f8;
  --surface-elevated: #ffffff;
  --topbar-bg: rgba(255, 255, 255, 0.86);

  --border: #e5e7eb;
  --border-strong: #d1d5db;
  --border-focus: #6b7280;

  --accent: #111111;
  --accent-hover: #2d2d2d;
  --accent-fg: #ffffff;
  --accent-light: #ededef;

  --blue: #0070f3;
  --blue-hover: #0059c9;
  --blue-soft: #eff6ff;
  --blue-border: #bfdbfe;

  --green: #15803d;
  --green-hover: #166534;
  --green-soft: #f0fdf4;
  --green-border: #bbf7d0;

  --red: #dc2626;
  --red-hover: #b91c1c;
  --red-soft: #fef2f2;
  --red-border: #fecaca;

  --amber: #d97706;
  --amber-text: #92400e;
  --amber-soft: #fffbeb;
  --amber-border: #fde68a;

  --star: #d97706;

  --text: #111111;
  --text2: #4b5563;
  --text3: #646464; /* >= 5.9:1 on #ffffff, >= 5.4:1 on #f3f4f6 */

  --terminal-bg: #111318;
  --terminal-border: #232733;
  --terminal-text: #e2e8f0;
  --terminal-muted: #94a3b8;

  --backdrop: rgba(15, 23, 42, 0.36);
  --selection-bg: #111111;
  --selection-fg: #ffffff;

  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md:
    0 4px 8px -2px rgba(15, 23, 42, 0.08),
    0 2px 4px -2px rgba(15, 23, 42, 0.04);
  --shadow-lg:
    0 10px 20px -4px rgba(15, 23, 42, 0.12),
    0 4px 8px -4px rgba(15, 23, 42, 0.06);
  --shadow-float: 0 16px 36px rgba(15, 23, 42, 0.18);
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0a0b0e;
  --surface: #12141a;
  --surface2: #191c24;
  --surface-hover: #1f232d;
  --surface-elevated: #1c2029;
  --topbar-bg: rgba(18, 20, 26, 0.86);

  --border: #262a35;
  --border-strong: #373d4d;
  --border-focus: #7c8599;

  --accent: #f4f4f5;
  --accent-hover: #dcdce0;
  --accent-fg: #09090b;
  --accent-light: #232733;

  --blue: #60a5fa;
  --blue-hover: #3b82f6;
  --blue-soft: rgba(59, 130, 246, 0.14);
  --blue-border: rgba(96, 165, 250, 0.34);

  --green: #4ade80;
  --green-hover: #22c55e;
  --green-soft: rgba(34, 197, 94, 0.13);
  --green-border: rgba(74, 222, 128, 0.3);

  --red: #f87171;
  --red-hover: #ef4444;
  --red-soft: rgba(239, 68, 68, 0.14);
  --red-border: rgba(248, 113, 113, 0.34);

  --amber: #fbbf24;
  --amber-text: #fde68a;
  --amber-soft: rgba(245, 158, 11, 0.14);
  --amber-border: rgba(251, 191, 36, 0.32);

  --star: #facc15;

  --text: #f3f4f6;
  --text2: #b4bac6;
  --text3: #949ba8; /* >= 6.4:1 on #12141a, >= 5.8:1 on #191c24 */

  --terminal-bg: #0c0e13;
  --terminal-border: #232733;
  --terminal-text: #e2e8f0;
  --terminal-muted: #94a3b8;

  --backdrop: rgba(0, 0, 0, 0.62);
  --selection-bg: #f4f4f5;
  --selection-fg: #09090b;

  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.32);
  --shadow-md:
    0 4px 10px -2px rgba(0, 0, 0, 0.45),
    0 2px 4px -2px rgba(0, 0, 0, 0.25);
  --shadow-lg:
    0 12px 24px -4px rgba(0, 0, 0, 0.55),
    0 4px 10px -4px rgba(0, 0, 0, 0.35);
  --shadow-float: 0 20px 44px rgba(0, 0, 0, 0.68);
}

*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
html,
body,
#app {
  height: 100%;
}
body {
  font-family:
    -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC",
    "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  background: var(--bg);
  color: var(--text);
  caret-color: var(--text);
  -webkit-font-smoothing: antialiased;
}

/* Browser surfaces: selection, focus, scrollbars */
::selection {
  background: var(--selection-bg);
  color: var(--selection-fg);
}

:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
  border-radius: 5px;
}

* {
  scrollbar-width: thin;
  scrollbar-color: var(--border-strong) transparent;
}
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: var(--border-strong);
  border-radius: 4px;
}
::-webkit-scrollbar-thumb:hover {
  background: var(--border-focus);
}

/* Atomic theme switch without cross-component transition desync */
html.theme-switching *,
html.theme-switching *::before,
html.theme-switching *::after {
  transition: none !important;
}

/* Reduced motion support */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

/* ── Global Buttons ── */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid transparent;
  border-radius: 7px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.12s ease;
  box-shadow: var(--shadow-sm);
  font-family: inherit;
}
.btn:active:not(:disabled) {
  transform: scale(0.98);
}
.btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.btn-sm {
  padding: 7px 12px;
  font-size: 13px;
}

.btn-xs {
  padding: 5px 10px;
  font-size: 12px;
}

.btn-primary {
  background: var(--accent);
  color: var(--accent-fg);
  border-color: var(--accent);
}
.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
  box-shadow: var(--shadow-md);
}

.btn-success {
  background: var(--green);
  color: #ffffff;
  border-color: var(--green);
}
:root[data-theme="dark"] .btn-success {
  color: #052e16;
}
.btn-success:hover:not(:disabled) {
  background: var(--green-hover);
  border-color: var(--green-hover);
}

.btn-blue {
  background: var(--blue);
  color: #ffffff;
  border-color: var(--blue);
}
:root[data-theme="dark"] .btn-blue {
  color: #091326;
}
.btn-blue:hover:not(:disabled) {
  background: var(--blue-hover);
  border-color: var(--blue-hover);
}

.btn-danger {
  background: var(--red);
  color: #ffffff;
  border-color: var(--red);
}
:root[data-theme="dark"] .btn-danger {
  color: #1f0606;
}
.btn-danger:hover:not(:disabled) {
  background: var(--red-hover);
  border-color: var(--red-hover);
}

.btn-ghost {
  background: transparent;
  color: var(--text2);
  border: 1px solid transparent;
  box-shadow: none;
}
.btn-ghost:hover:not(:disabled) {
  background: var(--surface2);
  color: var(--text);
}
.btn-ghost.danger-hover:hover:not(:disabled) {
  background: var(--red-soft);
  color: var(--red);
}

.btn-muted {
  background: var(--surface);
  color: var(--text2);
  border: 1px solid var(--border);
  box-shadow: none;
}
.btn-muted:hover:not(:disabled) {
  border-color: var(--border-focus);
  color: var(--text);
  background: var(--surface-hover);
}
</style>

<style scoped>
#app-shell {
  display: flex;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
}

/* ── Sidebar ── */
.sidebar {
  width: 224px;
  flex-shrink: 0;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  z-index: 10;
}

.logo {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 20px 18px 16px;
}
.logo-mark {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--accent-fg);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: var(--shadow-sm);
}
.logo-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.logo-main {
  font-size: 15.5px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.02em;
  line-height: 1.25;
}
.logo-sub {
  font-size: 11.5px;
  color: var(--text3);
  font-weight: 500;
  margin-top: 2px;
}

.nav {
  flex: 1;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-y: auto;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 38px;
  padding: 8px 11px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--text2);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  position: relative;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}
.nav-item:hover {
  background: var(--surface2);
  color: var(--text);
}
.nav-item.active {
  background: var(--accent-light);
  color: var(--text);
  font-weight: 600;
}
.nav-icon {
  display: inline-flex;
  flex-shrink: 0;
}
.nav-label {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nav-badge {
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  min-width: 22px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.nav-dot-warn {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--amber);
  flex-shrink: 0;
}

.sidebar-footer {
  padding: 14px 16px;
  border-top: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.footer-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text2);
  text-decoration: none;
  font-size: 12px;
  font-weight: 500;
  padding: 5px 7px;
  margin-left: -7px;
  border-radius: 6px;
  transition:
    background 0.14s,
    color 0.14s;
}
.footer-link:hover {
  color: var(--text);
  background: var(--surface2);
}
.gh-icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

.star-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  text-decoration: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 4px 8px;
  transition:
    border-color 0.14s,
    background 0.14s;
  flex-shrink: 0;
}
.star-btn:hover {
  border-color: var(--border-focus);
  background: var(--surface2);
}
.star-btn svg {
  color: var(--star);
}
.star-count {
  border-left: 1px solid var(--border);
  padding-left: 6px;
  color: var(--text2);
  font-variant-numeric: tabular-nums;
}

.footer-status {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  border: none;
  background: transparent;
  padding: 5px 6px;
  margin-left: -6px;
  border-radius: 6px;
  cursor: pointer;
  color: var(--text3);
  font-size: 11.5px;
  text-align: left;
  transition:
    background 0.14s,
    color 0.14s;
}
.footer-status:hover {
  background: var(--surface2);
  color: var(--text);
}
.status-led {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.led-local-ready {
  background: var(--green);
}
.led-local-unconfigured {
  background: var(--amber);
}
.led-static {
  background: var(--green);
}
.led-checking {
  background: var(--blue);
}
.footer-status-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Main area ── */
.main-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  background: var(--bg);
}

/* ── Topbar ── */
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 22px;
  min-height: 56px;
  flex-shrink: 0;
  background: var(--topbar-bg);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
  z-index: 15;
}
.topbar-title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  white-space: nowrap;
  flex-shrink: 0;
}
.topbar-title h1 {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.015em;
}
.topbar-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.file-btn {
  cursor: pointer;
}
.file-btn input {
  display: none;
}
.btn-label-short {
  display: none;
}

.icon-btn {
  width: 34px;
  height: 34px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background 0.14s,
    border-color 0.14s,
    color 0.14s;
}
.icon-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-focus);
  color: var(--text);
}

/* Split button */
.split-btn {
  position: relative;
  display: inline-flex;
  gap: 1px;
}
.split-main {
  border-radius: 7px 0 0 7px !important;
}
.split-btn .btn-muted.split-main {
  margin-right: -2px;
}
.split-arrow {
  border-radius: 0 7px 7px 0 !important;
  padding: 7px 8px !important;
  min-width: 28px;
}
.split-menu {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow-lg);
  min-width: 186px;
  z-index: 120;
  padding: 4px;
}
.split-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 8px 11px;
  background: none;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  color: var(--text);
  white-space: nowrap;
  transition: background 0.12s;
}
.split-item:hover:not(:disabled) {
  background: var(--surface2);
}
.split-item:disabled {
  color: var(--text3);
  cursor: not-allowed;
}

/* ── Content Area ── */
.content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
}

.sources-wrap {
  flex: 1;
  min-height: 0;
  background: var(--surface);
  border-radius: 12px;
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--border);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.ai-view {
  flex: 1;
  min-height: 0;
  display: flex;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}

.empty-sources {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 36px 20px;
  text-align: center;
}
.empty-icon-wrap {
  width: 54px;
  height: 54px;
  border-radius: 13px;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text2);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
}
.empty-title {
  font-size: 16px;
  color: var(--text);
  font-weight: 600;
}
.empty-hint {
  font-size: 13px;
  color: var(--text3);
  max-width: 360px;
  line-height: 1.6;
}
.empty-btn-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

/* Mobile bottom nav (hidden on desktop/tablet) */
.mobile-nav {
  display: none;
}

/* ── Tablet: icon rail (641px ~ 960px) ── */
@media (max-width: 960px) and (min-width: 641px) {
  .sidebar {
    width: 64px;
  }
  .logo {
    padding: 16px 0 12px;
    justify-content: center;
  }
  .logo-text,
  .nav-label,
  .nav-badge,
  .sidebar-footer {
    display: none;
  }
  .nav {
    padding: 8px;
  }
  .nav-item {
    justify-content: center;
    padding: 10px 0;
  }
  .nav-dot-warn {
    position: absolute;
    top: 7px;
    right: 10px;
  }
  .topbar {
    padding: 8px 16px;
  }
  .content {
    padding: 14px 16px;
  }
}

/* ── Mobile: bottom 5-tab bar (<= 640px) ── */
@media (max-width: 640px) {
  #app-shell {
    flex-direction: column;
  }
  .sidebar {
    display: none;
  }
  .topbar {
    padding: 8px 12px;
    min-height: 52px;
    gap: 8px;
  }
  .topbar-title h1 {
    font-size: 14.5px;
  }
  .topbar-actions {
    gap: 6px;
    flex-wrap: nowrap;
  }
  .btn-label-full {
    display: none;
  }
  .btn-label-short {
    display: inline;
  }
  .topbar-actions .btn-sm {
    padding: 6px 8px;
    font-size: 12px;
  }
  .icon-btn {
    width: 32px;
    height: 32px;
  }
  .content {
    padding: 10px 10px calc(10px + 60px + env(safe-area-inset-bottom, 0px));
  }
  .mobile-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 40;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    background: var(--topbar-bg);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-top: 1px solid var(--border);
    padding: 4px 4px calc(4px + env(safe-area-inset-bottom, 0px));
  }
  .mobile-nav-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-height: 48px;
    border: none;
    background: transparent;
    color: var(--text3);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    border-radius: 8px;
    transition: color 0.14s, background 0.14s;
  }
  .mobile-nav-item.active {
    color: var(--text);
    font-weight: 600;
    background: var(--accent-light);
  }
  .mobile-nav-icon-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .mobile-badge {
    position: absolute;
    top: -6px;
    right: -12px;
    background: var(--accent);
    color: var(--accent-fg);
    font-size: 9.5px;
    font-weight: 700;
    line-height: 1;
    padding: 2px 4px;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
  }
  .mobile-dot-warn {
    position: absolute;
    top: -2px;
    right: -4px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--amber);
  }
  .mobile-nav-label {
    line-height: 1;
  }
}
</style>
