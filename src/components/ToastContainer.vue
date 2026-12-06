<template>
  <Teleport to="body">
    <div
      class="toast-container"
      role="status"
      aria-live="polite"
      aria-atomic="false"
    >
      <TransitionGroup name="toast">
        <div
          v-for="t in toasts"
          :key="t.id"
          :class="['toast', `toast-${t.type}`]"
          @mouseenter="pauseTimer(t.id)"
          @mouseleave="resumeTimer(t)"
        >
          <span class="toast-icon">
            <Icon
              :name="ICONS[t.type]"
              :size="15"
            />
          </span>
          <span class="toast-msg">{{ t.msg }}</span>
          <button
            type="button"
            class="toast-close"
            aria-label="关闭提示"
            @click="dismiss(t.id)"
          >
            <Icon
              name="x"
              :size="13"
            />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { watch, onBeforeUnmount } from "vue";
import Icon from "@/components/Icon.vue";
import type { ToastItem } from "@/lib/types";

const props = defineProps<{ toasts: ToastItem[] }>();
const emit = defineEmits<{ dismiss: [id: number] }>();

const ICONS = {
  ok: "check-circle",
  err: "x-circle",
  info: "info",
  warn: "alert-triangle",
};

interface TimerState {
  timer: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}

const timers = new Map<number, TimerState>();

function startTimer(item: ToastItem, delay?: number) {
  const existing = timers.get(item.id);
  if (existing?.timer) clearTimeout(existing.timer);
  const ms = delay ?? item.duration ?? 3600;
  const state: TimerState = {
    remaining: ms,
    startedAt: Date.now(),
    timer: setTimeout(() => {
      timers.delete(item.id);
      emit("dismiss", item.id);
    }, ms),
  };
  timers.set(item.id, state);
}

function pauseTimer(id: number) {
  const state = timers.get(id);
  if (!state || !state.timer) return;
  clearTimeout(state.timer);
  state.timer = null;
  const elapsed = Date.now() - state.startedAt;
  state.remaining = Math.max(800, state.remaining - elapsed);
}

function resumeTimer(item: ToastItem) {
  const state = timers.get(item.id);
  if (!state || state.timer) return;
  startTimer(item, state.remaining);
}

function dismiss(id: number) {
  const state = timers.get(id);
  if (state?.timer) clearTimeout(state.timer);
  timers.delete(id);
  emit("dismiss", id);
}

watch(
  () => props.toasts.map((t) => t.id),
  (ids) => {
    const idSet = new Set(ids);
    for (const [id, state] of timers.entries()) {
      if (!idSet.has(id)) {
        if (state.timer) clearTimeout(state.timer);
        timers.delete(id);
      }
    }
    for (const item of props.toasts) {
      if (!timers.has(item.id)) {
        startTimer(item);
      }
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  timers.forEach((s) => {
    if (s.timer) clearTimeout(s.timer);
  });
  timers.clear();
});
</script>

<style scoped>
.toast-container {
  position: fixed;
  top: 68px;
  right: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 9999;
  pointer-events: none;
  max-width: min(380px, calc(100vw - 24px));
}
.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px 8px 12px;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 500;
  min-width: 200px;
  pointer-events: auto;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  color: var(--text);
  box-shadow: var(--shadow-lg);
}
.toast-msg {
  flex: 1;
  min-width: 0;
  line-height: 1.45;
  word-break: break-word;
}
.toast-ok .toast-icon {
  color: var(--green);
}
.toast-err .toast-icon {
  color: var(--red);
}
.toast-info .toast-icon {
  color: var(--blue);
}
.toast-warn .toast-icon {
  color: var(--amber);
}
.toast-icon {
  display: inline-flex;
  flex-shrink: 0;
}
.toast-close {
  border: none;
  background: transparent;
  color: var(--text3);
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.14s, color 0.14s;
}
.toast-close:hover {
  background: var(--surface2);
  color: var(--text);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(-10px) scale(0.98);
}
.toast-leave-to {
  opacity: 0;
  transform: translateX(24px);
}

@media (max-width: 640px) {
  .toast-container {
    top: 60px;
    right: 12px;
    left: 12px;
    max-width: none;
  }
}
</style>
