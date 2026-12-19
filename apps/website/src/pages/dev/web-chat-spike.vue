<script setup lang="ts">
import { onBeforeUnmount, shallowRef } from 'vue'
import {
  createWeilaCore,
  WL_DataPrepareState,
  WL_ExtEventCallback,
  WL_ExtEventID,
} from '@vois/weila-sdk-core'
import PageHeader from '~/components/PageHeader.vue'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import { useCredentialSession } from '~/auth'
import { ACCOUNT_COUNTRY_CODE, PHONE_COUNTRY_CODE } from '~/auth/constants'
import { getConnectedDevices } from '~/api/device'

type SpikeStatus = 'idle' | 'connecting' | 'preparing' | 'ready' | 'error'

const APP_ID = import.meta.env.VITE_APP_ID
const APP_KEY = import.meta.env.VITE_APP_KEY
const WEB_CHAT_WSS = 'wss://api.voischat.cn/voischat/bridge'

const enabled = import.meta.env.DEV && Boolean(APP_ID) && Boolean(APP_KEY)
const status = shallowRef<SpikeStatus>('idle')
const detail = shallowRef('')
const sessionCount = shallowRef<number | null>(null)
const httpCheck = shallowRef('')
const spikeLog = shallowRef<string[]>([])

let core: ReturnType<typeof createWeilaCore> | null = null
let unsubscribeSdkEvents: (() => void) | null = null

function appendSpikeLog(line: string): void {
  const at = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  spikeLog.value = [...spikeLog.value, `${at} ${line}`]
}

interface ResolvedWebChatCredentials {
  account: string
  password: string
  countryCode: string
}

function resolveWebChatCredentials(): ResolvedWebChatCredentials | null {
  const { savedCredentials } = useAccountRegistry()
  const { session } = useCredentialSession()
  const current = session.value
  if (!current) return null
  const saved = savedCredentials.value.find(
    (item) =>
      (current.userId !== undefined && item.userId === current.userId) ||
      (item.userId === undefined && item.account === current.account),
  )
  if (!saved) return null
  return {
    account: saved.account,
    password: saved.password,
    countryCode: /^1[3-9]\d{9}$/.test(saved.account) ? PHONE_COUNTRY_CODE : ACCOUNT_COUNTRY_CODE,
  }
}

async function runPremiseSpike(): Promise<void> {
  if (status.value !== 'idle' && status.value !== 'error') return
  const credentials = resolveWebChatCredentials()
  if (!credentials) {
    status.value = 'error'
    detail.value = 'no saved credentials for the current session'
    return
  }

  status.value = 'connecting'
  detail.value = ''
  sessionCount.value = null
  httpCheck.value = ''
  try {
    core = createWeilaCore()
    const onSdkEvent: WL_ExtEventCallback = (eventId, eventData) => {
      if (eventId !== WL_ExtEventID.WL_EXT_DATA_PREPARE_IND) return
      // SAFETY: WL_EXT_DATA_PREPARE_IND payloads are WL_DataPrepareInd in the
      // SDK's WL_ExtEventPayload union.
      const prepareInd = eventData as WL_DataPrepareInd
      appendSpikeLog(`prepare state=${prepareInd.state}`)
      if (prepareInd.state === WL_DataPrepareState.PREPARE_SUCC_END) {
        status.value = 'ready'
        void collectReadyState()
      }
      if (prepareInd.state === WL_DataPrepareState.PREPARE_FAIL_END) {
        status.value = 'error'
        detail.value = `prepare failed: ${prepareInd.msg}`
      }
    }
    core.weila_onEvent(onSdkEvent)
    unsubscribeSdkEvents = () => core?.weila_offEvent(onSdkEvent)

    const inited = await core.weila_init({ appId: APP_ID, appKey: APP_KEY, webSock: WEB_CHAT_WSS })
    appendSpikeLog(`init=${inited}`)
    if (!inited) throw new Error('weila_init returned false')

    await core.weila_login(credentials.account, credentials.password, credentials.countryCode, {
      md5: true,
    })
    appendSpikeLog('login ok')
    status.value = 'preparing'
  } catch (error) {
    status.value = 'error'
    detail.value = error instanceof Error ? error.message : String(error)
  }
}

async function collectReadyState(): Promise<void> {
  if (!core) return
  try {
    // SAFETY: the SDK login is clientType 129 and kicks the debug-minted
    // clientType 129 session, so HTTP must adopt this newest token to keep
    // making signed /v2 calls; account and userId fields are preserved and the
    // token value is never logged.
    const sdkToken = await core.weila_get_token()
    const { session } = useCredentialSession()
    if (session.value) session.value = { ...session.value, token: sdkToken }
    appendSpikeLog('session token swapped')

    const sessions = await core.weila_getSessionsFromDb()
    sessionCount.value = sessions.length
    const devices = await getConnectedDevices()
    httpCheck.value = `/v2 ok, ${devices.length} devices after token swap`
  } catch (error) {
    status.value = 'error'
    detail.value = `after-ready failed: ${error instanceof Error ? error.message : String(error)}`
  }
}

onBeforeUnmount(() => {
  unsubscribeSdkEvents?.()
  unsubscribeSdkEvents = null
})
</script>

<template>
  <div v-if="enabled" class="page">
    <PageHeader title="web chat spike (dev)" />
    <main class="space-y-4 p-4 text-body">
      <p>status: <strong data-test="spike-status">{{ status }}</strong></p>
      <p v-if="detail" class="text-danger">{{ detail }}</p>
      <button
        type="button"
        class="btn-primary"
        :disabled="status === 'connecting' || status === 'preparing'"
        @click="runPremiseSpike"
      >
        run premise spike
      </button>
      <p v-if="sessionCount !== null">sessions in db: {{ sessionCount }}</p>
      <p v-if="httpCheck">{{ httpCheck }}</p>
      <pre
        v-if="spikeLog.length"
        class="max-h-60 overflow-auto whitespace-pre-wrap text-small"
        data-test="spike-log"
        >{{ spikeLog.join('\n') }}</pre>
    </main>
  </div>
  <div v-else class="page">
    <PageHeader title="dev only" />
  </div>
</template>
