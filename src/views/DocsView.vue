<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { marked } from "marked";
import mdContent from "../../香色闺阁书源规则.md?raw";
import { copyText } from "@/lib/utils";
import Icon from "@/components/Icon.vue";

marked.setOptions({
  gfm: true,
  breaks: false,
});

const htmlContent = computed(() => marked(mdContent) as string);

interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

const scrollRef = ref<HTMLElement>();
const toc = ref<TocItem[]>([]);
const activeId = ref("");
const tocQuery = ref("");
const mobileTocOpen = ref(false);

const filteredToc = computed(() => {
  const q = tocQuery.value.trim().toLowerCase();
  if (!q) return toc.value;
  return toc.value.filter((item) => item.text.toLowerCase().includes(q));
});

const activeHeadingText = computed(() => {
  const found = toc.value.find((item) => item.id === activeId.value);
  return found?.text || toc.value[0]?.text || "文档目录";
});

function buildTocAndEnhance() {
  const root = scrollRef.value?.querySelector(".docs-article");
  if (!root) return;

  // 1. 构建 H2 + H3 目录
  const headings = [...root.querySelectorAll<HTMLElement>("h2, h3")];
  toc.value = headings.map((h, i) => {
    const id = `doc-sec-${i}`;
    h.id = id;
    const level: 2 | 3 = h.tagName === "H3" ? 3 : 2;
    return { id, text: (h.textContent || id).trim(), level };
  });

  // 2. 给 Markdown 宽表格包横向滚动容器
  root.querySelectorAll("table").forEach((table) => {
    if (table.parentElement?.classList.contains("docs-table-wrap")) return;
    const wrap = document.createElement("div");
    wrap.className = "docs-table-wrap";
    table.parentNode?.insertBefore(wrap, table);
    wrap.appendChild(table);
  });

  // 3. 给代码块注入右上角复制按钮
  root.querySelectorAll("pre").forEach((pre) => {
    if (pre.querySelector(".code-copy-btn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "code-copy-btn";
    btn.textContent = "复制";
    btn.setAttribute("aria-label", "复制代码块");
    btn.addEventListener("click", async () => {
      const code = pre.querySelector("code")?.textContent || pre.textContent || "";
      const ok = await copyText(code);
      btn.textContent = ok ? "已复制" : "复制失败";
      btn.classList.toggle("copied", ok);
      setTimeout(() => {
        btn.textContent = "复制";
        btn.classList.remove("copied");
      }, 1800);
    });
    pre.appendChild(btn);
  });
}

function onScroll() {
  const container = scrollRef.value;
  if (!container || toc.value.length === 0) return;
  if (container.offsetParent === null) return;
  const containerRect = container.getBoundingClientRect();
  const offset = container.scrollTop + 96;
  let current = toc.value[0]?.id || "";
  for (const item of toc.value) {
    const el = container.querySelector<HTMLElement>(`#${item.id}`);
    if (!el) continue;
    const top =
      el.getBoundingClientRect().top - containerRect.top + container.scrollTop;
    if (top <= offset) current = item.id;
    else break;
  }
  activeId.value = current;
}

function scrollTo(id: string) {
  const container = scrollRef.value;
  const el = container?.querySelector<HTMLElement>(`#${id}`);
  if (!container || !el) return;
  const top =
    el.getBoundingClientRect().top -
    container.getBoundingClientRect().top +
    container.scrollTop;
  container.scrollTo({ top: Math.max(0, top - 20), behavior: "smooth" });
  activeId.value = id;
  mobileTocOpen.value = false;
}

let resizeObserver: ResizeObserver | undefined;

onMounted(() => {
  buildTocAndEnhance();
  onScroll();
  scrollRef.value?.addEventListener("scroll", onScroll, { passive: true });
  if (scrollRef.value) {
    resizeObserver = new ResizeObserver(onScroll);
    resizeObserver.observe(scrollRef.value);
  }
});

onBeforeUnmount(() => {
  scrollRef.value?.removeEventListener("scroll", onScroll);
  resizeObserver?.disconnect();
});
</script>

<template>
  <div class="docs-outer">
    <!-- Narrow-screen collapsible TOC bar (<= 1200px) -->
    <div
      v-if="toc.length > 0"
      class="mobile-toc-bar"
    >
      <button
        type="button"
        class="mobile-toc-trigger"
        :aria-expanded="mobileTocOpen"
        @click="mobileTocOpen = !mobileTocOpen"
      >
        <Icon
          name="list"
          :size="14"
        />
        <span class="mobile-toc-label">文档目录</span>
        <span class="mobile-toc-current">{{ activeHeadingText }}</span>
        <Icon
          :name="mobileTocOpen ? 'chevron-up' : 'chevron-down'"
          :size="14"
        />
      </button>

      <div
        v-if="mobileTocOpen"
        class="mobile-toc-drawer"
      >
        <div class="toc-search-wrap">
          <Icon
            name="search"
            :size="13"
            class="toc-search-icon"
          />
          <input
            v-model="tocQuery"
            type="text"
            class="toc-search"
            placeholder="搜索文档章节…"
            aria-label="搜索文档章节"
          />
          <button
            v-if="tocQuery"
            type="button"
            class="toc-search-clear"
            aria-label="清空目录搜索"
            @click="tocQuery = ''"
          >
            <Icon
              name="x"
              :size="12"
            />
          </button>
        </div>
        <nav
          class="toc-nav mobile-toc-nav"
          aria-label="文档目录"
        >
          <a
            v-for="item in filteredToc"
            :key="item.id"
            class="toc-link"
            :class="{
              active: activeId === item.id,
              'is-sub': item.level === 3,
            }"
            :href="`#${item.id}`"
            @click.prevent="scrollTo(item.id)"
          >
            {{ item.text }}
          </a>
          <div
            v-if="filteredToc.length === 0"
            class="toc-empty"
          >
            无匹配章节
          </div>
        </nav>
      </div>
    </div>

    <div class="docs-main-row">
      <div
        ref="scrollRef"
        class="docs-scroll"
      >
        <article
          class="docs-article"
          v-html="htmlContent"
        />
      </div>

      <!-- Desktop Right TOC (> 1200px) -->
      <aside
        v-if="toc.length > 2"
        class="docs-toc"
        aria-label="文档目录"
      >
        <div class="toc-title">目录</div>
        <div class="toc-search-wrap">
          <Icon
            name="search"
            :size="13"
            class="toc-search-icon"
          />
          <input
            v-model="tocQuery"
            type="text"
            class="toc-search"
            placeholder="过滤章节…"
            aria-label="过滤文档目录"
          />
          <button
            v-if="tocQuery"
            type="button"
            class="toc-search-clear"
            aria-label="清空目录搜索"
            @click="tocQuery = ''"
          >
            <Icon
              name="x"
              :size="12"
            />
          </button>
        </div>
        <nav class="toc-nav">
          <a
            v-for="item in filteredToc"
            :key="item.id"
            class="toc-link"
            :class="{
              active: activeId === item.id,
              'is-sub': item.level === 3,
            }"
            :href="`#${item.id}`"
            @click.prevent="scrollTo(item.id)"
          >
            {{ item.text }}
          </a>
          <div
            v-if="filteredToc.length === 0"
            class="toc-empty"
          >
            无匹配章节
          </div>
        </nav>
      </aside>
    </div>
  </div>
