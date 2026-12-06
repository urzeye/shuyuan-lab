import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { xbs2json, json2xbs } from "@/lib/xxtea";
import { downloadBlob, formatBytes } from "@/lib/utils";
import type {
  BookSource,
  EditorTab,
  SyncState,
  ToastItem,
  ToastType,
} from "@/lib/types";

let toastId = 0;

export function normalizeEnable(v: unknown): boolean {
  if (v === false || v === 0) return false;
  if (typeof v === "string") {
    const trimmed = v.trim().toLowerCase();
    if (trimmed === "0" || trimmed === "false") return false;
  }
  return true;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isSingleBookSourceObject(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length === 0) return false;
  const sourceFieldHits = [
    "sourceName",
    "sourceUrl",
    "searchBook",
    "bookDetail",
    "chapterList",
    "chapterContent",
    "miniAppVersion",
  ].filter((k) => k in obj).length;
  if (sourceFieldHits >= 2) return true;
  if (
    "sourceName" in obj &&
    typeof obj.sourceName === "string" &&
    ("sourceUrl" in obj || "enable" in obj)
  ) {
    return true;
  }
  return false;
}

function toBookSource(key: string, raw: Record<string, unknown>): BookSource {
  const enable = normalizeEnable(raw.enable);
  return {
    _key: key,
    sourceName:
      typeof raw.sourceName === "string" && raw.sourceName.trim()
        ? raw.sourceName
        : key,
    sourceUrl: typeof raw.sourceUrl === "string" ? raw.sourceUrl : "",
    enable,
    weight: Number(raw.weight ?? 0) || 0,
    lastModifyTime: (raw.lastModifyTime as string | number) || "",
    _raw: raw,
  };
}

