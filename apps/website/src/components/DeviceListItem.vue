<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import IconBattery from '~/components/icons/IconBattery.vue'
import IconCharging from '~/components/icons/IconCharging.vue'
import { batteryReading } from '~/utils/battery'

const props = withDefaults(
  defineProps<{
    avatar?: string | null
    name: string
    product?: string
    online?: boolean
    /** Raw wire reading: 1-100 is a percentage, above 100 means charging, 0 expired. */
    battery?: number
  }>(),
  {
    avatar: null,
    product: '',
    online: false,
    battery: 0,
  },
)

defineEmits<{
  click: []
}>()

const { t } = useI18n({ useScope: 'global' })

const reading = computed(() => batteryReading(props.battery))
</script>

<template>
  <li>
    <!-- The button owns the card fill so the whole row is the tap target. -->
    <button
      type="button"
      class="w-full rounded-standard bg-surface-elevated p-4 flex items-center text-left active:bg-surface-field"
      @click="$emit('click')"
    >
      <Avatar :name="name" :src="avatar" />
      <span class="ml-3 min-w-0 flex-1">
        <span class="flex items-center">
          <span class="block min-w-0 flex-1 truncate text-title-compact font-medium">{{
            name
          }}</span>
          <span
            class="ml-2 flex-none text-body"
            :class="online ? 'text-status-online' : 'text-status-offline'"
          >
            {{ online ? t('device.online') : t('device.offline') }}
          </span>
        </span>
        <span class="mt-1 flex items-center text-body text-text-secondary">
          <span v-if="product" class="truncate">{{ product }}</span>
          <span
            v-if="reading"
            class="ml-2 flex flex-none items-center space-x-1"
            :class="reading.kind === 'level' && reading.percent < 20 ? 'text-danger' : undefined"
          >
            <template v-if="reading.kind === 'level'">
              <IconBattery class="h-4 w-4" />
              <span class="sr-only">{{ t('device.battery') }}</span>
              <span>{{ reading.percent }}%</span>
            </template>
            <template v-else>
              <IconCharging class="h-3.5 w-3.5" />
              <span>{{ t('device.charging') }}</span>
            </template>
          </span>
        </span>
      </span>
    </button>
  </li>
</template>
