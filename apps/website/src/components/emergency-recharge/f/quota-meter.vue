<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  remaining: number
  compact?: boolean
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <section class="text-center">
    <div :class="props.compact ? 'relative mx-auto h-20 w-20' : 'relative mx-auto h-40 w-40'">
      <svg viewBox="0 0 160 160" class="h-full w-full" aria-hidden="true">
        <circle
          cx="80"
          cy="80"
          r="64"
          fill="none"
          stroke="currentColor"
          stroke-width="12"
          class="text-surface-muted"
        />
      </svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center">
        <p
          :class="
            props.compact
              ? 'text-body font-semibold tabular-nums'
              : 'text-title font-semibold tabular-nums'
          "
        >
          {{ remaining }}
        </p>
        <p v-if="!props.compact" class="mt-1 text-small text-text-secondary">
          {{ t('emergencyRechargeF.meter.remainingLabel') }}
        </p>
      </div>
    </div>
  </section>
</template>
