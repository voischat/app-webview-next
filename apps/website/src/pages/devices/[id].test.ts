// @vitest-environment jsdom
import { useQueryCache } from '@pinia/colada'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { WeilaApiError } from '~/api/client'
import type { Device, EmergencyContactList } from '~/api/device'
import DetailPage from './[id].vue'

const navigation = vi.hoisted(() => ({ goBack: vi.fn() }))

vi.mock('~/composables/usePageBack', () => ({
  usePageBack: () => navigation,
}))

const uploadMock = vi.hoisted(() => vi.fn())

vi.mock('~/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/api/client')>()),
  weilaUpload: uploadMock,
}))

vi.mock('~/components/ImageCropper.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'ImageCropperStub',
      emits: ['cancel', 'confirm', 'failed'],
      setup(_, { emit }) {
        return () =>
          h(
            'button',
            {
              type: 'button',
              class: 'cropper-confirm',
              onClick: () => emit('confirm', new Blob(['x'])),
            },
            'Confirm crop',
          )
      },
    }),
  }
})

const featureFlag = vi.hoisted(() => {
  let openSession: boolean | 'unknown' = 'unknown'
  let probeCalls = 0
  return {
    get openSession() {
      return openSession
    },
    set openSession(value: boolean | 'unknown') {
      openSession = value
    },
    get probeCalls() {
      return probeCalls
    },
    countProbe() {
      probeCalls += 1
    },
    resetProbe() {
      probeCalls = 0
    },
    setOpenSession: (value: boolean | 'unknown'): void => {
      openSession = value
    },
  }
})

vi.mock('~/bridge/feature-bridge', async () => {
  const { shallowRef } = await import('vue')
  const openSession = shallowRef<boolean | 'unknown'>(featureFlag.openSession)
  featureFlag.setOpenSession = (value) => {
    featureFlag.openSession = value
    openSession.value = value
  }
  return {
    probeFeatureSupport: () => {
      featureFlag.countProbe()
      return Promise.resolve()
    },
    featureSupported: (key: string) => (key === 'open-session' ? openSession.value : 'unknown'),
  }
})

