<script setup lang="ts">
import { useDark } from '@vueuse/core'
import { computed, onErrorCaptured, shallowRef, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '~/components/AppLayout.vue'
import ToastHost from '~/components/ToastHost.vue'
import { useLangQuery } from '~/composables/useLangQuery'
import { usePageParams } from '~/composables/usePageParams'
import { useRouteEnterAnimation } from '~/composables/useRouteEnterAnimation'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { nativeTheme } from '~/composables/useNativePreferences'
import { useAccountProfile } from '~/composables/useAccountProfile'
import { copyToClipboard } from '~/bridge/clipboard-bridge'

const { t } = useI18n()
const isDark = useDark({ storage: sessionStorage })
usePageParams()
useAccountProfile()
const route = useRoute()
const { routeAnimating } = useRouteEnterAnimation(() => route.path)

function syncThemeColor(dark: boolean): void {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (!meta) return
  meta.setAttribute('content', dark ? '#121212' : '#f9fafb')
}

watch(isDark, syncThemeColor, { immediate: true })
watch(
  nativeTheme,
  (fromNative) => {
    if (fromNative === 'dark') isDark.value = true
    if (fromNative === 'light') isDark.value = false
  },
  { immediate: true },
)
useLangQuery()

const error = shallowRef<Error | null>(null)
const detailsVisible = import.meta.env.DEV || isWebviewDebug()
const copied = shallowRef(false)
const errorDetails = computed(() => {
  const current = error.value
  if (!current) return ''
  return [
    `${current.name}: ${current.message}`,
    current.stack ?? '',
    `URL: ${location.href}`,
    `UA: ${navigator.userAgent}`,
    `Time: ${new Date().toISOString()}`,
  ]
    .filter(Boolean)
    .join('\n\n')
})

async function copyDetails(): Promise<void> {
  copied.value = await copyToClipboard(errorDetails.value)
}

onErrorCaptured((err) => {
  const current = err instanceof Error ? err : new Error(String(err))
  console.error('[App.onErrorCaptured]', current)
  error.value = current
  copied.value = false
  return false
})
</script>

<template>
  <AppLayout :class="{ 'route-enter': routeAnimating }">
    <div v-if="error" class="page flex flex-col items-center justify-center p-8">
      <h1 class="text-lg font-bold mb-2">{{ t('error.title') }}</h1>
      <p class="text-body text-text-secondary text-center mb-6">
        {{ t('error.description') }}
      </p>
      <div v-if="detailsVisible" class="w-full">
        <p class="mb-2 text-small font-medium text-text-secondary">{{ t('error.details') }}</p>
        <pre
          class="max-h-[45vh] w-full overflow-auto whitespace-pre-wrap break-all rounded-standard bg-surface-field p-3 text-left font-mono text-small text-text-primary"
          >{{ errorDetails }}</pre>
      </div>
      <div class="mt-6 flex w-full flex-col space-y-3">
        <button type="button" class="btn-primary" @click="error = null">
          {{ t('error.retry') }}
        </button>
        <button
          v-if="detailsVisible"
          type="button"
          class="text-small text-primary"
          @click="copyDetails"
        >
          {{ copied ? t('error.copied') : t('error.copy') }}
        </button>
      </div>
    </div>
    <RouterView v-else />
  </AppLayout>
  <ToastHost />
</template>
