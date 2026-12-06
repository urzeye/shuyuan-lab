<template>
  <div class="ai-body">
    <!-- Left Config Sidebar -->
    <aside class="ai-sidebar">
      <!-- Runtime & Config Summary (local mode) -->
      <div
        v-if="settings.isLocalMode"
        class="config-card"
        :class="{ 'config-warn': settings.needsApiKey }"
      >
        <div class="card-heading-row">
          <span class="card-heading">
            <Icon
              name="server"
              :size="13"
            />
            本地 Agent 状态
          </span>
          <button
            type="button"
            class="link-btn"
            @click="editorStore.activeTab = 'settings'"
          >
            系统设置
          </button>
        </div>

        <template v-if="settings.needsApiKey">
          <p class="warn-copy">
            本地服务已启动，但尚未配置 <code>ANTHROPIC_API_KEY</code>，请前往系统设置填写并保存（免重启生效）。
          </p>
          <button
            type="button"
            class="btn btn-xs btn-primary full-btn"
            @click="editorStore.activeTab = 'settings'"
          >
            <Icon
              name="settings"
              :size="13"
            />
            前往系统设置配置 API Key
          </button>
        </template>
        <template v-else>
          <dl class="runtime-meta">
            <div class="meta-row">
              <dt>模型</dt>
              <dd class="mono">{{ settings.localConfig.model }}</dd>
            </div>
            <div class="meta-row">
              <dt>接口</dt>
              <dd class="mono">{{ baseUrlHost }}</dd>
            </div>
            <div class="meta-row">
              <dt>浏览器</dt>
              <dd>
                {{ settings.localConfig.headless ? "无头模式" : "可见窗口（推荐过盾）" }}
              </dd>
            </div>
          </dl>
        </template>
      </div>

      <!-- Static / Offline notice -->
      <div
        v-else-if="settings.runtimeMode === 'static'"
        class="config-card static-notice"
      >
        <div class="card-heading-row">
          <span class="card-heading warn-heading">
            <Icon
              name="alert-triangle"
              :size="13"
            />
            本地服务未启动
          </span>
          <button
            type="button"
            class="link-btn"
            :disabled="settings.probing"
            @click="settings.probeRuntime()"
          >
            {{ settings.probing ? "检测中…" : "重新检测" }}
          </button>
        </div>
        <p class="static-desc">
          当前为纯静态页面或未运行本地 Agent 后端，无法在线执行浏览器采集与 AI 生成。
        </p>
        <div class="static-code">
          cp .env.example .env<br />
          pnpm dev
        </div>
        <a
          class="static-link"
          href="https://github.com/urzeye/shuyuan-lab?tab=readme-ov-file#%E6%9C%AC%E5%9C%B0%E8%BF%90%E8%A1%8C"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon
            name="book-open"
            :size="12"
          />
          查看本地运行指南
        </a>
      </div>

      <!-- Target site form -->
      <div class="config-card generate-card">
        <div class="card-heading">
          <Icon
            name="globe"
            :size="13"
          />
          目标站点
        </div>
        <label
          for="ai-site-url"
          class="field-label"
        >
          小说网站首页地址
        </label>
        <input
          id="ai-site-url"
          v-model="siteUrl"
          type="url"
          class="ai-input mono"
          placeholder="https://www.example.com"
          :disabled="running || !canGenerate"
          @keyup.enter="startGenerate"
        />
        <span
          v-if="siteUrl.trim() && !isValidHttpUrl(siteUrl)"
          class="field-err"
        >
          请输入以 http:// 或 https:// 开头的有效网址
        </span>

        <label
          for="ai-test-book"
          class="field-label"
        >
          测试书名（用于真实搜索与抓取验证）
        </label>
        <input
          id="ai-test-book"
          v-model="testBook"
          type="text"
          class="ai-input"
          placeholder="斗罗大陆"
          :disabled="running || !canGenerate"
          @keyup.enter="startGenerate"
        />

        <div
          v-if="resumeReady && !running && canGenerate"
          class="resume-hint"
        >
          <span>检测到上次未完成任务，</span>
          <button
            type="button"
            class="resume-link"
            @click="resumeTask"
          >
            继续上次任务
          </button>
        </div>

        <button
          type="button"
          class="btn-generate"
          :disabled="running || !canSubmit"
          @click="startGenerate"
        >
          <span
            v-if="running"
            class="spinner"
          />
          <Icon
            v-else
            name="play"
            :size="13"
          />
          {{ running ? "生成中…" : "开始生成" }}
        </button>

        <button
          v-if="running"
          type="button"
          class="btn-stop"
          @click="generator.stop()"
        >
          <Icon
            name="stop"
            :size="12"
          />
          停止生成
        </button>
      </div>

      <!-- Skill explanation -->
      <div
        v-if="settings.isLocalMode"
        class="config-card"
      >
        <div class="card-heading">
          <Icon
            name="shield"
            :size="13"
          />
          浏览器实测机制
        </div>
        <p class="proxy-note">
          由项目级 XBS Skill 驱动持久化浏览器，按「搜索 → 详情 → 目录 → 正文」链路抓包，自动处理 Cloudflare 验证并逐条实测 XPath，确保生成的书源可直接导入使用。
        </p>
      </div>
    </aside>

    <!-- Main Execution & Result Area -->
    <section class="ai-main">
      <!-- Empty state: checking -->
      <div
        v-if="!steps.length && !errorMsg && settings.runtimeMode === 'checking'"
        class="empty-state"
      >
        <div class="empty-icon">
          <Icon
            name="server"
            :size="34"
          />
        </div>
        <div class="empty-title">正在连接本地 Agent 服务…</div>
        <div class="empty-desc">
          正在检测本地运行环境与配置状态，请稍候。
        </div>
      </div>

      <!-- Empty state: static / offline -->
      <div
        v-else-if="!steps.length && !errorMsg && settings.runtimeMode === 'static'"
        class="empty-state"
      >
        <div class="empty-icon">
          <Icon
            name="ban"
            :size="34"
          />
        </div>
        <div class="empty-title">AI 书源生成仅在本地运行模式可用</div>
        <div class="empty-desc">
          当前处于纯静态部署或本地后端未启动状态，缺少浏览器采集与 Agent 服务。<br />
          克隆仓库运行 <code>pnpm dev</code> 后，可直接在「系统设置」中配置 API Key 并使用完整 AI 生成能力。
        </div>
        <div class="empty-actions">
          <a
            class="btn btn-sm btn-primary"
            href="https://github.com/urzeye/shuyuan-lab?tab=readme-ov-file#%E6%9C%AC%E5%9C%B0%E8%BF%90%E8%A1%8C"
            target="_blank"
            rel="noopener noreferrer"
          >
            查看本地运行指南
            <Icon
              name="arrow-right"
              :size="13"
            />
          </a>
          <button
            type="button"
            class="btn btn-sm btn-muted"
            @click="editorStore.activeTab = 'editor'"
          >
            返回格式转换
          </button>
        </div>
      </div>

      <!-- Empty state: local unconfigured -->
      <div
        v-else-if="!steps.length && !errorMsg && settings.needsApiKey"
        class="empty-state"
      >
        <div class="empty-icon warn-icon">
          <Icon
            name="key"
            :size="34"
          />
        </div>
        <div class="empty-title">尚未配置 API Key</div>
        <div class="empty-desc">
          本地 Agent 服务已就绪，但还未检测到可用的模型密钥。<br />
          前往「系统设置」填入 Anthropic 或兼容接口 API Key 并保存，无需重启即可开始生成。
        </div>
        <div class="empty-actions">
          <button
            type="button"
            class="btn btn-sm btn-primary"
            @click="editorStore.activeTab = 'settings'"
          >
            <Icon
              name="settings"
              :size="13"
            />
            前往系统设置
          </button>
        </div>
      </div>

      <!-- Empty state: local ready -->
      <div
        v-else-if="!steps.length && !errorMsg"
        class="empty-state"
      >
        <div class="empty-icon">
          <Icon
            name="bot"
            :size="34"
          />
        </div>
        <div class="empty-title">AI 书源生成器已就绪</div>
        <div class="empty-desc">
          在左侧输入目标小说网站地址与测试书名后点击「开始生成」。<br />
          Agent 将使用真实浏览器采集页面、验证 XPath 规则，并输出符合香色闺阁规范的书源 JSON / XBS。
        </div>
      </div>

      <!-- Pipeline Steps -->
      <div
        v-if="steps.length"
        class="steps-card"
      >
        <div
          v-for="(step, i) in steps"
          :key="step.id"
          class="step-row"
          :class="step.status"
        >
          <div class="step-indicator">
            <div
              class="step-dot"
              :class="step.status"
            >
              <span
                v-if="step.status === 'running'"
                class="spin-ring"
              />
              <Icon
                v-else-if="step.status === 'done'"
                name="check"
                :size="12"
              />
              <Icon
                v-else-if="step.status === 'error'"
                name="x"
                :size="12"
              />
              <span
                v-else
                class="dot-num"
              >
                {{ i + 1 }}
              </span>
            </div>
            <div
              v-if="i < steps.length - 1"
              class="step-line"
              :class="step.status"
            />
          </div>
          <div class="step-content">
            <span class="step-label">{{ step.label }}</span>
            <span
              v-if="step.detail"
              class="step-detail"
            >
              {{ step.detail }}
            </span>
          </div>
        </div>
      </div>

      <!-- Stream log output -->
      <div
        v-if="streamText"
        class="stream-card"
        :class="{ collapsed: logCollapsed }"
      >
        <div class="stream-card-header">
          <span
            class="live-dot"
            :class="{ active: running }"
          />
          <span>
            {{ running ? "Agent 实时执行日志" : "Agent 执行日志（已结束）" }}
          </span>
          <button
            type="button"
            class="log-toggle-btn"
            :aria-expanded="!logCollapsed"
            @click="logCollapsed = !logCollapsed"
          >
            <Icon
              :name="logCollapsed ? 'chevron-down' : 'chevron-up'"
              :size="13"
            />
            {{ logCollapsed ? "展开" : "收起" }}
          </button>
        </div>
        <pre
          v-show="!logCollapsed"
          ref="streamPreRef"
          class="stream-body"
          @scroll="onLogScroll"
        >{{ streamText }}</pre>
      </div>

      <!-- Error card -->
      <div
        v-if="errorMsg"
        class="error-card"
        role="alert"
      >
        <div class="error-card-header">
          <div class="error-head-left">
            <Icon
              name="alert-triangle"
              :size="14"
            />
            <span>生成失败</span>
          </div>
          <div class="error-head-actions">
            <button
              v-if="isMissingKeyError"
              type="button"
              class="btn btn-xs btn-primary"
              @click="editorStore.activeTab = 'settings'"
            >
              前往系统设置
            </button>
            <button
              v-if="canSubmit && !running"
              type="button"
              class="btn btn-xs btn-muted"
              @click="regenerate"
            >
              <Icon
                name="refresh-cw"
                :size="12"
              />
              重试
            </button>
          </div>
        </div>
        <pre class="error-body">{{ errorMsg }}</pre>
      </div>

      <!-- Result Card -->
      <div
        v-if="result"
        class="result-card"
      >
        <div class="result-card-header">
          <div class="result-title-row">
            <span class="result-badge">
              <Icon
                name="check-circle"
                :size="14"
              />
              生成完成
            </span>
            <span
              v-if="result.duration"
              class="result-meta-chip"
            >
              耗时 {{ Math.round(result.duration / 1000) }}s
            </span>
            <span
              v-if="result.evidence?.challenge_detected"
              class="result-meta-chip"
              :class="result.evidence.challenge_cleared ? 'chip-ok' : 'chip-warn'"
            >
              {{
                result.evidence.challenge_cleared
                  ? "Cloudflare 已通过"
                  : "存在 Cloudflare 验证"
              }}
            </span>
            <span
              v-if="result.warning"
              class="result-warn"
            >
              <Icon
                name="alert-triangle"
                :size="11"
              />
              {{ result.warning }}
            </span>
          </div>

          <div class="result-actions">
            <button
              type="button"
              class="btn btn-xs btn-muted"
              @click="copyJson"
            >
              <Icon
                :name="copied ? 'check' : 'copy'"
                :size="13"
              />
              {{ copied ? "已复制" : "复制 JSON" }}
            </button>
            <button
              type="button"
              class="btn btn-xs btn-muted"
              @click="exportSingleXbs"
            >
              <Icon
                name="download"
                :size="13"
              />
              导出 .xbs
            </button>
            <button
              type="button"
              class="btn btn-xs btn-muted"
              :disabled="running || !canSubmit"
              @click="regenerate"
            >
              <Icon
                name="refresh-cw"
                :size="13"
              />
              重新生成
            </button>
            <button
              type="button"
              class="btn btn-xs btn-primary"
              @click="addToEditor"
            >
              <Icon
                name="plus"
                :size="13"
              />
              添加到书源管理
            </button>
          </div>
        </div>

        <div
          v-if="result.summary"
          class="result-summary"
        >
          {{ result.summary }}
        </div>

        <!-- Collapsible XPath Selector Evidence Chain -->
        <div
          v-if="selectorChecks.length > 0"
          class="evidence-section"
        >
          <button
            type="button"
            class="evidence-toggle"
            :aria-expanded="evidenceOpen"
            @click="evidenceOpen = !evidenceOpen"
          >
            <Icon
              :name="evidenceOpen ? 'chevron-down' : 'chevron-right'"
              :size="13"
            />
            <span>XPath 实测证据链</span>
            <span class="evidence-count">
              {{ passedSelectorCount }} / {{ selectorChecks.length }} 项命中
            </span>
          </button>
          <div
            v-if="evidenceOpen"
            class="evidence-table-wrap"
          >
            <table class="evidence-table">
              <thead>
                <tr>
                  <th>规则字段</th>
                  <th>页面角色</th>
                  <th class="num-col">命中数</th>
                  <th>XPath 表达式</th>
                  <th>提取样本</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(chk, idx) in selectorChecks"
                  :key="`${chk.rule}-${idx}`"
                >
                  <td class="mono">{{ chk.rule }}</td>
                  <td>
                    <span class="role-tag">{{ chk.role }}</span>
                  </td>
                  <td class="num-col">
                    <span
                      class="hit-badge"
                      :class="chk.count > 0 ? 'hit-ok' : 'hit-zero'"
                    >
                      {{ chk.count }}
                    </span>
                  </td>
                  <td class="mono xpath-cell">{{ chk.xpath }}</td>
                  <td class="sample-cell">{{ chk.sample || "—" }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <textarea
          class="result-json"
          :value="resultJson"
          readonly
          aria-label="生成的书源 JSON"
        />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted } from "vue";
