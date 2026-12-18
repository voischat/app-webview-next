<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import {
  getDeviceDetail,
  getEmergencyContacts,
  removeEmergencyContact,
  type EmergencyContact,
} from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const queryCache = useQueryCache()
const { showToast } = useToast()
const removing = shallowRef<EmergencyContact | null>(null)
const removeError = shallowRef('')
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'emergency-contacts', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getEmergencyContacts(deviceId.value)
  },
})

const { state: deviceState } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})
const device = computed(() => deviceState.value.data ?? null)

const contacts = computed(() => state.value.data?.contacts ?? [])
const quota = computed(() => state.value.data?.quota)
const unsupported = computed(
  () =>
    device.value?.emergencySupport === false ||
    (quota.value != null && quota.value.friendMax === 0 && quota.value.phoneMax === 0),
)
const friendCount = computed(() => contacts.value.filter((c) => c.type === 'friend').length)
const phoneCount = computed(() => contacts.value.filter((c) => c.type === 'phone').length)
const friendsFull = computed(
  () => quota.value != null && friendCount.value >= quota.value.friendMax,
)
const phonesFull = computed(() => quota.value != null && phoneCount.value >= quota.value.phoneMax)

const removeMutation = useMutation({
  mutation: (target: EmergencyContact) => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return removeEmergencyContact(deviceId.value, target.number, target.type)
  },
})

function openAddFriend(): void {
  if (friendsFull.value) {
    showToast(t('device.emergencyFriendsLimit', { max: quota.value?.friendMax ?? 0 }), {
      type: 'error',
    })
    return
  }
  if (deviceId.value != null) {
    router.push(`/devices/${deviceId.value}/emergency-contacts/add-friend`)
  }
}

function openAddPhone(): void {
  if (phonesFull.value) {
    showToast(t('device.emergencyPhonesLimit', { max: quota.value?.phoneMax ?? 0 }), {
      type: 'error',
    })
    return
  }
  if (deviceId.value != null) {
    router.push(`/devices/${deviceId.value}/emergency-contacts/add-phone`)
  }
}

function openRemoveConfirm(contact: EmergencyContact): void {
  removeError.value = ''
  removing.value = contact
}

async function removeContact(): Promise<void> {
  if (!removing.value || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync(removing.value)
    removing.value = null
    await queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] })
    showToast(t('device.emergencyContactRemoved'))
  } catch (error) {
    removeError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.emergencyContactSettings')" />

    <main class="p-4">
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <template v-if="state.data">
          <p v-if="unsupported" class="py-12 text-center text-body text-text-secondary">
            {{ t('device.emergencyUnsupported') }}
          </p>
          <template v-else>
            <section>
              <ul class="space-y-2 text-small text-text-secondary">
                <li>
                  <i18n-t keypath="device.emergencyTipQuota" scope="global">
                    <template #friendMax>
                      <span class="text-danger">{{ state.data.quota.friendMax }}</span>
                    </template>
                    <template #phoneMax>
                      <span class="text-danger">{{ state.data.quota.phoneMax }}</span>
                    </template>
                  </i18n-t>
                </li>
                <li>{{ t('device.emergencyTipNotify') }}</li>
                <li>
                  <i18n-t keypath="device.emergencyTipSos" scope="global">
                    <template #sos>
                      <span class="text-danger">{{ state.data.quota.sosRemaining }}</span>
                    </template>
                  </i18n-t>
                </li>
              </ul>
            </section>

            <nav class="mt-4 panel" :aria-label="t('device.emergencyContactAdd')">
              <button
                type="button"
                class="min-h-14 w-full flex items-center justify-between px-4 text-left text-body"
                @click="openAddFriend"
              >
                <span>{{ t('device.emergencyAddFriend') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="min-h-14 w-full flex items-center justify-between px-4 text-left text-body"
                @click="openAddPhone"
              >
                <span>{{ t('device.emergencyAddPhone') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </button>
            </nav>

            <section class="mt-4 min-h-32 card">
              <h2 class="sr-only">{{ t('device.addedContacts') }}</h2>
              <ul v-if="contacts.length > 0" class="mt-3 space-y-3">
                <li
                  v-for="contact in contacts"
                  :key="`${contact.type}-${contact.number}`"
                  class="min-h-12 flex items-center"
                >
                  <Avatar :name="contact.name" :src="contact.avatar" />
                  <span class="ml-3 min-w-0 flex-1">
                    <span class="block truncate text-body font-medium">{{ contact.name }}</span>
                    <span class="mt-0.5 block truncate text-small text-text-secondary">
                      {{ contact.number }}
                    </span>
                  </span>
                  <button
                    type="button"
                    class="icon-button ml-3 h-9 w-9 text-danger"
                    :aria-label="t('device.emergencyContactRemove')"
                    :disabled="removeMutation.isLoading.value"
                    @click="openRemoveConfirm(contact)"
                  >
                    <span class="i-ph-minus text-lg" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </section>
          </template>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="removing"
      :title="t('device.emergencyContactRemove')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="removing = null"
      @confirm="removeContact"
    >
      <p>{{ t('device.emergencyContactRemoveConfirm', { name: removing.name }) }}</p>
      <FormFieldError :message="removeError" />
    </BaseModal>
  </div>
</template>
