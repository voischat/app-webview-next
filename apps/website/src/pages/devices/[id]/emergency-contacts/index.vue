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
import SwipeActionsRow, { type SwipeAction } from '~/components/SwipeActionsRow.vue'
import SosPayModals from '~/components/emergency-recharge/f/sos-pay-modals.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageParams } from '~/composables/usePageParams'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { useToast } from '~/composables/useToast'
import { userErrorMessage } from '~/utils/user-error'
import {
  createSosRenewOrder,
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
const { params } = usePageParams(['pay-method', 'pkg-name', 'wxpay-appid'])
const payParams = computed(() => renewPayParams(params.value))
const removing = shallowRef<EmergencyContact | null>(null)
const removeError = shallowRef('')
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reloadContacts } = useQuery({
  key: () => ['device-management', 'emergency-contacts', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getEmergencyContacts(deviceId.value)
  },
})

const { state: deviceState, refetch: reloadDevice } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})
const device = computed(() => deviceState.value.data ?? null)

const pageStatus = computed<'pending' | 'error' | 'success'>(() => {
  if (state.value.status === 'error' || deviceState.value.status === 'error') return 'error'
  if (state.value.status === 'pending' || deviceState.value.status === 'pending') return 'pending'
  return 'success'
})
const pageError = computed(() => state.value.error ?? deviceState.value.error ?? null)

function reload(): void {
  if (state.value.status === 'error') void reloadContacts()
  if (deviceState.value.status === 'error') void reloadDevice()
}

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

const payment = useWechatRenewPayment({
  wxpayAppId: () => payParams.value.wxpayAppId,
  onPaid: () => queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] }),
})
const payState = payment.state
const sosRemaining = computed(() => quota.value?.sosRemaining ?? 0)
const paymentBusy = computed(
  () => payState.value.kind === 'creating' || payState.value.kind === 'paying',
)

function capacityPct(count: number, max: number): number {
  if (max <= 0) return 0
  return Math.min(100, Math.round((count / max) * 100))
}

async function startRecharge(): Promise<void> {
  const id = deviceId.value
  if (paymentBusy.value || id == null) return
  await payment.start(() =>
    createSosRenewOrder({ userId: id, payMethod: 'wechat', pkgName: payParams.value.pkgName }),
  )
}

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

function removalLabel(contact: EmergencyContact): string {
  const name = contact.name.trim()
  return name ? `${name} (${contact.number})` : contact.number
}

function contactActions(contact: EmergencyContact): SwipeAction[] {
  return [
    {
      icon: 'i-ph-trash-simple',
      label: t('device.emergencyContactRemove'),
      tone: 'danger',
      disabled: removeMutation.isLoading.value,
      onSelect: () => openRemoveConfirm(contact),
    },
  ]
}

async function removeContact(): Promise<void> {
  if (!removing.value || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync(removing.value)
    removing.value = null
    await queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] })
    showToast(t('device.emergencyContactRemoved'))
  } catch (error) {
    removeError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.emergencyContactSettings')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="reload()">
        <template v-if="state.data">
          <p v-if="unsupported" class="py-12 text-center text-body text-text-secondary">
            {{ t('device.emergencyUnsupported') }}
          </p>
          <template v-else>
            <section class="card">
              <h2 class="sr-only">{{ t('device.emergencyContactSettings') }}</h2>
              <div class="flex">
                <div class="flex min-w-0 flex-1 flex-col rounded-small bg-surface-field p-3">
                  <p class="text-small text-text-secondary">
                    {{ t('device.emergencySosQuota') }}
                  </p>
                  <p class="mt-1 text-title font-semibold tabular-nums">
                    {{ sosRemaining }}
                  </p>
                  <button
                    type="button"
                    class="mt-auto rounded-full bg-surface-muted px-3 py-1 text-small font-medium text-primary transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-60 motion-reduce:transition-none"
                    :disabled="paymentBusy"
                    :aria-busy="payState.kind === 'creating'"
                    :aria-label="t('device.emergencyRechargeEntry')"
                    @click="startRecharge"
                  >
                    {{ t('device.emergencyRechargeAction') }}
                  </button>
                </div>
                <div class="ml-2.5 flex min-w-0 flex-1 flex-col rounded-small bg-surface-field p-3">
                  <p class="text-small text-text-secondary">
                    {{ t('device.emergencyCapacityFriend') }}
                  </p>
                  <p class="mt-1 text-title font-semibold tabular-nums">
                    {{ friendCount
                    }}<span class="text-small font-medium text-text-secondary"
                      >/{{ quota.friendMax }}</span
                    >
                  </p>
                  <div class="mt-auto h-1 rounded-full bg-surface-muted">
                    <div
                      class="h-full rounded-full bg-primary"
                      :style="{ width: `${capacityPct(friendCount, quota.friendMax)}%` }"
                    />
                  </div>
                </div>
                <div class="ml-2.5 flex min-w-0 flex-1 flex-col rounded-small bg-surface-field p-3">
                  <p class="text-small text-text-secondary">
                    {{ t('device.emergencyCapacityPhone') }}
                  </p>
                  <p class="mt-1 text-title font-semibold tabular-nums">
                    {{ phoneCount
                    }}<span class="text-small font-medium text-text-secondary"
                      >/{{ quota.phoneMax }}</span
                    >
                  </p>
                  <div class="mt-auto h-1 rounded-full bg-surface-muted">
                    <div
                      class="h-full rounded-full bg-primary"
                      :style="{ width: `${capacityPct(phoneCount, quota.phoneMax)}%` }"
                    />
                  </div>
                </div>
              </div>
              <p class="mt-3 text-small text-text-secondary">
                {{ t('device.emergencyTipNotify') }}
              </p>
            </section>

            <nav class="mt-4 panel" :aria-label="t('device.emergencyContactAdd')">
              <button
                type="button"
                class="min-h-14 w-full flex items-center justify-between px-4 text-left text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openAddFriend"
              >
                <span>{{ t('device.emergencyAddFriend') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="min-h-14 w-full flex items-center justify-between px-4 text-left text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openAddPhone"
              >
                <span>{{ t('device.emergencyAddPhone') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </button>
            </nav>

            <section class="mt-4 card">
              <h2 class="sr-only">{{ t('device.addedContacts') }}</h2>
              <p
                v-if="contacts.length === 0"
                class="py-12 text-center text-body text-text-secondary"
              >
                {{ t('device.emptyContacts') }}
              </p>
              <ul v-else class="mt-3 space-y-3">
                <li
                  v-for="contact in contacts"
                  :key="`${contact.type}-${contact.number}`"
                  class="min-h-12"
                >
                  <SwipeActionsRow :actions="contactActions(contact)">
                    <div class="flex h-full min-h-12 items-center">
                      <Avatar :name="contact.name" :src="contact.avatar" />
                      <span class="ml-3 min-w-0 flex-1">
                        <span class="block truncate text-body font-medium" :title="contact.name">
                          {{ contact.name.trim() || contact.number }}
                        </span>
                        <span
                          class="mt-0.5 block break-words text-small text-text-secondary tabular-nums"
                        >
                          {{ contact.number }}
                        </span>
                      </span>
                    </div>
                  </SwipeActionsRow>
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
      <p class="break-words">
        {{ t('device.emergencyContactRemoveConfirm', { name: removalLabel(removing) }) }}
      </p>
      <FormFieldError :message="removeError" />
    </BaseModal>

    <SosPayModals :payment="payment" />
  </div>
</template>
