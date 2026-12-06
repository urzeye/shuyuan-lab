<template>
  <div class="sources-view">
    <!-- Toolbar -->
    <div class="s-toolbar">
      <div class="s-stats">
        共 <strong>{{ store.sourceCount }}</strong> 条
        <span class="s-stats-sep">·</span> 启用
        <strong class="green">{{ store.enabledCount }}</strong>
        <span class="s-stats-sep">·</span> 禁用
        <strong class="muted">{{ store.sourceCount - store.enabledCount }}</strong>
      </div>

      <div class="s-search-wrap">
        <Icon
          name="search"
          :size="14"
          class="s-search-icon"
        />
        <input
          v-model="search"
          type="text"
          class="s-search"
          placeholder="搜索书源名称或网址…"
          aria-label="搜索书源名称或网址"
          @input="resetPage"
        />
        <button
          v-if="search"
          type="button"
          class="s-search-clear"
          aria-label="清空搜索"
          title="清空搜索"
          @click="clearSearch"
        >
          <Icon
            name="x"
            :size="12"
          />
        </button>
      </div>

      <div class="s-actions">
        <!-- Batch actions (visible when items selected) -->
        <template v-if="selected.size > 0">
          <span class="batch-hint">已选 {{ selected.size }} 条</span>
          <button
            type="button"
            class="btn btn-xs btn-success"
            @click="batchEnable"
          >
            <Icon
              name="check"
              :size="12"
            />
            批量启用
          </button>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            @click="batchDisable"
          >
            <Icon
              name="ban"
              :size="12"
            />
            批量禁用
          </button>
          <button
            type="button"
            class="btn btn-xs btn-danger"
            @click="batchDelete"
          >
            <Icon
              name="trash"
              :size="12"
            />
            批量删除
          </button>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            @click="selected = new Set()"
          >
            取消选择
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            @click="openAdd"
          >
            <Icon
              name="plus"
              :size="12"
            />
            新增书源
          </button>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            @click="store.setAllEnabled(true)"
          >
            全部启用
          </button>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            @click="store.setAllEnabled(false)"
          >
            全部禁用
          </button>
          <button
            type="button"
            class="btn btn-xs btn-muted"
            :class="{ 'btn-active': checkerOpen }"
            :aria-expanded="checkerOpen"
            @click="checkerOpen = !checkerOpen"
          >
            <Icon
              name="activity"
              :size="12"
            />
            有效性检测
          </button>
        </template>
      </div>
    </div>

    <!-- Filter Pills Bar -->
    <div class="filter-bar">
      <div
        class="filter-group"
        role="group"
        aria-label="按启用状态筛选"
      >
        <button
          v-for="opt in STATUS_FILTER_OPTIONS"
          :key="opt.value"
          type="button"
          class="filter-pill"
          :class="{ active: statusFilter === opt.value }"
          @click="setStatusFilter(opt.value)"
        >
          {{ opt.label }}
          <span class="filter-count">{{ opt.count }}</span>
        </button>
      </div>

      <div
        v-if="hasCheckResults"
        class="filter-group"
        role="group"
        aria-label="按检测结果筛选"
      >
        <span class="filter-divider" />
        <button
          v-for="opt in CHECK_FILTER_OPTIONS"
          :key="opt.value"
          type="button"
          class="filter-pill"
          :class="[
            { active: checkFilter === opt.value },
            opt.tone ? `tone-${opt.tone}` : '',
          ]"
          @click="setCheckFilter(opt.value)"
        >
          {{ opt.label }}
          <span class="filter-count">{{ opt.count }}</span>
        </button>
      </div>
    </div>

    <!-- Checker bar (inline, above table) -->
    <div
      v-if="checkerOpen"
      class="check-bar"
    >
      <div
        v-if="httpWarning"
        class="check-http-warn"
      >
        <Icon
          name="alert-triangle"
          :size="13"
        />
        <span>
          当前为 HTTPS 浏览器直连模式，HTTP 书源会被自动跳过；本地运行自动走后端代理可检测全部书源。
        </span>
      </div>
      <div class="check-bar-row">
        <button
          type="button"
          class="channel-badge"
          title="前往系统设置切换测活通道"
          @click="store.activeTab = 'settings'"
        >
          <Icon
            :name="
              checker.effectiveMode.value === 'local-proxy'
                ? 'server'
                : 'globe'
            "
            :size="12"
          />
          {{ channelLabel }}
        </button>

        <template v-if="!checker.running.value && !checkDone">
          <input
            v-model="checker.keyword.value"
            type="text"
            class="check-input"
            placeholder="输入测试书名，如：斗破苍穹"
            aria-label="测试书名关键词"
            @keydown.enter="startCheck"
          />
          <label class="check-opt">
            <span>并发</span>
            <select
              v-model.number="checker.concurrency.value"
              aria-label="并发数"
            >
              <option
                v-for="n in [1, 3, 5, 10, 15]"
                :key="n"
                :value="n"
              >
                {{ n }}
              </option>
            </select>
          </label>
          <label class="check-opt">
            <span>超时 (s)</span>
            <select
              v-model.number="checker.timeout.value"
              aria-label="超时秒数"
            >
              <option
                v-for="n in [3, 5, 8, 10, 15, 20, 30]"
                :key="n"
                :value="n"
              >
                {{ n }}
              </option>
            </select>
          </label>
          <button
            type="button"
            class="btn btn-xs btn-primary"
            :disabled="!checker.keyword.value.trim()"
            @click="startCheck"
          >
            <Icon
              name="play"
              :size="12"
            />
            开始检测
          </button>
        </template>

        <template v-else>
          <div
            class="check-progress"
            role="progressbar"
            :aria-valuenow="checkProgress"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div
              class="check-progress-fill"
              :class="{ done: checkDone }"
              :style="{ width: checkProgress + '%' }"
            />
          </div>
          <div class="check-summary">
            <span class="cs-ok">
              <Icon
                name="check-circle"
                :size="12"
              />
              {{ checker.summary.value.ok }} 可达
            </span>
            <span
              v-if="checker.summary.value.unreachable > 0"
              class="cs-err"
            >
              <Icon
                name="x-circle"
                :size="12"
              />
              {{ checker.summary.value.unreachable }} 不可达
            </span>
            <span
              v-if="checker.summary.value.httpErr > 0"
              class="cs-http"
              title="服务器可达但搜索请求返回异常状态码，可能是防爬或搜索规则过期"
            >
              <Icon
                name="alert-triangle"
                :size="12"
              />
              {{ checker.summary.value.httpErr }} 异常
            </span>
            <span
              v-if="checker.summary.value.skip > 0"
              class="cs-skip"
            >
              {{ checker.summary.value.skip }} 跳过
            </span>
            <span
              v-if="checker.summary.value.interrupted > 0"
              class="cs-skip"
            >
              {{ checker.summary.value.interrupted }} 已中断
            </span>
            <span class="cs-total">/ {{ checker.summary.value.total }}</span>
          </div>
          <button
            v-if="checker.running.value"
            type="button"
            class="btn btn-xs btn-danger"
            @click="checker.stop()"
          >
            停止
          </button>
          <template v-else>
            <button
              v-if="checker.summary.value.unreachable > 0"
              type="button"
              class="btn btn-xs btn-danger"
              @click="askDisableUnreachable"
            >
              <Icon
                name="ban"
                :size="12"
              />
              禁用不可达 ({{ checker.summary.value.unreachable }})
            </button>
            <button
              type="button"
              class="btn btn-xs btn-muted"
              @click="rerunCheck"
            >
              <Icon
                name="refresh-cw"
                :size="12"
              />
              重新检测
            </button>
            <button
              type="button"
              class="btn btn-xs btn-muted"
              @click="clearCheck"
            >
              清除结果
            </button>
          </template>
        </template>

        <button
          type="button"
          class="check-bar-close"
          title="收起检测栏"
          aria-label="收起检测栏"
          @click="checkerOpen = false"
        >
          <Icon
            name="x"
            :size="13"
          />
        </button>
      </div>
      <div
        v-if="checker.effectiveMode.value === 'browser'"
        class="check-mode-note"
      >
        浏览器直连使用 no-cors 仅探测连通性，无法区分 403/404 与 200；启动本地服务可自动切换真实 HTTP 状态探测。
      </div>
    </div>

    <!-- Table -->
    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th class="th-check">
              <input
                type="checkbox"
                :checked="allPageSelected"
                :indeterminate="somePageSelected"
                aria-label="全选当前页书源"
                title="全选当前页"
                @change="toggleSelectPage"
              />
            </th>
            <th
              :class="sortClass('sourceName')"
              @click="setSort('sourceName')"
            >
              书源名称
            </th>
            <th
              :class="sortClass('sourceUrl')"
              @click="setSort('sourceUrl')"
            >
              网址
            </th>
            <th
              :class="sortClass('enable')"
              @click="setSort('enable')"
            >
              状态
            </th>
            <th
              v-if="hasCheckResults"
              class="th-check-result"
              :class="sortClass('checkResult')"
              @click="setSort('checkResult')"
            >
              检测结果
            </th>
            <th
              class="th-num"
              :class="sortClass('weight')"
              @click="setSort('weight')"
            >
              权重
            </th>
            <th
              :class="sortClass('lastModifyTime')"
              @click="setSort('lastModifyTime')"
            >
              修改时间
            </th>
            <th class="th-ops">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in pagedRows"
            :key="row._key"
            :class="{ 'row-selected': selected.has(row._key) }"
          >
            <td class="td-check">
              <input
                type="checkbox"
                :checked="selected.has(row._key)"
                :aria-label="`选择书源 ${row.sourceName}`"
                @change="toggleRow(row._key)"
              />
            </td>
            <td class="td-name">
              <button
                type="button"
                class="name-btn"
                :title="`编辑 ${row.sourceName}`"
                @click="openDetail(row._key)"
              >
                {{ row.sourceName }}
              </button>
            </td>
            <td class="td-url">
              <a
                v-if="row.sourceUrl"
                :href="row.sourceUrl"
                target="_blank"
                rel="noopener noreferrer"
                :title="row.sourceUrl"
              >
                {{ row.sourceUrl }}
              </a>
              <span
                v-else
                class="muted"
              >
                —
              </span>
            </td>
            <td>
              <span :class="['badge', row.enable ? 'badge-on' : 'badge-off']">
                {{ row.enable ? "启用" : "禁用" }}
              </span>
            </td>
            <td
              v-if="hasCheckResults"
              class="td-check-result"
            >
              <template v-if="checkMap.get(row._key)">
                <span
                  v-if="checkMap.get(row._key)!.status === 'checking'"
                  class="cr cr-checking"
                >
                  <span class="cr-spinner" />
                  检测中
                </span>
                <span
                  v-else-if="checkMap.get(row._key)!.status === 'pending'"
                  class="cr cr-pending"
                >
                  等待中
                </span>
                <span
                  v-else-if="checkMap.get(row._key)!.status === 'ok'"
                  class="cr cr-ok"
                  :title="checkMap.get(row._key)!.detail"
                >
                  <Icon
                    name="check-circle"
                    :size="12"
                  />
                  <span>{{ formatOkLabel(checkMap.get(row._key)!) }}</span>
                </span>
                <span
                  v-else-if="checkMap.get(row._key)!.status === 'skip'"
                  class="cr cr-skip"
                  :title="checkMap.get(row._key)!.detail"
                >
                  跳过
                </span>
                <span
                  v-else-if="checkMap.get(row._key)!.errKind === 'http'"
                  class="cr cr-http"
                  :title="`返回 ${checkMap.get(row._key)!.detail}，站点可能正常，需检查搜索规则或防爬`"
                >
                  <Icon
                    name="alert-triangle"
                    :size="12"
                  />
                  {{ checkMap.get(row._key)!.detail }}
                </span>
                <span
                  v-else-if="!checkMap.get(row._key)!.errKind"
                  class="cr cr-skip"
                >
                  已中断
                </span>
                <span
                  v-else
                  class="cr cr-err"
                  :title="checkMap.get(row._key)!.detail"
                >
                  <Icon
                    name="x-circle"
                    :size="12"
                  />
                  {{ checkMap.get(row._key)!.detail }}
                </span>
              </template>
              <span
                v-else
                class="cr cr-skip"
              >
                —
              </span>
            </td>
            <td class="td-num">{{ row.weight }}</td>
            <td class="td-date">{{ formatDate(row.lastModifyTime) }}</td>
            <td class="td-ops">
              <button
                type="button"
                class="switch"
                :class="{ on: row.enable }"
                :title="row.enable ? '点击禁用' : '点击启用'"
                :aria-label="`${row.enable ? '禁用' : '启用'}书源 ${row.sourceName}`"
                :aria-checked="row.enable"
                role="switch"
                @click="store.toggleSource(row._key)"
              >
                <span class="switch-thumb" />
              </button>
              <button
                type="button"
                class="row-icon-btn"
                title="编辑规则 JSON"
                :aria-label="`编辑书源 ${row.sourceName}`"
                @click="openDetail(row._key)"
              >
                <Icon
                  name="pencil"
                  :size="13"
                />
              </button>
              <button
                type="button"
                class="row-icon-btn"
                :disabled="checker.running.value || isRowChecking(row._key)"
                title="单条测活"
                :aria-label="`检测书源 ${row.sourceName}`"
                @click="checkOneRow(row)"
              >
                <span
                  v-if="isRowChecking(row._key)"
                  class="cr-spinner"
                />
                <Icon
                  v-else
                  name="activity"
                  :size="13"
                />
              </button>
              <button
                type="button"
                class="row-icon-btn danger-hover"
                title="删除该书源"
                :aria-label="`删除书源 ${row.sourceName}`"
                @click="confirmDelete(row._key, row.sourceName)"
              >
                <Icon
                  name="trash"
                  :size="13"
                />
              </button>
            </td>
          </tr>
          <tr v-if="filteredRows.length === 0">
            <td
              :colspan="hasCheckResults ? 8 : 7"
              class="empty"
            >
              <span>未找到匹配当前筛选条件的书源</span>
              <button
                v-if="search || statusFilter !== 'all' || checkFilter !== 'all'"
                type="button"
                class="btn btn-xs btn-muted empty-reset-btn"
                @click="resetAllFilters"
              >
                重置筛选
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Pagination -->
    <div class="pagination">
      <button
        type="button"
        class="btn btn-xs btn-muted"
        :disabled="page <= 1"
        @click="page--"
      >
        ‹ 上一页
      </button>
      <span class="page-info">
        {{ page }} / {{ totalPages }}（共 {{ filteredRows.length }} 条）
      </span>
      <button
        type="button"
        class="btn btn-xs btn-muted"
        :disabled="page >= totalPages"
        @click="page++"
      >
        下一页 ›
      </button>
      <div class="page-size-group">
        <span class="page-size-label">每页</span>
        <select
          v-model.number="pageSize"
          class="page-size-select"
          aria-label="每页显示条数"
          @change="onPageSizeChange"
        >
          <option :value="20">20</option>
          <option :value="50">50</option>
          <option :value="100">100</option>
        </select>
        <span class="page-size-label">条</span>
      </div>
    </div>
  </div>

  <!-- Detail Drawer: edit single source JSON -->
  <SourceDrawer
    v-model="detailKey"
    :title="detailTitle"
    :dirty="detailDirty"
    :before-close="beforeCloseDetail"
  >
    <div
      v-if="detailKey !== null"
      class="detail-editor-wrap"
    >
      <JsonEditor
        v-model="detailJson"
        class="detail-editor"
      />
      <div
        class="detail-status"
        :class="{ invalid: detailError }"
      >
        <Icon
          :name="detailError ? 'x-circle' : 'check-circle'"
          :size="13"
        />
        <span>
          {{ detailError ? `JSON 错误：${detailError}` : "JSON 格式有效" }}
        </span>
      </div>
    </div>
    <template #footer>
      <button
        type="button"
        class="btn btn-sm btn-muted"
        @click="requestCloseDetail"
      >
        取消
      </button>
      <button
        type="button"
        class="btn btn-sm btn-primary"
        :disabled="Boolean(detailError) || !detailDirty"
        @click="saveDetail"
      >
        保存修改
      </button>
    </template>
  </SourceDrawer>

  <!-- Add Drawer: new source form -->
  <SourceDrawer
    v-model="addOpen"
    title="新增书源"
  >
    <form
      id="add-source-form"
      class="add-form"
      @submit.prevent="saveAdd(false)"
    >
      <label class="form-row">
        <span>书源名称 <em>*</em></span>
        <input
          v-model.trim="addForm.sourceName"
          type="text"
          placeholder="如：起点中文网"
          required
        />
      </label>
      <label class="form-row">
        <span>书源网址 <em>*</em></span>
        <input
          v-model.trim="addForm.sourceUrl"
          type="url"
          placeholder="https://www.example.com"
          required
        />
        <span
          v-if="addUrlError"
          class="form-error"
        >
          {{ addUrlError }}
        </span>
      </label>
      <label class="form-row">
        <span>权重</span>
        <input
          v-model.number="addForm.weight"
          type="number"
          placeholder="0"
        />
      </label>
      <div class="form-row form-row-switch">
        <span>默认启用</span>
        <button
          type="button"
          class="switch"
          :class="{ on: addForm.enable }"
          role="switch"
          aria-label="默认启用"
          :aria-checked="addForm.enable"
          @click="addForm.enable = !addForm.enable"
        >
          <span class="switch-thumb" />
        </button>
      </div>
      <div class="form-hint">
        <Icon
          name="info"
          :size="14"
        />
        <span>
          创建后可点击「创建并编辑规则」或列表中任意书源名称，在代码编辑器中完善完整 XPath 规则。
        </span>
      </div>
    </form>
    <template #footer>
      <button
        type="button"
        class="btn btn-sm btn-muted"
        @click="addOpen = null"
      >
        取消
      </button>
      <button
        type="button"
        class="btn btn-sm btn-muted"
        @click="saveAdd(false)"
      >
        仅创建
      </button>
      <button
        type="button"
        class="btn btn-sm btn-primary"
        @click="saveAdd(true)"
      >
        创建并编辑规则
      </button>
    </template>
  </SourceDrawer>

  <!-- Delete / Discard confirmation -->
  <ConfirmDialog
    :open="confirmState.open"
    :title="confirmState.title"
    :message="confirmState.message"
    :confirm-text="confirmState.confirmText"
    :danger="confirmState.danger"
    @confirm="runConfirm"
    @cancel="confirmState.open = false"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { useEditorStore } from "@/stores/editor";
