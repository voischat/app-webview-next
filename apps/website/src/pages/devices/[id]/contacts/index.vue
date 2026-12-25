<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import SwipeActionsRow, { type SwipeAction } from '~/components/SwipeActionsRow.vue'
import VirtualList from '~/components/VirtualList.vue'
import { getDeviceFriends, removeDeviceFriend, type Friend } from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const queryCache = useQueryCache()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))
const removingContact = shallowRef<Friend | null>(null)
const removeError = shallowRef('')

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'contacts', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceFriends(deviceId.value)
  },
})

const contacts = computed(() =>
  [...(state.value.data ?? [])].sort((left, right) =>
    left.nick.localeCompare(right.nick, 'zh-Hans-CN'),
  ),
)

const removeMutation = useMutation({
  mutation: () => {
    const target = removingContact.value
    if (deviceId.value == null || target == null) throw new Error(t('device.invalidContact'))
    return removeDeviceFriend(deviceId.value, target.userId)
  },
})

function contactActions(contact: Friend): SwipeAction[] {
  return [
    {
      icon: 'i-ph-trash-simple',
      label: t('device.removeContact'),
      tone: 'danger',
      disabled: removeMutation.isLoading.value,
      onSelect: () => openRemoveConfirm(contact),
    },
  ]
}

function removalLabel(contact: Friend): string {
  return contact.nick.trim() || contact.userNum
}

function openRemoveConfirm(contact: Friend): void {
  removeError.value = ''
  removingContact.value = contact
}

async function removeContact(): Promise<void> {
  if (!removingContact.value || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync()
    removingContact.value = null
    await queryCache.invalidateQueries({ key: ['device-management', 'contacts'] })
    showToast(t('device.contactRemoved'))
  } catch (error) {
    removeError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

function openContact(contact: Friend): void {
  if (deviceId.value == null) return
  router.push(`/devices/${deviceId.value}/contacts/${contact.userId}`)
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.contacts')" />

    <main class="p-4 flex flex-col min-h-[calc(var(--app-height,100vh)-3.5rem)]">
      <nav class="panel" :aria-label="t('device.addContact')">
        <router-link
          :to="`/devices/${deviceId}/contacts/add`"
          class="min-h-15 flex items-center justify-between px-4 text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
        >
          <span>{{ t('device.addFromFriends') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </router-link>
        <router-link
          :to="`/devices/${deviceId}/contacts/search`"
          class="min-h-15 flex items-center justify-between px-4 text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
        >
          <span>{{ t('device.searchContacts') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </router-link>
      </nav>

      <section class="mt-3 min-h-32 flex-1 card pt-2">
        <h2 class="text-2nd-body font-semibold text-text-secondary">
          {{ t('device.addedContacts') }}
        </h2>

        <p v-if="state.status === 'success' && contacts.length === 0" class="sr-only">
          {{ t('device.emptyContacts') }}
        </p>
        <QueryState :status="state.status" :error="state.error" @retry="reload()">
          <VirtualList
            v-if="contacts.length > 0"
            :items="contacts"
            :item-height="67.5"
            :gap="13.5"
            as="ul"
            item-as="li"
            class="mt-3"
            :item-key="(c) => c.userId"
          >
            <template #default="{ item: contact }">
              <SwipeActionsRow :actions="contactActions(contact)">
                <button
                  type="button"
                  class="min-h-15 h-full w-full flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                  @click="openContact(contact)"
                >
                  <Avatar :name="contact.nick" :src="contact.avatar" />
                  <span
                    class="ml-3 min-w-0 flex-1 truncate text-body font-medium"
                    :title="contact.nick"
                  >
                    {{ contact.nick.trim() || contact.userNum }}
                  </span>
                </button>
              </SwipeActionsRow>
            </template>
          </VirtualList>
        </QueryState>
      </section>
    </main>

    <BaseModal
      v-if="removingContact"
      :title="t('device.removeContact')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="removingContact = null"
      @confirm="removeContact"
    >
      <p class="break-words">
        {{ t('device.removeContactConfirm', { name: removalLabel(removingContact) }) }}
      </p>
      <FormFieldError :message="removeError" />
    </BaseModal>
  </div>
</template>
