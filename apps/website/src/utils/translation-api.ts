import { weilaFetch } from '~/utils/api'

export const TRANSLATION_SKILL = {
  off: 0,
  basicZhEn: 1,
  premiumZhEn: 2,
  google: 3,
  qwen: 4,
} as const

export type TranslationState = 0 | 1
export type TranslationSkill = 1 | 2 | 3 | 4
export type MultiTranslationSkill = 3 | 4
export type TranslationTargetKind = 'friends' | 'groups'

export interface TranslationMembership {
  skill: MultiTranslationSkill | null
}

/** The multi-language editor only runs for the membership skills; 1 and 2 use their own editor. */
export function isMultiTranslationSkill(skill: number): skill is MultiTranslationSkill {
  return skill === TRANSLATION_SKILL.google || skill === TRANSLATION_SKILL.qwen
}

export interface TranslationSetting {
  state: TranslationState
  skill: TranslationSkill
  source: string
  target: string
}

export interface TranslationTarget extends TranslationSetting {
  id: number
  number: string
  name: string
  avatar: string
}

/**
 * What the translate endpoints return. `state` owns the toggle: the backend
 * keeps the stored `skill` (3 or 4) while translation is off, so skill cannot
 * be read as the on/off signal. Groups don't send it yet, hence the fallback.
 */
interface TranslationDto {
  state?: TranslationState
  skill: number
  source: string
  target: string
}

interface FriendDto extends TranslationDto {
  user_id: number
  user_num: string
  nick: string
  avatar: string
}

interface GroupDto extends TranslationDto {
  group_id: number
  name: string
  avatar: string
}

type ChangeTranslationBody = {
  user_id: number
  friend_id?: number
  group_id?: number
  state: TranslationState
  skill: TranslationSkill
  source?: string
  target?: string
}

type MemberDto = FriendDto

export interface GroupMembers {
  groupId: number
  source: string
  target: string
  members: TranslationTarget[]
}

export interface SmartDevice {
  userId: number
  userNum: string
  nick: string
  avatar: string
  product: string
  imei: string
}

interface SmartDeviceDto {
  user_id: number
  user_num: string
  nick: string
  avatar: string
  product: string
  imei: string
}

export async function getSmartDevices(): Promise<SmartDevice[]> {
  const response = await weilaFetch<{ devices: SmartDeviceDto[] }>('/v2/account/get-smart-devices')
  return response.data.devices.map((device) => ({
    userId: device.user_id,
    userNum: device.user_num,
    nick: device.nick,
    avatar: device.avatar,
    product: device.product,
    imei: device.imei,
  }))
}

/**
 * The account's multi-language translation entitlement. The backend requires
 * the account id in the body; without it the call answers `errcode: 20 参数错误`.
 */
export async function getTranslationMembership(userId: number): Promise<TranslationMembership> {
  const response = await weilaFetch<{ membership?: { skill?: number } | null }>(
    '/v2/account/translate/get-membership',
    { body: { user_id: userId } },
  )
  const skill = response.data.membership?.skill
  return { skill: skill != null && isMultiTranslationSkill(skill) ? skill : null }
}

export async function getTranslationLanguages(
  skill: MultiTranslationSkill = TRANSLATION_SKILL.google,
): Promise<string[]> {
  const response = await weilaFetch<{ langs: string[] }>(
    '/v2/account/translate/get-countries-lang',
    { body: { skill } },
  )
  return response.data.langs
}

export async function getTranslationTargets(
  kind: TranslationTargetKind,
  userId: number,
): Promise<TranslationTarget[]> {
  if (kind === 'friends') {
    const response = await weilaFetch<{ friends: FriendDto[] }>(
      '/v2/account/translate/get-friends',
      { body: { user_id: userId } },
    )
    return response.data.friends.map(toFriendTarget)
  }

  const response = await weilaFetch<{ groups: GroupDto[] }>('/v2/account/translate/get-groups', {
    body: { user_id: userId },
  })
  return response.data.groups.map(toGroupTarget)
}