import { useSettingsStore } from "@/stores/settings";
import {
  useSourceChecker,
  type CheckResult,
} from "@/composables/useSourceChecker";
import { isValidHttpUrl } from "@/lib/utils";
import SourceDrawer from "@/components/SourceDrawer.vue";
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import JsonEditor from "@/components/JsonEditor.vue";
import Icon from "@/components/Icon.vue";
import type { BookSource, TablePageSize } from "@/lib/types";

type StatusFilter = "all" | "enabled" | "disabled";
type CheckFilter = "all" | "ok" | "unreachable" | "http" | "skip";
type SortKey = keyof BookSource | "checkResult";

const store = useEditorStore();
const settings = useSettingsStore();
const checkerOpen = ref(false);
const checker = useSourceChecker();

// Keep checker defaults synced when idle
watch(
  () => settings.checker.defaultKeyword,
  (kw) => {
    if (!checker.running.value && !checker.results.value.length) {
      checker.keyword.value = kw;
    }
  },
);
watch(
  () => settings.checker.concurrency,
  (val) => {
    if (!checker.running.value) checker.concurrency.value = val;
  },
);
watch(
  () => settings.checker.timeoutSec,
  (val) => {
    if (!checker.running.value) checker.timeout.value = val;
  },
);

const hasCheckResults = computed(() => checker.results.value.length > 0);
const checkMap = computed(
  () => new Map(checker.results.value.map((r) => [r.key, r])),
);
const checkDone = computed(
  () =>
    hasCheckResults.value &&
    !checker.running.value &&
    checker.summary.value.done >= checker.summary.value.total,
);
const checkProgress = computed(() => {
  const { done, total } = checker.summary.value;
  return total > 0 ? Math.round((done / total) * 100) : 0;
});
const httpWarning = computed(
  () =>
    checker.effectiveMode.value === "browser" &&
    location.protocol === "https:" &&
    store.sources.some((s) => s.sourceUrl.startsWith("http:")),
);

