<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FieldEditModal from '~/components/FieldEditModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import FrequencySettingModal from '~/components/device/FrequencySettingModal.vue'
import IconEdit from '~/components/icons/IconEdit.vue'
import ImageCropper from '~/components/ImageCropper.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import ToggleSwitch from '~/components/ToggleSwitch.vue'
import { usePageBack } from '~/composables/usePageBack'
import { useOpenSession } from '~/composables/useOpenSession'
import { usePageParams } from '~/composables/usePageParams'
import { usePageSlide } from '~/composables/usePageSlide'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import rechargeIcon from '~/assets/icon_recharge.png'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { weilaUpload } from '~/api/client'
import { copyToClipboard } from '~/bridge/clipboard-bridge'
import { featureSupported, probeFeatureSupport } from '~/bridge/feature-bridge'
import { SESSION_TYPES } from '~/bridge/session-bridge'
import { formatAmount } from '~/utils/format'
import { FENCE_ALERT_SETTING, TRACK_FREQUENCY_SETTING } from '~/utils/frequency-setting'
import { userErrorMessage } from '~/utils/user-error'
import {
  createRenewOrder,
  getDeviceDetail,
  getEmergencyContacts,
  unbindDevice,
  updateDeviceAvatar,
  updateDeviceNick,
  updateDeviceShareLocation,
  type Device,
} from '~/api/device'

const { t, locale } = useI18n({ useScope: 'global' })
const route = useRoute()
const slideName = usePageSlide()
const { goBack } = usePageBack()
const queryCache = useQueryCache()
const { showToast } = useToast()
const { opening: startingChat, start: startChat } = useOpenSession()
const editing = shallowRef(false)
const nick = shallowRef('')
const nameError = shallowRef('')
const shareError = shallowRef('')
const unbindConfirm = shallowRef(false)
const unbindError = shallowRef('')
const avatarError = shallowRef('')

const deviceId = computed(() => parseRouteParamId(route.params.id))

const trackSettingOpen = shallowRef(false)
const fenceSettingOpen = shallowRef(false)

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

const emergencyContactsVisible = computed(() => {
  if (!device.value?.emergencySupport) return false
  if (emergencyState.value.status === 'pending') return false
  const quota = emergencyState.value.data?.quota
  return quota == null || quota.friendMax > 0 || quota.phoneMax > 0
})

