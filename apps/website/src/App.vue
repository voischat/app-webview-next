<script setup lang="ts">
import { useDark } from '@vueuse/core'
import { computed, onErrorCaptured, shallowRef, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '~/components/AppLayout.vue'
import ToastHost from '~/components/ToastHost.vue'
import { useLangQuery } from '~/composables/useLangQuery'
import { usePageParams } from '~/composables/usePageParams'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { nativeTheme } from '~/composables/useNativePreferences'
import { useAccountProfile } from '~/composables/useAccountProfile'
import { pageSlideName } from '~/utils/route-slide'
import { copyToClipboard } from '~/bridge/clipboard-bridge'

const { t } = useI18n()
const isDark = useDark({ storage: sessionStorage })
usePageParams()
useAccountProfile()
const route = useRoute()
const slideName = shallowRef('page-slide-forward')

watch(
  () => route.path,
  (to, from) => {
    slideName.value = pageSlideName(to, from)
  },
)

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
  <AppLayout>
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
    <RouterView v-else v-slot="{ Component }">
      <div class="route-stage">
        <Transition :name="slideName">
          <component :is="Component" />
        </Transition>
      </div>
    </RouterView>
  </AppLayout>
  <ToastHost />
</template>

<style>
.route-stage {
  position: relative;
}

.route-stage .page-slide-forward-enter-active,
.route-stage .page-slide-back-enter-active,
.route-stage .page-slide-forward-leave-active,
.route-stage .page-slide-back-leave-active {
  transition:
    transform 220ms var(--ease-out),
    opacity 220ms var(--ease-out);
}

.route-stage .page-slide-forward-leave-active,
.route-stage .page-slide-back-leave-active {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

.route-stage .page-slide-forward-enter-active {
  position: relative;
}

.route-stage .page-slide-forward-enter-active,
.route-stage .page-slide-back-leave-active {
  z-index: 1;
}

.route-stage .page-slide-forward-enter-from {
  transform: translateX(100%);
}

.route-stage .page-slide-forward-leave-to {
  transform: translateX(-30%);
  opacity: 0.8;
}

.route-stage .page-slide-back-enter-from {
  transform: translateX(-30%);
  opacity: 0.8;
}

.route-stage .page-slide-back-leave-to {
  transform: translateX(100%);
}

@media (prefers-reduced-motion: reduce) {
  .route-stage .page-slide-forward-enter-active,
  .route-stage .page-slide-back-enter-active,
  .route-stage .page-slide-forward-leave-active,
  .route-stage .page-slide-back-leave-active {
    transition: opacity 180ms var(--ease-out);
  }

  .route-stage .page-slide-forward-enter-from,
  .route-stage .page-slide-forward-leave-to,
  .route-stage .page-slide-back-enter-from,
  .route-stage .page-slide-back-leave-to {
    transform: none;
    opacity: 0;
  }
}
</style>
