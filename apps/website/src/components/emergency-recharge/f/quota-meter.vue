<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EmergencyNotificationQuota } from '~/api/emergency-quota'

const props = defineProps<{
  quota: EmergencyNotificationQuota
}>()

const { t } = useI18n({ useScope: 'global' })

const RING_RADIUS = 64
const RING_CIRCUMFERENCE = Math.PI * 2 * RING_RADIUS
const MIN_ARC_DEGREES = 4
const LOW_FRACTION = 0.15

const ringAnimated = shallowRef(false)
let ringFrame = 0

watch(
  () => props.quota,
  (quota) => {
    if (quota == null || ringAnimated.value) return
    cancelAnimationFrame(ringFrame)
    ringFrame = requestAnimationFrame(() => {
      ringFrame = requestAnimationFrame(() => {
        ringAnimated.value = true
      })
    })
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(ringFrame))

const fraction = computed(() => {
  if (props.quota.totalPurchased <= 0) return 0
  return Math.min(1, Math.max(0, props.quota.remaining / props.quota.totalPurchased))
})

const meterFraction = computed(() => {
  if (fraction.value <= 0) return 0
  return Math.max(fraction.value, MIN_ARC_DEGREES / 360)
})

const lowFraction = computed(() => fraction.value < LOW_FRACTION)

const ringOffset = computed(
  () => RING_CIRCUMFERENCE * (1 - (ringAnimated.value ? meterFraction.value : 0)),
)
</script>

<template>
  <section class="flex items-center" :data-state="lowFraction ? 'low' : 'ok'">
    <div class="relative h-28 w-28 flex-none">
      <svg viewBox="0 0 160 160" class="h-full w-full" aria-hidden="true">
        <circle
          cx="80"
          cy="80"
          :r="RING_RADIUS"
          fill="none"
          stroke="currentColor"
          stroke-width="12"
          class="text-surface-muted"
        />
        <circle
          cx="80"
          cy="80"
          :r="RING_RADIUS"
          fill="none"
          stroke="currentColor"
          stroke-width="12"
          stroke-linecap="round"
          :stroke-dasharray="RING_CIRCUMFERENCE"
          :stroke-dashoffset="ringOffset"
          transform="rotate(-90 80 80)"
          data-arc="progress"
          class="transition-[stroke-dashoffset] duration-500 ease-[var(--ease-out)] motion-reduce:transition-none"
          :class="lowFraction ? 'text-danger' : 'text-primary'"
        />
      </svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center">
        <p class="text-title font-semibold tabular-nums">
          {{ quota.remaining }}
        </p>
        <p class="mt-1 text-small text-text-secondary">
          {{ t('emergencyRechargeF.meter.remainingLabel') }}
        </p>
      </div>
    </div>
    <div class="ml-3 min-w-0 flex-1 space-y-2">
      <div class="rounded-small bg-surface-field px-3 py-2">
        <p class="text-small text-text-secondary">
          {{ t('emergencyRechargeF.meter.usedLabel') }}
        </p>
        <p class="mt-0.5 text-2nd-body font-medium tabular-nums">
          {{ quota.totalUsed }}
        </p>
      </div>
      <div class="rounded-small bg-surface-field px-3 py-2">
        <p class="text-small text-text-secondary">
          {{ t('emergencyRechargeF.meter.purchasedLabel') }}
        </p>
        <p class="mt-0.5 text-2nd-body font-medium tabular-nums">
          {{ quota.totalPurchased }}
        </p>
      </div>
    </div>
  </section>
</template>