const channelLabel = computed(() => {
  if (checker.effectiveMode.value === "local-proxy") return "本地代理";
  if (checker.effectiveMode.value === "cf-worker") return "CF Worker";
  return "浏览器直连";
});

function formatOkLabel(r: CheckResult): string {
  const msText = typeof r.ms === "number" ? `${r.ms}ms` : "";
  if (r.httpStatus) return `${r.httpStatus} · ${msText}`;
  return msText || "可达";
}

function isRowChecking(key: string): boolean {
  return checkMap.value.get(key)?.status === "checking";
}

function startCheck() {
  if (!checker.keyword.value.trim() || checker.running.value) return;
  checker.start(store.sources);
}

async function checkOneRow(row: BookSource) {
  await checker.checkSingle(row);
}

function rerunCheck() {
  checkerOpen.value = true;
  checker.clear();
  checkFilter.value = "all";
}

function clearCheck() {
  checker.clear();
  checkFilter.value = "all";
  checkerOpen.value = false;
}

// ── Filters, Search, Sort, Pagination ────────────────────────
const search = ref("");
const statusFilter = ref<StatusFilter>("all");
const checkFilter = ref<CheckFilter>("all");
const sortKey = ref<SortKey>("sourceName");
const sortDir = ref<1 | -1>(1);
const page = ref(1);
const pageSize = ref<TablePageSize>(settings.editor.pageSize);
const selected = ref(new Set<string>());

