<script setup lang="ts">
import { Avatar, AvatarFallback, AvatarImage } from '@ui-sdk/vue/avatar'
import { computed } from 'vue'

type AvatarSize = 'sm' | 'md' | 'list' | 'profile' | 'lg' | 'xl' | '2xl'

const props = withDefaults(
  defineProps<{
    alt?: string
    name: string
    online?: boolean
    showStatus?: boolean
    size?: AvatarSize
    src?: string | null
    statusLabel?: string
  }>(),
  {
    alt: '',
    online: undefined,
    showStatus: false,
    size: 'md',
    src: null,
    statusLabel: undefined,
  },
)

const SIZE_CLASS = {
  sm: 'h-8 w-8 text-2nd-body',
  md: 'h-11 w-11 text-header',
  list: 'h-12 w-12 text-2nd-body',
  profile: 'h-14 w-14 text-subtitle',
  lg: 'h-16 w-16 text-title',
  xl: 'h-20 w-20 text-2xl',
  '2xl': 'h-24 w-24 text-3xl',
} satisfies Record<AvatarSize, string>

function firstGrapheme(text: string): string {
  if ('Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    const [first] = segmenter.segment(text)
    if (first) return first.segment
  }
  return Array.from(text)[0] ?? '?'
}

const initial = computed(() => {
  const trimmed = props.name.trim()
  return trimmed ? firstGrapheme(trimmed) : '?'
})
</script>

<template>
  <Avatar
    class="relative flex flex-none items-center justify-center overflow-hidden rounded-full bg-surface-muted text-text-secondary"
    :class="SIZE_CLASS[size]"
  >
    <AvatarImage
      v-if="src"
      :src="src"
      :alt="alt"
      class="absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ease-[var(--ease-out)]"
    />
    <AvatarFallback v-slot="{ state }">
      <span
        v-if="state.loadingStatus === 'loading' || (state.loadingStatus === 'idle' && src)"
        class="i-ph-spinner animate-spin"
        aria-hidden="true"
      />
      <template v-else>{{ initial }}</template>
    </AvatarFallback>
    <span
      v-if="showStatus && online !== undefined"
      class="status-dot"
      :class="online ? 'bg-blue-500' : 'bg-fill'"
      :aria-label="statusLabel"
      :role="statusLabel ? 'img' : undefined"
    />
  </Avatar>
</template>