import { useEditorStore } from "@/stores/editor";
import { useSettingsStore } from "@/stores/settings";
import { useAiSourceGenerator } from "@/composables/useAiSourceGenerator";
import { json2xbs } from "@/lib/xxtea";
import { copyText, downloadBlob, isValidHttpUrl } from "@/lib/utils";
import Icon from "@/components/Icon.vue";

const emit = defineEmits<{ (e: "added"): void }>();

const editorStore = useEditorStore();
const settings = useSettingsStore();
const generator = useAiSourceGenerator();

const {
  steps,
  running,
  streamText,
  result,
  error: errorMsg,
  errorCode,
  activeTaskId,
} = generator;

const siteUrl = ref("");
const testBook = ref("");
const copied = ref(false);
const resumeReady = ref(false);
const logCollapsed = ref(false);
const evidenceOpen = ref(false);
const streamPreRef = ref<HTMLPreElement | null>(null);
const stickToBottom = ref(true);

const canGenerate = computed(() => settings.runtimeMode === "local-ready");
const canSubmit = computed(
  () => canGenerate.value && isValidHttpUrl(siteUrl.value),
);

const baseUrlHost = computed(() => {
  try {
    return new URL(settings.localConfig.baseUrl).host;
  } catch {
    return settings.localConfig.baseUrl;
  }
});

