<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import Avatar from '~/components/Avatar.vue'
import FieldEditModal from '~/components/FieldEditModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import ImageCropper from '~/components/ImageCropper.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { usePageBack } from '~/composables/usePageBack'
import { usePageSlide } from '~/composables/usePageSlide'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { weilaUpload } from '~/api/client'
import {
  getGroupOverview,
  leaveDeviceGroup,
  updateGroupAvatar,
  updateGroupName,
  updateMyGroupNickname,
  type GroupInfo,
} from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

type EditableField = 'name' | 'nickname'

const route = useRoute()
const slideName = usePageSlide()
const { t, locale } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const { goBack } = usePageBack()

const deviceId = computed(() => parseRouteParamId(route.params.id))
const groupId = computed(() => parseRouteParamId(route.params.groupId))
const editing = shallowRef<EditableField | null>(null)
const editValue = shallowRef('')
const editError = shallowRef('')
const avatarError = shallowRef('')
const exitConfirmation = shallowRef(false)
const exitError = shallowRef('')

async function load(): Promise<GroupInfo> {
  if (deviceId.value == null || groupId.value == null) throw new Error(t('error.description'))
  try {
    return await getGroupOverview(deviceId.value, groupId.value)
  } catch (error) {
    if (error instanceof Error && error.message === 'group not found') {
      throw new Error(t('device.invalidGroup'))
    }
    throw error
  }
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'group', groupId.value],
  query: load,
})

const group = computed(() => state.value.data ?? null)
const isOwner = computed(() => group.value?.isCreator ?? false)
const groupDisplayName = computed(() => {
  const current = group.value
  if (!current) return ''
  return current.name.trim() || current.num.trim() || '-'
})
const pageTitle = computed(() => groupDisplayName.value || t('device.groupDetail'))
const memberCountText = computed(() =>
  new Intl.NumberFormat(locale.value).format(group.value?.memberCount ?? 0),
)
const editingTitle = computed(() =>
  editing.value === 'name' ? t('device.groupName') : t('device.groupNickname'),
)
const myNickname = computed(
  () => (group.value?.myNickname ?? '').trim() || t('device.groupNicknameUnset'),
)

const nameMutation = useMutation({
  mutation: (name: string) => {
    if (deviceId.value == null || groupId.value == null) throw new Error(t('error.description'))
    return updateGroupName(deviceId.value, groupId.value, name)
  },
})

const nicknameMutation = useMutation({
  mutation: (nickname: string) => {
    if (deviceId.value == null || groupId.value == null) throw new Error(t('error.description'))
    return updateMyGroupNickname(deviceId.value, groupId.value, nickname)
  },
})

const exitMutation = useMutation({
  mutation: () => {
    if (deviceId.value == null || groupId.value == null) {
      throw new Error(t('error.description'))
    }
    return leaveDeviceGroup(deviceId.value, groupId.value)
  },
})

const avatarUploading = shallowRef(false)
const avatarInput = useTemplateRef<HTMLInputElement>('avatarInput')
const avatarFile = shallowRef<File | null>(null)

function pickAvatar(): void {
  if (isOwner.value && !avatarUploading.value) avatarInput.value?.click()
}

function onAvatarChange(event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  avatarFile.value = input.files?.[0] ?? null
  input.value = ''
}