const apiMocks = vi.hoisted(() => ({
  getDeviceDetail: vi.fn(),
  getEmergencyContacts: vi.fn(),
  unbindDevice: vi.fn(),
  updateDeviceAvatar: vi.fn(),
  updateDeviceNick: vi.fn(),
  updateDeviceShareLocation: vi.fn(),
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
  getDeviceFenceAlertMode: vi.fn(),
  setDeviceFenceAlertMode: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

vi.mock('~/composables/useWechatRenewPayment', () => ({
  renewPayParams: () => ({ pkgName: '', wxpayAppId: '' }),
  useWechatRenewPayment: () => ({
    state: { value: { kind: 'idle' } },
    start: vi.fn(async () => {}),
    payOrder: vi.fn(async () => {}),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}))

const DEVICE: Device = {
  userId: 1848581,
  userNum: 'WL',
  nick: 'WL',
  avatar: '',
  product: '',
  imei: '',
  version: '',
  sdkVersion: '',
  activatedAt: '',
  online: true,
  battery: 0,
  shareLocation: false,
  locationSupport: true,
  reminderSupport: true,
  emergencySupport: true,
  simCard: null,
}

const DEFAULT_EMERGENCY: EmergencyContactList = {
  contacts: [],
  quota: { friendMax: 10, phoneMax: 10, sosRemaining: 10 },
}

const NETWORK_ERROR = 'Could not reach the server. Check your connection and try again.'

interface MountDetailOptions {
  device?: Device
  emergencyContacts?: () => Promise<EmergencyContactList>
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  featureFlag.setOpenSession('unknown')
  featureFlag.resetProbe()
  navigation.goBack.mockReset()
  uploadMock.mockReset()
  for (const mock of Object.values(apiMocks)) mock.mockReset()
})

function chatButton(): HTMLButtonElement | null {
  return mounted?.host.querySelector<HTMLButtonElement>('footer button.btn-primary') ?? null
}

function mainPaddingClasses(): string[] {
  const main = mounted?.host.querySelector<HTMLElement>('main')
  return main ? [...main.classList] : []
}

function emergencyLink(): HTMLAnchorElement | null {
  const links = mounted?.host.querySelectorAll<HTMLAnchorElement>('a') ?? []
  return [...links].find((link) => link.textContent?.includes('Emergency Contact Settings')) ?? null
}

function switchButton(): HTMLButtonElement {
  const el = document.querySelector<HTMLButtonElement>('[role="switch"]')
  if (!el) throw new Error('location switch is missing')
  return el
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

async function mountDetail(options: MountDetailOptions = {}): Promise<MountedPage> {
  apiMocks.getDeviceDetail.mockResolvedValue(options.device ?? DEVICE)
  apiMocks.getEmergencyContacts.mockImplementation(
    options.emergencyContacts ?? (() => Promise.resolve(DEFAULT_EMERGENCY)),
  )
  mounted = await mountPage(DetailPage, {
    path: '/devices/:id',
    url: '/devices/1848581',
    name: '/devices/[id]',
  })
  await flush()
  await flush()
  return mounted
}

describe('device detail reporting settings rows', () => {
  it('opens the track and fence reporting modals in place', async () => {
    apiMocks.getDeviceTrackMode.mockResolvedValue('high')
    apiMocks.getDeviceFenceAlertMode.mockResolvedValue('off')
    const page = await mountDetail()

    const trackRow = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Track reporting settings',
    )
    trackRow?.click()
    await flush()
    await flush()
    let group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Track reporting settings',
    )
    expect(group).toBeDefined()
    expect(apiMocks.getDeviceTrackMode).toHaveBeenCalledWith(1848581)
    ;[...document.body.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Cancel')
      ?.click()
    await flush()

    const fenceRow = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Fence reporting settings',
    )
    fenceRow?.click()
    await flush()
    await flush()
    group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Fence reporting settings',
    )
    expect(group).toBeDefined()
    expect(apiMocks.getDeviceFenceAlertMode).toHaveBeenCalledWith(1848581)
  })
})

describe('device detail chat CTA visibility', () => {
  const PENDING_CTA_RESERVE = 'pb-[calc(env(safe-area-inset-bottom,0px)+3rem)]'

  it('hides the CTA and reserves its space when the probe cannot answer (unknown)', async () => {
    await mountDetail()

    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).toEqual(['p-4', PENDING_CTA_RESERVE])
    expect(featureFlag.probeCalls).toBeGreaterThan(0)
  })

  it('shows the CTA only when open-session is explicitly supported', async () => {
    featureFlag.setOpenSession(true)
    await mountDetail()

    expect(chatButton()).not.toBeNull()
    expect(mainPaddingClasses()).toEqual(['p-4'])
  })

  it('hides the CTA and its reserved space when open-session is unsupported', async () => {
    featureFlag.setOpenSession(false)
    await mountDetail()

    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).toEqual(['p-4'])
  })

  it('reveals the CTA once the probe resolves the feature as supported', async () => {
    await mountDetail()
    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).toEqual(['p-4', PENDING_CTA_RESERVE])

    featureFlag.setOpenSession(true)
    await flush()

    expect(chatButton()).not.toBeNull()
    expect(mainPaddingClasses()).toEqual(['p-4'])
  })
})

describe('device detail emergency contact row', () => {
  it('waits for the device and quota queries before rendering the row', async () => {
    let finishEmergency: (() => void) | undefined
    const emergencyPromise = new Promise<EmergencyContactList>((resolve) => {
      finishEmergency = () => resolve(DEFAULT_EMERGENCY)
    })
    await mountDetail({ emergencyContacts: () => emergencyPromise })

    expect(emergencyLink()).toBeNull()

    finishEmergency?.()
    await flush()

    expect(emergencyLink()).not.toBeNull()
  })

  it('hides the row after the quota settles with no slots', async () => {
    await mountDetail({
      emergencyContacts: () =>
        Promise.resolve({
          contacts: [],
          quota: { friendMax: 0, phoneMax: 0, sosRemaining: 0 },
        }),
    })

    expect(emergencyLink()).toBeNull()
  })
})