const isMissingKeyError = computed(() => {
  if (errorCode.value === "MISSING_API_KEY") return true;
  return Boolean(errorMsg.value && /API.?Key|ANTHROPIC_API_KEY/i.test(errorMsg.value));
});

const selectorChecks = computed(
  () => result.value?.evidence?.selector_checks || [],
);
const passedSelectorCount = computed(
  () => selectorChecks.value.filter((c) => c.count > 0).length,
);

const resultJson = computed(() =>
  result.value ? JSON.stringify(result.value.raw, null, 2) : "",
);

// Auto-scroll stream logs while user stays near bottom
function onLogScroll() {
  const el = streamPreRef.value;
  if (!el) return;
  const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
  stickToBottom.value = distanceFromBottom < 36;
}

watch(streamText, async () => {
  if (logCollapsed.value || !stickToBottom.value) return;
  await nextTick();
  const el = streamPreRef.value;
  if (el) el.scrollTop = el.scrollHeight;
});

onMounted(async () => {
  const mode = await settings.probeRuntime();
  if (mode === "local-ready" || mode === "local-unconfigured") {
    const restored = await generator.restoreTask();
    if (restored) {
      siteUrl.value = restored.siteUrl;
      testBook.value = restored.testBook;
      resumeReady.value = restored.resume;
    }
  }
});

