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

const unreadLabel = computed(() => (props.unread > 99 ? '99+' : String(props.unread)))

function cancelPress(): void {
  if (pressTimer.value !== null) {
    clearTimeout(pressTimer.value)
    pressTimer.value = null
  }
}

function startPress(): void {
  if (props.deleting) return
  longPressFired.value = false
  pressTimer.value = window.setTimeout(() => {
    pressTimer.value = null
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
  <li>
    <button
      type="button"
      class="flex w-full min-w-0 items-center p-4 text-left active:bg-surface-field"
      :class="invalid ? 'opacity-60' : undefined"
      @click="onClick"
      @pointerdown="startPress"
      @pointerup="cancelPress"
      @pointerleave="cancelPress"
      @pointercancel="cancelPress"
      @contextmenu.prevent
    >
      <Avatar :name="name" :src="avatar" size="list" />
      <span class="ml-3 min-w-0 flex-1">
        <span class="flex items-center">
          <span class="block min-w-0 flex-1 truncate text-body font-semibold text-text-primary">
            {{ name }}
          </span>
          <span class="ml-2 flex-none text-small text-text-secondary">{{ time }}</span>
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
            class="ml-2 min-w-5 flex-none rounded-full bg-chat-accent px-1.5 text-center text-small leading-5 text-chat-accent-text"
          >
            {{ unreadLabel }}
          </span>
        </span>
      </span>
    </button>
  </li>
</template>
