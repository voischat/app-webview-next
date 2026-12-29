<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { usePasswordLoginAvailable } from '~/composables/usePasswordLogin'
import SavedLoginAccounts from '~/components/login/SavedLoginAccounts.vue'

const { t } = useI18n({ useScope: 'global' })
const passwordLogin = usePasswordLoginAvailable()
const testToolsEnabled = import.meta.env.DEV || isWebviewDebug()
</script>

<template>
  <div class="page flex flex-col">
    <PageHeader :title="t('home.title')" />
    <main class="flex-1 p-4">
      <div class="mb-6 flex justify-center">
        <span class="i-ph-compass text-6xl text-primary" aria-hidden="true" />
      </div>

      <SavedLoginAccounts :can-add-account="passwordLogin === true" />
      <nav class="space-y-3" :aria-label="t('home.title')">
        <RouterLink to="/chat" class="min-h-12 w-full nav-item">
          <span>{{ t('chat.messagesTitle') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
        <RouterLink to="/help" class="min-h-12 w-full nav-item">
          <span>{{ t('home.helpCenter') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
        <RouterLink to="/devices" class="min-h-12 w-full nav-item">
          <span>{{ t('home.deviceManagement') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
        <RouterLink to="/settings" class="min-h-12 w-full nav-item">
          <span>{{ t('settings.title') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
        <RouterLink to="/feature-support" class="min-h-12 w-full nav-item">
          <span>{{ t('home.featureSupport') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
        <RouterLink v-if="testToolsEnabled" to="/test-tools" class="min-h-12 w-full nav-item">
          <span>{{ t('home.testTools') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
      </nav>
    </main>
  </div>
</template>
