<template>
  <Teleport to="body">
    <Transition name="confirm-fade">
      <div
        v-if="open"
        class="confirm-backdrop"
        @click.self="$emit('cancel')"
      >
        <div
          ref="dialogRef"
          class="confirm-dialog"
          role="alertdialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          :aria-describedby="descId"
          tabindex="-1"
          @keydown="onKeydown"
        >
          <div
            class="confirm-icon"
            :class="{ 'is-info': !danger }"
          >
            <Icon
              :name="danger ? 'alert-triangle' : 'info'"
              :size="20"
            />
          </div>
          <div class="confirm-text">
            <div
              :id="titleId"
              class="confirm-title"
            >
              {{ title }}
            </div>
            <div
              :id="descId"
              class="confirm-msg"
            >
              {{ message }}
            </div>
          </div>
          <div class="confirm-actions">
            <button
              ref="cancelBtn"
              type="button"
              class="btn btn-sm btn-muted"
              @click="$emit('cancel')"
            >
              {{ cancelText }}
            </button>
            <button
              ref="confirmBtn"
              type="button"
              class="btn btn-sm"
              :class="danger ? 'btn-danger' : 'btn-primary'"
              @click="$emit('confirm')"
            >
              {{ confirmText }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from "vue";
import Icon from "@/components/Icon.vue";

let uid = 0;

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }>(),
  {
    confirmText: "确认删除",
    cancelText: "取消",
    danger: true,
  },
);

const emit = defineEmits<{ confirm: []; cancel: [] }>();

const instanceId = ++uid;
const titleId = `confirm-title-${instanceId}`;
const descId = `confirm-desc-${instanceId}`;

const dialogRef = ref<HTMLElement>();
const cancelBtn = ref<HTMLButtonElement>();
const confirmBtn = ref<HTMLButtonElement>();
let prevFocus: HTMLElement | null = null;

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    emit("cancel");
    return;
  }
  if (e.key === "Tab") {
    const focusables = dialogRef.value?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusables || focusables.length === 0) return;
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

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      prevFocus = document.activeElement as HTMLElement | null;
      await nextTick();
      // 危险操作默认聚焦「取消」，防回车误删
      if (props.danger) {
        cancelBtn.value?.focus();
      } else {
        confirmBtn.value?.focus();
      }
    } else if (prevFocus) {
      prevFocus.focus?.();
      prevFocus = null;
    }
  },
);

onBeforeUnmount(() => {
  prevFocus = null;
});
</script>

<style scoped>
.confirm-backdrop {
  position: fixed;
  inset: 0;
  background: var(--backdrop);
  z-index: 400;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 18vh;
}
.confirm-dialog {
  width: min(420px, calc(100vw - 32px));
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-float);
  padding: 20px;
  display: grid;
  grid-template-columns: 36px 1fr;
  gap: 12px;
  outline: none;
}
.confirm-icon {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--red-soft);
  color: var(--red);
  display: flex;
  align-items: center;
  justify-content: center;
}
.confirm-icon.is-info {
  background: var(--blue-soft);
  color: var(--blue);
}
.confirm-text {
  min-width: 0;
}
.confirm-title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--text);
  margin-top: 6px;
}
.confirm-msg {
  font-size: 13px;
  color: var(--text2);
  margin-top: 6px;
  line-height: 1.6;
  word-break: break-word;
}
.confirm-actions {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.confirm-fade-enter-active,
.confirm-fade-leave-active {
  transition: opacity 0.16s ease;
}
.confirm-fade-enter-from,
.confirm-fade-leave-to {
  opacity: 0;
}
.confirm-fade-enter-active .confirm-dialog {
  transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}
.confirm-fade-enter-from .confirm-dialog {
  transform: translateY(8px) scale(0.98);
}
</style>
