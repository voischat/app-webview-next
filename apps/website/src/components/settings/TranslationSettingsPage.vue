<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, useRoute } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import TranslationTargetList from '~/components/settings/TranslationTargetList.vue'
import { useAccountId } from '~/composables/useAccountId'
import { useNavigationContext } from '~/composables/useNavigationContext'
import {
  getTranslationTargets,
  type TranslationTarget,
  type TranslationTargetKind,
} from '~/api/translation'

const props = defineProps<{
  kind: TranslationTargetKind
}>()

const { t } = useI18n({ useScope: 'global' })
const router = useRouter()
const route = useRoute()
const {
  accountId,
  status: accountStatus,
  error: accountError,
  reload: reloadAccount,
} = useAccountId()
const { withContext } = useNavigationContext()

const deviceName = computed(() => {
  const name = route.query.name
  return ((Array.isArray(name) ? name[0] : name) ?? '').trim()
})
const pageTitle = computed(() => deviceName.value || t(`settings.${props.kind}`))
const emptyText = computed(() =>
  t(props.kind === 'friends' ? 'translation.emptyFriends' : 'translation.emptyGroups'),
)

const inputError = computed<Error | null>(() => {
  if (accountStatus.value === 'pending') return null
  if (accountStatus.value === 'error') return accountError.value
  if (accountId.value == null) return new Error(t('translation.invalidLoginId'))
  return null
})
const inputsReady = computed(() => accountStatus.value !== 'pending' && inputError.value == null)

async function load(): Promise<{ items: TranslationTarget[] }> {
  if (accountId.value == null) throw new Error(t('translation.invalidLoginId'))
  return { items: await getTranslationTargets(props.kind, accountId.value) }
}

const { state, refetch } = useQuery({
  key: () => ['translation', 'targets', props.kind, accountId.value],
  query: load,
  enabled: inputsReady,
})

const items = computed(() => state.value.data?.items ?? [])
const viewStatus = computed(() => (inputError.value ? 'error' : state.value.status))
const viewError = computed(() => inputError.value ?? state.value.error)

async function retry(): Promise<void> {
  if (accountStatus.value === 'error' || inputError.value) await reloadAccount()
  else await refetch()
}

function targetName(item: TranslationTarget): string {
  return item.name.trim() || item.number.trim() || String(item.id)
}

function openItem(item: TranslationTarget): void {
  const base = props.kind === 'friends' ? '/settings/friends' : '/settings/groups'
  router.push({
    path: `${base}/${item.id}`,
    query: { name: targetName(item) },
    ...withContext(),
  })
}
</script>

<template>
  <div class="page">
    <PageHeader :title="pageTitle" />

    <main class="p-4">
      <QueryState
        :status="viewStatus"
        :error="viewError"
        :empty="items.length === 0"
        :empty-text="emptyText"
        @retry="retry"
      >
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <div class="space-y-3" aria-hidden="true">
              <div v-for="row in 3" :key="row" class="card flex items-center">
                <span class="h-11 w-11 flex-none rounded-full bg-surface-muted" />
                <span class="ml-3 min-w-0 flex-1">
                  <span class="block h-6 w-1/2 rounded-small bg-surface-muted" />
                  <span class="mt-0.5 block h-4 w-1/3 rounded-small bg-surface-muted" />
                </span>
                <span class="ml-3 h-6 w-16 flex-none rounded-small bg-surface-muted" />
              </div>
            </div>
          </div>
        </template>

        <TranslationTargetList :items="items" :kind="kind" @open="openItem" />
      </QueryState>
    </main>
  </div>
</template>
