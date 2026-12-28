<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'

const props = withDefaults(
  defineProps<{
    avatar?: string | null
    invalid?: boolean
    name: string
    preview: string
    time: string
    unread?: number
  }>(),
  {
    avatar: null,
    invalid: false,
    unread: 0,
  },
)

const emit = defineEmits<{
  click: []
}>()

const { t } = useI18n({ useScope: 'global' })

const unreadLabel = computed(() => (props.unread > 99 ? '99+' : String(props.unread)))
</script>

<template>
  <button
    type="button"
    class="flex min-w-0 h-full w-full select-none items-center overflow-hidden p-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
    :class="invalid ? 'opacity-60' : undefined"
    @click="emit('click')"
    @contextmenu.prevent
  >
    <Avatar :name="name" :src="avatar" size="list" />
    <span class="ml-3 min-w-0 flex-1">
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
</template>
