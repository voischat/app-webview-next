<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'

withDefaults(
  defineProps<{
    avatar?: string | null
    deleting?: boolean
    invalid?: boolean
    name: string
    preview: string
    time: string
    typeName: string
  }>(),
  {
    avatar: null,
    deleting: false,
    invalid: false,
  },
)

defineEmits<{
  click: []
  delete: []
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <li>
    <div
      class="flex overflow-hidden rounded-standard bg-surface-elevated"
      :class="invalid ? 'opacity-60' : undefined"
    >
      <button
        type="button"
        class="min-h-14 min-w-0 flex-1 flex items-center p-4 text-left active:bg-surface-field"
        @click="$emit('click')"
      >
        <Avatar :name="name" :src="avatar" />
        <span class="ml-3 min-w-0 flex-1">
          <span class="flex items-center">
            <span class="block min-w-0 flex-1 truncate text-title-compact font-medium">{{
              name
            }}</span>
            <span class="ml-2 flex-none text-small text-text-secondary">{{ time }}</span>
          </span>
          <span class="mt-1 flex items-center text-body text-text-secondary">
            <span class="flex-none">{{ typeName }}</span>
            <span
              v-if="invalid"
              class="ml-2 flex-none rounded-small bg-surface-field px-1.5 text-small text-danger"
            >
              {{ t('chat.invalidBadge') }}
            </span>
            <span v-if="preview" class="ml-2 min-w-0 truncate">{{ preview }}</span>
          </span>
        </span>
      </button>
      <button
        type="button"
        class="flex w-12 flex-none items-center justify-center active:bg-surface-field disabled:opacity-50"
        :aria-label="t('chat.ariaDeleteSession')"
        :disabled="deleting"
        @click="$emit('delete')"
      >
        <span
          :class="deleting ? 'i-ph-spinner animate-spin' : 'i-ph-trash'"
          class="text-lg text-text-secondary"
          aria-hidden="true"
        />
      </button>
    </div>
  </li>
</template>
