<script setup lang="ts">
import { useQRCode } from '@vueuse/integrations/useQRCode'

const props = defineProps<{
  value: string
  label: string
}>()

const src = useQRCode(() => props.value, { width: 512, margin: 2 })
</script>

<template>
  <figure class="panel flex flex-col items-center p-3">
    <div class="relative w-full pt-[100%]">
      <img
        :src="src"
        :alt="label"
        width="512"
        height="512"
        class="absolute inset-0 h-full w-full"
      />
    </div>
    <figcaption class="mt-2 w-full text-center text-small break-all text-text-secondary">
      {{ label }}
    </figcaption>
  </figure>
</template>