watch(
  () => settings.editor.pageSize,
  (val) => {
    pageSize.value = val;
    page.value = 1;
  },
);

function onPageSizeChange() {
  settings.editor.pageSize = pageSize.value;
  resetPage();
}

const STATUS_FILTER_OPTIONS = computed(() => [
  { value: "all" as StatusFilter, label: "全部", count: store.sourceCount },
  {
    value: "enabled" as StatusFilter,
    label: "已启用",
    count: store.enabledCount,
  },
  {
    value: "disabled" as StatusFilter,
    label: "已禁用",
    count: store.sourceCount - store.enabledCount,
  },
]);

const CHECK_FILTER_OPTIONS = computed(() => {
  const s = checker.summary.value;
  return [
    { value: "all" as CheckFilter, label: "全部结果", count: s.total, tone: "" },
    { value: "ok" as CheckFilter, label: "可达", count: s.ok, tone: "ok" },
    {
      value: "unreachable" as CheckFilter,
      label: "不可达",
      count: s.unreachable,
      tone: "err",
    },
    {
      value: "http" as CheckFilter,
      label: "异常",
      count: s.httpErr,
      tone: "warn",
    },
    {
      value: "skip" as CheckFilter,
      label: "跳过",
      count: s.skip + s.interrupted,
      tone: "muted",
    },
  ];
});

