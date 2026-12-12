<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'global' })

const HTTPS_TARGET = 'https://example.com/?from=vois-webview-https'
const SCHEME_TARGET = 'vois-test://should-override-url-loading'
const TEL_TARGET = 'tel:10086'
const IFRAME_TARGET = 'https://example.com/?from=vois-webview-iframe'

function openWithLocation(): void {
  window.location.assign(HTTPS_TARGET)
}

let frame: HTMLIFrameElement | null = null

function openInIframe(): void {
  if (!frame) {
    frame = document.createElement('iframe')
    frame.hidden = true
    document.body.append(frame)
  }
  frame.src = IFRAME_TARGET
}
</script>

<template>
  <section class="space-y-3">
    <h2 class="section-title">{{ t('testTools.urlInterceptTitle') }}</h2>
    <a
      :href="HTTPS_TARGET"
      class="min-h-12 flex items-center justify-center text-center btn-secondary"
    >
      {{ t('testTools.urlInterceptHttpsLink') }}
    </a>
    <button type="button" class="min-h-12 btn-secondary" @click="openWithLocation">
      {{ t('testTools.urlInterceptHttpsLocation') }}
    </button>
    <a
      :href="SCHEME_TARGET"
      class="min-h-12 flex items-center justify-center text-center btn-secondary"
    >
      {{ t('testTools.urlInterceptScheme') }}
    </a>
    <a
      :href="TEL_TARGET"
      class="min-h-12 flex items-center justify-center text-center btn-secondary"
    >
      {{ t('testTools.urlInterceptTel') }}
    </a>
    <button type="button" class="min-h-12 btn-secondary" @click="openInIframe">
      {{ t('testTools.urlInterceptIframe') }}
    </button>
    <p class="text-small text-text-secondary">{{ t('testTools.urlInterceptHint') }}</p>
  </section>
</template>