describe('device detail rename row', () => {
  it('keeps the rename button in flow beside the heading', async () => {
    await mountDetail()

    const heading = mounted?.host.querySelector('h2')
    const edit = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Rename device"]',
    )
    expect(heading?.textContent?.trim()).toBe('WL')
    expect(edit?.parentElement).toBe(heading?.parentElement)
    expect(edit?.className.split(/\s+/)).not.toContain('absolute')
    expect(heading?.className.split(/\s+/)).toContain('break-words')
  })

  it('shows the server message and keeps the rename dialog open when saving fails', async () => {
    apiMocks.updateDeviceNick.mockRejectedValue(new WeilaApiError(1004, 'errmsg', '昵称过长'))
    await mountDetail()

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="Rename device"]')?.click()
    await flush()

    const dialog = dialogContent()
    const input = dialog.querySelector<HTMLInputElement>('input.input-field')
    if (!input) throw new Error('rename input is missing')
    input.value = 'New name'
    input.dispatchEvent(new Event('input'))
    const confirm = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    if (!confirm) throw new Error('confirm button is missing')
    confirm.click()
    await flush()

    expect(apiMocks.updateDeviceNick).toHaveBeenCalledWith(1848581, 'New name')
    const openDialog = dialogContent()
    const alert = openDialog.querySelector('[role="alert"]')
    const openInput = openDialog.querySelector('input.input-field')
    expect(alert?.textContent).toContain('昵称过长')
    if (!alert || !openInput) throw new Error('rename alert or input is missing')
    expect(openInput.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('device detail avatar upload', () => {
  it('renders the upload error between the name row and the activated line', async () => {
    uploadMock.mockRejectedValue(new WeilaApiError(1004, 'errmsg', '头像上传失败'))
    const page = await mountDetail()

    const input = page.host.querySelector<HTMLInputElement>('input[type="file"]')
    if (!input) throw new Error('avatar input is missing')
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'avatar.jpg', { type: 'image/jpeg' })],
      configurable: true,
    })
    input.dispatchEvent(new Event('change'))
    await flush()

    const confirmCrop = page.host.querySelector<HTMLButtonElement>('button.cropper-confirm')
    if (!confirmCrop) throw new Error('cropper confirm button is missing')
    confirmCrop.click()
    await flush()

    const alert = page.host.querySelector('[role="alert"]')
    const activatedLine = [...page.host.querySelectorAll('p')].find((item) =>
      item.textContent?.includes('Activated at'),
    )
    const nameRow = page.host.querySelector('h2')?.parentElement?.parentElement
    if (!alert || !activatedLine || !nameRow) {
      throw new Error('avatar error, name row or activated line is missing')
    }
    expect(alert.textContent).toContain('头像上传失败')
    expect(nameRow.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      alert.compareDocumentPosition(activatedLine) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(nameRow.nextElementSibling).toBe(alert.parentElement)
  })
})

describe('device detail share location toggle', () => {
  it('flips optimistically, blocks re-entry and settles on the saved value', async () => {
    let finishUpdate: (() => void) | undefined
    apiMocks.updateDeviceShareLocation.mockReturnValue(
      new Promise<void>((resolve) => {
        finishUpdate = () => resolve()
      }),
    )
    await mountDetail()

    switchButton().click()
    await flush()

    expect(apiMocks.updateDeviceShareLocation).toHaveBeenCalledTimes(1)
    expect(apiMocks.updateDeviceShareLocation).toHaveBeenCalledWith(1848581, true)
    expect(switchButton().getAttribute('aria-checked')).toBe('true')
    expect(switchButton().disabled).toBe(true)

    switchButton().click()
    await flush()
    expect(apiMocks.updateDeviceShareLocation).toHaveBeenCalledTimes(1)

    apiMocks.getDeviceDetail.mockResolvedValue({ ...DEVICE, shareLocation: true })
    finishUpdate?.()
    await flush()
    await flush()

    expect(switchButton().getAttribute('aria-checked')).toBe('true')
    expect(switchButton().disabled).toBe(false)
  })

  it('rolls back and shows the localized network message when saving fails', async () => {
    let rejectUpdate: ((error: Error) => void) | undefined
    apiMocks.updateDeviceShareLocation.mockReturnValue(
      new Promise<void>((_resolve, reject) => {
        rejectUpdate = reject
      }),
    )
    await mountDetail()

    switchButton().click()
    await flush()
    expect(switchButton().getAttribute('aria-checked')).toBe('true')

    rejectUpdate?.(new TypeError('Failed to fetch'))
    await flush()

    expect(switchButton().getAttribute('aria-checked')).toBe('false')
    expect(switchButton().disabled).toBe(false)
    expect(mounted?.host.textContent).toContain(NETWORK_ERROR)
  })

  it('shows the server message when saving share location is rejected', async () => {
    apiMocks.updateDeviceShareLocation.mockRejectedValue(
      new WeilaApiError(1003, 'errmsg', '设备不在线'),
    )
    await mountDetail()

    switchButton().click()
    await flush()

    expect(switchButton().getAttribute('aria-checked')).toBe('false')
    const alert = mounted?.host.querySelector('[role="alert"]')
    const toggleRow = switchButton().closest('.panel-row')
    expect(alert?.textContent).toContain('设备不在线')
    expect(toggleRow?.nextElementSibling).toBe(alert?.parentElement)
  })
})