function setStatusFilter(val: StatusFilter) {
  statusFilter.value = val;
  resetPage();
}

function setCheckFilter(val: CheckFilter) {
  checkFilter.value = val;
  resetPage();
}

function clearSearch() {
  search.value = "";
  resetPage();
}

function resetAllFilters() {
  search.value = "";
  statusFilter.value = "all";
  checkFilter.value = "all";
  resetPage();
}

function setSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 1 ? -1 : 1;
  } else {
    sortKey.value = key;
    sortDir.value = 1;
  }
  page.value = 1;
}

function sortClass(key: SortKey) {
  if (sortKey.value !== key) return "sortable";
  return sortDir.value === 1 ? "sortable sort-asc" : "sortable sort-desc";
}

function resetPage() {
  page.value = 1;
}

function checkResultRank(r: CheckResult | undefined): number {
  if (!r) return 999_999;
  if (r.status === "ok") return (r.ms ?? 0);
  if (r.status === "err" && r.errKind === "http") return 100_000 + (r.ms ?? 0);
  if (r.status === "err" && (r.errKind === "network" || r.errKind === "timeout"))
    return 200_000 + (r.ms ?? 0);
  if (r.status === "skip") return 300_000;
  if (r.status === "checking") return 400_000;
  return 500_000;
}

const filteredRows = computed(() => {
  const q = search.value.trim().toLowerCase();
  let rows = store.sources;

  if (statusFilter.value === "enabled") {
    rows = rows.filter((r) => r.enable);
  } else if (statusFilter.value === "disabled") {
    rows = rows.filter((r) => !r.enable);
  }

  if (hasCheckResults.value && checkFilter.value !== "all") {
    rows = rows.filter((r) => {
      const cr = checkMap.value.get(r._key);
      if (!cr) return false;
      if (checkFilter.value === "ok") return cr.status === "ok";
      if (checkFilter.value === "unreachable") {
        return (
          cr.status === "err" &&
          (cr.errKind === "network" || cr.errKind === "timeout")
        );
      }
      if (checkFilter.value === "http") {
        return cr.status === "err" && cr.errKind === "http";
      }
      if (checkFilter.value === "skip") {
        return cr.status === "skip" || (cr.status === "err" && !cr.errKind);
      }
      return true;
    });
  }

  if (q) {
    rows = rows.filter(
      (r) =>
        r.sourceName.toLowerCase().includes(q) ||
        r.sourceUrl.toLowerCase().includes(q),
    );
  }

  return [...rows].sort((a, b) => {
    if (sortKey.value === "checkResult") {
      const ra = checkResultRank(checkMap.value.get(a._key));
      const rb = checkResultRank(checkMap.value.get(b._key));
      return (ra - rb) * sortDir.value;
    }
    let av: unknown = a[sortKey.value];
    let bv: unknown = b[sortKey.value];
    if (typeof av === "boolean") av = av ? 1 : 0;
    if (typeof bv === "boolean") bv = bv ? 1 : 0;
    if ((av as number | string) < (bv as number | string))
      return -sortDir.value;
    if ((av as number | string) > (bv as number | string))
      return sortDir.value;
    return 0;
  });
});

const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredRows.value.length / pageSize.value)),
);

// 防止删空末页时 page > totalPages 造成假空态
watch(totalPages, (tp) => {
  if (page.value > tp) page.value = tp;
});

// 同步清理已删除书源的选中残留与检测结果
watch(
  () => store.sources.map((s) => s._key),
  (keys) => {
    const existing = new Set(keys);
    let dirty = false;
    const nextSel = new Set<string>();
    selected.value.forEach((k) => {
      if (existing.has(k)) nextSel.add(k);
      else dirty = true;
    });
    if (dirty) selected.value = nextSel;
    if (checker.results.value.some((r) => !existing.has(r.key))) {
      checker.results.value = checker.results.value.filter((r) =>
        existing.has(r.key),
      );
    }
  },
);

