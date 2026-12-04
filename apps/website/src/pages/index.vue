<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import SavedLoginAccounts from '~/components/login/SavedLoginAccounts.vue'
import UrlInterceptTest from '~/components/UrlInterceptTest.vue'
import { useOpenSession } from '~/composables/useOpenSession'
import { SESSION_TYPES } from '~/utils/bridge/session-bridge'

const { t } = useI18n({ useScope: 'global' })
const loginEnabled = import.meta.env.DEV || isWebviewDebug()
// Test tools ride the same gate: permission callbacks and URL interception only
// make sense with the real App or the debug pipeline attached.
const testToolsEnabled = loginEnabled
const { opening: openingTestSession, start: startTestSession } = useOpenSession()

/** Fixed target for exercising `open-session` on a real device. */
const TEST_GROUP_SESSION = { id: 33810, type: SESSION_TYPES.group } as const

function openTestGroupSession(): void {
  void startTestSession(TEST_GROUP_SESSION)
}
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
        <button
          v-if="testToolsEnabled"
          type="button"
          class="min-h-12 w-full nav-item text-left disabled:opacity-50"
          :disabled="openingTestSession"
          @click="openTestGroupSession"
        >
          <span class="min-w-0">
            <span class="block">{{ t('home.testGroupSession') }}</span>
            <span class="mt-0.5 block text-small text-text-secondary">33810</span>
          </span>
          <span class="row-chevron" aria-hidden="true" />
        </button>
      </nav>
      <UrlInterceptTest v-if="testToolsEnabled" class="mt-6" />
    </main>
  </div>
</template>
