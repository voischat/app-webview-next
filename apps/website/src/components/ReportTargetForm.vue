<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { integer, maxValue, minValue, number, object, pipe, safeInteger } from 'valibot'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import ResultModal from '~/components/ResultModal.vue'
import { parseAccountId } from '~/composables/useAccountId'
import { useFormValidation } from '~/composables/useFormValidation'
import { useWebviewBridge } from '~/composables/useWebviewBridge'
import { weilaFetch } from '~/api/client'
import { descriptionSchema, MAX_DESCRIPTION_LENGTH } from '~/utils/field-schema'
import { userErrorMessage } from '~/utils/user-error'

const props = defineProps<{
  target: 'user' | 'group'
}>()

const route = useRoute()
const { t, tm } = useI18n({ useScope: 'global' })

// SAFETY: locale JSON defines reportTarget.reasons as a flat string map
const reasons = computed(() => Object.values(tm('reportTarget.reasons')) as string[])

const title = computed(() => t(`reportTarget.${props.target}.title`))
const targetId = computed(() => {
  const rawId = route.query.id
  return parseAccountId(Array.isArray(rawId) ? rawId[0] : rawId)
})

const schema = computed(() =>
  object({
    targetId: pipe(number(), integer(), minValue(1), safeInteger()),
    reasonIndex: pipe(number(), minValue(0), maxValue(reasons.value.length - 1)),
    content: descriptionSchema({
      required: t('validation.required'),
      tooLong: t('validation.descriptionTooLong', { max: MAX_DESCRIPTION_LENGTH }),
    }),
  }),
)

const { data, errors, resetErrors, validate, validateField } = useFormValidation(schema, () => ({
  targetId: targetId.value ?? 0,
  reasonIndex: 0,
  content: '',
}))

const isSubmitting = shallowRef(false)
const submitError = shallowRef('')
const modal = shallowRef<{ message: string } | null>(null)
const footerError = computed(
  () => (errors.value.targetId ? t('reportTarget.invalidId') : '') || submitError.value,
)

async function handleSubmit(): Promise<void> {
  if (isSubmitting.value) return

  if (!(await validate())) return

  submitError.value = ''
  isSubmitting.value = true
  try {
    const response = await weilaFetch<void>(`/v2/feedback/report-${props.target}`, {
      body: {
        id: data.value.targetId,
        type: reasons.value[data.value.reasonIndex],
        content: data.value.content.trim(),
      },
    })
    data.value.content = ''
    resetErrors()
    modal.value = {
      message: props.target === 'user' ? t('reportTarget.user.success') : response.errmsg,
    }
  } catch (error) {
    submitError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  } finally {
    isSubmitting.value = false
  }
}

function closeModal(): void {
  useWebviewBridge()?.send('close-page')
  modal.value = null
}
</script>

<template>
  <div class="page">
    <PageHeader :title="title" />

    <main class="p-4 pb-28">
      <form novalidate @submit.prevent="handleSubmit">
        <fieldset>
          <legend class="mb-3 text-2nd-body font-semibold">
            {{ t('reportTarget.selectReasons') }}
          </legend>
          <div class="overflow-hidden rounded-standard bg-surface-field">
            <label
              v-for="(reason, index) in reasons"
              :key="reason"
              class="min-h-13 flex cursor-pointer items-center px-6 text-2nd-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
              :class="index === data.reasonIndex ? 'bg-surface-selected' : ''"
            >
              <input
                v-model="data.reasonIndex"
                class="sr-only"
                type="radio"
                name="reason"
                :value="index"
                @blur="validateField('reasonIndex')"
              />
              {{ reason }}
            </label>
          </div>
          <FormFieldError :message="errors.reasonIndex" />
        </fieldset>

        <label class="mt-8 mb-3 block text-2nd-body font-semibold" for="report-remark">
          {{ t('reportTarget.remark') }}
        </label>
        <textarea
          id="report-remark"
          v-model="data.content"
          :maxlength="MAX_DESCRIPTION_LENGTH"
          rows="5"
          class="input-field min-h-29"
          :placeholder="t(`reportTarget.${target}.placeholder`)"
          @blur="validateField('content')"
        />
        <FormFieldError :message="errors.content" />

        <footer
          class="fixed inset-x-0 bottom-0 bg-surface-elevated px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-3"
        >
          <FormFieldError :message="footerError" />
          <button type="submit" class="btn-primary" :disabled="isSubmitting">
            {{ t('reportTarget.submit') }}
          </button>
        </footer>
      </form>
    </main>

    <ResultModal v-if="modal" type="success" :message="modal.message" @close="closeModal" />
  </div>
</template>
