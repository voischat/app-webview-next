<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { usePasswordLoginAvailable } from '~/composables/usePasswordLogin'
import SavedLoginAccounts from '~/components/login/SavedLoginAccounts.vue'

const { t } = useI18n({ useScope: 'global' })
// The host decides: a browser can sign in only where the bridge-auth endpoints answer.
const passwordLogin = usePasswordLoginAvailable()
// Test tools talk to bridge protocols that only make sense with the debug pipeline attached.
const testToolsEnabled = isWebviewDebug()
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

      <SavedLoginAccounts :can-add-account="passwordLogin === true" />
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
  </div>
</template>