/**
 * Single-target read. Friends have a dedicated endpoint, so a page that already
 * knows the id skips downloading the whole roster to filter it.
 */
export async function getTranslationTarget(
  kind: TranslationTargetKind,
  userId: number,
  targetId: number,
): Promise<TranslationTarget | null> {
  if (kind === 'friends') {
    const response = await weilaFetch<{ friend: FriendDto | null }>(
      '/v2/account/translate/get-friend',
      { body: { user_id: userId, friend_id: targetId } },
    )
    return response.data.friend?.user_id ? toFriendTarget(response.data.friend) : null
  }

  // ponytail: no single-group endpoint yet, so groups still list and filter
  const items = await getTranslationTargets(kind, userId)
  return items.find((item) => item.id === targetId) ?? null
}

/**
 * The backend rewrites the whole row, so an off save omits the language pair to
 * clear it instead of caching the last selection. An on save carries the pair.
 */
export async function changeTranslationTarget(
  kind: TranslationTargetKind,
  userId: number,
  targetId: number,
  setting: TranslationSetting,
): Promise<TranslationTarget> {
  const body: ChangeTranslationBody = {
    user_id: userId,
    state: setting.state,
    skill: setting.skill,
  }
  if (setting.state === 1) {
    body.source = setting.source
    body.target = setting.target
  }

  if (kind === 'friends') body.friend_id = targetId
  else body.group_id = targetId

  if (kind === 'friends') {
    const response = await weilaFetch<{ friend: FriendDto }>(
      '/v2/account/translate/change-friend',
      { body },
    )
    return toFriendTarget(response.data.friend)
  }

  const response = await weilaFetch<{ group: GroupDto }>('/v2/account/translate/change-group', {
    body,
  })
  return toGroupTarget(response.data.group)
}

export async function getGroupMembers(userId: number, groupId: number): Promise<GroupMembers> {
  const response = await weilaFetch<{
    group_id: number
    source: string
    target: string
    members: MemberDto[]
  }>('/v2/account/translate/get-group-members', {
    body: { user_id: userId, group_id: groupId },
  })

  const members = response.data.members.map((member) => {
    const target = toFriendTarget(member)
    return {
      ...target,
      source: target.source || response.data.source,
      target: target.target || response.data.target,
    }
  })

  return {
    groupId: response.data.group_id,
    source: response.data.source,
    target: response.data.target,
    members,
  }
}

export async function changeGroupMember(
  userId: number,
  groupId: number,
  memberId: number,
  source: string,
  target: string,
): Promise<TranslationTarget> {
  const response = await weilaFetch<{ member: MemberDto }>(
    '/v2/account/translate/change-group-member',
    {
      body: {
        user_id: userId,
        group_id: groupId,
        member_id: memberId,
        source,
        target,
      },
    },
  )
  return toFriendTarget(response.data.member)
}

/** Legacy rows keep skill 0 while off; the editors only ever send a real skill. */
function toSkill(skill: number): TranslationSkill {
  if (skill === TRANSLATION_SKILL.basicZhEn) return TRANSLATION_SKILL.basicZhEn
  if (skill === TRANSLATION_SKILL.premiumZhEn) return TRANSLATION_SKILL.premiumZhEn
  if (skill === TRANSLATION_SKILL.qwen) return TRANSLATION_SKILL.qwen
  return TRANSLATION_SKILL.google
}

function toSetting(dto: TranslationDto): TranslationSetting {
  return {
    state: dto.state ?? (dto.skill === TRANSLATION_SKILL.off ? 0 : 1),
    skill: toSkill(dto.skill),
    source: dto.source,
    target: dto.target,
  }
}

function toFriendTarget(friend: FriendDto): TranslationTarget {
  return {
    id: friend.user_id,
    number: friend.user_num,
    name: friend.nick,
    avatar: friend.avatar,
    ...toSetting(friend),
  }
}

function toGroupTarget(group: GroupDto): TranslationTarget {
  return {
    id: group.group_id,
    number: '',
    name: group.name,
    avatar: group.avatar,
    ...toSetting(group),
  }
}
