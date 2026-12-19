<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FieldEditModal from '~/components/FieldEditModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import IconEdit from '~/components/icons/IconEdit.vue'
import ImageCropper from '~/components/ImageCropper.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import ToggleSwitch from '~/components/ToggleSwitch.vue'
import { usePageBack } from '~/composables/usePageBack'
import { useOpenSession } from '~/composables/useOpenSession'
import { usePageParams } from '~/composables/usePageParams'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { resolveWebChatCredentials } from '~/composables/webChatCredentials'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import { useCredentialSession } from '~/auth'
import { useToast } from '~/composables/useToast'
import rechargeIcon from '~/assets/icon_recharge.png'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { weilaUpload } from '~/api/client'
import { copyToClipboard } from '~/bridge/clipboard-bridge'
import { featureSupported } from '~/bridge/feature-bridge'
import { SESSION_TYPES } from '~/bridge/session-bridge'
import {
  getDeviceDetail,
  getEmergencyContacts,
  unbindDevice,
  updateDeviceAvatar,
  updateDeviceNick,
  updateDeviceShareLocation,
  type Device,
} from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const { goBack } = usePageBack()
const queryCache = useQueryCache()
const { showToast } = useToast()
const { opening: startingChat, start: startChat } = useOpenSession()
const { savedCredentials } = useAccountRegistry()
const { session } = useCredentialSession()
const editing = shallowRef(false)
const nick = shallowRef('')
const nameError = shallowRef('')
const shareError = shallowRef('')
const unbindConfirm = shallowRef(false)
const unbindError = shallowRef('')
const avatarError = shallowRef('')

const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})

const device = computed<Device | null>(() => state.value.data ?? null)

const { state: emergencyState } = useQuery({
  key: () => ['device-management', 'emergency-contacts', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getEmergencyContacts(deviceId.value)
  },
})

const emergencyUnsupported = computed(() => {
  const quota = emergencyState.value.data?.quota
  return (
    !device.value?.emergencySupport ||
    (quota != null && quota.friendMax === 0 && quota.phoneMax === 0)
  )
})

const { params } = usePageParams(['pay-method', 'pkg-name', 'wxpay-appid'])
const payParams = computed(() => renewPayParams(params.value))
const payment = useWechatRenewPayment({
  payMethod: 'wechat',
  pkgName: () => payParams.value.pkgName,
  wxpayAppId: () => payParams.value.wxpayAppId,
  onPaid: () => reload(),
})

const payState = payment.state
const payingHidden = shallowRef(false)
const creatingPayment = computed(() => payState.value.kind === 'creating')
const confirmingOrder = computed(() =>
  payState.value.kind === 'confirming' ? payState.value.order : null,
)
const payingOrder = computed(() => (payState.value.kind === 'paying' ? payState.value.order : null))
const successPayment = computed(() => (payState.value.kind === 'success' ? payState.value : null))
const failedPayment = computed(() => (payState.value.kind === 'failed' ? payState.value : null))
const failedTitle = computed(() =>
  failedPayment.value?.order === null ? t('device.orderFailed') : t('device.payStatusFailed'),
)

function formatAmount(amount: number): string {
  return `¥${(amount / 100).toFixed(2)}`
}

async function startRecharge(): Promise<void> {
  const iccid = device.value?.simCard?.iccid
  if (!iccid) return
  payingHidden.value = false
  await payment.start(iccid)
}

async function confirmPay(): Promise<void> {
  const order = confirmingOrder.value
  if (!order) return
  payingHidden.value = false
  await payment.payOrder(order)
}

const { mutateAsync: saveNick, isLoading: savingName } = useMutation({
  mutation: (value: { deviceId: number; nick: string }) =>
    updateDeviceNick(value.deviceId, value.nick),
})

const { mutateAsync: saveShareLocation } = useMutation({
  mutation: (value: { deviceId: number; shareLocation: boolean }) =>
    updateDeviceShareLocation(value.deviceId, value.shareLocation),
})

