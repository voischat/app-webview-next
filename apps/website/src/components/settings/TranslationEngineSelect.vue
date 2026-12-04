<script setup lang="ts">
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
  type ListData,
} from '@ui-sdk/vue/select'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { TRANSLATION_SKILL, type MultiTranslationSkill } from '~/utils/translation-api'

defineProps<{
  disabled?: boolean
}>()

const model = defineModel<MultiTranslationSkill>({ required: true })
const { t } = useI18n({ useScope: 'global' })

const engines = computed<ListData>(() => [
  { value: TRANSLATION_SKILL.multiStandard, label: t('translation.engines.standard') },
  { value: TRANSLATION_SKILL.multiContextual, label: t('translation.engines.contextual') },
])
</script>

<template>
  <Select v-model="model" :items="engines" virtual-focus>
    <SelectTrigger
      class="min-h-10 flex items-center rounded-standard bg-surface-field px-3 text-2nd-body text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
      :aria-label="t('translation.engine')"
      :disabled="disabled"
    >
      <SelectValue />
      <span class="ml-1 i-ph-caret-down flex-none text-text-secondary" aria-hidden="true" />
    </SelectTrigger>

    <SelectContent class="min-w-40 rounded-standard bg-surface-elevated p-1 shadow-xl">
      <SelectItem
        v-for="engine in engines"
        :key="engine.value"
        :value="engine.value"
        class="min-h-10 flex items-center rounded-small px-3 text-2nd-body text-text-primary outline-none data-[highlighted]:bg-surface-muted focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <span class="min-w-0 flex-1 truncate">{{ engine.label }}</span>
        <SelectItemIndicator class="ml-2 flex-none">
          <span class="i-ph-check text-primary" aria-hidden="true" />
        </SelectItemIndicator>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
