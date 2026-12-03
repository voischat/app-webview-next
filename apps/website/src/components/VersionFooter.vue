<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  /** Current website manifest version, without the release tag prefix. */
  version: string
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <footer
    data-slot="version-footer"
    class="fixed inset-x-0 bottom-0 z-20 flex items-center justify-center bg-surface-elevated px-4 pb-[env(safe-area-inset-bottom,0px)] pt-2"
  >
    <p class="text-center text-small text-text-secondary">
      {{ t('home.version', { version: `v${version}` }) }}
    </p>
  </footer>
</template>
