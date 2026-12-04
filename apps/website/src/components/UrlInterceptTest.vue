<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'global' })

/**
 * Full-document targets on purpose: the app's hash router only changes the
 * fragment, and a same-document navigation never reaches native. The Android
 * container intercepts every navigation the page starts and loads it in place
 * (`view.loadUrl(url); return true`), so each action replaces this page; the
 * system back button returns.
 */
const HTTPS_TARGET = 'https://example.com/?from=vois-webview-https'
/** Non-http(s): native still calls `view.loadUrl()`, which fails inside the WebView. */
const SCHEME_TARGET = 'vois-test://should-override-url-loading'
/** The container never hands `tel:` to the system; it intercepts and loads it in place. */
const TEL_TARGET = 'tel:10086'
const IFRAME_TARGET = 'https://example.com/?from=vois-webview-iframe'

function openWithLocation(): void {
  // Renderer-initiated navigation; the callback also receives JavaScript navigations.
  window.location.assign(HTTPS_TARGET)
}

let frame: HTMLIFrameElement | null = null

function openInIframe(): void {
  // Subframe navigations reach the callback too; the WVJB transport rides the
  // same path with its yy:// iframe URLs. One reused frame keeps repeat taps clean.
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