const { mutateAsync: unbind, isLoading: unbinding } = useMutation({
  mutation: (value: number) => unbindDevice(value),
})

function startEditing(): void {
  if (!device.value) return
  nick.value = device.value.nick
  nameError.value = ''
  editing.value = true
}

async function saveName(value: string): Promise<void> {
  if (deviceId.value == null || savingName.value) return
  try {
    await saveNick({ deviceId: deviceId.value, nick: value })
    editing.value = false
    await queryCache.invalidateQueries({ key: ['device-management'] })
    showToast(t('device.updated'))
  } catch (error) {
    nameError.value = error instanceof Error ? error.message : String(error)
  }
}

async function onShareLocationChange(): Promise<void> {
  const current = device.value
  if (!current || deviceId.value == null) return
  const next = !current.shareLocation
  try {
    await saveShareLocation({ deviceId: deviceId.value, shareLocation: next })
    await queryCache.invalidateQueries({ key: ['device-management', 'device'] })
  } catch (error) {
    shareError.value = error instanceof Error ? error.message : String(error)
  }
}

function openUnbindConfirm(): void {
  unbindError.value = ''
  unbindConfirm.value = true
}

async function confirmUnbind(): Promise<void> {
  if (deviceId.value == null || unbinding.value) return
  try {
    await unbind(deviceId.value)
  } catch (error) {
    unbindError.value = error instanceof Error ? error.message : String(error)
    return
  }
  unbindConfirm.value = false
  showToast(t('device.unbindSuccess'))
  goBack()
  queryCache.invalidateQueries({ key: ['device-management', 'devices'] })
}

async function copyText(value: string): Promise<void> {
  if (await copyToClipboard(value)) showToast(t('device.copied'))
  else showToast(t('device.copyFailed'), { type: 'error' })
}

const webChatAvailable = computed(
  () => resolveWebChatCredentials(savedCredentials.value, session.value) !== null,
)

const chatCtaVisible = computed(
  () =>
    device.value != null && (webChatAvailable.value || featureSupported('open-session') === true),
)

function openDeviceChat(): void {
  const current = device.value
  if (!current) return
  if (webChatAvailable.value) {
    void router.push(`/devices/${deviceId.value}/chat`)
    return
  }
  void startChat({ id: current.userId, type: SESSION_TYPES.single })
}

const avatarInput = useTemplateRef<HTMLInputElement>('avatarInput')
const avatarFile = shallowRef<File | null>(null)
const avatarUploading = shallowRef(false)

function pickAvatar(): void {
  if (!avatarUploading.value) avatarInput.value?.click()
}

function onAvatarChange(event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  avatarFile.value = input.files?.[0] ?? null
  input.value = ''
}

async function uploadAvatar(file: Blob, fileName: string): Promise<void> {
  if (deviceId.value == null || avatarUploading.value) return
  avatarFile.value = null
  avatarUploading.value = true
  try {
    const url = await weilaUpload(file, fileName)
    await updateDeviceAvatar(deviceId.value, url)
    await queryCache.invalidateQueries({ key: ['device-management'] })
    avatarError.value = ''
    showToast(t('device.updated'))
  } catch (error) {
    avatarError.value = error instanceof Error ? error.message : String(error)
  } finally {
    avatarUploading.value = false
  }
}

function onCropConfirmed(blob: Blob): void {
  void uploadAvatar(blob, 'avatar.jpg')
}

function onCropFailed(): void {
  const file = avatarFile.value
  if (file) void uploadAvatar(file, file.name)
}
</script>

