<template>
  <div class="editor-wrap">
    <div
      ref="editorEl"
      class="cm-host"
    ></div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from "vue";
import {
  EditorView,
  lineNumbers,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  rectangularSelection,
  crosshairCursor,
  highlightActiveLine,
  keymap,
  type ViewUpdate,
} from "@codemirror/view";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { json } from "@codemirror/lang-json";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import {
  bracketMatching,
  foldGutter,
  indentOnInput,
  syntaxHighlighting,
  defaultHighlightStyle,
} from "@codemirror/language";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { oneDark } from "@codemirror/theme-one-dark";
import { useSettingsStore } from "@/stores/settings";

const props = defineProps<{
  modelValue: string;
  readonly?: boolean;
  fontSize?: number;
  wordWrap?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [v: string] }>();

const settings = useSettingsStore();
const editorEl = ref<HTMLDivElement>();
let view: EditorView | null = null;

const themeCompartment = new Compartment();
const fontCompartment = new Compartment();
const wrapCompartment = new Compartment();
const readOnlyCompartment = new Compartment();

function buildThemeExtension(isDark: boolean): Extension {
  if (isDark) {
    return [
      oneDark,
      EditorView.theme(
        {
          "&": {
            backgroundColor: "var(--surface)",
            color: "var(--text)",
          },
          ".cm-gutters": {
            backgroundColor: "var(--surface2)",
            borderRight: "1px solid var(--border)",
            color: "var(--text3)",
          },
          ".cm-activeLineGutter, .cm-activeLine": {
            backgroundColor: "rgba(255, 255, 255, 0.04)",
          },
          ".cm-cursor, .cm-dropCursor": {
            borderLeftColor: "var(--text)",
          },
        },
        { dark: true },
      ),
    ];
  }
  return [
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    EditorView.theme({
      "&": {
        backgroundColor: "var(--surface)",
        color: "var(--text)",
      },
      ".cm-gutters": {
        backgroundColor: "var(--surface2)",
        borderRight: "1px solid var(--border)",
        color: "var(--text3)",
      },
      ".cm-activeLineGutter, .cm-activeLine": {
        backgroundColor: "var(--accent-light)",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--text)",
      },
    }),
  ];
}

function buildFontExtension(size: number): Extension {
  return EditorView.theme({
    "&": { height: "100%", fontSize: `${size}px` },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily:
        "'JetBrains Mono', 'Fira Code', 'SF Mono', ui-monospace, monospace",
      lineHeight: "1.6",
    },
    ".cm-content": { padding: "12px 0" },
  });
}

function currentFontSize(): number {
  return props.fontSize ?? settings.editor.fontSize;
}

function currentWordWrap(): boolean {
  return props.wordWrap ?? settings.editor.wordWrap;
}

onMounted(() => {
  view = new EditorView({
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...closeBracketsKeymap,
          ...completionKeymap,
        ]),
        json(),
        EditorView.updateListener.of((update: ViewUpdate) => {
          if (update.docChanged && !props.readonly) {
            emit("update:modelValue", update.state.doc.toString());
          }
        }),
        themeCompartment.of(
          buildThemeExtension(settings.resolvedTheme === "dark"),
        ),
        fontCompartment.of(buildFontExtension(currentFontSize())),
        wrapCompartment.of(currentWordWrap() ? EditorView.lineWrapping : []),
        readOnlyCompartment.of(
          props.readonly ? EditorState.readOnly.of(true) : [],
        ),
      ],
    }),
    parent: editorEl.value!,
  });
});

onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});

watch(
  () => props.modelValue,
  (val) => {
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === val) return;
    view.dispatch({ changes: { from: 0, to: current.length, insert: val } });
  },
);

watch(
  () => settings.resolvedTheme,
  (theme) => {
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.reconfigure(
        buildThemeExtension(theme === "dark"),
      ),
    });
  },
);

watch(
  () => currentFontSize(),
  (size) => {
    if (!view) return;
    view.dispatch({
      effects: fontCompartment.reconfigure(buildFontExtension(size)),
    });
  },
);

watch(
  () => currentWordWrap(),
  (wrap) => {
    if (!view) return;
    view.dispatch({
      effects: wrapCompartment.reconfigure(
        wrap ? EditorView.lineWrapping : [],
      ),
    });
  },
);

watch(
  () => props.readonly,
  (ro) => {
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartment.reconfigure(
        ro ? EditorState.readOnly.of(true) : [],
      ),
    });
  },
);
</script>

<style scoped>
.editor-wrap {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.cm-host {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
:deep(.cm-editor) {
  height: 100%;
}
:deep(.cm-editor.cm-focused) {
  outline: none;
}
</style>