async function startGenerate() {
  if (!canSubmit.value || running.value) return;
  resumeReady.value = false;
  logCollapsed.value = false;
  stickToBottom.value = true;
  await generator.generateForSite(
    siteUrl.value.trim(),
    testBook.value.trim(),
  );
}

async function resumeTask() {
  if (!activeTaskId.value || !canSubmit.value || running.value) return;
  resumeReady.value = false;
  logCollapsed.value = false;
  stickToBottom.value = true;
  await generator.generate(
    siteUrl.value.trim(),
    testBook.value.trim() || "斗罗大陆",
    { taskId: activeTaskId.value, forceNew: false },
  );
}

async function regenerate() {
  if (!canSubmit.value || running.value) return;
  resumeReady.value = false;
  logCollapsed.value = false;
  stickToBottom.value = true;
  await generator.regenerateForSite(
    siteUrl.value.trim(),
    testBook.value.trim(),
  );
}

function addToEditor() {
  if (!result.value) return;
  editorStore.addSourceRaw(result.value.raw);
  editorStore.activeTab = "sources";
  emit("added");
}

async function copyJson() {
  const ok = await copyText(resultJson.value);
  if (ok) {
    copied.value = true;
    editorStore.toast("已复制书源 JSON", "ok");
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } else {
    editorStore.toast("复制失败，请手动选中复制", "err");
  }
}