<template>
  <RouterView v-if="route.name !== '/devices/[id]'" />
  <div v-else class="page">
    <PageHeader :title="t('device.detailTitle')" />

    <main :class="chatCtaVisible ? 'p-4 pb-28' : 'p-4'">
      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.status === 'success' && !device"
        :empty-text="t('device.notFound')"
        @retry="reload()"
      >
        <template v-if="device">
          <section class="flex flex-col items-center pb-4 text-center">
            <div class="relative">
              <button
                type="button"
                class="block rounded-full focus-visible:ring-2 focus-visible:ring-primary/40"
                :aria-label="t('device.changeDeviceAvatar')"
                @click="pickAvatar"
              >
                <Avatar :name="device.nick" :src="device.avatar" size="profile" />
              </button>

              <IconEdit
                class="pointer-events-none absolute right-0 bottom-0 h-4 w-4 text-text-primary"
              />
            </div>
            <input
              ref="avatarInput"
              type="file"
              accept="image/*"
              class="hidden"
              @change="onAvatarChange"
            />
            <div class="mt-3 h-12 w-full flex items-center justify-center">
              <div class="relative inline-flex items-center">
                <h2 class="text-title-compact font-semibold">{{ device.nick }}</h2>

                <button
                  type="button"
                  class="icon-button absolute left-full top-1/2 ml-2 h-9 w-9 -translate-y-1/2 focus-visible:ring-2 focus-visible:ring-primary/40"
                  :aria-label="t('device.editName')"
                  @click="startEditing"
                >
                  <IconEdit class="h-4 w-4 text-text-primary" />
                </button>
              </div>
            </div>
            <p class="mt-1 text-small text-text-secondary">
              {{ t('device.activatedAt') }}: {{ device.activatedAt || t('device.notAvailable') }}
            </p>
            <FormFieldError :message="avatarError" />
          </section>

          <section class="mt-2 overflow-hidden panel">
            <div class="flex items-center px-4 py-1.5 text-body">
              <span class="min-w-0 flex-1 truncate">
                {{ t('device.model') }}: {{ device.product || t('device.notAvailable') }}
              </span>
              <button
                v-if="device.simCard?.iccid"
                type="button"
                class="ml-3 -my-1.5 inline-flex min-h-9 flex-none items-center text-title-compact font-medium text-promo focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
                :disabled="creatingPayment"
                @click="startRecharge"
              >
                {{ t('device.rechargeNow') }}
                <img :src="rechargeIcon" alt="" class="h-7 w-9 flex-none object-contain" />
              </button>
            </div>
            <div class="flex items-center px-4 py-1.5 text-body">
              <span class="min-w-0 truncate">
                {{ t('device.deviceNumber') }}: {{ device.imei || t('device.notAvailable') }}
              </span>
              <button
                v-if="device.imei"
                type="button"
                class="ml-2 flex-none text-small text-text-secondary focus-visible:ring-2 focus-visible:ring-primary/40"
                :aria-label="t('device.copyDeviceNumber')"
                @click="copyText(device.imei)"
              >
                <span class="mr-1 text-fill" aria-hidden="true">|</span>
                {{ t('device.copy') }}
              </button>
            </div>
            <div class="break-all px-4 py-1.5 text-body">
              {{ t('device.version') }}: {{ device.sdkVersion || t('device.notAvailable') }}
            </div>
            <div class="flex items-center px-4 py-1.5 text-body">
              <span class="min-w-0 truncate">
                {{ t('device.userNumber') }}: {{ device.userNum || t('device.notAvailable') }}
              </span>
              <button
                v-if="device.userNum"
                type="button"
                class="ml-2 flex-none text-small text-text-secondary focus-visible:ring-2 focus-visible:ring-primary/40"
                :aria-label="t('device.copyUserNumber')"
                @click="copyText(device.userNum)"
              >
                <span class="mr-1 text-fill" aria-hidden="true">|</span>
                {{ t('device.copy') }}
              </button>
            </div>
            <template v-if="device.simCard">
              <div class="flex items-center px-4 py-1.5 text-body">
                <span class="min-w-0 break-all">
                  {{ t('device.iccid') }}: {{ device.simCard.iccid || t('device.notAvailable') }}
                </span>
                <button
                  v-if="device.simCard.iccid"
                  type="button"
                  class="ml-2 flex-none text-small text-text-secondary focus-visible:ring-2 focus-visible:ring-primary/40"
                  :aria-label="t('device.copyIccid')"
                  @click="copyText(device.simCard.iccid)"
                >
                  <span class="mr-1 text-fill" aria-hidden="true">|</span>
                  {{ t('device.copy') }}
                </button>
              </div>
              <div class="px-4 py-2 text-2nd-body text-text-secondary">
                {{ t('device.expireAt') }}:
                {{ device.simCard.expiryDate || t('device.notAvailable') }}
              </div>
              <div
                v-if="device.simCard.recharge"
                class="px-4 py-2 text-2nd-body text-text-secondary"
              >
                {{ t('device.simCardState') }}:
                <span class="text-danger">{{ t('device.simCardNeedRecharge') }}</span>
              </div>
            </template>
            <RouterLink
              :to="`/devices/${deviceId}/recharge-records`"
              class="min-h-14 w-full panel-row text-body"
            >
              <span>{{ t('device.rechargeRecords') }}</span>
              <span class="row-chevron" aria-hidden="true" />
            </RouterLink>
          </section>

          <div class="mt-3 overflow-hidden panel">
            <RouterLink
              :to="`/devices/${deviceId}/groups`"
              class="min-h-14 w-full panel-row text-body"
            >
              <span>{{ t('device.groups') }}</span>
              <span class="row-chevron" aria-hidden="true" />
            </RouterLink>
            <RouterLink
              :to="`/devices/${deviceId}/contacts`"
              class="min-h-14 w-full panel-row text-body"
            >
              <span>{{ t('device.contacts') }}</span>
              <span class="row-chevron" aria-hidden="true" />
            </RouterLink>
            <RouterLink
              v-if="!emergencyUnsupported"
              :to="`/devices/${deviceId}/emergency-contacts`"
              class="min-h-14 w-full panel-row text-body"
            >
              <span>{{ t('device.emergencyContactSettings') }}</span>
              <span class="row-chevron" aria-hidden="true" />
            </RouterLink>
          </div>

          <div
            v-if="device.locationSupport || device.reminderSupport"
            class="mt-3 overflow-hidden panel"
          >
            <template v-if="device.locationSupport">
              <div class="panel-row min-h-14">
                <span class="text-body">{{ t('device.locationShare') }}</span>
                <ToggleSwitch
                  :checked="device.shareLocation"
                  :aria-label="t('device.locationShare')"
                  @change="onShareLocationChange"
                />
              </div>
              <FormFieldError :message="shareError" />
              <RouterLink
                :to="`/devices/${deviceId}/location`"
                class="min-h-14 w-full panel-row text-body"
              >
                <span>{{ t('device.locationAndFence') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </RouterLink>
              <RouterLink
                :to="`/devices/${deviceId}/track`"
                class="min-h-14 w-full panel-row text-body"
              >
                <span>{{ t('device.trackRecords') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </RouterLink>
              <RouterLink
                :to="`/devices/${deviceId}/track-setting`"
                class="min-h-14 w-full panel-row text-body"
              >
                <span>{{ t('device.trackSetting') }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </RouterLink>
            </template>
            <RouterLink
              v-if="device.reminderSupport"
              :to="`/devices/${deviceId}/reminders`"
              class="min-h-14 w-full panel-row text-body"
            >
              <span>{{ t('device.reminders') }}</span>
              <span class="row-chevron" aria-hidden="true" />
            </RouterLink>
          </div>

          <div class="mt-3 overflow-hidden panel">
            <button
              type="button"
              class="min-h-14 w-full panel-row text-body text-danger focus-visible:ring-2 focus-visible:ring-primary/40"
              @click="openUnbindConfirm"
            >
              <span>{{ t('device.unbind') }}</span>
              <span class="row-chevron" aria-hidden="true" />
            </button>
          </div>
        </template>
      </QueryState>
    </main>

    <footer
      v-if="chatCtaVisible"
      class="fixed inset-x-0 bottom-0 bg-surface-elevated px-4 pb-[env(safe-area-inset-bottom,0px)]"
    >
      <button type="button" class="btn-primary" :disabled="startingChat" @click="openDeviceChat">
        {{ t('device.startChat') }}
      </button>
    </footer>

    <FieldEditModal
      v-if="editing"
      :title="t('device.editName')"
      :model-value="nick"
      kind="name"
      required
      :loading="savingName"
      :error="nameError"
      @cancel="editing = false"
      @save="saveName"
    />

    <BaseModal
      v-if="unbindConfirm"
      :title="t('modal.tips')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="unbinding ? t('device.saving') : t('modal.ok')"
      :dismissible="!unbinding"
      tone="danger"
      @cancel="unbindConfirm = false"
      @confirm="confirmUnbind"
    >
      <p>{{ t('device.unbindConfirmMessage', { name: device?.nick ?? '' }) }}</p>
      <FormFieldError :message="unbindError" />
    </BaseModal>

    <BaseModal
      v-if="confirmingOrder"
      :title="t('device.confirmPay')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('device.payNow')"
      @cancel="payment.reset()"
      @confirm="confirmPay"
    >
      <div class="text-center">
        <p class="text-body font-medium">{{ confirmingOrder.productName }}</p>
        <p class="mt-1 text-small text-text-secondary">{{ confirmingOrder.productDesc }}</p>
        <p class="mt-4 text-small text-text-secondary">{{ t('device.payAmount') }}</p>
        <p class="mt-1 text-title font-semibold text-primary">
          {{ formatAmount(confirmingOrder.amount) }}
        </p>
      </div>
    </BaseModal>

    <BaseModal
      v-if="payingOrder && !payingHidden"
      :title="t('device.payStatusPaying')"
      @cancel="payingHidden = true"
    >
      <div class="text-center">
        <p class="text-body font-medium">{{ payingOrder.productName }}</p>
        <p class="mt-1 text-title font-semibold">{{ formatAmount(payingOrder.amount) }}</p>
      </div>
      <template #footer>
        <div class="space-y-3">
          <p class="text-center text-small text-text-secondary">{{ t('device.payingHint') }}</p>
          <button
            type="button"
            class="modal-action w-full bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="payingHidden = true"
          >
            {{ t('modal.close') }}
          </button>
        </div>
      </template>
    </BaseModal>

    <BaseModal v-if="successPayment" :title="t('device.paySuccess')">
      <div class="text-center">
        <p class="text-body font-medium">{{ successPayment.order.productName }}</p>
        <p class="mt-1 text-title font-semibold">
          {{ formatAmount(successPayment.order.amount) }}
        </p>
        <p v-if="!successPayment.serverConfirmed" class="mt-3 text-small text-danger">
          {{ t('device.payUnconfirmed') }}
        </p>
      </div>
      <template #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="payment.reset()"
          >
            {{ t('modal.ok') }}
          </button>
        </div>
      </template>
    </BaseModal>

    <BaseModal
      v-if="failedPayment"
      :title="failedTitle"
      :cancel-text="t('modal.close')"
      :confirm-text="failedPayment.canRetry ? t('device.payRetry') : t('modal.ok')"
      @cancel="payment.reset()"
      @confirm="failedPayment.canRetry ? payment.retry() : payment.reset()"
    >
      <p class="text-center text-body [text-wrap:balance]">{{ failedPayment.message }}</p>
      <template v-if="!failedPayment.canRetry" #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="payment.reset()"
          >
            {{ t('modal.ok') }}
          </button>
        </div>
      </template>
    </BaseModal>

    <ImageCropper
      v-if="avatarFile"
      :file="avatarFile"
      :title="t('device.cropDeviceAvatar')"
      @cancel="avatarFile = null"
      @confirm="onCropConfirmed"
      @failed="onCropFailed"
    />
  </div>
</template>
