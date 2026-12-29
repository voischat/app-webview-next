import { array, number, object, picklist, safeParse, string } from 'valibot'

export interface EmergencyNotificationQuota {
  remaining: number
  totalPurchased: number
  totalUsed: number
  updatedAt: number
}

export type EmergencyRechargeBadge = 'recommend' | 'value'

export interface EmergencyRechargePackage {
  id: string
  count: number
  bonusCount: number
  priceFen: number
  badge?: EmergencyRechargeBadge
}

export type EmergencyRechargeChannel = 'wechat' | 'alipay'

export type EmergencyRechargeStatus = 'paid' | 'failed'

export interface EmergencyRechargeRecord {
  orderNo: string
  packageId: string
  count: number
  bonusCount: number
  priceFen: number
  channel: EmergencyRechargeChannel
  status: EmergencyRechargeStatus
  createdAt: number
}

export interface EmergencyRechargeInput {
  deviceId: number
  packageId: string
  channel: EmergencyRechargeChannel
}

const PACKAGES: EmergencyRechargePackage[] = [
  { id: 'ecr-10', count: 10, bonusCount: 0, priceFen: 600 },
  { id: 'ecr-50', count: 50, bonusCount: 5, priceFen: 2500, badge: 'value' },
  { id: 'ecr-100', count: 100, bonusCount: 15, priceFen: 4500, badge: 'recommend' },
  { id: 'ecr-200', count: 200, bonusCount: 40, priceFen: 8000 },
]

const DAY_MS = 24 * 60 * 60 * 1000

interface MockStore {
  quota: EmergencyNotificationQuota
  records: EmergencyRechargeRecord[]
}

const storeSchema = object({
  quota: object({
    remaining: number(),
    totalPurchased: number(),
    totalUsed: number(),
    updatedAt: number(),
  }),
  records: array(
    object({
      orderNo: string(),
      packageId: string(),
      count: number(),
      bonusCount: number(),
      priceFen: number(),
      channel: picklist(['wechat', 'alipay']),
      status: picklist(['paid', 'failed']),
      createdAt: number(),
    }),
  ),
})

function seedStore(): MockStore {
  const now = Date.now()
  return {
    quota: { remaining: 2, totalPurchased: 75, totalUsed: 73, updatedAt: now },
    records: [
      {
        orderNo: 'ECR-MOCK-0003',
        packageId: 'ecr-10',
        count: 10,
        bonusCount: 0,
        priceFen: 600,
        channel: 'wechat',
        status: 'paid',
        createdAt: now - 5 * DAY_MS,
      },
      {
        orderNo: 'ECR-MOCK-0002',
        packageId: 'ecr-50',
        count: 50,
        bonusCount: 5,
        priceFen: 2500,
        channel: 'alipay',
        status: 'paid',
        createdAt: now - 12 * DAY_MS,
      },
      {
        orderNo: 'ECR-MOCK-0001',
        packageId: 'ecr-10',
        count: 10,
        bonusCount: 0,
        priceFen: 600,
        channel: 'wechat',
        status: 'failed',
        createdAt: now - 30 * DAY_MS,
      },
    ],
  }
}

function storeKey(deviceId: number): string {
  return `vois.mock.emergency-quota.v1:${deviceId}`
}

function parsedPersistedStore(deviceId: number): MockStore | null {
  try {
    const raw = localStorage.getItem(storeKey(deviceId))
    const parsed = safeParse(storeSchema, JSON.parse(raw ?? ''))
    return parsed.success ? parsed.output : null
  } catch {
    return null
  }
}

function readStore(deviceId: number): MockStore {
  return parsedPersistedStore(deviceId) ?? seedStore()
}

function writeStore(deviceId: number, store: MockStore): void {
  try {
    localStorage.setItem(storeKey(deviceId), JSON.stringify(store))
  } catch {
    return
  }
}

function delay(baseMs: number): Promise<void> {
  const jittered = baseMs * (0.7 + Math.random() * 0.6)
  return new Promise((resolve) => setTimeout(resolve, jittered))
}

export function fetchMockEmergencyRechargePackages(): Promise<EmergencyRechargePackage[]> {
  return delay(350).then(() => PACKAGES.map((pkg) => ({ ...pkg })))
}

export function fetchMockEmergencyQuota(deviceId: number): Promise<EmergencyNotificationQuota> {
  return delay(500).then(() => ({ ...readStore(deviceId).quota }))
}

export function fetchMockEmergencyRechargeRecords(
  deviceId: number,
): Promise<EmergencyRechargeRecord[]> {
  return delay(500).then(() => readStore(deviceId).records.map((record) => ({ ...record })))
}

export function submitMockEmergencyRechargeOrder(
  input: EmergencyRechargeInput,
): Promise<EmergencyRechargeRecord> {
  return delay(1400).then(() => {
    const pkg = PACKAGES.find((item) => item.id === input.packageId)
    if (!pkg) throw new Error(`unknown recharge package: ${input.packageId}`)
    const store = readStore(input.deviceId)
    const record: EmergencyRechargeRecord = {
      orderNo: `ECR${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
      packageId: pkg.id,
      count: pkg.count,
      bonusCount: pkg.bonusCount,
      priceFen: pkg.priceFen,
      channel: input.channel,
      status: 'paid',
      createdAt: Date.now(),
    }
    store.records.unshift(record)
    const credited = record.count + record.bonusCount
    store.quota = {
      remaining: store.quota.remaining + credited,
      totalPurchased: store.quota.totalPurchased + credited,
      totalUsed: store.quota.totalUsed,
      updatedAt: Date.now(),
    }
    writeStore(input.deviceId, store)
    return { ...record }
  })
}

export function resetMockEmergencyQuota(deviceId: number): void {
  try {
    localStorage.removeItem(storeKey(deviceId))
  } catch {
    return
  }
}
