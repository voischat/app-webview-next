import { ACCOUNT_COUNTRY_CODE, PHONE_COUNTRY_CODE } from '~/auth/constants'

export interface WebChatCredentials {
  account: string
  password: string
  countryCode: string
}

export function resolveWebChatCredentials(
  savedCredentials: ReadonlyArray<{ account: string; password: string; userId?: number }>,
  session: { account?: string; userId?: number } | null,
): WebChatCredentials | null {
  if (!session) return null
  const saved = savedCredentials.find(
    (item) =>
      (session.userId !== undefined && item.userId === session.userId) ||
      (item.userId === undefined && item.account === session.account),
  )
  if (!saved) return null
  return {
    account: saved.account,
    password: saved.password,
    countryCode: /^1[3-9]\d{9}$/.test(saved.account) ? PHONE_COUNTRY_CODE : ACCOUNT_COUNTRY_CODE,
  }
}
