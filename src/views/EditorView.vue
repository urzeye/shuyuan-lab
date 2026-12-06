<template>
  <div class="editor-view">
    <!-- Upload area (shown when no files loaded) -->
    <div
      v-if="!store.jsonText"
      class="upload-area"
    >
      <div class="upload-grid">
        <DropZone
          accept=".xbs"
          icon="file-lock"
          title="导入 XBS"
          sub="自动解密并展示为可编辑 JSON"
          @file="store.loadXbsFile"
        />
        <div
          class="upload-or"
          aria-hidden="true"
        >
          或
        </div>
        <DropZone
          accept=".json"
          icon="file-json"
          title="导入 JSON"
          sub="加载现有明文书源 JSON"
          @file="store.loadJsonFile"
        />
      </div>

      <div class="demo-bar">
        <button
          type="button"
          class="btn btn-sm btn-muted"
          :disabled="store.isDemoLoading"
          @click="store.loadDemoSources()"
        >
          <Icon
            name="sparkles"
            :size="14"
          />
          {{
            store.isDemoLoading
              ? "正在载入示例书源…"
              : "载入示例书源（demo.json）"
          }}
        </button>
        <button
          type="button"
          class="btn btn-sm btn-ghost"
          @click="store.activeTab = 'ai'"
        >
          <Icon
            name="bot"
            :size="14"
          />
          用 AI 生成新书源
        </button>
      </div>

      <p class="upload-hint">
        拖拽文件到上方卡片，或按回车选择 · 加解密均在浏览器本地完成，不会上传书源文件
      </p>
    </div>

    <!-- Editor panel -->
    <div
      v-else
      class="panels"
    >
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title-wrap">
            <span class="panel-label">
              <Icon
                name="braces"
                :size="14"
              />
              书源内容 JSON
            </span>
            <span
              v-if="store.jsonSize"
              class="panel-meta"
            >
              {{ store.jsonFileName }}.json · {{ store.jsonSize }}
            </span>
            <span
              class="sync-badge"
              :class="`sync-${store.syncState}`"
              :title="store.syncError || undefined"
            >
              <Icon
                :name="
                  store.syncState === 'synced'
                    ? 'check-circle'
                    : store.syncState === 'invalid'
                      ? 'x-circle'
                      : 'info'
                "
                :size="12"
              />
              <template v-if="store.syncState === 'synced'">
                已同步 {{ store.sourceCount }} 条书源
              </template>
              <template v-else-if="store.syncState === 'invalid'">
                JSON 语法错误，暂未同步到表格
              </template>
              <template v-else>
                内容为空
              </template>
            </span>
          </div>

          <div class="panel-acts">
            <button
              type="button"
              class="btn btn-xs btn-muted"
              :class="{ 'is-active': settings.editor.wordWrap }"
              :aria-pressed="settings.editor.wordWrap"
              title="切换自动换行"
              @click="settings.editor.wordWrap = !settings.editor.wordWrap"
            >
              <Icon
                name="wrap-text"
                :size="13"
              />
              换行
            </button>
            <button
              type="button"
              class="btn btn-xs btn-muted"
              title="复制全部 JSON"
              @click="copyAllJson"
            >
              <Icon
                :name="copied ? 'check' : 'copy'"
                :size="13"
              />
              {{ copied ? "已复制" : "复制" }}
            </button>
            <button
              type="button"
              class="btn btn-xs btn-muted"
              title="格式化并校验 JSON"
              @click="store.formatJson()"
            >
              <Icon
                name="sparkles"
                :size="13"
              />
              格式化
            </button>
            <button
              type="button"
              class="btn btn-xs btn-ghost danger-hover"
              title="清空当前内容"
              aria-label="清空当前内容"
              @click="clearConfirmOpen = true"
            >
              <Icon
                name="trash"
                :size="13"
              />
              清空
            </button>
          </div>
        </div>
        <JsonEditor
          v-model="jsonTextProxy"
          class="flex-fill"
        />
      </div>
    </div>

    <ConfirmDialog
      :open="clearConfirmOpen"
      title="清空编辑器内容"
      message="将清空当前编辑的 JSON 及已解析的书源列表，未导出的修改将会丢失。"
      confirm-text="确认清空"
      :danger="true"
      @confirm="confirmClear"
      @cancel="clearConfirmOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useEditorStore } from "@/stores/editor";
import { useSettingsStore } from "@/stores/settings";
import { copyText } from "@/lib/utils";
import DropZone from "@/components/DropZone.vue";
import JsonEditor from "@/components/JsonEditor.vue";
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import Icon from "@/components/Icon.vue";

const store = useEditorStore();
const settings = useSettingsStore();

const copied = ref(false);
const clearConfirmOpen = ref(false);

const jsonTextProxy = computed({
  get: () => store.jsonText,
  set: (v) => {
    store.setJsonText(v);
  },
});

async function copyAllJson() {
  const ok = await copyText(store.jsonText);
  if (ok) {
    copied.value = true;
    store.toast("已复制 JSON 到剪贴板", "ok");
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } else {
    store.toast("复制失败，请检查剪贴板权限", "err");
  }
}

function confirmClear() {
  clearConfirmOpen.value = false;
  store.clearAll();
}
</script>

<style scoped>
.editor-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

/* Upload landing */
.upload-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 32px 20px;
  overflow-y: auto;
}
.upload-grid {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  max-width: 680px;
}
.upload-grid > :first-child,
.upload-grid > :last-child {
  flex: 1;
}
.upload-or {
  color: var(--text3);
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}
.demo-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}
.upload-hint {
  font-size: 12.5px;
  color: var(--text3);
  text-align: center;
  line-height: 1.6;
}

/* Panels layout */
.panels {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--border);
  background: var(--surface);
  border-radius: 12px;
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.panel-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex-wrap: wrap;
}
.panel-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
  flex-shrink: 0;
}
.panel-meta {
  font-size: 12px;
  color: var(--text3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.sync-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text2);
  white-space: nowrap;
}
.sync-badge.sync-synced {
  color: var(--green);
  background: var(--green-soft);
  border-color: var(--green-border);
}
.sync-badge.sync-invalid {
  color: var(--red);
  background: var(--red-soft);
  border-color: var(--red-border);
}

.panel-acts {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.panel-acts .is-active {
  border-color: var(--accent);
  color: var(--text);
  background: var(--accent-light);
}

.flex-fill {
  flex: 1;
  min-height: 0;
}

@media (max-width: 720px) {
  .upload-grid {
    flex-direction: column;
  }
  .upload-grid > :first-child,
  .upload-grid > :last-child {
    flex: none;
    width: 100%;
    max-width: 340px;
  }
}
</style>