function exportSingleXbs() {
  if (!result.value) return;
  try {
    const raw = result.value.raw;
    const name = String(raw.sourceName || "ai-source").trim() || "ai-source";
    const dict = { [name]: raw };
    const encrypted = json2xbs(JSON.stringify(dict));
    const safeFileName = name.replace(/[\\/:*?"<>|]/g, "_");
    downloadBlob(
      encrypted,
      `${safeFileName}.xbs`,
      "application/octet-stream",
    );
    editorStore.toast(`已导出 ${safeFileName}.xbs`, "ok");
  } catch (err) {
    editorStore.toast(`导出 XBS 失败：${(err as Error).message}`, "err");
  }
}
</script>

<style scoped>
/* ── Body Layout ── */
.ai-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: var(--bg);
}

/* ── Sidebar ── */
.ai-sidebar {
  width: 296px;
  flex-shrink: 0;
  padding: 16px 14px;
  border-right: 1px solid var(--border);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--surface2);
}

.config-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 13px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.config-card.config-warn {
  background: var(--amber-soft);
  border-color: var(--amber-border);
}
.generate-card {
  gap: 7px;
}

.card-heading-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card-heading {
  font-size: 12px;
  font-weight: 600;
  color: var(--text2);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.warn-heading {
  color: var(--amber-text);
}
.link-btn {
  border: none;
  background: transparent;
  color: var(--blue);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;
}
.link-btn:hover:not(:disabled) {
  text-decoration: underline;
}
.link-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.warn-copy {
  font-size: 12px;
  color: var(--amber-text);
  line-height: 1.55;
}
.warn-copy code,
.empty-desc code {
  font-family: "JetBrains Mono", ui-monospace, monospace;
  font-size: 0.9em;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 0 5px;
  color: var(--text);
}
.full-btn {
  width: 100%;
  margin-top: 2px;
}

.runtime-meta {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 2px;
}
.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.meta-row dt {
  color: var(--text3);
  flex-shrink: 0;
}
.meta-row dd {
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
}

.field-label {
  font-size: 12px;
  color: var(--text2);
  margin-top: 4px;
  display: block;
  font-weight: 500;
}
.field-err {
  font-size: 11.5px;
  color: var(--red);
}

.ai-input {
  width: 100%;
  height: 35px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--bg);
  color: var(--text);
  font-size: 12.5px;
  transition: border-color 0.15s, background 0.15s;
}
.ai-input:focus {
  outline: none;
  border-color: var(--border-focus);
  background: var(--surface);
}
.ai-input:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.mono {
  font-family: "JetBrains Mono", "Fira Code", ui-monospace, monospace;
}

