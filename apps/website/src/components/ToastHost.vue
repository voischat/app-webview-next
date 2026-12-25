<script setup lang="ts">
import { Toast, ToastRegion, ToastTitle } from '@ui-sdk/vue/toast'
import { toaster, useToast } from '~/composables/useToast'

const { dismissToast } = useToast()
</script>

<template>
  <ToastRegion
    :toaster="toaster"
    :max-visible="1"
    side="bottom"
    align="center"
    class="pointer-events-none fixed inset-x-4 bottom-[calc(var(--keyboard-inset,0px)+var(--version-footer-height,0px)+var(--app-fixed-action-height,0px)+1rem)] z-modal flex flex-row justify-center"
  >
    <Toast
      class="toast-pill pointer-events-auto flex max-w-sm cursor-pointer select-none touch-manipulation items-center rounded-standard px-4 py-3 text-left text-2nd-body shadow-lg"
      @click="dismissToast"
    >
      <ToastTitle class="min-w-0 flex-1 break-words line-clamp-3" />
    </Toast>
  </ToastRegion>
</template>

<style scoped>
.toast-pill[data-type='success'] {
  background: var(--color-primary);
  color: var(--color-primary-text);
}

.toast-pill[data-type='error'] {
  background: var(--color-danger);
  color: var(--color-danger-text);
}

.toast-pill[data-type='info'] {
  background: var(--color-text-primary);
  color: var(--color-surface);
}
</style>
