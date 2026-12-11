<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize, useMutationObserver, useObjectUrl } from '@vueuse/core'
import { cropImage } from '@ui-sdk/vue/image'
import {
  ImageCropper,
  ImageCropperImage,
  ImageCropperSelection,
  ImageCropperViewport,
  type ImageCrop,
} from '@ui-sdk/vue/image-cropper'
import BaseModal from '~/components/BaseModal.vue'
import { normalizeImageOrientation } from '~/utils/image-orientation'

const props = withDefaults(
  defineProps<{
    file: File
    outputSize?: number
    title?: string
  }>(),
  { outputSize: 512, title: undefined },
)

const emit = defineEmits<{
  cancel: []
  confirm: [blob: Blob]
  failed: []
}>()

const MAX_ZOOM = 8

const { t } = useI18n({ useScope: 'global' })
const resolvedTitle = computed(() => props.title ?? t('device.cropAvatar'))
const sourceFile = shallowRef<File | null>(null)
const url = useObjectUrl(sourceFile)
const crop = shallowRef<ImageCrop>()
const encoding = shallowRef(false)
void normalizeImageOrientation(props.file).then((normalized) => {
  sourceFile.value = normalized
})
const frameEl = useTemplateRef<HTMLDivElement>('frameEl')
const { width: frameWidth } = useElementSize(frameEl)
const frameStyle = computed(() => `height:${frameWidth.value}px`)

let reportedFailure = false
useMutationObserver(
  frameEl,
  () => {
    if (reportedFailure || !frameEl.value?.querySelector('[data-error]')) return
    reportedFailure = true
    emit('failed')
  },
  { attributes: true, attributeFilter: ['data-error'], subtree: true },
)

async function confirmCrop(): Promise<void> {
  const current = crop.value
  const source = url.value
  if (encoding.value || !current || !source) return
  encoding.value = true
  try {
    const file = await cropImage(source, current, {
      type: 'image/jpeg',
      quality: 0.85,
      width: props.outputSize,
      height: props.outputSize,
    })
    emit('confirm', file)
  } catch {
    emit('failed')
  } finally {
    encoding.value = false
  }
}
</script>

<template>
  <BaseModal
    :title="resolvedTitle"
    :cancel-text="t('modal.cancel')"
    :confirm-text="t('modal.confirm')"
    @cancel="emit('cancel')"
    @confirm="confirmCrop"
  >
    <div ref="frameEl" class="w-full">
      <ImageCropper
        v-if="sourceFile"
        v-model:crop="crop"
        :src="url"
        mode="frame"
        :aspect-ratio="1"
        :max-zoom="MAX_ZOOM"
        :aria-label="resolvedTitle"
      >
        <ImageCropperViewport
          class="w-full overflow-hidden rounded-xl bg-black"
          :style="frameStyle"
        >
          <ImageCropperImage alt="" />
          <ImageCropperSelection />

          <span
            class="pointer-events-none absolute inset-0 rounded-full"
            :style="{
              boxShadow: '0 0 0 2px rgba(255, 255, 255, 0.8), 0 0 0 9999px rgba(0, 0, 0, 0.5)',
            }"
            aria-hidden="true"
          />
        </ImageCropperViewport>
      </ImageCropper>
    </div>
    <p class="mt-3 text-center text-small text-text-secondary">{{ t('device.cropAvatarHint') }}</p>
  </BaseModal>
</template>
