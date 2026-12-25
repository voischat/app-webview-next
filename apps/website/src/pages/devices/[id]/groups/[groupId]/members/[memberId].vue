<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import Avatar from '~/components/Avatar.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import {
  getDeviceGroups,
  getGroupMembers,
  removeGroupMember,
  transferGroupOwner,
  type GroupMember,
} from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

const route = useRoute()
const router = useRouter()
const { t } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const confirmationOpen = shallowRef(false)
const transferConfirmationOpen = shallowRef(false)
const removeError = shallowRef('')
const transferError = shallowRef('')

const deviceId = computed(() => parseRouteParamId(route.params.id))
const groupId = computed(() => parseRouteParamId(route.params.groupId))
const memberId = computed(() => parseRouteParamId(route.params.memberId))

async function load(): Promise<{ member: GroupMember; canManage: boolean }> {
  if (deviceId.value == null) throw new Error(t('error.description'))
  if (groupId.value == null) throw new Error(t('error.description'))
  if (memberId.value == null) throw new Error(t('error.description'))
  const [members, groups] = await Promise.all([
    getGroupMembers(deviceId.value, groupId.value),
    getDeviceGroups(deviceId.value),
  ])
  const member = members.find((item) => item.userId === memberId.value)
  if (!member) throw new Error(t('device.noMatchingMembers'))
  const group = groups.find((item) => item.groupId === groupId.value)
  return { member, canManage: (group?.isCreator ?? false) || (group?.isAdmin ?? false) }
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'group', 'member', groupId.value, memberId.value],
  query: load,
})
const member = computed(() => state.value.data?.member ?? null)
const memberDisplayName = computed(() => {
  const current = member.value
  if (!current) return ''
  return current.nick.trim() || current.userNum.trim() || '-'
})
const pageTitle = computed(() => memberDisplayName.value || t('device.memberDetail'))
const memberNickname = computed(
  () => (member.value?.nickname ?? '').trim() || t('device.groupNicknameUnset'),
)
const canManage = computed(
  () =>
    (state.value.data?.canManage ?? false) &&
    member.value != null &&
    member.value.userId !== deviceId.value,
)

const removeMutation = useMutation({
  mutation: () => {
    if (deviceId.value == null) throw new Error(t('error.description'))
    if (groupId.value == null) throw new Error(t('error.description'))
    if (memberId.value == null) throw new Error(t('error.description'))
    return removeGroupMember(deviceId.value, groupId.value, memberId.value)
  },
})

const transferMutation = useMutation({
  mutation: () => {
    if (deviceId.value == null) throw new Error(t('error.description'))
    if (groupId.value == null) throw new Error(t('error.description'))
    if (memberId.value == null) throw new Error(t('error.description'))
    return transferGroupOwner(deviceId.value, groupId.value, memberId.value)
  },
})

function openRemoveConfirm(): void {
  removeError.value = ''
  confirmationOpen.value = true
}

function openTransferConfirm(): void {
  transferError.value = ''
  transferConfirmationOpen.value = true
}

async function removeMember(): Promise<void> {
  if (!canManage.value || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync()
    confirmationOpen.value = false
    showToast(t('device.memberRemoved'))
    await router.push(`/devices/${deviceId.value}/groups/${groupId.value}/members`)
    await queryCache.invalidateQueries({ key: ['device-management'] })
  } catch (error) {
    removeError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

async function transferOwner(): Promise<void> {
  if (!canManage.value || transferMutation.isLoading.value) return
  try {
    await transferMutation.mutateAsync()
    transferConfirmationOpen.value = false
    await queryCache.invalidateQueries({ key: ['device-management'] })
    showToast(t('device.ownerTransferred'))
    await router.push(`/devices/${deviceId.value}/groups/${groupId.value}`)
  } catch (error) {
    transferError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="pageTitle" />

    <main class="p-4">
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <template v-if="member">
          <section class="flex flex-col items-center py-4">
            <Avatar :name="memberDisplayName" :src="member.avatar" size="2xl" />
            <p class="mt-3 text-small text-text-secondary">
              {{ t('device.userNumberValue', { number: member.userNum }) }}
            </p>
            <p class="mt-1 text-small text-text-secondary">
              {{
                t('device.groupNicknameValue', {
                  nickname: memberNickname,
                })
              }}
            </p>
          </section>

          <div v-if="canManage" class="mt-8 space-y-3">
            <button
              type="button"
              class="btn-secondary"
              :disabled="transferMutation.isLoading.value"
              @click="openTransferConfirm"
            >
              {{ t('device.transferOwner') }}
            </button>
            <button
              type="button"
              class="btn-danger"
              :disabled="removeMutation.isLoading.value"
              @click="openRemoveConfirm"
            >
              {{ t('device.removeMember') }}
            </button>
          </div>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="confirmationOpen"
      :title="t('device.removeMember')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="confirmationOpen = false"
      @confirm="removeMember"
    >
      <p>{{ t('device.removeMemberConfirm', { name: memberDisplayName }) }}</p>
      <FormFieldError :message="removeError" />
    </BaseModal>

    <BaseModal
      v-if="transferConfirmationOpen"
      :title="t('device.transferOwner')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="transferMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!transferMutation.isLoading.value"
      @cancel="transferConfirmationOpen = false"
      @confirm="transferOwner"
    >
      <p>{{ t('device.transferOwnerConfirm', { name: memberDisplayName }) }}</p>
      <FormFieldError :message="transferError" />
    </BaseModal>
  </div>
</template>
