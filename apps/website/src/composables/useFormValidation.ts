import { nextTick, ref, shallowRef, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import {
  getDotPath,
  safeParseAsync,
  type GenericSchema,
  type GenericSchemaAsync,
  type InferInput,
} from 'valibot'

type FormSchema = GenericSchema | GenericSchemaAsync

export function scrollToFirstError(): void {
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  document
    .querySelector('[role="alert"]')
    ?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
}

export function useFormValidation<TSchema extends FormSchema>(
  schema: MaybeRefOrGetter<TSchema>,
  initialData: MaybeRefOrGetter<InferInput<TSchema> & object>,
) {
  type Data = InferInput<TSchema> & object

  const data = ref<Data>(cloneInitialData(toValue(initialData)))
  const errors = shallowRef<Record<string, string>>({})
  const submitError = shallowRef('')

  function cloneInitialData(value: Data): Data {
    return { ...value }
  }

  async function validate(): Promise<boolean> {
    submitError.value = ''
    const result = await safeParseAsync(toValue(schema), data.value)

    if (result.success) {
      errors.value = {}
      return true
    }

    const nextErrors: Record<string, string> = {}
    for (const issue of result.issues) {
      const path = getDotPath(issue)
      if (path && !(path in nextErrors)) {
        nextErrors[path] = issue.message
      }
    }
    errors.value = nextErrors
    await nextTick()
    scrollToFirstError()
    return false
  }

  async function validateField(path: string): Promise<boolean> {
    const result = await safeParseAsync(toValue(schema), data.value)
    const nextErrors = { ...errors.value }
    delete nextErrors[path]

    if (!result.success) {
      const issue = result.issues.find((item) => getDotPath(item) === path)
      if (issue) {
        nextErrors[path] = issue.message
      }
    }

    errors.value = nextErrors
    return !errors.value[path]
  }

  function resetErrors(): void {
    errors.value = {}
    submitError.value = ''
  }

  return {
    // SAFETY: form data is a plain object of primitives, so UnwrapRef<Data> is structurally Data
    data: data as Ref<Data>,
    errors,
    submitError,
    resetErrors,
    validate,
    validateField,
  }
}
