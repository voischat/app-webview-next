<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import { batteryReading, type BatteryBars } from '~/utils/battery'

const props = withDefaults(
  defineProps<{
    avatar?: string | null
    name: string
    userNum?: string
    product?: string
    online?: boolean
    battery?: number
  }>(),
  {
    avatar: null,
    userNum: '',
    product: '',
    online: false,
    battery: 0,
  },
)

defineEmits<{
  click: []
}>()

const { t } = useI18n({ useScope: 'global' })

const displayName = computed(() => props.name.trim() || props.userNum.trim())
const reading = computed(() => batteryReading(props.battery))

const BATTERY_ICONS = {
  1: 'i-teenyicons-battery-1-outline',
  2: 'i-teenyicons-battery-2-outline',
  3: 'i-teenyicons-battery-3-outline',
  4: 'i-teenyicons-battery-4-outline',
  5: 'i-teenyicons-battery-5-outline',
} satisfies Record<BatteryBars, string>
const CHARGING_ICON = 'i-teenyicons-battery-charge-outline'
</script>

<template>
  <li>
    <button
      type="button"
      class="w-full rounded-standard bg-surface-elevated p-4 flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
      @click="$emit('click')"
    >
      <Avatar :name="displayName" :src="avatar" />
      <span class="ml-3 min-w-0 flex-1">
        <span class="flex items-center">
          <span class="block min-w-0 flex-1 truncate text-title-compact font-medium">{{
            displayName
          }}</span>
          <span
            class="ml-2 flex-none text-body"
            :class="online ? 'text-status-online' : 'text-status-offline'"
          >
            {{ online ? t('device.online') : t('device.offline') }}
          </span>
        </span>
        <span
          v-if="product || reading"
          class="mt-1 flex items-center text-body text-text-secondary"
        >
          <span v-if="product" class="min-w-0 truncate">{{ product }}</span>
          <span
            v-if="reading"
            class="flex flex-none items-center space-x-1"
            :class="{
              'ml-2': product,
              'text-danger': reading.kind === 'level' && reading.percent < 20,
            }"
          >
            <span
              class="h-4 w-4"
              :class="reading.kind === 'charging' ? CHARGING_ICON : BATTERY_ICONS[reading.bars]"
            />
            <template v-if="reading.kind === 'level'">
              <span class="sr-only">{{ t('device.battery') }}</span>
            </template>
            <template v-else>
              <span>{{ t('device.charging') }}</span>
            </template>
          </span>
        </span>
      </span>
    </button>
  </li>
</template>
