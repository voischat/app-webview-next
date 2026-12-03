<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  /** Bare manifest version (`0.12.18`); the bar prints it as the release tag, `v0.12.18`. */
  version: string
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <!-- The page bottom is also the device bottom, so the bar clears the home indicator. -->
  <footer
    class="flex-none bg-surface-elevated px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] pt-5"
  >
    <p class="text-center text-small text-text-secondary">
      {{ t('home.version', { version: `v${version}` }) }}
    </p>
  </footer>
</template>
