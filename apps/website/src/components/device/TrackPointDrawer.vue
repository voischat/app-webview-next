<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDrawer from '~/components/BaseDrawer.vue'
import { formatTrackPoint, formatTrackTime, type TrackMapPoint } from '~/utils/track'

const props = defineProps<{
  points: TrackMapPoint[]
  selectedIndex: number | null
  dateLabel: string
}>()

const open = defineModel<boolean>('open', { required: true })
/** The sheet's strip state: a map interaction collapses it, the grabber opens it again. */
const collapsed = defineModel<boolean>('collapsed', { default: false })

const emit = defineEmits<{
  select: [index: number]
}>()

const { t } = useI18n({ useScope: 'global' })
const scroller = useTemplateRef<HTMLElement>('scroller')

watch(open, async (isOpen) => {
  if (!isOpen) return
  await nextTick()
  const box = scroller.value
  if (!box) return
  const rows = box.querySelectorAll<HTMLElement>('[data-track-row]')
  if (rows.length === 0) return
  const target = props.selectedIndex == null ? rows[rows.length - 1] : rows[props.selectedIndex]
  if (!target) return
  // Scroll the list container directly: scrollIntoView walks up into the
  // overflow-hidden map viewport and pulls hidden sheets onto screen.
  box.scrollTop = Math.max(0, target.offsetTop - (box.clientHeight - target.offsetHeight) / 2)
})
</script>

<template>
  <Transition name="sheet">
    <BaseDrawer
      v-if="open"
      v-model:collapsed="collapsed"
      :label="t('device.trackPoints')"
      class="max-h-[70%]"
    >
      <header class="flex-none px-4 pb-2">
        <h2 class="truncate text-header font-semibold">{{ t('device.trackPoints') }}</h2>
        <p class="truncate text-small text-text-secondary">
          {{ dateLabel }} · {{ t('device.trackPointCount', { count: points.length }) }}
        </p>
        <p class="sr-only">{{ t('device.trackPointListDescription') }}</p>
      </header>

      <div ref="scroller" class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div>
          <ul v-if="points.length">
            <li v-for="(point, index) in points" :key="`${point.time}-${index}`">
              <button
                type="button"
                data-track-row
                class="min-h-14 w-full flex items-center justify-between px-4 text-left"
                :class="
                  index === selectedIndex
                    ? 'bg-surface-selected'
                    : 'bg-surface active:bg-surface-muted'
                "
                :aria-current="index === selectedIndex ? 'true' : undefined"
                @click="emit('select', index)"
              >
                <span class="text-body">{{ formatTrackTime(point.time) }}</span>
                <span class="text-small text-text-secondary">
                  {{ formatTrackPoint(point) }}
                </span>
              </button>
            </li>
          </ul>
          <p v-else class="px-4 py-10 text-center text-2nd-body text-text-secondary" role="status">
            {{ t('device.noTrackForDate') }}
          </p>
        </div>
      </div>
    </BaseDrawer>
  </Transition>
</template>
