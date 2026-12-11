import type { WechatPayRes } from '@vois/webview-bridge'
import fc from 'fast-check'
import { describe, expect, test, vi } from 'vite-plus/test'
import type { RenewOrderResult } from '~/utils/device-api'
import { useWechatRenewPayment, type WechatRenewPayment } from './useWechatRenewPayment'

const mocks = vi.hoisted(() => ({
  createRenewOrder: vi.fn(),
  createWechatAppOrder: vi.fn(),
  confirmWechatPayment: vi.fn(),
  request: vi.fn(),
  whenWebviewBridge: vi.fn(),
}))

vi.mock('~/utils/device-api', () => ({
  createRenewOrder: mocks.createRenewOrder,
  createWechatAppOrder: mocks.createWechatAppOrder,
  confirmWechatPayment: mocks.confirmWechatPayment,
}))

vi.mock('~/composables/useWebviewBridge', () => ({
  whenWebviewBridge: mocks.whenWebviewBridge,
}))

const order: RenewOrderResult = {
  orderNo: 'RN20260211',
  amount: 2900,
  currency: 'CNY',
  productId: 'pkg_year',
  productName: '年卡',
  productDesc: '语音年卡',
}

const wechatOrder = {
  orderNo: 'RN20260211',
  tradeNo: 'WX20260211',
  prepay: {
    partnerid: '1900000109',
    prepayid: 'wx201410272009395522657a690389285100',
    noncestr: '5K8264ILTKCH16CQ2502SI8ZNMTM67VS',
    timestamp: 1414563803,
    sign: 'C380BEC2BFD727A4B6845133519F3AD6',
  },
}

const paidAnswer: WechatPayRes = { errcode: 0, errmsg: 'ok', data: { wxpaycode: 0 } }

type Phase = 'idle' | 'creating' | 'confirming' | 'paying' | 'success' | 'failed'
type StartOutcome = 'created' | 'refused'
type PayOutcome =
  | 'paid'
  | 'paidUnconfirmed'
  | 'bridgeFailed'
  | 'wechatFailed'
  | 'unsupported'
  | 'prepayFailed'

interface Model {
  phase: Phase
  hasOrder: boolean
  canRetry: boolean
  serverConfirmed: boolean
  paid: number
  prepayCalls: number
  confirmCalls: number
  onPaidCalls: number
}

interface Real {
  payment: WechatRenewPayment
  onPaid: ReturnType<typeof vi.fn>
}

const idleModel = (): Model => ({
  phase: 'idle',
  hasOrder: false,
  canRetry: false,
  serverConfirmed: false,
  paid: 0,
  prepayCalls: 0,
  confirmCalls: 0,
  onPaidCalls: 0,
})

function busy(model: Model): boolean {
  return model.phase === 'creating' || model.phase === 'paying'
}

function startModel(model: Model, outcome: StartOutcome): void {
  if (busy(model)) return
  if (outcome === 'refused') {
    model.phase = 'failed'
    model.hasOrder = false
    model.canRetry = false
    return
  }
  model.phase = 'confirming'
  model.hasOrder = true
}

function payModel(model: Model, outcome: PayOutcome): void {
  if (busy(model)) return
  model.prepayCalls += 1
  if (outcome === 'prepayFailed' || outcome === 'bridgeFailed' || outcome === 'wechatFailed') {
    model.phase = 'failed'
    model.hasOrder = true
    model.canRetry = true
    return
  }
  if (outcome === 'unsupported') {
    model.phase = 'failed'
    model.hasOrder = true
    model.canRetry = false
    return
  }
  model.phase = 'success'
  model.hasOrder = true
  model.canRetry = false
  model.serverConfirmed = outcome === 'paid'
  model.paid += 1
  model.confirmCalls += 1
  model.onPaidCalls += 1
}

function retryModel(model: Model, outcome: PayOutcome): void {
  if (model.phase !== 'failed' || !model.hasOrder || !model.canRetry) return
  payModel(model, outcome)
}

function resetModel(model: Model): void {
  if (busy(model)) return
  model.phase = 'idle'
  model.hasOrder = false
  model.canRetry = false
  model.serverConfirmed = false
}

function expectState(model: Model, real: Real): void {
  const state = real.payment.state.value
  expect(state.kind).toBe(model.phase)

  if (model.phase === 'confirming') {
    expect(state).toEqual({ kind: 'confirming', order })
  }
  if (model.phase === 'success') {
    expect(state).toEqual({
      kind: 'success',
      order,
      serverConfirmed: model.serverConfirmed,
    })
  }
  if (model.phase === 'failed') {
    expect(state).toMatchObject({
      kind: 'failed',
      order: model.hasOrder ? order : null,
      canRetry: model.canRetry,
    })
    if (state.kind === 'failed') expect(state.message.length).toBeGreaterThan(0)
  }
  if (model.phase === 'idle') expect(state).toEqual({ kind: 'idle' })

  expect(mocks.createWechatAppOrder.mock.calls.length).toBe(model.prepayCalls)
  expect(mocks.confirmWechatPayment.mock.calls.length).toBe(model.confirmCalls)
  expect(real.onPaid.mock.calls.length).toBe(model.onPaidCalls)
  expect(model.confirmCalls).toBe(model.paid)
}

