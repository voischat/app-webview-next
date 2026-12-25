<script setup lang="ts">
import { computed, onMounted, shallowRef, useTemplateRef } from 'vue'

const props = withDefaults(
  defineProps<{
    length?: number
    disabled?: boolean
    invalid?: boolean
    ariaLabel?: string
  }>(),
  { length: 6, disabled: false, invalid: false },
)

const model = defineModel<string>({ required: true })

const indices = computed(() => Array.from({ length: props.length }, (_, index) => index))
const inputs = useTemplateRef<HTMLInputElement[]>('inputs')
const focused = shallowRef<number | null>(null)

function inputAt(index: number): HTMLInputElement | null {
  return inputs.value?.[index] ?? null
}

function focusInput(index: number): void {
  if (props.disabled) return
  const bounded = Math.min(Math.max(index, 0), props.length - 1)
  inputAt(bounded)?.focus()
}

function slotFor(index: number): number {
  return Math.min(index, model.value.length)
}

function applyNext(index: number, next: string): void {
  const target = inputAt(index)
  if (target) target.value = next.charAt(index)
  if (next !== model.value) model.value = next
}

function onFocus(index: number): void {
  focused.value = index
  inputAt(index)?.select()
}

function onBlur(index: number): void {
  if (focused.value === index) focused.value = null
}

function onInput(index: number, event: Event): void {
  if (props.disabled) return
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  const raw = target.value.replace(/\D/g, '')
  const slot = slotFor(index)
  if (raw === '') {
    const next = model.value.slice(0, slot) + model.value.slice(slot + 1)
    applyNext(index, next)
    return
  }
  const next =
    raw.length > 1
      ? (model.value.slice(0, slot) + raw).slice(0, props.length)
      : (model.value.slice(0, slot) + raw + model.value.slice(slot + 1)).slice(0, props.length)
  applyNext(index, next)
  const focusTarget =
    raw.length > 1
      ? Math.min(slot + raw.length, props.length) - 1
      : Math.min(slot + 1, props.length - 1)
  focusInput(focusTarget)
}

function onKeydown(index: number, event: KeyboardEvent): void {
  if (props.disabled) return
  if (event.key === 'Backspace') {
    if (model.value.charAt(index) !== '') {
      event.preventDefault()
      model.value = model.value.slice(0, index) + model.value.slice(index + 1)
      if (index > 0) focusInput(index - 1)
      return
    }
    if (index > 0) {
      event.preventDefault()
      focusInput(index - 1)
    }
    return
  }
  if (event.key === 'ArrowLeft' && index > 0) {
    event.preventDefault()
    focusInput(index - 1)
  } else if (event.key === 'ArrowRight' && index < props.length - 1) {
    event.preventDefault()
    focusInput(index + 1)
  }
}

function onPaste(index: number, event: Event): void {
  if (props.disabled) return
  // SAFETY: paste events deliver a ClipboardEvent; the DOM event table fixes it.
  const clipboard = (event as ClipboardEvent).clipboardData
  const raw = (clipboard?.getData('text') ?? '').replace(/\D/g, '')
  if (raw === '') return
  event.preventDefault()
  const slot = slotFor(index)
  const next = (model.value.slice(0, slot) + raw).slice(0, props.length)
  applyNext(index, next)
  focusInput(Math.min(slot + raw.length, props.length) - 1)
}

function focus(): void {
  focusInput(Math.min(model.value.length, props.length - 1))
}

onMounted(() => {
  focus()
})

defineExpose({ focus })
</script>

<template>
  <div class="flex" role="group" :aria-label="ariaLabel">
    <div
      v-for="index in indices"
      :key="index"
      class="min-w-0 flex-1"
      :class="index > 0 ? 'ml-2' : ''"
    >
      <div
        class="code-box-frame rounded-small"
        :class="{
          'code-box-frame-focused': !invalid && focused === index,
          'code-box-frame-invalid': invalid,
          'opacity-60': disabled,
        }"
      >
        <input
          ref="inputs"
          :value="model.charAt(index)"
          type="text"
          inputmode="numeric"
          pattern="[0-9]*"
          maxlength="1"
          :autocomplete="index === 0 ? 'one-time-code' : 'off'"
          autocapitalize="off"
          spellcheck="false"
          :disabled="disabled"
          :aria-label="ariaLabel ? `${ariaLabel} ${index + 1}` : undefined"
          :aria-invalid="invalid ? 'true' : undefined"
          class="code-box-input bg-transparent absolute inset-0 h-full w-full text-center text-subtitle font-semibold text-text-primary"
          @input="onInput(index, $event)"
          @keydown="onKeydown(index, $event)"
          @paste="onPaste(index, $event)"
          @focus="onFocus(index)"
          @blur="onBlur(index)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.code-box-frame {
  position: relative;
  width: 100%;
  height: 0;
  padding-bottom: 100%;
  background: var(--color-surface-input);
  box-shadow: inset 0 0 0 1.5px var(--color-fill);
  transition:
    background-color 150ms var(--ease-out),
    box-shadow 150ms var(--ease-out);
}

.code-box-frame-focused {
  background: var(--color-surface-selected);
  box-shadow: inset 0 0 0 1.5px var(--color-primary);
}

.code-box-frame-invalid {
  background: var(--color-danger-soft);
  box-shadow: inset 0 0 0 1.5px var(--color-danger);
}

.code-box-input::selection {
  background: transparent;
}
</style>
