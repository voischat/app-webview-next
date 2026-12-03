<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { AppBridgeError } from '~/utils/bridge/errors'
import { AUTH_EXPIRED_ERRCODE, WeilaApiError } from '~/utils/api'

const { t } = useI18n()

const props = defineProps<{
  status: 'pending' | 'error' | 'success'
  error?: Error | null
  empty?: boolean
  emptyText?: string
}>()

defineEmits<{
  retry: []
}>()

const errorMessage = computed(() => props.error?.message ?? '')

/** A missing or rejected session is fixed by signing in, not by retrying the call. */
const needsLogin = computed(
  () =>
    (props.error instanceof AppBridgeError && props.error.code === 'AUTH_REQUIRED') ||
    (props.error instanceof WeilaApiError && props.error.errcode === AUTH_EXPIRED_ERRCODE),
)
</script>

<template>
  <div v-if="status === 'pending'" class="py-12 text-center text-body text-text-secondary">
    {{ t('translation.loading') }}
  </div>

  <div v-else-if="status === 'error'" class="py-12 text-center">
    <p class="text-body text-danger">{{ errorMessage }}</p>
    <RouterLink v-if="needsLogin" to="/login" class="btn-primary mt-4 inline-block">
      {{ t('login.title') }}
    </RouterLink>
    <button
      v-else
      type="button"
      class="mt-4 rounded-small bg-primary px-4 py-2 text-primary-text"
      @click="$emit('retry')"
    >
      {{ t('translation.retry') }}
    </button>
  </div>

  <p v-else-if="empty" class="py-12 text-center text-body text-text-secondary">
    {{ emptyText }}
  </p>

  <slot v-else />
</template>