const { params } = usePageParams(['pay-method', 'pkg-name', 'wxpay-appid'])
const payParams = computed(() => renewPayParams(params.value))
const payment = useWechatRenewPayment({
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

async function startRecharge(): Promise<void> {
  const iccid = device.value?.simCard?.iccid
  if (!iccid) return
  payingHidden.value = false
  await payment.start(() =>
    createRenewOrder({
      iccid,
      payMethod: 'wechat',
      pkgName: payParams.value.pkgName,
    }),
  )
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
    nameError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

const shareLocationPending = shallowRef(false)
const shareLocationOptimistic = shallowRef<boolean | null>(null)

async function onShareLocationChange(): Promise<void> {
  const current = device.value
  if (!current || deviceId.value == null || shareLocationPending.value) return
  const next = !(shareLocationOptimistic.value ?? current.shareLocation)
  shareError.value = ''
  shareLocationPending.value = true
  shareLocationOptimistic.value = next
  try {
    await saveShareLocation({ deviceId: deviceId.value, shareLocation: next })
    await queryCache.invalidateQueries({ key: ['device-management', 'device'] })
  } catch (error) {
    shareError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  } finally {
    shareLocationPending.value = false
    shareLocationOptimistic.value = null
  }
}

function openUnbindConfirm(): void {
  unbindError.value = ''
  unbindConfirm.value = true
}

async function confirmUnbind(): Promise<void> {
  const id = deviceId.value
  if (id == null || unbinding.value) return
  try {
    await unbind(id)
  } catch (error) {
    unbindError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
    return
  }
  unbindConfirm.value = false
  const cachedDevices = queryCache.getQueryData<Device[]>(['device-management', 'devices'])
  if (cachedDevices) {
    queryCache.setQueryData<Device[]>(
      ['device-management', 'devices'],
      cachedDevices.filter((device) => device.userId !== id),
    )
  }
  showToast(t('device.unbindSuccess'))
  goBack()
  void queryCache.invalidateQueries({ key: ['device-management'] }, false)
}

async function copyText(value: string): Promise<void> {
  if (await copyToClipboard(value)) showToast(t('device.copied'))
  else showToast(t('device.copyFailed'), { type: 'error' })
}

void probeFeatureSupport()

const chatCtaVisible = computed(
  () => device.value != null && featureSupported('open-session') === true,
)
const chatCtaPending = computed(() => featureSupported('open-session') === 'unknown')

function openDeviceChat(): void {
  const current = device.value
  if (current) void startChat({ id: current.userId, type: SESSION_TYPES.single })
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
    avatarError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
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
  <div class="route-stage">
    <Transition :name="slideName">
      <RouterView v-if="route.name !== '/devices/[id]'" v-slot="{ Component }">
        <Transition :name="slideName">
          <component :is="Component" />
        </Transition>
      </RouterView>
      <div v-else class="page">
        <PageHeader :title="t('device.detailTitle')" />

        <main :class="chatCtaVisible || chatCtaPending ? 'p-4 pb-28' : 'p-4'">
          <QueryState
            :status="state.status"
            :error="state.error"
            :empty="state.status === 'success' && !device"
            :empty-text="t('device.notFound')"
            @retry="reload()"
          >
            <template #loading>
              <div role="status">
                <span class="sr-only">{{ t('translation.loading') }}</span>
                <div aria-hidden="true">
                  <section class="flex flex-col items-center pb-4">
                    <span class="h-14 w-14 rounded-full bg-surface-muted" />
                    <span class="mt-3 flex min-h-12 items-center">
                      <span class="h-6 w-1/2 rounded-small bg-surface-muted" />
                    </span>
                    <span class="mt-1 flex h-4 items-center">
                      <span class="h-3 w-2/5 rounded-small bg-surface-muted" />
                    </span>
                  </section>
                  <section class="mt-2 panel">
                    <div v-for="row in 5" :key="row" class="flex items-center px-4 py-1.5">
                      <span class="h-4 w-3/4 rounded-small bg-surface-muted" />
                    </div>
                    <div class="flex min-h-14 items-center px-4">
                      <span class="h-4 w-1/3 rounded-small bg-surface-muted" />
                    </div>
                  </section>
                  <div class="mt-3 panel">
                    <div v-for="row in 3" :key="row" class="flex min-h-14 items-center px-4">
                      <span class="h-4 w-1/2 rounded-small bg-surface-muted" />
                    </div>
                  </div>
                </div>
              </div>
            </template>
            <template v-if="device">
              <section class="flex flex-col items-center pb-4 text-center">
                <div class="relative">
                  <button
                    type="button"
                    class="block rounded-full press focus-visible:ring-2 focus-visible:ring-primary/40"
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
                <div class="mt-3 min-h-12 w-full flex items-center justify-center">
                  <div class="relative flex min-w-0 items-center justify-center">
                    <h2 class="min-w-0 break-words text-center text-title-compact font-semibold">
                      {{ device.nick }}
                    </h2>

                    <button
                      type="button"
                      class="icon-button ml-2 h-9 w-9 flex-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      :aria-label="t('device.editName')"
                      @click="startEditing"
                    >
                      <IconEdit class="h-4 w-4 text-text-primary" />
                    </button>
                  </div>
                </div>
                <FormFieldError :message="avatarError" />
                <p class="mt-1 text-small text-text-secondary">
                  {{ t('device.activatedAt') }}:
                  {{ device.activatedAt || t('device.notAvailable') }}
                </p>
              </section>

              <section class="mt-2 overflow-hidden panel">
                <div class="flex items-center px-4 py-1.5 text-body">
                  <span
                    class="min-w-0 flex-1 break-words"
                    :title="device.product || t('device.notAvailable')"
                  >
                    {{ t('device.model') }}: {{ device.product || t('device.notAvailable') }}
                  </span>
                  <button
                    v-if="device.simCard?.iccid"
                    type="button"
                    class="ml-3 -my-1.5 inline-flex min-h-9 flex-none items-center text-title-compact font-medium text-promo press focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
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
                    class="ml-2 inline-flex min-h-11 flex-none items-center rounded-small text-small text-text-secondary press-tint active:bg-surface-field focus-visible:ring-2 focus-visible:ring-primary/40"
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
                    class="ml-2 inline-flex min-h-11 flex-none items-center rounded-small text-small text-text-secondary press-tint active:bg-surface-field focus-visible:ring-2 focus-visible:ring-primary/40"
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
                      {{ t('device.iccid') }}:
                      {{ device.simCard.iccid || t('device.notAvailable') }}
                    </span>
                    <button
                      v-if="device.simCard.iccid"
                      type="button"
                      class="ml-2 inline-flex min-h-11 flex-none items-center rounded-small text-small text-text-secondary press-tint active:bg-surface-field focus-visible:ring-2 focus-visible:ring-primary/40"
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
                  class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                >
                  <span>{{ t('device.rechargeRecords') }}</span>
                  <span class="row-chevron" aria-hidden="true" />
                </RouterLink>
              </section>

              <div class="mt-3 overflow-hidden panel">
                <RouterLink
                  :to="`/devices/${deviceId}/groups`"
                  class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                >
                  <span>{{ t('device.groups') }}</span>
                  <span class="row-chevron" aria-hidden="true" />
                </RouterLink>
                <RouterLink
                  :to="`/devices/${deviceId}/contacts`"
                  class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                >
                  <span>{{ t('device.contacts') }}</span>
                  <span class="row-chevron" aria-hidden="true" />
                </RouterLink>
                <RouterLink
                  v-if="emergencyContactsVisible"
                  :to="`/devices/${deviceId}/emergency-contacts`"
                  class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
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
                      :checked="shareLocationOptimistic ?? device.shareLocation"
                      :disabled="shareLocationPending"
                      :aria-label="t('device.locationShare')"
                      @change="onShareLocationChange"
                    />
                  </div>
                  <FormFieldError :message="shareError" />
                  <RouterLink
                    :to="`/devices/${deviceId}/location`"
                    class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                  >
                    <span>{{ t('device.locationAndFence') }}</span>
                    <span class="row-chevron" aria-hidden="true" />
                  </RouterLink>
                  <RouterLink
                    :to="`/devices/${deviceId}/track`"
                    class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                  >
                    <span>{{ t('device.trackRecords') }}</span>
                    <span class="row-chevron" aria-hidden="true" />
                  </RouterLink>
                  <button
                    type="button"
                    class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                    @click="trackSettingOpen = true"
                  >
                    <span>{{ t('device.trackSetting') }}</span>
                    <span class="row-chevron" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                    @click="fenceSettingOpen = true"
                  >
                    <span>{{ t('device.fenceAlertSetting') }}</span>
                    <span class="row-chevron" aria-hidden="true" />
                  </button>
                </template>
                <RouterLink
                  v-if="device.reminderSupport"
                  :to="`/devices/${deviceId}/reminders`"
                  class="min-h-14 w-full panel-row text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                >
                  <span>{{ t('device.reminders') }}</span>
                  <span class="row-chevron" aria-hidden="true" />
                </RouterLink>
              </div>

              <div class="mt-3 overflow-hidden panel">
                <button
                  type="button"
                  class="min-h-14 w-full panel-row text-body text-danger transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-primary/40"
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
          <button
            type="button"
            class="btn-primary"
            :disabled="startingChat"
            @click="openDeviceChat"
          >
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
            <p class="break-words text-body font-medium">{{ confirmingOrder.productName }}</p>
            <p class="mt-1 break-words text-small text-text-secondary">
              {{ confirmingOrder.productDesc }}
            </p>
            <p class="mt-4 text-small text-text-secondary">{{ t('device.payAmount') }}</p>
            <p class="mt-1 text-title font-semibold text-primary">
              {{ formatAmount(confirmingOrder.amount, locale, t('device.notAvailable')) }}
            </p>
          </div>
        </BaseModal>

        <BaseModal
          v-if="payingOrder && !payingHidden"
          :title="t('device.payStatusPaying')"
          @cancel="payingHidden = true"
        >
          <div class="text-center">
            <p class="break-words text-body font-medium">{{ payingOrder.productName }}</p>
            <p class="mt-1 text-title font-semibold">
              {{ formatAmount(payingOrder.amount, locale, t('device.notAvailable')) }}
            </p>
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
            <p class="break-words text-body font-medium">{{ successPayment.order.productName }}</p>
            <p class="mt-1 text-title font-semibold">
              {{ formatAmount(successPayment.order.amount, locale, t('device.notAvailable')) }}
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
          <p class="break-words text-center text-body [text-wrap:balance]">
            {{ failedPayment.message }}
          </p>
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

        <FrequencySettingModal
          v-if="trackSettingOpen"
          :device-id="deviceId"
          :config="TRACK_FREQUENCY_SETTING"
          @cancel="trackSettingOpen = false"
        />

        <FrequencySettingModal
          v-if="fenceSettingOpen"
          :device-id="deviceId"
          :config="FENCE_ALERT_SETTING"
          @cancel="fenceSettingOpen = false"
        />

        <ImageCropper
          v-if="avatarFile"
          :file="avatarFile"
          :title="t('device.cropDeviceAvatar')"
          @cancel="avatarFile = null"
          @confirm="onCropConfirmed"
          @failed="onCropFailed"
        />
      </div>
    </Transition>
  </div>
</template>
