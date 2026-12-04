<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import UrlInterceptTest from '~/components/UrlInterceptTest.vue'
import { useOpenSession } from '~/composables/useOpenSession'
import { SESSION_TYPES } from '~/utils/bridge/session-bridge'

const { t } = useI18n({ useScope: 'global' })
const { opening: openingTestSession, start: startTestSession } = useOpenSession()

/** Fixed target for exercising `open-session` on a real device. */
const TEST_GROUP_SESSION = { id: 33810, type: SESSION_TYPES.group } as const

function openTestGroupSession(): void {
  void startTestSession(TEST_GROUP_SESSION)
}
</script>

<template>
  <div class="page flex flex-col">
    <PageHeader :title="t('testTools.title')" size="compact" />
    <main class="flex-1 p-4">
      <nav class="space-y-3" :aria-label="t('testTools.title')">
        <RouterLink to="/permission-test" class="min-h-12 w-full nav-item">
          <span>{{ t('testTools.permissionTest') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
        <button
          type="button"
          class="min-h-12 w-full nav-item text-left disabled:opacity-50"
          :disabled="openingTestSession"
          @click="openTestGroupSession"
        >
          <span class="min-w-0">
            <span class="block">{{ t('testTools.testGroupSession') }}</span>
            <span class="mt-0.5 block text-small text-text-secondary">33810</span>
          </span>
          <span class="row-chevron" aria-hidden="true" />
        </button>
      </nav>
      <UrlInterceptTest class="mt-6" />
    </main>
  </div>
</template>
