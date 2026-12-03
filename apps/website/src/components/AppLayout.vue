<script setup lang="ts">
import { useMutationObserver, useResizeObserver } from '@vueuse/core'
import { computed, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import VersionFooter from '~/components/VersionFooter.vue'

const appVersion = import.meta.env.APP_VERSION
const layout = useTemplateRef<HTMLElement>('layout')
const content = useTemplateRef<HTMLElement>('content')
const footer = computed(() =>
  layout.value?.querySelector<HTMLElement>('[data-slot="version-footer"]'),
)
const fixedFooters = shallowRef<HTMLElement[]>([])
const footerHeight = shallowRef(0)
const fixedFooterHeight = shallowRef(0)

const styleVars = computed(() => ({
  '--version-footer-height': `${footerHeight.value}px`,
  '--app-fixed-action-height': `${fixedFooterHeight.value}px`,
}))

function measureFooter(): void {
  footerHeight.value = footer.value?.getBoundingClientRect().height ?? 0
}

function applyFooterOffsets(): void {
  for (const element of fixedFooters.value) {
    const bottom = `${footerHeight.value}px`
    if (element.style.bottom !== bottom) element.style.bottom = bottom
  }
}

function measureFixedFooters(): void {
  fixedFooterHeight.value = fixedFooters.value.reduce(
    (height, element) => Math.max(height, element.getBoundingClientRect().height),
    0,
  )
  applyFooterOffsets()
}

/** Fixed action bars live inside route components, so the layout owns their shared offset. */
function syncFixedFooters(): void {
  fixedFooters.value = [...(content.value?.querySelectorAll<HTMLElement>('footer') ?? [])].filter(
    (element) =>
      element.dataset.slot !== 'version-footer' && getComputedStyle(element).position === 'fixed',
  )
  measureFixedFooters()
}

useResizeObserver(footer, measureFooter)
useResizeObserver(() => fixedFooters.value, measureFixedFooters)
useMutationObserver(content, syncFixedFooters, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['class', 'style'],
})
watch(footerHeight, applyFooterOffsets)

onMounted(() => {
  measureFooter()
  syncFixedFooters()
})
</script>

<template>
  <div ref="layout" class="app-layout" :style="styleVars">
    <div
      ref="content"
      class="app-layout__content"
      :class="{ 'app-layout__content--fixed-action': fixedFooterHeight > 0 }"
    >
      <slot />
    </div>
    <VersionFooter :version="appVersion" />
  </div>
</template>

<style scoped>
.app-layout {
  display: flex;
  min-height: 100vh;
  flex-direction: column;
  padding-bottom: var(--version-footer-height);
}

.app-layout__content {
  min-width: 0;
  flex: 1;
}

.app-layout__content--fixed-action {
  padding-bottom: var(--app-fixed-action-height);
}

.app-layout__content--fixed-action :deep(.page) {
  min-height: calc(100vh - var(--version-footer-height) - var(--app-fixed-action-height));
}

.app-layout__content :deep(.page) {
  min-height: calc(100vh - var(--version-footer-height));
}

.app-layout__content :deep(.h-screen) {
  height: calc(100vh - var(--version-footer-height));
}

.app-layout__content :deep(.map-viewport) {
  bottom: var(--version-footer-height);
}

.app-layout__content :deep(.fab.fixed) {
  bottom: calc(var(--version-footer-height) + var(--app-fixed-action-height) + 2rem);
}
</style>
