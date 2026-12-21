<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  version: string
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <footer
    data-slot="version-footer"
    class="bottom-bar z-20 flex items-center justify-center px-4 pb-[env(safe-area-inset-bottom,0px)] pt-2"
  >
    <p class="text-center text-small text-text-secondary">
      {{ t('home.version', { version: `v${version}` }) }}
    </p>
  </footer>
</template>