</template>

<style scoped>
/* ── Layout ── */
.docs-outer {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}

.docs-main-row {
  display: flex;
  flex: 1;
  min-height: 0;
}

.docs-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 36px 28px 72px;
  min-width: 0;
}

.docs-article {
  max-width: 72ch;
  margin: 0 auto;
  line-height: 1.78;
  color: var(--text);
  font-size: 15px;
}

/* ── Mobile / Narrow TOC bar ── */
.mobile-toc-bar {
  display: none;
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  flex-shrink: 0;
}
.mobile-toc-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border: none;
  background: transparent;
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}
.mobile-toc-label {
  font-weight: 600;
  flex-shrink: 0;
}
.mobile-toc-current {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text3);
  font-size: 12.5px;
  font-weight: 400;
}
.mobile-toc-drawer {
  padding: 0 14px 12px;
  border-top: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
}
.mobile-toc-nav {
  max-height: 240px;
  overflow-y: auto;
}

/* ── Desktop TOC ── */
.docs-toc {
  width: 236px;
  flex-shrink: 0;
  border-left: 1px solid var(--border);
  background: var(--surface2);
  overflow-y: auto;
  padding: 20px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.toc-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text3);
}
.toc-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.toc-search-icon {
  position: absolute;
  left: 9px;
  color: var(--text3);
  pointer-events: none;
}
.toc-search {
  width: 100%;
  height: 30px;
  padding: 0 26px 0 28px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  outline: none;
}
.toc-search:focus {
  border-color: var(--border-focus);
}
.toc-search::placeholder {
  color: var(--text3);
}
.toc-search-clear {
  position: absolute;
  right: 4px;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.toc-search-clear:hover {
  background: var(--surface2);
  color: var(--text);
}

.toc-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.toc-link {
  font-size: 12.5px;
  color: var(--text2);
  text-decoration: none;
  padding: 5px 9px;
  border-radius: 6px;
  line-height: 1.45;
  transition:
    background 0.12s,
    color 0.12s;
}
.toc-link.is-sub {
  padding-left: 20px;
  font-size: 12px;
  color: var(--text3);
}
.toc-link:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.toc-link.active {
  background: var(--accent-light);
  color: var(--text);
  font-weight: 600;
}
.toc-empty {
  font-size: 12px;
  color: var(--text3);
  padding: 8px 9px;
}

@media (max-width: 1200px) {
  .docs-toc {
    display: none;
  }
  .mobile-toc-bar {
    display: block;
  }
  .docs-scroll {
    padding: 24px 18px 60px;
  }
}

/* ── Headings ── */
.docs-article :deep(h1) {
  font-size: 1.85rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text);
  margin: 0 0 8px;
  line-height: 1.25;
}

