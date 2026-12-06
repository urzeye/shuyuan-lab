<template>
  <div
    class="dropzone"
    :class="{ 'drag-over': isDragging }"
    role="button"
    tabindex="0"
    :aria-label="`${title}，${sub}`"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
    @click="triggerInput"
    @keydown.enter.prevent="triggerInput"
    @keydown.space.prevent="triggerInput"
  >
    <input
      ref="inputRef"
      type="file"
      :accept="accept"
      tabindex="-1"
      aria-hidden="true"
      @change="onChange"
    />
    <div class="dz-icon">
      <Icon
        :name="icon"
        :size="22"
      />
    </div>
    <div class="dz-title">{{ title }}</div>
    <div class="dz-sub">{{ sub }}</div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import Icon from "@/components/Icon.vue";
import { useEditorStore } from "@/stores/editor";

const props = defineProps<{
  accept: string;
  icon: string;
  title: string;
  sub: string;
}>();

const emit = defineEmits<{ file: [f: File] }>();

const store = useEditorStore();
const inputRef = ref<HTMLInputElement>();
const dragDepth = ref(0);
const isDragging = ref(false);

function triggerInput() {
  inputRef.value?.click();
}

function matchesAccept(file: File): boolean {
  const specs = props.accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (specs.length === 0) return true;
  const lowerName = file.name.toLowerCase();
  return specs.some((ext) => {
    if (ext.startsWith(".")) return lowerName.endsWith(ext);
    return file.type.toLowerCase() === ext;
  });
}

function handleFile(file: File) {
  if (!matchesAccept(file)) {
    store.toast(`请选择 ${props.accept} 格式的文件（当前为 ${file.name}）`, "warn");
    return;
  }
  emit("file", file);
}

function onChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) {
    handleFile(f);
    input.value = "";
  }
}

function onDragEnter() {
  dragDepth.value++;
  isDragging.value = true;
}

function onDragOver() {
  isDragging.value = true;
}

function onDragLeave() {
  dragDepth.value = Math.max(0, dragDepth.value - 1);
  if (dragDepth.value === 0) {
    isDragging.value = false;
  }
}

function onDrop(e: DragEvent) {
  dragDepth.value = 0;
  isDragging.value = false;
  const f = e.dataTransfer?.files?.[0];
  if (f) handleFile(f);
}
</script>

<style scoped>
.dropzone {
  border: 1.5px dashed var(--border-strong);
  border-radius: 12px;
  padding: 32px 20px;
  text-align: center;
  cursor: pointer;
  transition:
    border-color 0.18s,
    background 0.18s,
    box-shadow 0.18s;
  background: var(--surface);
  user-select: none;
}
.dropzone:hover {
  border-color: var(--border-focus);
  background: var(--surface-hover);
}
.drag-over {
  border-color: var(--blue);
  background: var(--blue-soft);
}
input {
  display: none;
}
.dz-icon {
  width: 46px;
  height: 46px;
  margin: 0 auto 12px;
  border-radius: 11px;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text2);
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    color 0.18s,
    border-color 0.18s,
    background 0.18s;
}
.dropzone:hover .dz-icon {
  color: var(--text);
  border-color: var(--border-strong);
}
.drag-over .dz-icon {
  color: var(--blue);
  border-color: var(--blue-border);
  background: var(--surface);
}
.dz-title {
  font-size: 14.5px;
  font-weight: 600;
  margin-bottom: 4px;
  color: var(--text);
}
.dz-sub {
  font-size: 12.5px;
  color: var(--text3);
}
</style>
