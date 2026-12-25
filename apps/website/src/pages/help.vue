<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PageHeader from '~/components/PageHeader.vue'

const { t } = useI18n()
const router = useRouter()

function openBackgroundHelp() {
  router.push('/help-guide')
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('help.title')" />

    <main class="p-4">
      <h2 class="section-title mb-4">{{ t('help.backgroundHelp') }}</h2>
      <button
        type="button"
        class="card w-full flex items-center justify-between text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
        @click="openBackgroundHelp()"
      >
        <span class="min-w-0 pr-4 text-body break-words">{{ t('help.backgroundHelp') }}</span>
        <span class="i-ph-arrow-up-right" aria-hidden="true" />
      </button>

      <h2 class="section-title mt-8 mb-4">{{ t('help.contact') }}</h2>
      <div class="space-y-3">
        <button
          type="button"
          class="card w-full flex items-center justify-between text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
          @click="router.push('/feedback')"
        >
          <span class="min-w-0 pr-4 text-body break-words">{{ t('help.feedback') }}</span>
          <span class="i-ph-arrow-up-right" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="card w-full flex items-center justify-between text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
          @click="router.push('/report')"
        >
          <span class="min-w-0 pr-4 text-body break-words">{{ t('help.report') }}</span>
          <span class="i-ph-arrow-up-right" aria-hidden="true" />
        </button>
      </div>
    </main>
  </div>
</template>