async function uploadAvatar(file: Blob, fileName: string): Promise<void> {
  const device = deviceId.value
  const group = groupId.value
  if (device == null || group == null || avatarUploading.value) return
  avatarFile.value = null
  avatarUploading.value = true
  try {
    const url = await weilaUpload(file, fileName)
    await updateGroupAvatar(device, group, url)
    await queryCache.invalidateQueries({ key: ['device-management'] })
    await reload()
    avatarError.value = ''
    showToast(t('device.groupUpdated'))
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

const savingEdit = computed(() => nameMutation.isLoading.value || nicknameMutation.isLoading.value)

function openEditor(kind: EditableField): void {
  const current = group.value
  if (!current) return
  if (kind === 'name' && !isOwner.value) return
  editError.value = ''
  editing.value = kind
  editValue.value = kind === 'name' ? current.name : current.myNickname
}

function closeEditor(): void {
  if (!savingEdit.value) editing.value = null
}

async function saveGroupField(value: string): Promise<void> {
  const kind = editing.value
  if (!kind) return

  try {
    if (kind === 'name') await nameMutation.mutateAsync(value)
    else await nicknameMutation.mutateAsync(value)
    editing.value = null
    await queryCache.invalidateQueries({ key: ['device-management'] })
    await reload()
    showToast(t('device.groupUpdated'))
  } catch (error) {
    editError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

async function exitGroup(): Promise<void> {
  if (exitMutation.isLoading.value) return
  const wasOwner = isOwner.value
  try {
    await exitMutation.mutateAsync()
    exitConfirmation.value = false
    showToast(wasOwner ? t('device.groupDissolved') : t('device.groupLeft'))
    goBack(2)
    queryCache.invalidateQueries({ key: ['device-management', 'groups'] })
  } catch (error) {
    exitError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

function openExitConfirm(): void {
  exitError.value = ''
  exitConfirmation.value = true
}
</script>

<template>
  <div class="route-stage">
    <Transition :name="slideName">
      <RouterView v-if="route.name !== '/devices/[id]/groups/[groupId]'" v-slot="{ Component }">
        <Transition :name="slideName">
          <component :is="Component" />
        </Transition>
      </RouterView>
      <div v-else class="page">
        <PageHeader :title="pageTitle" />

        <main class="p-4">
          <QueryState :status="state.status" :error="state.error" @retry="reload()">
            <template v-if="group">
              <section class="flex flex-col items-center py-4">
                <input
                  ref="avatarInput"
                  type="file"
                  accept="image/*"
                  class="sr-only"
                  :aria-label="t('device.changeAvatar')"
                  @change="onAvatarChange"
                />
                <div class="relative">
                  <button
                    type="button"
                    class="block rounded-full press disabled:cursor-default"
                    :class="avatarUploading ? 'opacity-50' : ''"
                    :disabled="!isOwner || avatarUploading"
                    :aria-label="isOwner ? t('device.changeAvatar') : undefined"
                    @click="pickAvatar"
                  >
                    <Avatar :name="groupDisplayName" :src="group.avatar" size="xl" />
                  </button>

                  <span
                    v-if="isOwner"
                    class="pointer-events-none absolute bottom-0 right-0 z-10 h-7 w-7 flex items-center justify-center rounded-full text-primary-text text-small"
                    aria-hidden="true"
                  >
                    <span class="absolute inset-0 rounded-full bg-primary opacity-60" />
                    <span class="relative i-ph-pencil-simple" />
                  </span>
                </div>

                <FormFieldError :message="avatarError" />
                <p class="mt-3 text-small text-text-secondary">
                  {{ t('device.groupNumber', { number: group.num }) }}
                </p>
              </section>

              <section class="overflow-hidden panel">
                <button
                  v-if="isOwner"
                  type="button"
                  class="panel-row min-h-14 w-full py-3 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                  @click="openEditor('name')"
                >
                  <span class="flex-none text-2nd-body text-text-secondary">
                    {{ t('device.groupName') }}
                  </span>
                  <span class="ml-4 flex min-w-0 items-center text-right text-2nd-body">
                    <span class="truncate">{{ groupDisplayName }}</span>
                    <span class="row-chevron" aria-hidden="true" />
                  </span>
                </button>

                <button
                  type="button"
                  class="panel-row min-h-14 w-full py-3 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                  @click="openEditor('nickname')"
                >
                  <span class="flex-none text-2nd-body text-text-secondary">
                    {{ t('device.groupNickname') }}
                  </span>
                  <span class="ml-4 flex min-w-0 items-center text-right text-2nd-body">
                    <span class="truncate">{{ myNickname }}</span>
                    <span class="row-chevron" aria-hidden="true" />
                  </span>
                </button>
              </section>

              <RouterLink
                :to="`/devices/${deviceId}/groups/${groupId}/members`"
                class="mt-4 min-h-14 w-full nav-item"
              >
                <span>{{ t('device.membersCount', { count: memberCountText }) }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </RouterLink>

              <div class="mt-8 space-y-3">
                <button
                  type="button"
                  class="btn-danger"
                  :disabled="exitMutation.isLoading.value"
                  @click="openExitConfirm"
                >
                  {{ isOwner ? t('device.dissolveGroup') : t('device.leaveGroup') }}
                </button>
              </div>
            </template>
          </QueryState>
        </main>

        <FieldEditModal
          v-if="editing"
          :title="editingTitle"
          :model-value="editValue"
          kind="name"
          :required="editing === 'name'"
          :loading="savingEdit"
          :error="editError"
          @cancel="closeEditor"
          @save="saveGroupField"
        />

        <BaseModal
          v-if="exitConfirmation"
          :title="isOwner ? t('device.dissolveGroup') : t('device.leaveGroup')"
          :cancel-text="t('modal.cancel')"
          :confirm-text="exitMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
          :dismissible="!exitMutation.isLoading.value"
          tone="danger"
          @cancel="exitConfirmation = false"
          @confirm="exitGroup"
        >
          <p>
            {{
              isOwner
                ? t('device.dissolveGroupConfirm', { name: groupDisplayName })
                : t('device.leaveGroupConfirm', { name: groupDisplayName })
            }}
          </p>
          <FormFieldError :message="exitError" />
        </BaseModal>

        <ImageCropper
          v-if="avatarFile"
          :file="avatarFile"
          @cancel="avatarFile = null"
          @confirm="onCropConfirmed"
          @failed="onCropFailed"
        />
      </div>
    </Transition>
  </div>
</template>