const pagedRows = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredRows.value.slice(start, start + pageSize.value);
});

const allPageSelected = computed(
  () =>
    pagedRows.value.length > 0 &&
    pagedRows.value.every((r) => selected.value.has(r._key)),
);
const somePageSelected = computed(
  () =>
    !allPageSelected.value &&
    pagedRows.value.some((r) => selected.value.has(r._key)),
);

function toggleRow(key: string) {
  const s = new Set(selected.value);
  if (s.has(key)) s.delete(key);
  else s.add(key);
  selected.value = s;
}

function toggleSelectPage() {
  const s = new Set(selected.value);
  if (allPageSelected.value) {
    pagedRows.value.forEach((r) => s.delete(r._key));
  } else {
    pagedRows.value.forEach((r) => s.add(r._key));
  }
  selected.value = s;
}

function batchEnable() {
  store.batchSetEnable([...selected.value], true);
  selected.value = new Set();
}

function batchDisable() {
  store.batchSetEnable([...selected.value], false);
  selected.value = new Set();
}

// ── Confirm Dialog Helper ────────────────────────────────────
const confirmState = ref({
  open: false,
  title: "",
  message: "",
  confirmText: "确认删除",
  danger: true,
  action: null as null | (() => void),
});

function askConfirm(
  title: string,
  message: string,
  action: () => void,
  confirmText = "确认删除",
  danger = true,
) {
  confirmState.value = {
    open: true,
    title,
    message,
    confirmText,
    danger,
    action,
  };
}

function runConfirm() {
  const fn = confirmState.value.action;
  confirmState.value.open = false;
  fn?.();
}

function askDisableUnreachable() {
  const keys = checker.unreachableKeys();
  if (keys.length === 0) return;
  askConfirm(
    "禁用不可达书源",
    `将禁用 ${keys.length} 条不可达书源（网络错误或超时）。搜索异常（如 HTTP 403/404）的书源不受影响，且可随时重新启用。`,
    () => {
      store.batchSetEnable(keys, false, true);
      store.toast(`已禁用 ${keys.length} 条不可达书源`, "ok");
    },
    "确认禁用",
    true,
  );
}

function batchDelete() {
  const keys = [...selected.value];
  if (keys.length === 0) return;
  askConfirm(
    "批量删除书源",
    `将删除选中的 ${keys.length} 条书源，此操作不可撤销。`,
    () => {
      store.batchDelete(keys);
      selected.value = new Set();
    },
    "确认删除",
    true,
  );
}

function confirmDelete(key: string, name: string) {
  askConfirm(
    "删除书源",
    `将删除书源「${name}」，此操作不可撤销。`,
    () => {
      store.deleteSource(key);
    },
    "确认删除",
    true,
  );
}

function formatDate(v: string | number | undefined): string {
  if (!v) return "—";
  let ms = typeof v === "number" ? v : Number(v);
  if (Number.isNaN(ms)) return String(v);
  if (ms < 1e11) ms *= 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString("zh-CN");
}

// ── Detail Drawer (with dirty check) ─────────────────────────
const detailKey = ref<string | null>(null);
const detailJson = ref("");
const detailInitialJson = ref("");

const detailTitle = computed(() => {
  if (!detailKey.value) return "";
  const s = store.sources.find((x) => x._key === detailKey.value);
  return s ? `编辑：${s.sourceName}` : "编辑书源";
});

const detailDirty = computed(
  () => detailKey.value !== null && detailJson.value !== detailInitialJson.value,
);

const detailError = computed(() => {
  if (!detailKey.value) return null;
  try {
    const parsed = JSON.parse(detailJson.value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return "书源规则必须为 JSON 对象";
    }
    return null;
  } catch (e) {
    return (e as Error).message;
  }
});

function openDetail(key: string) {
  const s = store.sources.find((x) => x._key === key);
  if (!s) return;
  const formatted = JSON.stringify(s._raw, null, 2);
  detailJson.value = formatted;
  detailInitialJson.value = formatted;
  detailKey.value = key;
}

function beforeCloseDetail(): boolean {
  if (!detailDirty.value) return true;
  askConfirm(
    "放弃未保存的修改？",
    "当前书源 JSON 存在未保存的改动，关闭抽屉将丢失这些修改。",
    () => {
      detailInitialJson.value = detailJson.value;
      detailKey.value = null;
    },
    "放弃修改",
    true,
  );
  return false;
}

function requestCloseDetail() {
  if (beforeCloseDetail()) {
    detailKey.value = null;
  }
}

function saveDetail() {
  if (!detailKey.value || detailError.value) return;
  try {
    const obj = JSON.parse(detailJson.value) as Record<string, unknown>;
    store.updateSource(detailKey.value, obj);
    detailInitialJson.value = detailJson.value;
    detailKey.value = null;
  } catch (e) {
    store.toast(`保存失败：${(e as Error).message}`, "err");
  }
}

// ── Add Drawer ───────────────────────────────────────────────
const addOpen = ref<null | true>(null);
const addForm = ref({
  sourceName: "",
  sourceUrl: "",
  weight: 0,
  enable: true,
});

const addUrlError = computed(() => {
  const url = addForm.value.sourceUrl.trim();
  if (!url) return "";
  return isValidHttpUrl(url) ? "" : "请输入以 http:// 或 https:// 开头的有效网址";
});

