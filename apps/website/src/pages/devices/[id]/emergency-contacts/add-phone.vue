<script setup lang="ts">
import { useMutation, useQueryCache } from '@pinia/colada'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { object, pipe, regex, string, trim } from 'valibot'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useFormValidation } from '~/composables/useFormValidation'
import { usePageBack } from '~/composables/usePageBack'
import { useToast } from '~/composables/useToast'
import { userErrorMessage } from '~/utils/user-error'
import { addEmergencyPhoneContact } from '~/api/device'
import { MAX_NAME_LENGTH, nameSchema } from '~/utils/field-schema'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { goBack } = usePageBack()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))

const schema = computed(() =>
  object({
    phone: pipe(string(), trim(), regex(/^\+?\d{5,15}$/, t('device.emergencyPhoneInvalid'))),
    name: nameSchema({
      required: t('validation.required'),
      tooLong: t('validation.nameTooLong', { max: MAX_NAME_LENGTH }),
      singleLine: t('validation.nameSingleLine'),
    }),
  }),
)

const { data, errors, submitError, validate } = useFormValidation(schema, {
  phone: '',
  name: '',
})

const addMutation = useMutation({
  mutation: (input: { name: string; phone: string }) => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return addEmergencyPhoneContact(deviceId.value, input.name, input.phone)
  },
})

async function save(): Promise<void> {
  if (addMutation.isLoading.value) return
  if (!(await validate())) return
  try {
    await addMutation.mutateAsync({
      name: data.value.name.trim(),
      phone: data.value.phone.trim(),
    })
    await queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] })
    showToast(t('device.emergencyContactAdded'))
    goBack()
  } catch (error) {
    submitError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

function onNameEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  void save()
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.emergencyAddPhoneTitle')" />

    <main class="p-4">
      <section class="flex justify-center py-6">
        <span
          class="h-24 w-24 flex items-center justify-center rounded-large bg-surface-muted text-4xl text-text-secondary"
          aria-hidden="true"
        >
          <span class="i-ph-user" />
        </span>
      </section>

      <div class="space-y-3">
        <input
          v-model="data.phone"
          class="input-field h-12 py-0"
          type="tel"
          inputmode="tel"
          enterkeyhint="next"
          autocomplete="off"
          maxlength="16"
          :placeholder="t('device.emergencyPhonePlaceholder')"
          :aria-label="t('device.emergencyPhonePlaceholder')"
          :disabled="addMutation.isLoading.value"
        />
        <FormFieldError :message="errors.phone" />
        <input
          v-model="data.name"
          class="input-field h-12 py-0"
          type="text"
          enterkeyhint="done"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          :maxlength="MAX_NAME_LENGTH"
          :placeholder="t('device.emergencyNamePlaceholder')"
          :aria-label="t('device.emergencyNamePlaceholder')"
          :disabled="addMutation.isLoading.value"
          @keydown.enter="onNameEnter"
        />
        <FormFieldError :message="errors.name" />
      </div>

      <p class="mt-4 text-center text-small text-text-secondary">
        {{ t('device.emergencyTipNotify') }}
      </p>

      <FormFieldError :message="submitError" />

      <button
        type="button"
        class="mt-6 btn-primary"
        :disabled="addMutation.isLoading.value"
        @click="save"
      >
        {{ addMutation.isLoading.value ? t('device.saving') : t('device.emergencySave') }}
      </button>
    </main>
  </div>
</template>
