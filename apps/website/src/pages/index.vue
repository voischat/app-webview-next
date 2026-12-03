<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import VersionFooter from '~/components/VersionFooter.vue'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import SavedLoginAccounts from '~/components/login/SavedLoginAccounts.vue'

const { t } = useI18n({ useScope: 'global' })
const loginEnabled = import.meta.env.DEV || isWebviewDebug()
// Test tools ride the same gate: they talk to bridge protocols that only make
// sense with the real App or the debug pipeline attached.
const testToolsEnabled = loginEnabled
const appVersion = import.meta.env.APP_VERSION
</script>

<template>
  <div class="page flex flex-col">
    <PageHeader :title="t('home.title')" />
    <main class="flex-1 p-4">
      <!-- Decorative hero glyph: the page title already names the screen, so the
           icon is hidden from assistive tech rather than announced twice. -->
      <div class="mb-6 flex justify-center">
        <span class="i-ph-compass text-6xl text-primary" aria-hidden="true" />
      </div>

      <SavedLoginAccounts :can-add-account="loginEnabled" />
      <nav class="space-y-3" :aria-label="t('home.title')">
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
        <RouterLink v-if="testToolsEnabled" to="/permission-test" class="min-h-12 w-full nav-item">
          <span>{{ t('home.permissionTest') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
      </nav>
    </main>
    <VersionFooter :version="appVersion" />
  </div>
</template>