function queuePay(outcome: PayOutcome): void {
  if (outcome === 'prepayFailed') {
    mocks.createWechatAppOrder.mockRejectedValueOnce(new Error('prepay down'))
    return
  }
  mocks.createWechatAppOrder.mockResolvedValueOnce(wechatOrder)
  if (outcome === 'bridgeFailed') {
    mocks.request.mockResolvedValueOnce({ errcode: -1, errmsg: '支付失败' })
  } else if (outcome === 'wechatFailed') {
    mocks.request.mockResolvedValueOnce({ errcode: 0, errmsg: 'ok', data: { wxpaycode: -1 } })
  } else if (outcome === 'unsupported') {
    mocks.request.mockResolvedValueOnce({ success: false, message: 'Unknown action' })
  } else {
    mocks.request.mockResolvedValueOnce(paidAnswer)
    if (outcome === 'paidUnconfirmed') {
      mocks.confirmWechatPayment.mockRejectedValueOnce(new Error('confirm down'))
    } else {
      mocks.confirmWechatPayment.mockResolvedValueOnce(undefined)
    }
  }
}

class StartCommand implements fc.AsyncCommand<Model, Real> {
  readonly outcome: StartOutcome

  constructor(outcome: StartOutcome) {
    this.outcome = outcome
  }

  check = (): boolean => true

  async run(model: Model, real: Real): Promise<void> {
    if (this.outcome === 'created') mocks.createRenewOrder.mockResolvedValueOnce(order)
    else mocks.createRenewOrder.mockRejectedValueOnce(new Error('SIM expired'))
    await real.payment.start('8986')
    startModel(model, this.outcome)
    expectState(model, real)
  }

  toString = (): string => `start(${this.outcome})`
}

class PayCommand implements fc.AsyncCommand<Model, Real> {
  readonly outcome: PayOutcome

  constructor(outcome: PayOutcome) {
    this.outcome = outcome
  }

  check = (): boolean => true

  async run(model: Model, real: Real): Promise<void> {
    queuePay(this.outcome)
    await real.payment.payOrder(order)
    payModel(model, this.outcome)
    expectState(model, real)
  }

  toString = (): string => `pay(${this.outcome})`
}

class RetryCommand implements fc.AsyncCommand<Model, Real> {
  readonly outcome: PayOutcome

  constructor(outcome: PayOutcome) {
    this.outcome = outcome
  }

  check = (): boolean => true

  async run(model: Model, real: Real): Promise<void> {
    if (model.phase === 'failed' && model.hasOrder && model.canRetry) queuePay(this.outcome)
    await real.payment.retry()
    retryModel(model, this.outcome)
    expectState(model, real)
  }

  toString = (): string => `retry(${this.outcome})`
}

class ResetCommand implements fc.AsyncCommand<Model, Real> {
  check = (): boolean => true

  async run(model: Model, real: Real): Promise<void> {
    real.payment.reset()
    resetModel(model)
    expectState(model, real)
  }

  toString = (): string => 'reset'
}

const startOutcome = fc.constantFrom<StartOutcome>('created', 'refused')
const payOutcome = fc.constantFrom<PayOutcome>(
  'paid',
  'paidUnconfirmed',
  'bridgeFailed',
  'wechatFailed',
  'unsupported',
  'prepayFailed',
)

const commands: fc.Arbitrary<fc.AsyncCommand<Model, Real>>[] = [
  startOutcome.map((outcome) => new StartCommand(outcome)),
  payOutcome.map((outcome) => new PayCommand(outcome)),
  payOutcome.map((outcome) => new RetryCommand(outcome)),
  fc.constant(new ResetCommand()),
]

function setup() {
  vi.resetAllMocks()
  mocks.whenWebviewBridge.mockResolvedValue({ request: mocks.request })
  const onPaid = vi.fn()
  const payment = useWechatRenewPayment({
    payMethod: () => 'wechat',
    pkgName: 'com.voistech.weila',
    wxpayAppId: () => 'wx4cc2b3ab0de3dd13',
    onPaid,
  })
  return { model: idleModel(), real: { payment, onPaid } } satisfies {
    model: Model
    real: Real
  }
}

describe('useWechatRenewPayment command model', () => {
  test('every command sequence keeps the state and its invariants', async () => {
    await fc.assert(
      fc.asyncProperty(fc.commands(commands, { size: 'small' }), (cmds) =>
        fc.asyncModelRun(setup, cmds),
      ),
    )
  })
})
