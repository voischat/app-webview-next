<script setup lang="ts">
import { useQueryCache } from '@pinia/colada'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import VerificationCodeInput from '~/components/device/VerificationCodeInput.vue'
import { useDeviceBind } from '~/composables/useDeviceBind'
import { usePageBack } from '~/composables/usePageBack'
import { isValidPairingCode, VERIFICATION_CODE_ERROR } from '~/weila/device-bind'
import { getCore, loginState, startWeilaSession } from '~/weila/core'

const { t } = useI18n({ useScope: 'global' })
const { goBack } = usePageBack()
const queryCache = useQueryCache()

void startWeilaSession()

const code = shallowRef('')
const invalid = shallowRef(false)
const error = shallowRef('')

const { state: bindState, bind, reset } = useDeviceBind({ getCore })
const codeInput = useTemplateRef<InstanceType<typeof VerificationCodeInput>>('codeInput')

const booting = computed(
  () => loginState.value.kind === 'initializing' || loginState.value.kind === 'login-pending',
)
const failed = computed(() => loginState.value.kind === 'failed')
const ready = computed(() => loginState.value.kind === 'ready')
const waiting = computed(() => bindState.value.kind === 'waiting')

const failureMessage = computed(() => {
  const state = loginState.value
  if (state.kind !== 'failed') return ''
  if (state.reason === 'no-credentials') return t('device.bindUnavailableNoCredentials')
  if (state.reason === 'kicked') return t('device.bindSessionEnded')
  return t('device.bindFailed')
})

watch(code, () => {
  invalid.value = false
  error.value = ''
})

watch(loginState, (state) => {
  if (state.kind === 'failed') reset()
})

watch(bindState, (state) => {
  if (state.kind === 'accepted') {
    finishBind()
    return
  }
  if (state.kind === 'rejected') {
    error.value = t('device.bindRejected')
    void nextTick(() => codeInput.value?.focus())
    return
  }
  if (state.kind === 'failed') {
    if (state.code === VERIFICATION_CODE_ERROR) {
      invalid.value = true
      error.value = t('device.bindCodeInvalid')
    } else {
      error.value = state.message || t('device.bindFailed')
    }
    void nextTick(() => codeInput.value?.focus())
  }
})

function finishBind(): void {
  for (const entry of queryCache.getEntries({
    key: ['device-management', 'devices'],
    exact: true,
  })) {
    queryCache.remove(entry)
  }
  void queryCache.invalidateQueries({ key: ['device-management'] })
  goBack()
}

function submit(): void {
  if (waiting.value || !ready.value) return
  error.value = ''
  if (!isValidPairingCode(code.value)) {
    invalid.value = true
    error.value = t('device.bindCodeIncomplete')
    codeInput.value?.focus()
    return
  }
  invalid.value = false
  void bind(code.value)
}

function retry(): void {
  reset()
  void startWeilaSession()
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.bindTitle')" />

    <main v-if="failed" class="p-4">
      <div class="py-12 text-center">
        <p class="text-title-compact font-medium">{{ t('device.bindUnavailableTitle') }}</p>
        <p class="mt-2 text-body text-text-secondary">{{ failureMessage }}</p>
        <button
          type="button"
          class="mt-6 rounded-small bg-primary px-4 py-2 text-primary-text press"
          @click="retry"
        >
          {{ t('translation.retry') }}
        </button>
      </div>
    </main>

    <main v-else-if="booting || !ready" class="p-4">
      <div class="py-12 text-center text-body text-text-secondary" role="status">
        {{ t('translation.loading') }}
      </div>
    </main>

    <main v-else class="p-4">
      <form :aria-busy="waiting" novalidate @submit.prevent="submit()">
        <h2 class="text-header font-semibold">{{ t('device.bindManualSetup') }}</h2>
        <div class="mt-6">
          <VerificationCodeInput
            ref="codeInput"
            v-model="code"
            :disabled="waiting"
            :invalid="invalid"
            :aria-label="t('device.bindCodeLabel')"
          />
          <p class="mt-3 text-center text-small text-text-secondary">
            {{ t('device.bindCodeTip') }}
          </p>
        </div>
        <FormFieldError :message="error" />
        <p
          v-if="waiting"
          class="mt-4 flex items-center justify-center text-body text-text-secondary"
          role="status"
        >
          <span class="i-ph-spinner mr-2 animate-spin" aria-hidden="true" />
          {{ t('device.bindWaiting') }}
        </p>
        <button type="submit" class="mt-10 btn-primary" :disabled="waiting">
          {{ t('device.bindPair') }}
        </button>
      </form>
    </main>
  </div>
</template>