.static-notice {
  background: var(--amber-soft);
  border-color: var(--amber-border);
}
.static-desc {
  font-size: 12px;
  color: var(--amber-text);
  line-height: 1.55;
}
.static-code {
  font-family: "JetBrains Mono", ui-monospace, monospace;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--amber-border);
  border-radius: 6px;
  padding: 7px 10px;
}
.static-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--blue);
  text-decoration: none;
  font-weight: 500;
}
.static-link:hover {
  text-decoration: underline;
}

.proxy-note {
  font-size: 12px;
  color: var(--text3);
  line-height: 1.6;
}

.resume-hint {
  font-size: 12px;
  color: var(--text2);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  margin-top: 2px;
}
.resume-link {
  border: none;
  background: transparent;
  color: var(--blue);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  text-decoration: underline;
  padding: 0 2px;
}

.btn-generate {
  width: 100%;
  height: 36px;
  margin-top: 4px;
  background: var(--accent);
  color: var(--accent-fg);
  border: none;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  transition: background 0.15s, opacity 0.15s;
}
.btn-generate:hover:not(:disabled) {
  background: var(--accent-hover);
}
.btn-generate:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.btn-stop {
  width: 100%;
  height: 32px;
  background: transparent;
  border: 1px solid var(--red-border);
  border-radius: 7px;
  font-size: 12px;
  color: var(--red);
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  transition: background 0.15s;
}
.btn-stop:hover {
  background: var(--red-soft);
}

.spinner {
  width: 13px;
  height: 13px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: ai-spin 0.7s linear infinite;
  display: inline-block;
  flex-shrink: 0;
}
@keyframes ai-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ── Main Area ── */
.ai-main {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* Empty State */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 44px 20px;
  gap: 10px;
}
.empty-icon {
  width: 60px;
  height: 60px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text2);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
}
.empty-icon.warn-icon {
  background: var(--amber-soft);
  border-color: var(--amber-border);
  color: var(--amber);
}
.empty-title {
  font-size: 16.5px;
  font-weight: 600;
  color: var(--text);
}
.empty-desc {
  font-size: 13px;
  color: var(--text2);
  line-height: 1.7;
  max-width: 440px;
}
.empty-actions {
  display: flex;
  gap: 8px;
  margin-top: 6px;
  flex-wrap: wrap;
  justify-content: center;
}
.empty-actions a {
  text-decoration: none;
}

/* Steps Card */
.steps-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 15px 18px;
  flex-shrink: 0;
}
.step-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.step-indicator {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
}
.step-dot {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  position: relative;
  border: 1.5px solid var(--border-strong);
  background: var(--surface2);
  color: var(--text3);
  flex-shrink: 0;
}
.step-dot.done {
  background: var(--green-soft);
  border-color: var(--green-border);
  color: var(--green);
}
.step-dot.error {
  background: var(--red-soft);
  border-color: var(--red-border);
  color: var(--red);
}
.step-dot.running {
  background: var(--blue-soft);
  border-color: var(--blue-border);
  color: var(--blue);
}
.spin-ring {
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 2px solid transparent;
  border-top-color: var(--blue);
  animation: ai-spin 0.75s linear infinite;
}
.dot-num {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.step-line {
  width: 2px;
  flex: 1;
  min-height: 16px;
  background: var(--border);
  margin: 3px 0;
}
.step-line.done {
  background: var(--green-border);
}
.step-content {
  padding: 3px 0 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.step-row:last-child .step-content {
  padding-bottom: 0;
}
.step-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
}
.step-row.pending .step-label {
  color: var(--text3);
}
.step-detail {
  font-size: 12px;
  color: var(--text3);
  line-height: 1.45;
  word-break: break-word;
}

/* Stream Log Card */
.stream-card {
  background: var(--terminal-bg);
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--terminal-border);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  max-height: 280px;
}
.stream-card.collapsed {
  max-height: none;
}
.stream-card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--terminal-muted);
  border-bottom: 1px solid var(--terminal-border);
  flex-shrink: 0;
}
.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #64748b;
  flex-shrink: 0;
}
.live-dot.active {
  background: #34d399;
  animation: live-pulse 1.3s ease-in-out infinite;
}
@keyframes live-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.82);
  }
}
.log-toggle-btn {
  margin-left: auto;
  border: none;
  background: transparent;
  color: var(--terminal-muted);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 5px;
}
.log-toggle-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--terminal-text);
}
.stream-body {
  font-size: 11.5px;
  font-family: "JetBrains Mono", "Fira Code", "Menlo", monospace;
  padding: 12px 14px;
  margin: 0;
  flex: 1;
  min-height: 110px;
  max-height: 235px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--terminal-text);
  line-height: 1.65;
}

