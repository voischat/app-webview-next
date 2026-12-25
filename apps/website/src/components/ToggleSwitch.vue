<script setup lang="ts">
import { Switch, SwitchThumb } from '@ui-sdk/vue/switch'

const props = defineProps<{
  checked: boolean
  disabled?: boolean
  ariaLabel: string
}>()

const emit = defineEmits<{ change: [] }>()

function reportPress(): void {
  emit('change')
}
</script>

<template>
  <Switch
    :checked="props.checked"
    :disabled="props.disabled"
    :aria-label="props.ariaLabel"
    class="relative h-7 w-12 flex-none rounded-full transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none disabled:opacity-50"
    :class="props.checked ? 'bg-primary' : 'bg-fill'"
    @checked-change="reportPress"
  >
    <SwitchThumb
      class="absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
      :class="props.checked ? 'translate-x-5' : 'translate-x-0'"
    />
  </Switch>
</template>