function openAdd() {
  addForm.value = { sourceName: "", sourceUrl: "", weight: 0, enable: true };
  addOpen.value = true;
}

function saveAdd(openEditorAfter: boolean) {
  const name = addForm.value.sourceName.trim();
  const url = addForm.value.sourceUrl.trim();
  if (!name || !url) {
    store.toast("书源名称和网址为必填项", "warn");
    return;
  }
  if (!isValidHttpUrl(url)) {
    store.toast("书源网址必须以 http:// 或 https:// 开头", "warn");
    return;
  }
  const newKey = store.addSource({
    sourceName: name,
    sourceUrl: url,
    weight: Number(addForm.value.weight) || 0,
    enable: addForm.value.enable,
    lastModifyTime: Math.floor(Date.now() / 1000),
  });
  addOpen.value = null;
  if (openEditorAfter) {
    openDetail(newKey);
  }
}
</script>

<style scoped>
.sources-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  gap: 0;
}

.s-toolbar {
  display: flex;
  align-items: center;
  gap: 10px 12px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.s-stats {
  font-size: 13px;
  color: var(--text2);
  flex-shrink: 0;
  white-space: nowrap;
}
.s-stats strong {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.s-stats strong.green {
  color: var(--green);
}
.s-stats strong.muted {
  color: var(--text3);
}
.s-stats-sep {
  color: var(--border-strong);
  margin: 0 3px;
}

.s-search-wrap {
  position: relative;
  flex: 1;
  min-width: 190px;
  max-width: 320px;
  display: flex;
  align-items: center;
}
.s-search-icon {
  position: absolute;
  left: 10px;
  color: var(--text3);
  pointer-events: none;
}
.s-search {
  width: 100%;
  height: 32px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 7px;
  color: var(--text);
  padding: 0 28px 0 30px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s;
}
.s-search:focus {
  border-color: var(--border-focus);
}
.s-search::placeholder {
  color: var(--text3);
}
.s-search-clear {
  position: absolute;
  right: 4px;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.s-search-clear:hover {
  background: var(--surface2);
  color: var(--text);
}

.s-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
  margin-left: auto;
}
.btn-active {
  border-color: var(--accent);
  color: var(--text);
  background: var(--accent-light);
}

/* Filter Pills Bar */
.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
  overflow-x: auto;
  flex-wrap: nowrap;
}
.filter-group {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}
.filter-divider {
  width: 1px;
  height: 16px;
  background: var(--border);
  margin: 0 4px;
}
.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface2);
  color: var(--text2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background 0.14s,
    border-color 0.14s,
    color 0.14s;
}
.filter-pill:hover {
  color: var(--text);
  border-color: var(--border-strong);
}
.filter-pill.active {
  background: var(--accent);
  color: var(--accent-fg);
  border-color: var(--accent);
}
.filter-pill.active .filter-count {
  opacity: 0.85;
}
.filter-pill.tone-ok:not(.active) {
  color: var(--green);
}
.filter-pill.tone-err:not(.active) {
  color: var(--red);
}
.filter-pill.tone-warn:not(.active) {
  color: var(--amber-text);
}
.filter-count {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0.78;
}

/* ── Inline checker bar ── */
.check-bar {
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  flex-shrink: 0;
}
.check-http-warn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--amber-text);
  background: var(--amber-soft);
  border-bottom: 1px solid var(--amber-border);
}
.check-bar-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 16px;
  flex-wrap: wrap;
}
.channel-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text2);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: border-color 0.14s, color 0.14s;
}
.channel-badge:hover {
  border-color: var(--border-focus);
  color: var(--text);
}
.check-mode-note {
  padding: 0 16px 8px;
  font-size: 11.5px;
  color: var(--text3);
  line-height: 1.45;
}
.check-input {
  flex: 1;
  min-width: 170px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  outline: none;
}
.check-input:focus {
  border-color: var(--border-focus);
}
.check-opt {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text2);
  white-space: nowrap;
}
.check-opt select {
  height: 30px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  outline: none;
}
.check-progress {
  flex: 1;
  min-width: 110px;
  height: 5px;
  background: var(--border);
  border-radius: 999px;
  overflow: hidden;
}
.check-progress-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 999px;
  transition: width 0.25s ease;
}
.check-progress-fill.done {
  background: var(--green);
}
.check-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  flex-wrap: wrap;
}
.check-summary > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}
.cs-ok {
  color: var(--green);
}
.cs-err {
  color: var(--red);
}
.cs-http {
  color: var(--amber-text);
  cursor: help;
}
.cs-skip {
  color: var(--text3);
}
.cs-total {
  color: var(--text2);
  font-weight: 400;
}
.check-bar-close {
  margin-left: auto;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text3);
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  flex-shrink: 0;
}
.check-bar-close:hover {
  background: var(--surface);
  color: var(--text);
}

