<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import VirtualList from '~/components/VirtualList.vue'
import type { TranslationTarget, TranslationTargetKind } from '~/api/translation'
import { translationLanguageName } from '~/utils/translation-language'

const props = withDefaults(
  defineProps<{
    items: TranslationTarget[]
    kind: TranslationTargetKind
    memberOnly?: boolean
  }>(),
  { memberOnly: false },
)

const emit = defineEmits<{
  edit: [item: TranslationTarget]
  open: [item: TranslationTarget]
}>()

const { locale, t } = useI18n({ useScope: 'global' })

function targetName(item: TranslationTarget): string {
  return item.name.trim() || item.number.trim() || String(item.id)
}

function statusLabel(item: TranslationTarget): string {
  const languagePair =
    item.source && item.target
      ? `${translationLanguageName(item.source, locale.value)} → ${translationLanguageName(item.target, locale.value)}`
      : ''

  if (props.memberOnly && languagePair) return languagePair
  if (item.state === 0) return t('translation.skills.off')
  if (item.skill === 1) return t('translation.skills.basic')
  if (languagePair) return languagePair
  return t(item.skill === 2 ? 'translation.skills.premiumZhEn' : 'translation.skills.premiumMulti')
}
</script>

<template>
  <VirtualList
    :items="items"
    :item-height="memberOnly ? 85.5 : 80"
    :gap="13.5"
    as="ul"
    item-as="li"
    :item-key="(item) => item.id"
  >
    <template #default="{ item }">
      <div class="card h-full flex items-center">
        <button
          v-if="!memberOnly"
          type="button"
          class="min-w-0 flex flex-1 items-center text-left transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none"
          @click="emit('open', item)"
        >
          <Avatar :name="targetName(item)" :src="item.avatar" />
          <span class="ml-3 min-w-0 flex-1">
            <span class="block truncate text-body font-medium" :title="targetName(item)">
              {{ targetName(item) }}
            </span>
            <span
              v-if="item.number.trim()"
              class="block truncate text-small text-text-secondary"
              :title="item.number.trim()"
            >
              {{ item.number.trim() }}
            </span>
          </span>
          <span class="ml-3 max-w-[40%] flex-none text-right text-small text-text-secondary">
            <span class="line-clamp-2 break-words" :title="statusLabel(item)">
              {{ statusLabel(item) }}
            </span>
          </span>
          <span class="row-chevron" aria-hidden="true" />
        </button>

        <template v-else>
          <div class="min-w-0 flex flex-1 items-center">
            <Avatar :name="targetName(item)" :src="item.avatar" />
            <span class="ml-3 min-w-0 flex-1">
              <span class="block truncate text-body font-medium" :title="targetName(item)">
                {{ targetName(item) }}
              </span>
              <span
                v-if="item.number.trim()"
                class="block truncate text-small text-text-secondary"
                :title="item.number.trim()"
              >
                {{ item.number.trim() }}
              </span>
            </span>
          </div>

          <button
            type="button"
            class="ml-3 min-h-11 max-w-[40%] flex-none rounded-small bg-surface-muted px-3 text-small text-text-secondary transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none"
            :aria-label="t('translation.editSetting', { name: targetName(item) })"
            :title="statusLabel(item)"
            @click="emit('edit', item)"
          >
            <span class="line-clamp-2 break-words">{{ statusLabel(item) }}</span>
          </button>
        </template>
      </div>
    </template>
  </VirtualList>
</template>
