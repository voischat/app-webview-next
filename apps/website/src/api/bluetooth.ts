import { weilaFetch } from '~/api/client'

export const BLUETOOTH_UNACTIVATED = 0
export const BLUETOOTH_ACTIVATED = 1

interface BluetoothActiveUser {
  userId: number
  number: string
  nick: string
  avatar: string
  expiryDate: string
}

export interface BluetoothCodeInfo {
  name: string
  uuid: string
  status: number
  activeBefore: string
  activeUser: BluetoothActiveUser | null
}

export interface BluetoothOwnAccount {
  num: string
  nick: string
}

interface CodeInfoDto {
  name: string
  uuid: string
  status: number
  active_before: string
  active_user?: {
    user_id: number
    number: string
    nick: string
    avatar: string
    expiry_date: string
  }
}

interface OwnAccountDto {
  user: {
    id: number
    num: string
    nick: string
  }
}

function toCodeInfo(dto: CodeInfoDto): BluetoothCodeInfo {
  return {
    name: dto.name,
    uuid: dto.uuid,
    status: dto.status,
    activeBefore: dto.active_before,
    activeUser: dto.active_user
      ? {
          userId: dto.active_user.user_id,
          number: dto.active_user.number,
          nick: dto.active_user.nick,
          avatar: dto.active_user.avatar,
          expiryDate: dto.active_user.expiry_date,
        }
      : null,
  }
}

export async function getBluetoothCodeInfo(uuid: string): Promise<BluetoothCodeInfo> {
  const response = await weilaFetch<{ info: CodeInfoDto }>('/v2/account/bluetooth/get-uuid-info', {
    body: { uuid },
  })
  return toCodeInfo(response.data.info)
}

export async function activateBluetoothCode(uuid: string): Promise<BluetoothCodeInfo> {
  await weilaFetch<unknown>('/v2/qrcode/bluetooth-ai-translate-active', { body: { uuid } })
  return getBluetoothCodeInfo(uuid)
}

export async function getOwnAccount(): Promise<BluetoothOwnAccount> {
  const response = await weilaFetch<OwnAccountDto>('/v2/user/get-my-user-info')
  return { num: response.data.user.num, nick: response.data.user.nick }
}