export const useEditorStore = defineStore("editor", () => {
  // ── State ──────────────────────────────────────────
  const xbsBuffer = ref<ArrayBuffer | null>(null);
  const xbsFileName = ref("output");
  const jsonText = ref("");
  const jsonFileName = ref("output");
  const sources = ref<BookSource[]>([]);
  const toasts = ref<ToastItem[]>([]);
  const isConverting = ref(false);
  const isDemoLoading = ref(false);
  const activeTab = ref<EditorTab>("editor");
  const syncState = ref<SyncState>("empty");
  const syncError = ref<string | null>(null);

  let syncTimer: ReturnType<typeof setTimeout> | null = null;

  // ── Computed ───────────────────────────────────────
  const xbsSize = computed(() =>
    xbsBuffer.value ? formatBytes(xbsBuffer.value.byteLength) : null,
  );
  // Avoid re-encoding full UTF-8 buffer on every single keystroke if huge; still accurate for normal files
  const jsonSize = computed(() => {
    const text = jsonText.value;
    if (!text) return null;
    if (text.length > 200_000) {
      return formatBytes(new Blob([text]).size);
    }
    return formatBytes(new TextEncoder().encode(text).length);
  });
  const sourceCount = computed(() => sources.value.length);
  const enabledCount = computed(
    () => sources.value.filter((s) => s.enable).length,
  );

  // ── Toast ──────────────────────────────────────────
  function toast(msg: string, type: ToastType = "ok", duration = 3600) {
    const id = ++toastId;
    toasts.value.push({ id, msg, type, duration });
    if (toasts.value.length > 5) {
      toasts.value.shift();
    }
  }

  function dismissToast(id: number) {
    const idx = toasts.value.findIndex((t) => t.id === id);
    if (idx >= 0) toasts.value.splice(idx, 1);
  }

  // ── Parse & Sync ───────────────────────────────────
  function parseSources(parsed: unknown): boolean {
    if (Array.isArray(parsed)) {
      const usedKeys = new Set<string>();
      const list: BookSource[] = [];
      parsed.forEach((item, idx) => {
        if (!isPlainRecord(item)) return;
        const baseName =
          typeof item.sourceName === "string" && item.sourceName.trim()
            ? item.sourceName.trim()
            : `source-${idx + 1}`;
        let key = baseName;
        let suffix = 2;
        while (usedKeys.has(key)) {
          key = `${baseName}-${suffix++}`;
        }
        usedKeys.add(key);
        list.push(toBookSource(key, item));
      });
      sources.value = list;
      return true;
    }

    if (!isPlainRecord(parsed)) {
      return false;
    }

    if (isSingleBookSourceObject(parsed)) {
      const key =
        typeof parsed.sourceName === "string" && parsed.sourceName.trim()
          ? parsed.sourceName.trim()
          : "未命名书源";
      sources.value = [toBookSource(key, parsed)];
      return true;
    }

    const list: BookSource[] = [];
    for (const [k, v] of Object.entries(parsed)) {
      if (!isPlainRecord(v)) continue;
      list.push(toBookSource(k, v));
    }
    sources.value = list;
    return true;
  }

  function syncSourcesToJson() {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    const obj: Record<string, unknown> = {};
    sources.value.forEach((s) => {
      obj[s._key] = s._raw;
    });
    jsonText.value = JSON.stringify(obj, null, 2);
    syncState.value = sources.value.length > 0 ? "synced" : "empty";
    syncError.value = null;
  }

  function syncJsonToSources(): boolean {
    const text = jsonText.value.trim();
    if (!text) {
      sources.value = [];
      syncState.value = "empty";
      syncError.value = null;
      return true;
    }
    try {
      const parsed = JSON.parse(text);
      const ok = parseSources(parsed);
      if (!ok) {
        syncState.value = "invalid";
        syncError.value = "根节点需为书源对象或数组";
        return false;
      }
      syncState.value = "synced";
      syncError.value = null;
      return true;
    } catch (err) {
      syncState.value = "invalid";
      syncError.value = (err as Error).message;
      return false;
    }
  }

  function setJsonText(text: string) {
    jsonText.value = text;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      syncJsonToSources();
    }, 300);
  }

  function flushJsonSync(): boolean {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    return syncJsonToSources();
  }

  // ── Load files ─────────────────────────────────────
  function loadXbsFile(file: File) {
    const baseName = file.name.replace(/\.xbs$/i, "") || "output";
    const reader = new FileReader();
    reader.onerror = () => {
      toast(`读取文件「${file.name}」失败，请重试`, "err");
    };
    reader.onload = (e) => {
      const buf = e.target?.result;
      if (!(buf instanceof ArrayBuffer)) {
        toast(`无法读取 ${file.name}`, "err");
        return;
      }
      isConverting.value = true;
      const t0 = performance.now();
      try {
        const json = xbs2json(buf);
        const parsed = JSON.parse(json);
        const formatted = JSON.stringify(parsed, null, 2);
        xbsBuffer.value = buf;
        xbsFileName.value = baseName;
        jsonFileName.value = baseName;
        jsonText.value = formatted;
        parseSources(parsed);
        syncState.value = sources.value.length > 0 ? "synced" : "empty";
        syncError.value = null;
        const ms = Math.round(performance.now() - t0);
        toast(`解密成功 · ${sourceCount.value} 个书源 · ${ms}ms`, "ok");
      } catch (err) {
        toast((err as Error).message, "err");
      } finally {
        isConverting.value = false;
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function loadJsonFile(file: File) {
    const baseName = file.name.replace(/\.json$/i, "") || "output";
    const reader = new FileReader();
    reader.onerror = () => {
      toast(`读取文件「${file.name}」失败，请重试`, "err");
    };
    reader.onload = (e) => {
      try {
        const text = String(e.target?.result ?? "");
        const parsed = JSON.parse(text);
        if (!parseSources(parsed)) {
          toast("JSON 结构不是有效的书源对象或数组", "err");
          return;
        }
        jsonFileName.value = baseName;
        xbsFileName.value = baseName;
        // 保持标准字典形态或原结构清晰格式化
        jsonText.value = JSON.stringify(parsed, null, 2);
        xbsBuffer.value = null;
        syncState.value = sources.value.length > 0 ? "synced" : "empty";
        syncError.value = null;
        toast(`已载入 ${file.name} · ${sourceCount.value} 个书源`, "ok");
      } catch (err) {
        toast(`JSON 解析失败: ${(err as Error).message}`, "err");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  async function loadDemoSources() {
    if (isDemoLoading.value) return;
    isDemoLoading.value = true;
    try {
      const mod = await import("../../demo.json");
      const data = mod.default as Record<string, unknown>;
      if (!parseSources(data)) {
        toast("示例书源数据格式异常", "err");
        return;
      }
      jsonFileName.value = "demo";
      xbsFileName.value = "demo";
      jsonText.value = JSON.stringify(data, null, 2);
      xbsBuffer.value = null;
      syncState.value = "synced";
      syncError.value = null;
      toast(`已载入示例书源 · 共 ${sourceCount.value} 条`, "ok");
    } catch (err) {
      toast(`载入示例书源失败: ${(err as Error).message}`, "err");
    } finally {
      isDemoLoading.value = false;
    }
  }

  // ── Convert ────────────────────────────────────────
  function convertXbs2Json(): boolean {
    if (!xbsBuffer.value) {
      toast("请先导入 XBS 文件", "err");
      return false;
    }
    isConverting.value = true;
    const t0 = performance.now();
    try {
      const json = xbs2json(xbsBuffer.value);
      const parsed = JSON.parse(json);
      jsonText.value = JSON.stringify(parsed, null, 2);
      jsonFileName.value = xbsFileName.value;
      parseSources(parsed);
      syncState.value = sources.value.length > 0 ? "synced" : "empty";
      syncError.value = null;
      const ms = Math.round(performance.now() - t0);
      toast(`解密成功 · ${sourceCount.value} 个书源 · ${ms}ms`, "ok");
      return true;
    } catch (err) {
      toast((err as Error).message, "err");
      return false;
    } finally {
      isConverting.value = false;
    }
  }

  function convertJson2Xbs(): boolean {
    if (!jsonText.value.trim()) {
      toast("JSON 内容为空", "err");
      return false;
    }
    isConverting.value = true;
    const t0 = performance.now();
    try {
      JSON.parse(jsonText.value); // validate
      const encrypted = json2xbs(jsonText.value);
      xbsBuffer.value = encrypted.buffer.slice(0) as ArrayBuffer;
      xbsFileName.value = jsonFileName.value || "output";
      const ms = Math.round(performance.now() - t0);
      toast(`加密成功 · ${formatBytes(encrypted.length)} · ${ms}ms`, "ok");
      return true;
    } catch (err) {
      toast(`JSON 校验或加密失败: ${(err as Error).message}`, "err");
      return false;
    } finally {
      isConverting.value = false;
    }
  }

  // ── Download ───────────────────────────────────────
  function downloadXbs() {
    if (!jsonText.value.trim()) {
      toast("没有 JSON 内容可供导出为 XBS", "err");
      return;
    }
    const ok = convertJson2Xbs();
    if (!ok || !xbsBuffer.value) {
      return;
    }
    downloadBlob(
      xbsBuffer.value,
      `${xbsFileName.value || "output"}.xbs`,
      "application/octet-stream",
    );
  }

  function downloadJson() {
    if (!jsonText.value.trim()) {
      toast("没有 JSON 内容可下载", "err");
      return;
    }
    downloadBlob(
      jsonText.value,
      `${jsonFileName.value || "output"}.json`,
      "application/json",
    );
  }

  function buildEnabledDictionary(): Record<string, unknown> | null {
    const enabled = sources.value.filter((s) => s.enable);
    if (enabled.length === 0) {
      toast("没有启用的书源", "warn");
      return null;
    }
    return Object.fromEntries(enabled.map((s) => [s._key, s._raw]));
  }

  function downloadJsonEnabled() {
    flushJsonSync();
    const dict = buildEnabledDictionary();
    if (!dict) return;
    const count = Object.keys(dict).length;
    const text = JSON.stringify(dict, null, 2);
    downloadBlob(
      text,
      `${jsonFileName.value || "sources"}-enabled.json`,
      "application/json",
    );
    toast(`已导出 ${count} 个启用书源 (JSON)`, "ok");
  }

  function downloadXbsEnabled() {
    flushJsonSync();
    const dict = buildEnabledDictionary();
    if (!dict) return;
    const count = Object.keys(dict).length;
    const text = JSON.stringify(dict);
    isConverting.value = true;
    try {
      const encrypted = json2xbs(text);
      downloadBlob(
        encrypted.buffer.slice(0) as ArrayBuffer,
        `${jsonFileName.value || "sources"}-enabled.xbs`,
        "application/octet-stream",
      );
      toast(`已导出 ${count} 个启用书源 (XBS)`, "ok");
    } catch (err) {
      toast(`加密失败: ${(err as Error).message}`, "err");
    } finally {
      isConverting.value = false;
    }
  }

  // ── Format & Clear ─────────────────────────────────
  function formatJson() {
    if (!jsonText.value.trim()) return;
    try {
      const parsed = JSON.parse(jsonText.value);
      jsonText.value = JSON.stringify(parsed, null, 2);
      parseSources(parsed);
      syncState.value = sources.value.length > 0 ? "synced" : "empty";
      syncError.value = null;
      toast("格式化成功", "ok");
    } catch (e) {
      syncState.value = "invalid";
      syncError.value = (e as Error).message;
      toast("JSON 格式错误: " + (e as Error).message, "err");
    }
  }

  function clearAll() {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    xbsBuffer.value = null;
    jsonText.value = "";
    sources.value = [];
    xbsFileName.value = "output";
    jsonFileName.value = "output";
    syncState.value = "empty";
    syncError.value = null;
    toast("已清空编辑器内容", "info");
  }

  // ── Sources CRUD & Atomic Batch Ops ────────────────
  function toggleSource(key: string) {
    const s = sources.value.find((x) => x._key === key);
    if (!s) return;
    s.enable = !s.enable;
    s._raw.enable = s.enable ? 1 : 0;
    syncSourcesToJson();
  }

  function deleteSource(key: string) {
    const idx = sources.value.findIndex((x) => x._key === key);
    if (idx < 0) return;
    sources.value.splice(idx, 1);
    syncSourcesToJson();
    toast("已删除书源", "info");
  }

  function setAllEnabled(val: boolean) {
    if (sources.value.length === 0) return;
    const numVal = val ? 1 : 0;
    sources.value.forEach((s) => {
      s.enable = val;
      s._raw.enable = numVal;
    });
    syncSourcesToJson();
    toast(
      val
        ? `已启用全部 ${sourceCount.value} 个书源`
        : `已禁用全部 ${sourceCount.value} 个书源`,
      "ok",
    );
  }

  function setSourceEnabled(key: string, val: boolean) {
    const s = sources.value.find((x) => x._key === key);
    if (!s) return;
    s.enable = val;
    s._raw.enable = val ? 1 : 0;
    syncSourcesToJson();
  }

  function batchSetEnable(keys: string[], enabled: boolean, silent = false): number {
    const keySet = new Set(keys);
    if (keySet.size === 0) return 0;
    const numVal = enabled ? 1 : 0;
    let changed = 0;
    sources.value.forEach((s) => {
      if (keySet.has(s._key)) {
        s.enable = enabled;
        s._raw.enable = numVal;
        changed++;
      }
    });
    if (changed > 0) {
      syncSourcesToJson();
      if (!silent) {
        toast(
          enabled
            ? `已批量启用 ${changed} 条书源`
            : `已批量禁用 ${changed} 条书源`,
          "ok",
        );
      }
    }
    return changed;
  }

  function batchDelete(keys: string[]): number {
    const keySet = new Set(keys);
    if (keySet.size === 0) return 0;
    const before = sources.value.length;
    sources.value = sources.value.filter((s) => !keySet.has(s._key));
    const removed = before - sources.value.length;
    if (removed > 0) {
      syncSourcesToJson();
      toast(`已批量删除 ${removed} 条书源`, "info");
    }
    return removed;
  }

  function updateSource(key: string, raw: Record<string, unknown>) {
    const s = sources.value.find((x) => x._key === key);
    if (!s) return;
    const enable =
      "enable" in raw ? normalizeEnable(raw.enable) : s.enable;
    const normalizedRaw: Record<string, unknown> = {
      ...raw,
      enable: enable ? 1 : 0,
    };
    s._raw = normalizedRaw;
    s.sourceName =
      typeof normalizedRaw.sourceName === "string" &&
      normalizedRaw.sourceName.trim()
        ? normalizedRaw.sourceName
        : s.sourceName;
    s.sourceUrl = String(normalizedRaw.sourceUrl ?? s.sourceUrl);
    s.enable = enable;
    s.weight = Number(normalizedRaw.weight ?? s.weight) || 0;
    s.lastModifyTime =
      (normalizedRaw.lastModifyTime as string | number) ?? s.lastModifyTime;
    syncSourcesToJson();
    toast("已保存书源修改", "ok");
  }

  function addSource(data: {
    sourceName: string;
    sourceUrl: string;
    weight: number;
    enable: boolean;
    lastModifyTime: number;
  }): string {
    const baseKey = data.sourceName.trim() || `new-${Date.now()}`;
    let key = baseKey;
    let suffix = 2;
    while (sources.value.some((s) => s._key === key)) {
      key = `${baseKey}-${suffix++}`;
    }
    const raw: Record<string, unknown> = {
      sourceName: data.sourceName,
      sourceUrl: data.sourceUrl,
      weight: String(data.weight ?? 0),
      enable: data.enable ? 1 : 0,
      lastModifyTime: String(data.lastModifyTime),
    };
    sources.value.unshift({
      _key: key,
      sourceName: data.sourceName,
      sourceUrl: data.sourceUrl,
      enable: data.enable,
      weight: Number(data.weight ?? 0) || 0,
      lastModifyTime: data.lastModifyTime,
      _raw: raw,
    });
    syncSourcesToJson();
    toast(`已创建书源「${data.sourceName}」`, "ok");
    return key;
  }

  /** Add a source from a raw Record (e.g., AI-generated) */
  function addSourceRaw(raw: Record<string, unknown>): string {
    const sourceName = String(raw.sourceName ?? "未命名书源");
    const sourceUrl = String(raw.sourceUrl ?? "");
    let key = sourceName || `new-${Date.now()}`;
    let suffix = 2;
    while (sources.value.some((source) => source._key === key)) {
      key = `${sourceName || "new"}-${suffix++}`;
    }
    const enable = normalizeEnable(raw.enable);
    const normalizedRaw: Record<string, unknown> = {
      ...raw,
      enable: enable ? 1 : 0,
    };
    sources.value.unshift({
      _key: key,
      sourceName,
      sourceUrl,
      enable,
      weight: Number(raw.weight ?? 0) || 0,
      lastModifyTime: (raw.lastModifyTime as string | number) ?? "",
      _raw: normalizedRaw,
    });
    syncSourcesToJson();
    toast(`已添加书源「${sourceName}」`, "ok");
    return key;
  }

  return {
    xbsBuffer,
    xbsFileName,
    jsonText,
    jsonFileName,
    sources,
    toasts,
    isConverting,
    isDemoLoading,
    activeTab,
    syncState,
    syncError,
    xbsSize,
    jsonSize,
    sourceCount,
    enabledCount,
    toast,
    dismissToast,
    loadXbsFile,
    loadJsonFile,
    loadDemoSources,
    convertXbs2Json,
    convertJson2Xbs,
    downloadXbs,
    downloadJson,
    downloadXbsEnabled,
    downloadJsonEnabled,
    formatJson,
    clearAll,
    parseSources,
    syncSourcesToJson,
    syncJsonToSources,
    setJsonText,
    flushJsonSync,
    toggleSource,
    deleteSource,
    setAllEnabled,
    setSourceEnabled,
    batchSetEnable,
    batchDelete,
    updateSource,
    addSource,
    addSourceRaw,
  };
});
