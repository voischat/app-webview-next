<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import Tag from '~/components/Tag.vue'
import type { EmergencyRechargePackage } from '~/api/emergency-quota'
import { formatAmount } from '~/utils/format'

const props = withDefaults(
  defineProps<{
    packages: EmergencyRechargePackage[]
    selectedId: string | null
    locale?: string
  }>(),
  { locale: 'en' },
)

const emit = defineEmits<{ select: [id: string] }>()

const { t } = useI18n({ useScope: 'global' })

const VISIBLE_COUNT = 3

const moreOpen = shallowRef(
  props.selectedId != null &&
    props.packages.findIndex((pkg) => pkg.id === props.selectedId) >= VISIBLE_COUNT,
)

const visiblePackages = computed(() =>
  moreOpen.value ? props.packages : props.packages.slice(0, VISIBLE_COUNT),
)

function isSelected(pkg: EmergencyRechargePackage): boolean {
  return pkg.id === props.selectedId
}

function perCreditHint(pkg: EmergencyRechargePackage): string {
  const fen = Math.round(pkg.priceFen / (pkg.count + pkg.bonusCount))
  return formatAmount(fen, props.locale, '')
}
</script>

<template>
  <section>
    <ul class="space-y-2">
      <li v-for="pkg in visiblePackages" :key="pkg.id">
        <button
          type="button"
          class="block w-full rounded-standard p-3 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
          :class="isSelected(pkg) ? 'bg-surface-field ring-2 ring-primary' : 'bg-surface-elevated'"
          :aria-pressed="isSelected(pkg)"
          @click="emit('select', pkg.id)"
        >
          <span class="flex items-center">
            <span class="text-title-compact font-semibold tabular-nums">
              {{ t('emergencyRechargeF.grid.countLabel', { count: pkg.count }) }}
            </span>
            <Tag
              v-if="pkg.bonusCount > 0"
              tone="success"
              class="ml-2"
              :label="t('emergencyRechargeF.grid.bonusTag', { count: pkg.bonusCount })"
            />
            <span
              v-if="pkg.badge === 'recommend'"
              class="ml-auto flex-none rounded-small bg-primary px-2 py-0.5 text-small font-medium text-primary-text"
            >
              {{ t('emergencyRechargeF.grid.badgeRecommend') }}
            </span>
            <span
              v-else-if="pkg.badge === 'value'"
              class="ml-auto flex-none rounded-small bg-promo px-2 py-0.5 text-small font-medium text-white"
            >
              {{ t('emergencyRechargeF.grid.badgeValue') }}
            </span>
          </span>
          <span class="mt-1 flex items-center justify-between">
            <span>
              <span class="block text-header font-medium tabular-nums">
                {{ formatAmount(pkg.priceFen, locale, '') }}
              </span>
              <span class="mt-0.5 block text-small text-text-secondary">
                {{ t('emergencyRechargeF.grid.perCredit', { price: perCreditHint(pkg) }) }}
              </span>
            </span>
            <span
              v-if="isSelected(pkg)"
              class="flex-none text-xl text-primary i-ph-check-circle"
              aria-hidden="true"
            />
          </span>
        </button>
      </li>
    </ul>
    <button
      v-if="packages.length > VISIBLE_COUNT"
      type="button"
      class="mt-2 flex min-h-11 items-center px-1 text-left text-small text-text-secondary transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
      :aria-expanded="moreOpen"
      @click="moreOpen = !moreOpen"
    >
      <span>{{
        moreOpen
          ? t('emergencyRechargeF.grid.collapsePackages')
          : t('emergencyRechargeF.grid.morePackages')
      }}</span>
      <span
        class="ml-1 text-base transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
        :class="moreOpen ? 'i-ph-caret-down rotate-180' : 'i-ph-caret-down'"
        aria-hidden="true"
      />
    </button>
  </section>
</template>
