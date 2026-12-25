<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { safeParse } from 'valibot'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import {
  descriptionSchema,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  nameSchema,
} from '~/utils/field-schema'

const props = withDefaults(
  defineProps<{
    modelValue: string
    title: string
    kind: 'name' | 'description'
    required?: boolean
    multiline?: boolean
    placeholder?: string
    loading?: boolean
    error?: string
  }>(),
  { required: false, multiline: true, loading: false },
)

const emit = defineEmits<{
  cancel: []
  save: [value: string]
}>()

const { t } = useI18n({ useScope: 'global' })
const draft = shallowRef(props.modelValue)
const error = shallowRef('')

const limit = computed(() => (props.kind === 'name' ? MAX_NAME_LENGTH : MAX_DESCRIPTION_LENGTH))
const singleLine = computed(() => props.kind === 'name' || !props.multiline)

const messages = computed(() => ({
  tooLong:
    props.kind === 'name'
      ? t('validation.nameTooLong', { max: MAX_NAME_LENGTH })
      : t('validation.descriptionTooLong', { max: MAX_DESCRIPTION_LENGTH }),
  singleLine: t('validation.nameSingleLine'),
  required: props.required ? t('validation.required') : undefined,
}))

const schema = computed(() => {
  const rules = messages.value
  return props.kind === 'description' ? descriptionSchema(rules) : nameSchema(rules)
})

watch(draft, () => (error.value = ''), { flush: 'sync' })

function onEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  save()
}

function save(): void {
  if (props.loading) return

  const result = safeParse(schema.value, draft.value)
  if (!result.success) {
    error.value = result.issues[0].message
    return
  }

  error.value = ''
  emit('save', result.output)
}
</script>

<template>
  <BaseModal
    :title="title"
    :cancel-text="t('modal.cancel')"
    :confirm-text="loading ? t('device.saving') : t('modal.confirm')"
    :dismissible="!loading"
    @cancel="emit('cancel')"
    @confirm="save"
  >
    <textarea
      v-if="!singleLine"
      v-model="draft"
      class="input-field min-h-24"
      :maxlength="limit"
      :placeholder="placeholder"
      :aria-label="title"
      :disabled="loading"
      rows="3"
    />
    <input
      v-else
      v-model="draft"
      type="text"
      class="input-field"
      :maxlength="limit"
      :placeholder="placeholder"
      :aria-label="title"
      :disabled="loading"
      inputmode="text"
      enterkeyhint="done"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      @keydown.enter="onEnter"
    />
    <p class="mt-2 text-right text-small text-text-secondary tabular-nums">
      {{ draft.length }}/{{ limit }}
    </p>
    <FormFieldError :message="error || props.error" />
  </BaseModal>
</template>