/* Error Card */
.error-card {
  background: var(--red-soft);
  border: 1px solid var(--red-border);
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
}
.error-card-header {
  padding: 9px 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--red);
  border-bottom: 1px solid var(--red-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.error-head-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.error-head-actions {
  display: flex;
  gap: 6px;
}
.error-body {
  font-size: 12.5px;
  padding: 12px 14px;
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--text);
  font-family: "JetBrains Mono", ui-monospace, monospace;
  line-height: 1.6;
}

/* Result Card */
.result-card {
  background: var(--surface);
  border: 1px solid var(--green-border);
  border-radius: 10px;
  overflow: hidden;
  flex: 1;
  min-height: 300px;
  display: flex;
  flex-direction: column;
}
.result-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--green-soft);
  flex-shrink: 0;
}
.result-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.result-badge {
  font-size: 13px;
  font-weight: 600;
  color: var(--green);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.result-meta-chip {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text2);
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 2px 8px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
.result-meta-chip.chip-ok {
  color: var(--green);
  border-color: var(--green-border);
}
.result-meta-chip.chip-warn {
  color: var(--amber-text);
  border-color: var(--amber-border);
}
.result-warn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--amber-text);
  background: var(--amber-soft);
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--amber-border);
}
.result-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.result-summary {
  padding: 10px 16px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text2);
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
}

/* Evidence Chain */
.evidence-section {
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  flex-shrink: 0;
}
.evidence-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  background: transparent;
  color: var(--text2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.evidence-toggle:hover {
  color: var(--text);
}
.evidence-count {
  margin-left: auto;
  font-weight: 500;
  color: var(--green);
  font-variant-numeric: tabular-nums;
}
.evidence-table-wrap {
  overflow-x: auto;
  border-top: 1px solid var(--border);
  background: var(--surface);
  max-height: 220px;
}
.evidence-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.evidence-table th {
  padding: 7px 12px;
  text-align: left;
  color: var(--text3);
  background: var(--surface2);
  border-bottom: 1px solid var(--border);
  font-weight: 600;
  white-space: nowrap;
}
.evidence-table td {
  padding: 6px 12px;
  border-bottom: 1px solid var(--border);
  color: var(--text);
  vertical-align: top;
}
.evidence-table tr:last-child td {
  border-bottom: none;
}
.evidence-table .num-col {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.role-tag {
  display: inline-block;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text2);
}
.hit-badge {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.hit-ok {
  background: var(--green-soft);
  color: var(--green);
}
.hit-zero {
  background: var(--red-soft);
  color: var(--red);
}
.xpath-cell {
  font-size: 11.5px;
  max-width: 240px;
  word-break: break-all;
  color: var(--text2);
}
.sample-cell {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text2);
}

.result-json {
  width: 100%;
  flex: 1;
  min-height: 220px;
  font-family: "JetBrains Mono", "Fira Code", "Menlo", monospace;
  font-size: 12px;
  padding: 14px 16px;
  border: none;
  background: var(--bg);
  color: var(--text);
  resize: none;
  line-height: 1.65;
  outline: none;
}

/* ── Mobile & Tablet Responsive (<= 900px) ── */
@media (max-width: 900px) {
  .ai-body {
    flex-direction: column;
    overflow-y: auto;
  }
  .ai-sidebar {
    width: 100%;
    min-width: 0;
    border-right: none;
    border-bottom: 1px solid var(--border);
    overflow-y: visible;
    padding: 12px;
  }
  .ai-main {
    flex: none;
    overflow-y: visible;
    padding: 14px 12px 24px;
  }
  .result-card {
    min-height: 360px;
  }
}
</style>
