<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import PageHeader from '~/components/PageHeader.vue'
import LoginAccountInput from '~/components/login/LoginAccountInput.vue'
import { passwordLoginAvailable, usePasswordLoginAvailable } from '~/composables/usePasswordLogin'
import { usePageBack } from '~/composables/usePageBack'
import { useAccounts } from '~/composables/useAccounts'
import { ACCOUNT_COUNTRY_CODE, PHONE_COUNTRY_CODE } from '~/utils/auth/constants'

/**
 * Signs in with an external account where the host serves the bridge-auth
 * endpoints. Native owns auth inside the app; a browser without those endpoints
 * cannot mint a token the `/v2` APIs accept, so the form reports that the host
 * cannot sign in instead of pretending the page belongs in the app.
 */
const available = usePasswordLoginAvailable()

const { t } = useI18n({ useScope: 'global' })
const { goBack } = usePageBack()
const { savedCredentials, signIn } = useAccounts()

const account = shallowRef('')
const password = shallowRef('')
const error = shallowRef('')
const submitting = shallowRef(false)
const accountHistory = useStorage<Record<string, string[]>>('vois-login-accounts', {}, undefined, {
  shallow: true,
  deep: false,
})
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
    error.value = loginError instanceof Error ? loginError.message : String(loginError)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('login.title')" />

    <main class="p-4">
      <form class="card space-y-4" novalidate @submit.prevent="submit()">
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
            class="input-field mt-2"
            :placeholder="t('login.password')"
          />
        </label>

        <p v-if="error" class="text-small text-danger">{{ error }}</p>

        <p v-if="available === false" class="text-small text-text-secondary">
          {{ t('login.unavailable') }}
        </p>

        <button type="submit" class="btn-primary" :disabled="submitting || available === false">
          {{ submitting ? t('login.submitting') : t('login.submit') }}
        </button>
      </form>
    </main>
  </div>
</template>
