<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { isAndroid, isIOS } from '@vois/webview-bridge'
import { useI18n } from 'vue-i18n'
import PageHeader from '~/components/PageHeader.vue'
import ToggleSwitch from '~/components/ToggleSwitch.vue'
import {
  isFeatureSimulationEnabled,
  isWebviewDebug,
  setFeatureSimulation,
} from '~/composables/useWebviewDebug'
import {
  APP_FEATURES,
  featureMode,
  featureOverrides,
  featureState,
  probeFeatureSupport,
  type FeatureState,
} from '~/bridge/feature-bridge'
import { setDebugFeatureOverride } from '~/bridge/debug-feature-support'

const { t } = useI18n({ useScope: 'global' })

const catalog = new Set<string>(APP_FEATURES)
const simulated = featureMode() === 'simulated'
const debugServer = isWebviewDebug()
const nativeContainer = isAndroid() || isIOS()
const simulationEnabled = isFeatureSimulationEnabled()
const showSimulationToggle = debugServer && nativeContainer
const showOverrideControls = showSimulationToggle && simulationEnabled
const simulationOff = showSimulationToggle && !simulationEnabled
const banner = !simulated
  ? ''
  : debugServer
    ? nativeContainer
      ? t('featureSupport.debugNativeBanner')
      : t('featureSupport.debugBanner')
    : t('featureSupport.simulatedBanner')

const overrideSegments = [
  {
    value: null,
    label: t('featureSupport.overrideFollow'),
    aria: t('featureSupport.overrideFollowAria'),
  },
  { value: true, label: t('featureSupport.overrideOn'), aria: t('featureSupport.overrideOnAria') },
  {
    value: false,
    label: t('featureSupport.overrideOff'),
    aria: t('featureSupport.overrideOffAria'),
  },
]

function toggleSimulation(): void {
  setFeatureSimulation(!simulationEnabled)
  location.reload()
}

const rows = computed(() => {
  const snapshot = featureState()
  const overrides = featureOverrides()
  const extras = Object.keys(snapshot).filter((key) => !catalog.has(key))
  return [...APP_FEATURES, ...extras].map((key) => ({
    key,
    state: snapshot[key] ?? 'unknown',
    override: catalog.has(key) ? (overrides[key] ?? null) : null,
  }))
})

function featureLabel(key: string): string {
  return catalog.has(key) ? t(`featureSupport.features.${key}`) : key
}

function stateLabel(state: FeatureState): string {
  if (state === true) return t('featureSupport.supported')
  if (state === false) return t('featureSupport.unsupported')
  return t('featureSupport.unknown')
}

function stateClass(state: FeatureState): string {
  if (state === true) return 'text-primary'
  if (state === false) return 'text-danger'
  return 'text-text-secondary'
}

onMounted(() => {
  void probeFeatureSupport()
})
</script>

<template>
  <div class="page">
    <PageHeader :title="t('featureSupport.title')" />
    <main class="space-y-6 p-4">
      <div v-if="showSimulationToggle" class="card flex items-center justify-between space-x-4">
        <span class="text-small text-text-secondary">{{
          t('featureSupport.simulationToggle')
        }}</span>
        <ToggleSwitch
          :checked="simulationEnabled"
          :aria-label="t('featureSupport.simulationToggle')"
          @change="toggleSimulation"
        />
      </div>
      <p v-if="simulationOff" class="card text-small text-text-secondary">
        {{ t('featureSupport.simulationOffBanner') }}
      </p>
      <p v-if="banner" class="card text-small text-text-secondary">
        {{ banner }}
      </p>
      <ul class="panel">
        <li v-for="row in rows" :key="row.key" class="panel-row min-h-12 text-body">
          <span class="min-w-0 space-y-1">
            <span class="block truncate" :title="featureLabel(row.key)">{{
              featureLabel(row.key)
            }}</span>
            <span class="block truncate font-mono text-2nd-body" :title="row.key">{{
              row.key
            }}</span>
            <span
              v-if="showOverrideControls && catalog.has(row.key)"
              class="flex flex-wrap space-x-1 space-y-1"
            >
              <button
                v-for="segment in overrideSegments"
                :key="String(segment.value)"
                type="button"
                class="chip flex-none whitespace-nowrap"
                :class="row.override === segment.value ? 'chip-selected' : 'chip-unselected'"
                :aria-label="segment.aria"
                @click="setDebugFeatureOverride(row.key, segment.value)"
              >
                {{ segment.label }}
              </button>
            </span>
          </span>
          <span class="flex-none text-2nd-body" :class="stateClass(row.state)">
            {{ stateLabel(row.state) }}
          </span>
        </li>
      </ul>
    </main>
  </div>
</template>
