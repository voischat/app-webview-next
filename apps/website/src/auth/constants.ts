export const CREDENTIAL_SESSION_KEY = 'vois-credential-session'
export const SAVED_LOGIN_CREDENTIALS_KEY = 'vois-login-credentials'
export const SAVED_ACCOUNTS_KEY = 'vois-accounts'
export const ACCOUNT_SESSIONS_KEY = 'vois-account-sessions'
export const BRIDGE_ACCOUNT_KEY = 'vois-bridge-account'
export const LOGIN_ACCOUNTS_HISTORY_KEY = 'vois-login-accounts'
export const PHONE_COUNTRY_CODE = '86'
export const ACCOUNT_COUNTRY_CODE = '0'

export function countryCodeFor(account: string): string {
  return /^1[3-9]\d{9}$/.test(account) ? PHONE_COUNTRY_CODE : ACCOUNT_COUNTRY_CODE
}