describe('device detail motion contracts', () => {
  const SIM_DEVICE: Device = {
    ...DEVICE,
    imei: '860000000000000',
    simCard: { iccid: '89860012345678901234', expiryDate: '2027-01-01 00:00:00', recharge: true },
  }

  it('gives the avatar and top-up buttons press feedback', async () => {
    await mountDetail({ device: SIM_DEVICE })

    const avatar = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Change device avatar"]',
    )
    expect(avatar?.classList.contains('press')).toBe(true)

    const topUp = [
      ...(mounted?.host.querySelectorAll<HTMLButtonElement>('main button') ?? []),
    ].find((button) => button.textContent?.includes('Top up'))
    expect(topUp?.classList.contains('press')).toBe(true)
  })

  it('gives the copy actions press-tint feedback with the active tint transitioned', async () => {
    await mountDetail({ device: SIM_DEVICE })

    const labels = ['Copy device number', 'Copy Weila number', 'Copy card ICCID']
    for (const label of labels) {
      const button = mounted?.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
      expect(button?.classList.contains('press-tint')).toBe(true)
      expect(button?.classList.contains('active:bg-surface-field')).toBe(true)
      expect(button?.classList.contains('transition-colors')).toBe(false)
    }
  })

  it('tints pressable rows with the house timing and reduced-motion opt-out', async () => {
    await mountDetail({ device: SIM_DEVICE })

    const rows = Array.from(
      mounted?.host.querySelectorAll<HTMLElement>('main a.panel-row, main button.panel-row') ?? [],
    )
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(row.classList.contains('transition-colors')).toBe(true)
      expect(row.classList.contains('duration-150')).toBe(true)
      expect(row.classList.contains('ease-[var(--ease-out)]')).toBe(true)
      expect(row.classList.contains('active:bg-surface-field')).toBe(true)
      expect(row.classList.contains('motion-reduce:transition-none')).toBe(true)
      expect(row.classList.contains('active:scale-[0.97]')).toBe(false)
    }
  })
})

describe('device unbind', () => {
  it('drops the unbound device from the cached list before leaving', async () => {
    const page = await mountDetail()
    const cache = page.app.runWithContext(() => useQueryCache())
    cache.setQueryData(['device-management', 'devices'], [{ userId: DEVICE.userId }, { userId: 2 }])
    apiMocks.unbindDevice.mockResolvedValue(undefined)

    const unbindRow = Array.from(page.host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Unbind device'),
    )
    unbindRow?.click()
    await flush()
    const confirm = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'OK',
    )
    confirm?.click()
    await flush()
    await flush()

    expect(apiMocks.unbindDevice).toHaveBeenCalledWith(DEVICE.userId)
    expect(navigation.goBack).toHaveBeenCalledTimes(1)
    expect(cache.getQueryData(['device-management', 'devices'])).toEqual([{ userId: 2 }])
  })

  it('shows the unbind failure inside the confirmation dialog', async () => {
    apiMocks.unbindDevice.mockRejectedValue(new WeilaApiError(1003, 'errmsg', '设备不在线'))
    await mountDetail()

    const trigger = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.includes('Unbind device'),
    )
    if (!trigger) throw new Error('unbind row is missing')
    trigger.click()
    await flush()

    const confirm = [...dialogContent().querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'OK',
    )
    if (!confirm) throw new Error('confirm button is missing')
    confirm.click()
    await flush()

    const openDialog = dialogContent()
    const alert = openDialog.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('设备不在线')
    expect(openDialog.contains(alert)).toBe(true)
    expect(navigation.goBack).not.toHaveBeenCalled()
  })
})
