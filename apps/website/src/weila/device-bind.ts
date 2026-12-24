import { number, object, string, type InferOutput } from 'valibot'

export interface BindFailure {
  code: number | null
  message: string
}

export interface DeviceBindDevice {
  userId: number
  extensionType: number
}

const BIND_ERROR_PATTERN = /RET_CODE:(\d+)-MESSAGE:([\s\S]*):END$/

export const VERIFICATION_CODE_ERROR = 30

export const bindAnswerSchema = object({
  status: number(),
  verifyCode: string(),
  deviceInfo: object({
    userId: number(),
    extensionType: number(),
  }),
})

export type BindAnswerPayload = InferOutput<typeof bindAnswerSchema>

export function isValidPairingCode(code: string): boolean {
  return /^\d{6}$/.test(code)
}

export function parseBindFailure(message: string): BindFailure {
  const text = message.trim()
  const match = BIND_ERROR_PATTERN.exec(text)
  if (match) {
    const code = Number(match[1])
    return {
      code: Number.isInteger(code) ? code : null,
      message: (match[2] ?? '').trim(),
    }
  }
  return { code: null, message: text }
}

export function bindTargetPath(device: DeviceBindDevice): string {
  if (!device.userId || device.userId <= 0) return '/devices'
  return device.extensionType === 1
    ? `/devices/${device.userId}/groups`
    : `/devices/${device.userId}`
}
