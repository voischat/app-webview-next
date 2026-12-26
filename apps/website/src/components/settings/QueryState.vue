<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isSessionExpiredError } from '~/api/client'
import { closePage, isClosableBridgeError } from '~/bridge/close-page-bridge'

const { t } = useI18n()

const props = defineProps<{
  status: 'pending' | 'error' | 'success'
  error?: Error | null
  optional?: boolean
  empty?: boolean
  emptyText?: string
}>()

defineEmits<{
  retry: []
}>()

const errorMessage = computed(() => {
  const error = props.error
  if (error === null || error === undefined || error instanceof TypeError) {
    return t('error.networkError')
  }
  return error.message || t('error.networkError')
})
const canClosePage = computed(() => isClosableBridgeError(props.error))
const sessionExpired = computed(() => isSessionExpiredError(props.error))
</script>

<template>
  <template v-if="!optional && status === 'pending'">
    <slot name="loading">
      <div class="py-12 text-center text-body text-text-secondary">
        {{ t('translation.loading') }}
      </div>
    </slot>
  </template>

  <div v-else-if="!optional && status === 'error'" class="py-12 text-center">
    <template v-if="!sessionExpired">
      <p class="break-words text-body text-danger">{{ errorMessage }}</p>
      <button
        type="button"
        class="mt-4 rounded-small bg-primary px-4 py-2 text-primary-text press"
        @click="canClosePage ? closePage() : $emit('retry')"
      >
        {{ canClosePage ? t('modal.close') : t('translation.retry') }}
      </button>
    </template>

    <Teleport to="body">
      <div
        v-if="sessionExpired"
        class="fixed inset-0 z-modal flex flex-col items-center justify-center bg-surface px-8"
      >
        <p class="break-words text-center text-body text-danger">{{ errorMessage }}</p>
        <button
          type="button"
          class="mt-6 rounded-small bg-primary px-4 py-2 text-primary-text press"
          @click="closePage()"
        >
          {{ t('modal.close') }}
        </button>
      </div>
    </Teleport>
  </div>

  <p v-else-if="empty" class="py-12 text-center text-body text-text-secondary">
    {{ emptyText }}
  </p>

  <slot v-else />
</template>