.docs-article :deep(h1 + p) {
  color: var(--text2);
  font-size: 0.9375rem;
  margin-top: 0;
  margin-bottom: 36px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 20px;
}

.docs-article :deep(h2) {
  font-size: 1.3rem;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--text);
  margin: 44px 0 14px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}

.docs-article :deep(h3) {
  font-size: 1.075rem;
  font-weight: 600;
  color: var(--text);
  margin: 28px 0 10px;
}

.docs-article :deep(h4) {
  font-size: 0.925rem;
  font-weight: 600;
  color: var(--text2);
  margin: 22px 0 8px;
}

/* ── Paragraphs & Body Text ── */
.docs-article :deep(p) {
  margin: 12px 0;
  color: var(--text);
}

.docs-article :deep(a) {
  color: var(--blue);
  text-decoration: underline;
  text-underline-offset: 3px;
  transition: opacity 0.14s;
}
.docs-article :deep(a:hover) {
  opacity: 0.78;
}

/* ── Lists ── */
.docs-article :deep(ul),
.docs-article :deep(ol) {
  padding-left: 1.5em;
  margin: 12px 0;
}

.docs-article :deep(li) {
  margin: 6px 0;
  line-height: 1.72;
}

.docs-article :deep(li > ul),
.docs-article :deep(li > ol) {
  margin: 4px 0;
}

/* ── Code ── */
.docs-article :deep(code) {
  font-family:
    "JetBrains Mono", "Fira Code", "Cascadia Code", ui-monospace, monospace;
  font-size: 0.85em;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 6px;
  color: var(--text);
  word-break: break-word;
}

.docs-article :deep(pre) {
  background: var(--terminal-bg);
  border: 1px solid var(--terminal-border);
  border-radius: 10px;
  padding: 18px 20px;
  margin: 18px 0;
  overflow-x: auto;
  box-shadow: var(--shadow-sm);
  position: relative;
}

.docs-article :deep(pre code) {
  background: none;
  border: none;
  padding: 0;
  color: var(--terminal-text);
  font-size: 0.8125rem;
  line-height: 1.68;
  white-space: pre;
  word-break: normal;
}

.docs-article :deep(.code-copy-btn) {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: var(--terminal-muted);
  font-size: 11.5px;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.14s, color 0.14s, border-color 0.14s;
}
.docs-article :deep(.code-copy-btn:hover) {
  background: rgba(255, 255, 255, 0.16);
  color: var(--terminal-text);
}
.docs-article :deep(.code-copy-btn.copied) {
  color: #4ade80;
  border-color: rgba(74, 222, 128, 0.4);
}

/* ── Blockquote (no Chinese italic blur, full border) ── */
.docs-article :deep(blockquote) {
  margin: 18px 0;
  padding: 12px 16px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text2);
}

.docs-article :deep(blockquote p) {
  margin: 0;
  font-style: normal;
  color: var(--text2);
}

/* ── Table with horizontal scroll wrapper ── */
.docs-article :deep(.docs-table-wrap) {
  width: 100%;
  overflow-x: auto;
  margin: 22px 0;
  border: 1px solid var(--border);
  border-radius: 8px;
}

.docs-article :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0;
  font-size: 0.875rem;
  min-width: 480px;
}

.docs-article :deep(thead) {
  background: var(--surface2);
}

.docs-article :deep(th) {
  padding: 10px 14px;
  text-align: left;
  font-weight: 600;
  font-size: 0.8125rem;
  color: var(--text2);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.docs-article :deep(td) {
  padding: 9px 14px;
  border-bottom: 1px solid var(--border);
  color: var(--text);
  vertical-align: top;
}

.docs-article :deep(tr:last-child td) {
  border-bottom: none;
}

.docs-article :deep(tbody tr:nth-child(even) td) {
  background: var(--bg);
}

.docs-article :deep(tbody tr:hover td) {
  background: var(--surface-hover);
}

/* ── Horizontal Rule ── */
.docs-article :deep(hr) {
  border: none;
  border-top: 1px solid var(--border);
  margin: 36px 0;
}

/* ── Strong & Em ── */
.docs-article :deep(strong) {
  font-weight: 600;
  color: var(--text);
}

.docs-article :deep(em) {
  font-style: normal;
  color: var(--text2);
}
</style>
