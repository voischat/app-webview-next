<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'

const LONG_PRESS_MS = 500

const props = withDefaults(
  defineProps<{
    avatar?: string | null
    deleting?: boolean
    invalid?: boolean
    name: string
    preview: string
    time: string
    unread?: number
  }>(),
  {
    avatar: null,
    deleting: false,
    invalid: false,
    unread: 0,
  },
)

const emit = defineEmits<{
  click: []
  delete: []
}>()

const { t } = useI18n({ useScope: 'global' })

const pressTimer = shallowRef<number | null>(null)
const longPressFired = shallowRef(false)
const pressing = shallowRef(false)

const unreadLabel = computed(() => (props.unread > 99 ? '99+' : String(props.unread)))

function cancelPress(): void {
  pressing.value = false
  if (pressTimer.value !== null) {
    clearTimeout(pressTimer.value)
    pressTimer.value = null
  }
}

function startPress(event: PointerEvent): void {
  if (props.deleting || pressTimer.value !== null || !event.isPrimary) return
  pressing.value = true
  longPressFired.value = false
  pressTimer.value = window.setTimeout(() => {
    pressTimer.value = null
    pressing.value = false
    longPressFired.value = true
    emit('delete')
  }, LONG_PRESS_MS)
}

function onClick(): void {
  if (longPressFired.value) {
    longPressFired.value = false
    return
  }
  emit('click')
}

onBeforeUnmount(cancelPress)
</script>

<template>
  <li class="flex items-center">
    <button
      type="button"
      class="relative flex min-w-0 flex-1 select-none items-center overflow-hidden p-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
      :class="invalid ? 'opacity-60' : undefined"
      @click="onClick"
      @pointerdown="startPress"
      @pointerup="cancelPress"
      @pointerleave="cancelPress"
      @pointercancel="cancelPress"
      @contextmenu.prevent
    >
      <span
        aria-hidden="true"
        class="chat-session-hold pointer-events-none absolute inset-0 bg-danger"
        :class="pressing ? 'chat-session-hold-active' : undefined"
      />
      <Avatar :name="name" :src="avatar" size="list" />
      <span class="relative ml-3 min-w-0 flex-1">
        <span class="flex items-center">
          <span class="block min-w-0 flex-1 truncate text-body font-semibold text-text-primary">
            {{ name }}
          </span>
          <span class="ml-2 flex-none text-small text-text-secondary tabular-nums">{{ time }}</span>
        </span>
        <span class="mt-1 flex items-center text-body text-text-secondary">
          <span
            v-if="invalid"
            class="mr-2 flex-none rounded-small bg-surface-field px-1.5 text-small text-danger"
          >
            {{ t('chat.invalidBadge') }}
          </span>
          <span class="min-w-0 flex-1 truncate">{{ preview }}</span>
          <span
            v-if="unread > 0"
            class="ml-2 min-w-5 flex-none rounded-full bg-chat-accent px-1.5 text-center text-small leading-5 text-chat-accent-text tabular-nums"
          >
            {{ unreadLabel }}
          </span>
        </span>
      </span>
    </button>
    <button
      type="button"
      class="icon-button h-11 w-11 flex-none text-danger-soft-text focus-visible:ring-2 focus-visible:ring-danger-soft-text/40"
      :aria-label="t('chat.deleteSession')"
      :disabled="deleting"
      @click="emit('delete')"
    >
      <span class="i-ph-trash text-lg" aria-hidden="true" />
    </button>
  </li>
</template>

<style>
.chat-session-hold {
  transform: scaleX(0);
  transform-origin: left center;
  opacity: 0.1;
  transition: transform 200ms var(--ease-out);
}

.chat-session-hold-active {
  transform: scaleX(1);
  transition: transform 500ms linear;
}

@media (prefers-reduced-motion: reduce) {
  .chat-session-hold {
    transform: none;
    opacity: 0;
    transition: opacity 150ms var(--ease-out);
  }

  .chat-session-hold-active {
    transform: none;
    opacity: 0.1;
    transition: opacity 500ms linear;
  }
}
</style>
