<template>
  <Teleport to="body">
    <Transition name="drawer-backdrop">
      <div
        v-if="isOpen"
        class="drawer-backdrop"
        @click.self="requestClose"
      />
    </Transition>
    <Transition name="drawer-slide">
      <aside
        v-if="isOpen"
        ref="drawerRef"
        class="drawer"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        @keydown="onKeydown"
      >
        <div class="drawer-head">
          <div class="drawer-title-group">
            <h2
              :id="titleId"
              class="drawer-title"
            >
              {{ title }}
            </h2>
            <span
              v-if="dirty"
              class="drawer-dirty-tag"
            >
              未保存
            </span>
          </div>
          <button
            ref="closeBtn"
            type="button"
            class="drawer-close"
            title="关闭 (Esc)"
            aria-label="关闭抽屉"
            @click="requestClose"
          >
            <Icon
              name="x"
              :size="15"
            />
          </button>
        </div>
        <div class="drawer-body">
          <slot />
        </div>
        <div
          v-if="$slots.footer"
          class="drawer-foot"
        >
          <slot name="footer" />
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch, nextTick, onBeforeUnmount } from "vue";
import Icon from "@/components/Icon.vue";

let uid = 0;

const props = defineProps<{
  modelValue: unknown;
  title?: string;
  dirty?: boolean;
  beforeClose?: () => boolean;
}>();

const emit = defineEmits<{ "update:modelValue": [val: null] }>();

const titleId = `drawer-title-${++uid}`;
const drawerRef = ref<HTMLElement>();
const closeBtn = ref<HTMLButtonElement>();
let prevFocus: HTMLElement | null = null;

const isOpen = computed(
  () => props.modelValue !== null && props.modelValue !== false,
);

function requestClose() {
  if (props.beforeClose && props.beforeClose() === false) {
    return;
  }
  emit("update:modelValue", null);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    requestClose();
    return;
  }
  if (e.key === "Tab" && drawerRef.value) {
    const focusables = drawerRef.value.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

watch(isOpen, async (open) => {
  if (open) {
    prevFocus = document.activeElement as HTMLElement | null;
    await nextTick();
    // 优先聚焦抽屉内首个表单输入，否则聚焦抽屉容器
    const firstInput = drawerRef.value?.querySelector<HTMLElement>(
      'input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
    );
    if (firstInput) {
      firstInput.focus();
    } else {
      closeBtn.value?.focus();
    }
  } else if (prevFocus) {
    prevFocus.focus?.();
    prevFocus = null;
  }
});

onBeforeUnmount(() => {
  prevFocus = null;
});
</script>

<style scoped>
.drawer-backdrop {
  position: fixed;
  inset: 0;
  background: var(--backdrop);
  z-index: 200;
}
.drawer {
  position: fixed;
  top: 0;
  right: 0;
  height: 100%;
  width: min(600px, 100vw);
  background: var(--surface);
  border-left: 1px solid var(--border);
  box-shadow: var(--shadow-float);
  z-index: 201;
  display: flex;
  flex-direction: column;
  outline: none;
}
.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}
.drawer-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.drawer-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drawer-dirty-tag {
  font-size: 11px;
  font-weight: 600;
  color: var(--amber-text);
  background: var(--amber-soft);
  border: 1px solid var(--amber-border);
  padding: 1px 7px;
  border-radius: 999px;
  flex-shrink: 0;
}
.drawer-close {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text2);
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  flex-shrink: 0;
  transition: background 0.14s, color 0.14s;
}
.drawer-close:hover {
  background: var(--surface2);
  color: var(--text);
}
.drawer-body {
  flex: 1;
  overflow: auto;
  padding: 18px 20px;
  min-height: 0;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--border);
  flex-shrink: 0;
  background: var(--surface2);
}

/* Transitions */
.drawer-backdrop-enter-active,
.drawer-backdrop-leave-active {
  transition: opacity 0.18s ease;
}
.drawer-backdrop-enter-from,
.drawer-backdrop-leave-to {
  opacity: 0;
}
.drawer-slide-enter-active,
.drawer-slide-leave-active {
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.drawer-slide-enter-from,
.drawer-slide-leave-to {
  transform: translateX(100%);
}
</style>
