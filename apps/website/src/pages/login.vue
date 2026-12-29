<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import PageHeader from '~/components/PageHeader.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import LoginAccountInput from '~/components/login/LoginAccountInput.vue'
import { passwordLoginAvailable, usePasswordLoginAvailable } from '~/composables/usePasswordLogin'
import { usePageBack } from '~/composables/usePageBack'
import { useAccounts } from '~/composables/useAccounts'
import { userErrorMessage } from '~/utils/user-error'
import {
  ACCOUNT_COUNTRY_CODE,
  LOGIN_ACCOUNTS_HISTORY_KEY,
  PHONE_COUNTRY_CODE,
} from '~/auth/constants'

const available = usePasswordLoginAvailable()

const { t } = useI18n({ useScope: 'global' })
const { goBack } = usePageBack()
const { savedCredentials, signIn } = useAccounts()

const account = shallowRef('')
const password = shallowRef('')
const error = shallowRef('')
const submitting = shallowRef(false)
const accountHistory = useStorage<Record<string, string[]>>(
  LOGIN_ACCOUNTS_HISTORY_KEY,
  {},
  undefined,
  {
    shallow: true,
    deep: false,
  },
)
const savedAccounts = computed(() => [
  ...new Set([
    ...savedCredentials.value.map((saved) => saved.account),
    ...(accountHistory.value[ACCOUNT_COUNTRY_CODE] ?? []),
    ...(accountHistory.value[PHONE_COUNTRY_CODE] ?? []),
  ]),
])

account.value = savedCredentials.value[0]?.account ?? ''
watch(
  () => account.value.trim(),
  (name) => {
    password.value = savedCredentials.value.find((saved) => saved.account === name)?.password ?? ''
  },
  { immediate: true, flush: 'sync' },
)

async function submit(): Promise<void> {
  if (submitting.value) return
  error.value = ''

  if (!(await passwordLoginAvailable())) {
    error.value = t('login.unavailable')
    return
  }

  const name = account.value.trim()
  if (name === '' || password.value === '') {
    error.value = t('validation.required')
    return
  }
  const code = /^1[3-9]\d{9}$/.test(name) ? PHONE_COUNTRY_CODE : ACCOUNT_COUNTRY_CODE
  const submittedPassword = password.value

  submitting.value = true
  try {
    await signIn(name, submittedPassword)
    accountHistory.value = {
      ...accountHistory.value,
      [code]: [name, ...(accountHistory.value[code] ?? []).filter((saved) => saved !== name)].slice(
        0,
        10,
      ),
    }
    goBack()
  } catch (loginError) {
    error.value = userErrorMessage(
      loginError instanceof Error ? loginError : null,
      t('error.networkError'),
    )
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('login.title')" />

    <main class="p-4">
      <p v-if="available === false" class="card text-body text-text-secondary">
        {{ t('login.unavailable') }}
      </p>
      <form v-else class="card space-y-4" novalidate @submit.prevent="submit()">
        <LoginAccountInput
          v-model="account"
          :label="t('login.accountOrPhone')"
          :accounts="savedAccounts"
          :disabled="submitting"
        />

        <label class="block">
          <span class="text-2nd-body">{{ t('login.password') }}</span>
          <input
            v-model="password"
            :disabled="submitting"
            type="password"
            autocomplete="current-password"
            enterkeyhint="go"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            class="input-field mt-2"
            :placeholder="t('login.password')"
          />
        </label>

        <FormFieldError :message="error" class="break-words" />

        <button type="submit" class="btn-primary" :disabled="submitting">
          {{ submitting ? t('login.submitting') : t('login.submit') }}
        </button>
      </form>
    </main>
  </div>
</template>
