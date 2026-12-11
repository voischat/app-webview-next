import { createToaster } from '@ui-sdk/vue/toast'

type ToastType = 'success' | 'error' | 'info'

interface ToastOptions {
  duration?: number
  type?: ToastType
}

const defaultDuration = 3000
const toastId = 'app-toast'

export const toaster = createToaster({ duration: defaultDuration })

function showToast(message: string, options: ToastOptions = {}): void {
  const duration = options.duration ?? defaultDuration
  toaster(message, {
    id: toastId,
    type: options.type ?? 'success',
    duration: duration > 0 ? duration : Number.POSITIVE_INFINITY,
  })
}

export function useToast() {
  return {
    showToast,
    dismissToast: () => toaster.dismiss(),
  }
}
