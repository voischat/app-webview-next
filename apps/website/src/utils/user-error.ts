import { WeilaApiError } from '~/api/client'

export function userErrorMessage(error: Error | null | undefined, fallback: string): string {
  return error instanceof WeilaApiError ? error.message : fallback
}
