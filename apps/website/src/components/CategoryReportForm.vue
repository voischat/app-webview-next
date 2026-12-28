<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { maxValue, minValue, number, object, pipe } from 'valibot'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import ResultModal from '~/components/ResultModal.vue'
import { useFormValidation } from '~/composables/useFormValidation'
import { useWebviewBridge } from '~/composables/useWebviewBridge'
import { weilaFetch } from '~/api/client'
import { descriptionSchema, MAX_DESCRIPTION_LENGTH } from '~/utils/field-schema'
import { userErrorMessage } from '~/utils/user-error'

const props = defineProps<{
  endpoint: string
  i18nNamespace: 'feedback' | 'report'
  listKey: 'categories' | 'types'
  sectionLabelKey: 'category' | 'problemType'
  textareaLabelKey: 'yourFeedback' | 'whatHappened'
  placeholderKey: 'placeholder'
  submitKey: 'submit' | 'report'
  successFallbackKey?: 'successTitle'
}>()

const { t, tm } = useI18n({ useScope: 'global' })

const items = computed(() => {
  // SAFETY: each `<namespace>.<listKey>` locale entry is a flat string array
  return Object.values(tm(`${props.i18nNamespace}.${props.listKey}`)) as string[]
})

const rows = computed(() => {
  const result: { item: string; index: number }[][] = []
  for (let start = 0; start < items.value.length; start += 2) {
    result.push(
      items.value.slice(start, start + 2).map((item, offset) => ({ item, index: start + offset })),
    )
  }
  return result
})

const schema = computed(() =>
  object({
    index: pipe(number(), minValue(0), maxValue(items.value.length - 1)),
    content: descriptionSchema({
      required: t('validation.required'),
      tooLong: t('validation.descriptionTooLong', { max: MAX_DESCRIPTION_LENGTH }),
    }),
  }),
)

const { data, errors, resetErrors, validate, validateField } = useFormValidation(schema, {
  index: 0,
  content: '',
})

const isSubmitting = shallowRef(false)
const submitError = shallowRef('')
const modal = shallowRef<{ message: string } | null>(null)

async function handleSubmit(): Promise<void> {
  if (isSubmitting.value) return

  const isValid = await validate()
  if (!isValid) return

  submitError.value = ''
  isSubmitting.value = true
  try {
    const response = await weilaFetch<void>(props.endpoint, {
      body: {
        type: items.value[data.value.index],
        content: data.value.content.trim(),
      },
    })

    data.value.content = ''
    resetErrors()
    const fallback = props.successFallbackKey ? t(`modal.${props.successFallbackKey}`) : ''
    modal.value = { message: response.errmsg || fallback }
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
    <PageHeader :title="t(`${i18nNamespace}.title`)" />
    <main class="p-4 pb-28">
      <form novalidate @submit.prevent="handleSubmit">
        <section>
          <h2 class="section-title mb-4">{{ t(`${i18nNamespace}.${sectionLabelKey}`) }}</h2>
          <div class="space-y-3">
            <div v-for="(row, rowIndex) in rows" :key="rowIndex" class="flex">
              <button
                v-for="(entry, offset) in row"
                :key="entry.item"
                type="button"
                class="chip min-w-0 flex-1 h-auto min-h-10 py-2 break-words"
                :class="[
                  entry.index === data.index ? 'chip-selected' : 'chip-unselected',
                  offset < row.length - 1 ? 'mr-3' : '',
                ]"
                @click="data.index = entry.index"
              >
                {{ entry.item }}
              </button>
            </div>
          </div>
          <FormFieldError :message="errors.index" />
        </section>

        <section>
          <h2 class="section-title mt-6 mb-4">{{ t(`${i18nNamespace}.${textareaLabelKey}`) }}</h2>
          <textarea
            v-model="data.content"
            :maxlength="MAX_DESCRIPTION_LENGTH"
            rows="6"
            class="input-field"
            :placeholder="t(`${i18nNamespace}.${placeholderKey}`)"
            @blur="validateField('content')"
          />
          <p class="text-right text-small text-text-secondary mt-2">
            {{ data.content.length }}/{{ MAX_DESCRIPTION_LENGTH }}
          </p>
          <FormFieldError :message="errors.content" />
        </section>

        <footer
          class="fixed inset-x-0 bottom-0 bg-surface-elevated px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-3"
        >
          <FormFieldError :message="submitError" />
          <button type="submit" class="btn-primary" :disabled="isSubmitting">
            {{ t(`${i18nNamespace}.${submitKey}`) }}
          </button>
        </footer>
      </form>
    </main>

    <ResultModal v-if="modal" type="success" :message="modal.message" @close="closeModal" />
  </div>
</template>