/* ── Per-row check result cell ── */
.td-check-result {
  white-space: nowrap;
}
.cr {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.cr-ok {
  color: var(--green);
}
.cr-err {
  color: var(--red);
}
.cr-http {
  color: var(--amber-text);
  cursor: help;
}
.cr-skip,
.cr-pending {
  color: var(--text3);
}
.cr-checking {
  color: var(--blue);
}
.cr-spinner {
  width: 11px;
  height: 11px;
  border: 1.5px solid var(--border-strong);
  border-top-color: var(--blue);
  border-radius: 50%;
  animation: cr-spin 0.7s linear infinite;
  display: inline-block;
  flex-shrink: 0;
}
@keyframes cr-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ── Table ── */
.table-scroll {
  flex: 1;
  overflow: auto;
  min-height: 0;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
th {
  padding: 9px 14px;
  text-align: left;
  color: var(--text3);
  font-weight: 600;
  font-size: 12px;
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  white-space: nowrap;
  position: sticky;
  top: 0;
  z-index: 2;
  user-select: none;
}
th.th-num {
  text-align: right;
}
th.sortable {
  cursor: pointer;
}
th.sortable:hover {
  color: var(--text);
}
th.sort-asc::after {
  content: " ↑";
  color: var(--text);
}
th.sort-desc::after {
  content: " ↓";
  color: var(--text);
}

td {
  padding: 8px 14px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}
tr:last-child td {
  border-bottom: none;
}
tbody tr:hover td {
  background: var(--surface-hover);
}
tbody tr.row-selected td {
  background: var(--blue-soft);
}

.td-name {
  max-width: 210px;
}
.name-btn {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: none;
  background: transparent;
  padding: 2px 0;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  text-align: left;
  cursor: pointer;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color 0.14s, color 0.14s;
}
.name-btn:hover {
  text-decoration-color: var(--text2);
}

.td-url {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.td-url a {
  color: var(--text2);
  text-decoration: none;
  font-size: 12px;
  font-family: "JetBrains Mono", ui-monospace, monospace;
}
.td-url a:hover {
  color: var(--text);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.td-num {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--text2);
  white-space: nowrap;
}
.td-date {
  white-space: nowrap;
  color: var(--text3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.td-ops {
  display: flex;
  gap: 4px;
  white-space: nowrap;
  align-items: center;
}
.row-icon-btn {
  width: 30px;
  height: 30px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background 0.14s,
    color 0.14s;
}
.row-icon-btn:hover:not(:disabled) {
  background: var(--surface2);
  color: var(--text);
}
.row-icon-btn.danger-hover:hover:not(:disabled) {
  background: var(--red-soft);
  color: var(--red);
}
.row-icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.muted {
  color: var(--text3);
}
.empty {
  text-align: center;
  color: var(--text3);
  padding: 36px 16px;
}
.empty-reset-btn {
  margin-left: 10px;
}

.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}
.badge-on {
  background: var(--green-soft);
  color: var(--green);
  border: 1px solid var(--green-border);
}
.badge-off {
  background: var(--surface2);
  color: var(--text3);
  border: 1px solid var(--border);
}

/* Switch */
.switch {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background: var(--surface2);
  cursor: pointer;
  padding: 0;
  transition:
    background 0.16s,
    border-color 0.16s;
  flex-shrink: 0;
  margin-right: 4px;
}
.switch-thumb {
  position: absolute;
  top: 1.5px;
  left: 2px;
  width: 15px;
  height: 15px;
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
  transform: translateX(13px);
}

/* Pagination */
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 9px 14px;
  border-top: 1px solid var(--border);
  background: var(--surface2);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.page-info {
  font-size: 12.5px;
  color: var(--text2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.page-size-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.page-size-label {
  font-size: 12.5px;
  color: var(--text3);
  white-space: nowrap;
}
.page-size-select {
  height: 28px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
  outline: none;
}
.page-size-select:focus {
  border-color: var(--border-focus);
}

.th-check,
.td-check {
  width: 38px;
  text-align: center;
  padding: 0 8px;
}
.th-check input,
.td-check input {
  width: 15px;
  height: 15px;
  cursor: pointer;
  accent-color: var(--accent);
}

.batch-hint {
  font-size: 12px;
  color: var(--text2);
  font-weight: 500;
  margin-right: 2px;
  white-space: nowrap;
}

/* Detail & Add Drawer inner */
.detail-editor-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: calc(100vh - 165px);
  height: calc(100dvh - 165px);
}
.detail-editor {
  flex: 1;
  min-height: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.detail-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--green);
  padding: 0 2px;
}
.detail-status.invalid {
  color: var(--red);
}

.add-form {
  display: flex;
  flex-direction: column;
  gap: 15px;
}
.form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--text2);
}
.form-row span em {
  color: var(--red);
  font-style: normal;
}
.form-row input {
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--bg);
  color: var(--text);
  font-size: 13.5px;
  outline: none;
  transition: border-color 0.16s, background 0.16s;
}
.form-row input:focus {
  border-color: var(--border-focus);
  background: var(--surface);
}
.form-error {
  font-size: 12px;
  color: var(--red);
}
.form-row-switch {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.form-hint {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text2);
  padding: 10px 12px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 8px;
}
.form-hint :deep(svg) {
  margin-top: 2px;
  color: var(--text3);
}

@media (max-width: 768px) {
  .s-toolbar {
    padding: 10px 12px;
    gap: 8px;
  }
  .s-search-wrap {
    max-width: none;
    min-width: 0;
    flex-basis: 100%;
    order: 2;
  }
  .s-actions {
    margin-left: 0;
    order: 3;
    width: 100%;
  }
  .filter-bar {
    padding: 6px 12px;
  }
  .check-bar-row {
    padding: 8px 12px;
  }
  td,
  th {
    padding: 8px 10px;
  }
  .row-icon-btn {
    width: 34px;
    height: 34px;
  }
  .pagination {
    gap: 6px;
    padding: 8px 10px;
  }
}
</style>
