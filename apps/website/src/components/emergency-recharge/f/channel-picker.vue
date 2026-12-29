<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { EmergencyRechargeChannel } from '~/api/emergency-quota'

defineProps<{ modelValue: EmergencyRechargeChannel }>()

const emit = defineEmits<{ 'update:modelValue': [value: EmergencyRechargeChannel] }>()

const { t } = useI18n({ useScope: 'global' })

function select(channel: EmergencyRechargeChannel): void {
  emit('update:modelValue', channel)
}
</script>

<template>
  <nav
    class="panel overflow-hidden"
    role="radiogroup"
    :aria-label="t('emergencyRechargeF.channel.title')"
  >
    <button
      type="button"
      role="radio"
      class="flex min-h-12 w-full items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
      :aria-checked="modelValue === 'wechat'"
      @click="select('wechat')"
    >
      <span
        class="flex h-7 w-7 flex-none items-center justify-center rounded-small bg-surface-field text-small font-medium text-text-primary"
        aria-hidden="true"
      >
        <span class="i-ph-wechat-logo h-5 w-5" />
      </span>
      <span class="ml-3 min-w-0 flex-1 text-body">
        {{ t('emergencyRechargeF.channel.wechat') }}
      </span>
      <span
        class="radio"
        :class="modelValue === 'wechat' ? 'radio-on' : 'radio-off'"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      role="radio"
      class="flex min-h-12 w-full items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
      :aria-checked="modelValue === 'alipay'"
      @click="select('alipay')"
    >
      <span
        class="flex h-7 w-7 flex-none items-center justify-center rounded-small bg-surface-field text-small font-medium text-text-primary"
        aria-hidden="true"
      >
        支
      </span>
      <span class="ml-3 min-w-0 flex-1 text-body">
        {{ t('emergencyRechargeF.channel.alipay') }}
      </span>
      <span
        class="radio"
        :class="modelValue === 'alipay' ? 'radio-on' : 'radio-off'"
        aria-hidden="true"
      />
    </button>
  </nav>
</template>
