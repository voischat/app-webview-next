import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  addEmergencyFriendContact,
  addEmergencyPhoneContact,
  addGroupMembers,
  confirmWechatPayment,
  createDeviceReminder,
  createRenewOrder,
  createWechatAppOrder,
  deleteDeviceFence,
  getAddableEmergencyContacts,
  getConnectedDevices,
  getDeviceDetail,
  getDeviceFence,
  getDeviceFenceAlertMode,
  getDeviceFriends,
  getDeviceGroups,
  getDeviceRealtimeLocation,
  getDeviceReminders,
  getDeviceTrack,
  getDeviceTrackMode,
  getEmergencyContacts,
  getFriends,
  getGroupMembers,
  getGroupOverview,
  getManagerGroups,
  getRecentTrackPoint,
  getRenewOrderRecords,
  getRenewSimCards,
  inviteDeviceFriend,
  joinDeviceGroup,
  leaveDeviceGroup,
  parseRenewOrderState,
  removeDeviceFriend,
  removeDeviceReminder,
  removeEmergencyContact,
  removeGroupMember,
  searchDeviceUsers,
  searchGroups,
  setDeviceFence,
  setDeviceFenceAlertMode,
  setDeviceTrackMode,
  transferGroupOwner,
  unbindDevice,
  updateDevice,
  updateDeviceAvatar,
  updateDeviceNick,
  updateDeviceReminder,
  updateDeviceShareLocation,
  updateFriendRemark,
  updateGroupName,
  updateGroupAvatar,
  updateMyGroupNickname,
} from './device'

const weilaFetch = vi.hoisted(() => vi.fn())

vi.mock('~/api/client', () => ({ weilaFetch }))

const ok = <T>(data: T) => ({ errcode: 0, errmsg: 'ok', data })

type SnapshotParam = [key: string, type: string, description: string, required: 0 | 1]

interface SnapshotEndpoint {
  name: string
  responses?: Record<string, SnapshotParam[]>
}

interface Snapshot {
  endpoints: Record<string, SnapshotEndpoint>
}

function documentedCodes(snapshot: Snapshot, field: string): number[] {
  const match = Object.entries(snapshot.endpoints).find(([key]) =>
    key.includes('simcard-get-all-renew-order'),
  )
  if (!match) throw new Error('no snapshot endpoint for simcard-get-all-renew-order')
  const param = (match[1].responses?.['成功'] ?? []).find(([key]) => key === field)
  if (!param) throw new Error(`no snapshot field for ${field}`)
  return [...param[2].matchAll(/\d+/g)].map((entry) => Number(entry[0]))
}

const deviceDto = {
  user_id: 1848581,
  user_num: '3001',
  nick: 'watch',
  avatar: 'http://cdn/a.png',
  product: 'CF03',
  imei: '866',
  version: 'v1.110',
  active_at: '2026-08-28',
  online: true,
  battery: 64,
  location_share: true,
  location_support: true,
  reminder_support: false,
  sim_card: { iccid: '8986', expiry_date: '2027-11-30', recharge: true },
}

const device = {
  userId: 1848581,
  userNum: '3001',
  nick: 'watch',
  avatar: 'http://cdn/a.png',
  product: 'CF03',
  imei: '866',
  version: 'v1.110',
  sdkVersion: 'v1.110',
  activatedAt: '2026-08-28',
  online: true,
  battery: 64,
  shareLocation: true,
  locationSupport: true,
  reminderSupport: false,
  emergencySupport: true,
  simCard: { iccid: '8986', expiryDate: '2027-11-30', recharge: true },
}

const apiReminder = {
  id: 116,
  user_id: 1848581,
  name: '吃药',
  repeated_type: 2,
  repeated: [1, 2, 3, 4, 5],
  duration: 60,
  again_interval: 300,
  again_times: 3,
  reminder: '09:30',
}

describe('device API', () => {
  beforeEach(() => {
    weilaFetch.mockReset()
  })

  describe('devices', () => {
    it('maps every managed device and the SIM card it may carry', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          devices: [
            deviceDto,
            {
              user_id: 2,
              user_num: '3002',
              nick: 'phone',
              avatar: '',
              product: 'OP02',
              imei: '861',
              version: 'v2',
              online: false,
            },
          ],
        }),
      )

      await expect(getConnectedDevices()).resolves.toEqual([
        device,
        {
          userId: 2,
          userNum: '3002',
          nick: 'phone',
          avatar: '',
          product: 'OP02',
          imei: '861',
          version: 'v2',
          sdkVersion: 'v2',
          activatedAt: '',
          online: false,
          battery: 0,
          shareLocation: false,
          locationSupport: true,
          reminderSupport: true,
          emergencySupport: true,
          simCard: null,
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/manager-get-all-device')
    })

    it('treats a missing device list as an empty one', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(getConnectedDevices()).resolves.toEqual([])
    })

    it('lists online devices first and keeps the server order inside each group', async () => {
      const base = {
        user_num: '3001',
        nick: 'watch',
        avatar: '',
        product: 'CF03',
        imei: '866',
        version: 'v1.110',
      }
      weilaFetch.mockResolvedValue(
        ok({
          devices: [
            { ...base, user_id: 1, online: false },
            { ...base, user_id: 2, online: true },
            { ...base, user_id: 3, online: false },
            { ...base, user_id: 4, online: true },
          ],
        }),
      )

      const devices = await getConnectedDevices()

      expect(devices.map((item) => item.userId)).toEqual([2, 4, 1, 3])
    })

    it('prefers the short sdk_version over the firmware string', async () => {
      weilaFetch.mockResolvedValue(ok({ device: { ...deviceDto, sdk_version: 'v1.6.0' } }))

      await expect(getDeviceDetail(1848581)).resolves.toMatchObject({
        sdkVersion: 'v1.6.0',
        version: 'v1.110',
      })
    })

    it('loads one device by posting its user_id', async () => {
      weilaFetch.mockResolvedValue(ok({ device: deviceDto }))

      await expect(getDeviceDetail(1848581)).resolves.toEqual(device)
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-get-detail', {
        body: { user_id: 1848581 },
      })
    })

    it('keeps features visible when the response omits the capability flags', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          device: {
            user_id: 1848581,
            user_num: '3001',
            nick: 'watch',
            avatar: 'http://cdn/a.png',
            product: 'CF03',
            imei: '866',
            version: 'v1.110',
            active_at: '2026-08-28',
            online: true,
            battery: 64,
            location_share: true,
            sim_card: { iccid: '8986', expiry_date: '2027-11-30', recharge: true },
          },
        }),
      )

      await expect(getDeviceDetail(1848581)).resolves.toEqual({
        ...device,
        locationSupport: true,
        reminderSupport: true,
      })
    })

    it('maps emergency_support and keeps it on when absent', async () => {
      weilaFetch.mockResolvedValue(ok({ device: { ...deviceDto, emergency_support: false } }))
      await expect(getDeviceDetail(1848581)).resolves.toMatchObject({ emergencySupport: false })

      weilaFetch.mockResolvedValue(ok({ device: deviceDto }))
      await expect(getDeviceDetail(1848581)).resolves.toMatchObject({ emergencySupport: true })
    })

    it('maps an explicit false capability to false', async () => {
      weilaFetch.mockResolvedValue(
        ok({ device: { ...deviceDto, location_support: false, reminder_support: false } }),
      )

      await expect(getDeviceDetail(1848581)).resolves.toEqual({
        ...device,
        locationSupport: false,
        reminderSupport: false,
      })
    })

    it('posts the new device nick', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDeviceNick(9, '新手表')

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-nick', {
        body: { user_id: 9, nick: '新手表' },
      })
    })

    it('posts the new device avatar URL', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDeviceAvatar(9, 'http://cdn/b.png')

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-avatar', {
        body: { user_id: 9, avatar: 'http://cdn/b.png' },
      })
    })

    it('skips the avatar endpoint when updateDevice gets no avatar', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDevice(9, '新手表')

      expect(weilaFetch).toHaveBeenCalledTimes(1)
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-nick', {
        body: { user_id: 9, nick: '新手表' },
      })
    })

    it('changes nick and avatar in two requests', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDevice(9, '新手表', 'http://cdn/b.png')

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-nick', {
        body: { user_id: 9, nick: '新手表' },
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-avatar', {
        body: { user_id: 9, avatar: 'http://cdn/b.png' },
      })
    })

    it('posts the location share switch as a boolean', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDeviceShareLocation(9, true)
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-location-share', {
        body: { user_id: 9, location_share: true },
      })

      weilaFetch.mockClear()
      await updateDeviceShareLocation(9, false)
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-change-location-share', {
        body: { user_id: 9, location_share: false },
      })
    })

    it('unbinds the device by user_id', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await unbindDevice(9)

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/device-unbind', {
        body: { user_id: 9 },
      })
    })
  })

  describe('track and geofence', () => {
    it('posts the date and maps ts and coord type onto points', async () => {
      const morning = Math.floor(new Date(2026, 1, 11, 8, 30, 15).getTime() / 1000)
      const evening = Math.floor(new Date(2026, 1, 11, 19, 5, 9).getTime() / 1000)
      weilaFetch.mockResolvedValue(
        ok({
          tracks: [
            { lat: 31.2, lng: 121.4, radius: 30, type: 1, ts: morning },
            { lat: 31.3, lng: 121.5, radius: 10, type: 0, ts: evening },
          ],
        }),
      )

      await expect(getDeviceTrack(9, '2026-02-11')).resolves.toEqual([
        { lng: 121.4, lat: 31.2, time: '2026-02-11 08:30:15', radius: 30, coordType: 1 },
        { lng: 121.5, lat: 31.3, time: '2026-02-11 19:05:09', radius: 10, coordType: 0 },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/track-get', {
        body: { user_id: 9, date: '2026-02-11' },
      })
    })

    it("sorts a day's points oldest-first", async () => {
      const morning = Math.floor(new Date(2026, 1, 11, 8, 30, 15).getTime() / 1000)
      const evening = Math.floor(new Date(2026, 1, 11, 19, 5, 9).getTime() / 1000)
      weilaFetch.mockResolvedValue(
        ok({
          tracks: [
            { lat: 31.3, lng: 121.5, radius: 10, type: 0, ts: evening },
            { lat: 31.2, lng: 121.4, radius: 30, type: 1, ts: morning },
          ],
        }),
      )

      const points = await getDeviceTrack(9, '2026-02-11')

      expect(points.map((point) => point.time)).toEqual([
        '2026-02-11 08:30:15',
        '2026-02-11 19:05:09',
      ])
    })

    it('posts the device id and maps the realtime fix', async () => {
      const ts = Math.floor(new Date(2026, 1, 11, 8, 30, 15).getTime() / 1000)
      weilaFetch.mockResolvedValue(
        ok({ location: { dir: 90, lat: 31.2, lng: 121.4, rad: 30, spd: 1.5, ts, type: 1 } }),
      )

      await expect(getDeviceRealtimeLocation(9)).resolves.toEqual({
        lng: 121.4,
        lat: 31.2,
        time: '2026-02-11 08:30:15',
        radius: 30,
        coordType: 1,
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/loc-get-realtime-location', {
        body: { user_id: 9 },
      })
    })

    it('normalizes a millisecond realtime timestamp', async () => {
      const ms = new Date(2026, 1, 11, 8, 30, 15).getTime()
      weilaFetch.mockResolvedValue(
        ok({ location: { dir: 0, lat: 31.2, lng: 121.4, rad: 0, spd: 0, ts: ms, type: 0 } }),
      )

      await expect(getDeviceRealtimeLocation(9)).resolves.toMatchObject({
        time: '2026-02-11 08:30:15',
        radius: 0,
        coordType: 0,
      })
    })

    it('resolves null when the device has no realtime location', async () => {
      weilaFetch.mockResolvedValueOnce(ok({ location: null }))
      await expect(getDeviceRealtimeLocation(9)).resolves.toBeNull()

      weilaFetch.mockResolvedValueOnce(ok({}))
      await expect(getDeviceRealtimeLocation(9)).resolves.toBeNull()
    })

    it('answers the day last track point as the realtime fallback', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(2026, 1, 11, 10, 0, 0))
      const first = Math.floor(new Date(2026, 1, 11, 8, 30, 15).getTime() / 1000)
      const last = Math.floor(new Date(2026, 1, 11, 9, 5, 9).getTime() / 1000)
      weilaFetch.mockResolvedValue(
        ok({
          tracks: [
            { lat: 31.2, lng: 121.4, radius: 30, type: 0, ts: first },
            { lat: 31.3, lng: 121.5, radius: 10, type: 0, ts: last },
          ],
        }),
      )

      await expect(getRecentTrackPoint(9)).resolves.toEqual({
        lng: 121.5,
        lat: 31.3,
        time: '2026-02-11 09:05:09',
        radius: 10,
        coordType: 0,
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/track-get', {
        body: { user_id: 9, date: '2026-02-11' },
      })
      vi.useRealTimers()
    })

    it('resolves a null realtime fallback on a day without points', async () => {
      weilaFetch.mockResolvedValue(ok({ tracks: [] }))
      await expect(getRecentTrackPoint(9)).resolves.toBeNull()
    })

    it('reads the wire mode numbers as frequencies', async () => {
      const cases = [
        [0, 'off'],
        [1, 'low'],
        [2, 'mid'],
        [3, 'high'],
      ] as const

      for (const [mode, expected] of cases) {
        weilaFetch.mockResolvedValueOnce(ok({ mode }))
        await expect(getDeviceTrackMode(9)).resolves.toBe(expected)
      }
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/track-get-mode', {
        body: { user_id: 9 },
      })
    })

    it('writes frequencies back as wire mode numbers', async () => {
      weilaFetch.mockResolvedValue(ok({}))
      const cases = [
        ['off', 0],
        ['low', 1],
        ['mid', 2],
        ['high', 3],
      ] as const

      for (const [frequency, mode] of cases) {
        weilaFetch.mockClear()
        await setDeviceTrackMode(9, frequency)
        expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/track-set-mode', {
          body: { user_id: 9, mode },
        })
      }
    })

    it('reads the wire fence alert mode from geo_mode with a mode fallback', async () => {
      const cases = [
        [0, 'off'],
        [1, 'low'],
        [2, 'mid'],
        [3, 'high'],
      ] as const

      for (const [mode, expected] of cases) {
        weilaFetch.mockResolvedValueOnce(ok({ geo_mode: mode }))
        await expect(getDeviceFenceAlertMode(9)).resolves.toBe(expected)
      }
      weilaFetch.mockResolvedValueOnce(ok({ mode: 2 }))
      await expect(getDeviceFenceAlertMode(9)).resolves.toBe('mid')
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/geofence-get-mode', {
        body: { user_id: 9 },
      })
    })

    it('writes fence alert frequencies back as wire mode numbers', async () => {
      weilaFetch.mockResolvedValue(ok({}))
      const cases = [
        ['off', 0],
        ['low', 1],
        ['mid', 2],
        ['high', 3],
      ] as const

      for (const [frequency, mode] of cases) {
        weilaFetch.mockClear()
        await setDeviceFenceAlertMode(9, frequency)
        expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/geofence-set-mode', {
          body: { user_id: 9, mode },
        })
      }
    })

    it('maps latitude/longitude onto lat/lng and strips the wire enable flag', async () => {
      weilaFetch
        .mockResolvedValueOnce(
          ok({
            geofence: {
              id: 3,
              enable: 1,
              name: '家',
              latitude: 31.2,
              longitude: 121.4,
              radius: 500,
            },
          }),
        )
        .mockResolvedValueOnce(
          ok({
            geofence: {
              id: 3,
              enable: 0,
              name: '家',
              latitude: 31.2,
              longitude: 121.4,
              radius: 500,
            },
          }),
        )
        .mockResolvedValueOnce(
          ok({
            geofence: {
              id: 3,
              name: '家',
              latitude: 31.2,
              longitude: 121.4,
              radius: 500,
            },
          }),
        )

      const expected = {
        id: 3,
        name: '家',
        lng: 121.4,
        lat: 31.2,
        radius: 500,
      }
      await expect(getDeviceFence(9)).resolves.toEqual(expected)
      await expect(getDeviceFence(9)).resolves.toEqual(expected)
      await expect(getDeviceFence(9)).resolves.toEqual(expected)
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/geofence-get', { body: { user_id: 9 } })
    })

    it('resolves null when no fence is set', async () => {
      weilaFetch.mockResolvedValue(ok({ geofence: null }))

      await expect(getDeviceFence(9)).resolves.toBeNull()
    })

    it('posts the fence under the wire field names', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await setDeviceFence(9, { lat: 31.2, lng: 121.4, radius: 500, name: '家' })

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/geofence-set', {
        body: { user_id: 9, name: '家', latitude: 31.2, longitude: 121.4, radius: 500 },
      })
    })

    it('deletes the fence by geofence_id', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await deleteDeviceFence(9, 3)

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/geofence-delete', {
        body: { user_id: 9, geofence_id: 3 },
      })
    })
  })

  describe('friends', () => {
    it('maps account friends preferring the remark', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          friends: [
            {
              user_id: 55,
              user_num: '6002',
              nick: '小明',
              remark: '小明明',
              avatar: 'http://cdn/m.png',
              created_at: '2025-01-01',
            },
            { user_id: 56, user_num: '6003', nick: '小红', avatar: '' },
          ],
        }),
      )

      await expect(getFriends()).resolves.toEqual([
        {
          userId: 55,
          userNum: '6002',
          nick: '小明明',
          avatar: 'http://cdn/m.png',
          online: false,
          remark: '小明明',
          registeredAt: '2025-01-01',
        },
        { userId: 56, userNum: '6003', nick: '小红', avatar: '', online: false, remark: '' },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/manager-get-all-friend')
    })

    it('shows the device remark as the friend nick', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          friends: [
            {
              user_id: 55,
              user_num: '6002',
              nick: '小明',
              remark: '小明明',
              avatar: '',
              created_at: '2025-01-01',
            },
            { user_id: 56, user_num: '6003', nick: '小红', avatar: '' },
          ],
        }),
      )

      await expect(getDeviceFriends(9)).resolves.toEqual([
        {
          userId: 55,
          userNum: '6002',
          nick: '小明明',
          avatar: '',
          online: false,
          remark: '小明明',
          registeredAt: '2025-01-01',
        },
        { userId: 56, userNum: '6003', nick: '小红', avatar: '', online: false, remark: '' },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/friend-get-all', {
        body: { user_id: 9 },
      })
    })

    it('searches users by the key field', async () => {
      weilaFetch.mockResolvedValue(
        ok({ users: [{ user_id: 55, user_num: '6002', nick: '小明', avatar: '' }] }),
      )

      await expect(searchDeviceUsers(9, '6002')).resolves.toEqual([
        { userId: 55, userNum: '6002', nick: '小明', avatar: '', online: false, remark: '' },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/friend-search-user', {
        body: { user_id: 9, key: '6002' },
      })
    })

    it('invites a friend with invitee_id and detail', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await inviteDeviceFriend(9, 55, '加个好友吧')

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/friend-invite', {
        body: { user_id: 9, invitee_id: 55, detail: '加个好友吧' },
      })
    })

    it('removes a friend by friend_id', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await removeDeviceFriend(9, 55)

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/friend-delete', {
        body: { user_id: 9, friend_id: 55 },
      })
    })

    it('changes the remark of a friend', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateFriendRemark(9, 55, '小明明')

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/friend-change-remark', {
        body: { user_id: 9, friend_id: 55, remark: '小明明' },
      })
    })
  })

  describe('emergency contacts', () => {
    it('maps contact types and the SOS quota', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          contacts: [
            { id: 0, name: '爸爸', number: '13800000000', type: 1 },
            { id: 55, name: '小明', number: '6002', type: 2, avatar: 'http://cdn/m.png' },
          ],
          sos_friend_limit: 5,
          sos_phone_limit: 3,
          sos_times: 2,
        }),
      )

      await expect(getEmergencyContacts(9)).resolves.toEqual({
        contacts: [
          { type: 'phone', userId: 0, name: '爸爸', number: '13800000000', avatar: '' },
          { type: 'friend', userId: 55, name: '小明', number: '6002', avatar: 'http://cdn/m.png' },
        ],
        quota: { friendMax: 5, phoneMax: 3, sosRemaining: 2 },
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/emergency-contact-get', {
        body: { user_id: 9 },
      })
    })

    it('maps the addable contacts from the allow-list endpoint', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          contacts: [
            { id: 0, name: '爸爸', number: '13800000000', type: 1 },
            { id: 55, name: '小明', number: '6002', type: 2, avatar: 'http://cdn/m.png' },
            { id: 66, name: '缺类型', number: '10000123' },
          ],
          sos_friend_limit: 5,
          sos_phone_limit: 3,
          sos_times: 2,
        }),
      )

      await expect(getAddableEmergencyContacts(9)).resolves.toEqual({
        contacts: [
          { type: 'phone', userId: 0, name: '爸爸', number: '13800000000', avatar: '' },
          { type: 'friend', userId: 55, name: '小明', number: '6002', avatar: 'http://cdn/m.png' },
          { type: 'friend', userId: 66, name: '缺类型', number: '10000123', avatar: '' },
        ],
        quota: { friendMax: 5, phoneMax: 3, sosRemaining: 2 },
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/emergency-contact-friend-allow-getall', {
        body: { user_id: 9 },
      })
    })

    it('adds a phone contact by name and number', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await addEmergencyPhoneContact(9, '爸爸', '13800000000')

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/emergency-contact-add-phone', {
        body: { user_id: 9, name: '爸爸', number: '13800000000' },
      })
    })

    it('adds a friend contact by friend_id', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await addEmergencyFriendContact(9, 55)

      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/emergency-contact-add-friend', {
        body: { user_id: 9, friend_id: 55 },
      })
    })

    it('deletes contacts by number plus the numeric type', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await removeEmergencyContact(9, '13800000000', 'phone')
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/emergency-contact-delete', {
        body: { user_id: 9, number: '13800000000', type: 1 },
      })

      weilaFetch.mockClear()
      await removeEmergencyContact(9, '6002', 'friend')
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/emergency-contact-delete', {
        body: { user_id: 9, number: '6002', type: 2 },
      })
    })
  })

  describe('sim renewal', () => {
    it('lists the SIM cards that are due for renewal', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          renews: [
            {
              iccid: '8986',
              expiry_date: '2027-11-30',
              product: 'CF03',
              imei: '866',
              user_num: '3001',
              user_nick: 'watch',
            },
          ],
        }),
      )

      await expect(getRenewSimCards()).resolves.toEqual([
        {
          iccid: '8986',
          expiryDate: '2027-11-30',
          product: 'CF03',
          imei: '866',
          userNum: '3001',
          userNick: 'watch',
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/simcard-get-all-need-renew')
    })

    it('creates a renewal order and maps the result', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          amount: 2900,
          currency: 'CNY',
          order_no: 'RN20260211',
          product_id: 'pkg_year',
          product_name: '年卡',
          product_desc: '语音年卡',
        }),
      )

      await expect(
        createRenewOrder({ iccid: '8986', payMethod: 'wechat', pkgName: 'com.voistech.weila' }),
      ).resolves.toEqual({
        orderNo: 'RN20260211',
        amount: 2900,
        currency: 'CNY',
        productId: 'pkg_year',
        productName: '年卡',
        productDesc: '语音年卡',
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/simcard-create-renew-order', {
        body: { iccid: '8986', pay_method: 'wechat', pkg_name: 'com.voistech.weila' },
      })
    })

    it('lists renewal orders keeping fen amounts and parsing the payment state', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          orders: [
            {
              amount: 2900,
              status: 1,
              charge_status: 1,
              order_no: 'RN20260211',
              order_desc: '语音年卡',
              iccid: '8986',
              created: '2026-02-11 10:00:00',
            },
          ],
        }),
      )

      await expect(getRenewOrderRecords()).resolves.toEqual([
        {
          orderNo: 'RN20260211',
          amount: 2900,
          state: { payment: { kind: 'paid' }, charge: { kind: 'charged' } },
          orderDesc: '语音年卡',
          iccid: '8986',
          createdAt: '2026-02-11 10:00:00',
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/simcard-get-all-renew-order')
    })

    it('sorts renewal orders newest first', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          orders: [
            {
              amount: 1,
              status: 0,
              charge_status: 0,
              order_no: 'A',
              iccid: '8986',
              order_desc: '',
              created: '2026-11-10 10:00:00',
            },
            {
              amount: 1,
              status: 0,
              charge_status: 0,
              order_no: 'C',
              iccid: '8986',
              order_desc: '',
              created: '2026-11-12 10:00:00',
            },
            {
              amount: 1,
              status: 0,
              charge_status: 0,
              order_no: 'B',
              iccid: '8986',
              order_desc: '',
              created: '2026-11-11 10:00:00',
            },
          ],
        }),
      )

      const records = await getRenewOrderRecords()
      expect(records.map((record) => record.orderNo)).toEqual(['C', 'B', 'A'])
    })

    it('maps each documented payment status to its kind', () => {
      const cases = [
        [0, 'unpaid'],
        [1, 'paid'],
        [2, 'closed'],
        [3, 'expired'],
        [4, 'timeout'],
        [5, 'error'],
      ] as const

      for (const [status, kind] of cases) {
        expect(parseRenewOrderState(status, 0)).toEqual({
          payment: { kind },
          charge: { kind: 'uncharged' },
        })
      }
    })

    it('renders a charge flag on a non-paid order as the wire says', () => {
      const cases = [
        [0, 'unpaid'],
        [2, 'closed'],
        [3, 'expired'],
        [4, 'timeout'],
        [5, 'error'],
      ] as const

      for (const [status, kind] of cases) {
        expect(parseRenewOrderState(status, 1)).toEqual({
          payment: { kind },
          charge: { kind: 'charged' },
        })
      }
    })

    it('maps out-of-domain codes to unknown carrying the raw code', () => {
      for (const status of [-1, 6, 99, 2.5]) {
        expect(parseRenewOrderState(status, 0)).toEqual({
          payment: { kind: 'unknown', code: status },
          charge: { kind: 'uncharged' },
        })
      }
      for (const chargeStatus of [2, -1]) {
        expect(parseRenewOrderState(1, chargeStatus)).toEqual({
          payment: { kind: 'paid' },
          charge: { kind: 'unknown', code: chargeStatus },
        })
      }
    })

    it('is total over every number pair', () => {
      const paymentKinds = new Set([
        'unpaid',
        'paid',
        'closed',
        'expired',
        'timeout',
        'error',
        'unknown',
      ])
      const chargeKinds = new Set(['charged', 'uncharged', 'unknown'])
      for (let status = -5; status <= 12; status += 1) {
        for (let chargeStatus = -2; chargeStatus <= 3; chargeStatus += 1) {
          const state = parseRenewOrderState(status, chargeStatus)
          expect(paymentKinds.has(state.payment.kind)).toBe(true)
          expect(chargeKinds.has(state.charge.kind)).toBe(true)
        }
      }
    })

    it('keeps the payment status parser tied to the apipost snapshot', () => {
      const snapshotPath = new URL('../../../../api-reference/subuser.json', import.meta.url)
      // SAFETY: the snapshot is generated by the apipost CLI with this shape.
      const snapshot = JSON.parse(readFileSync(fileURLToPath(snapshotPath), 'utf8')) as Snapshot

      const statuses = documentedCodes(snapshot, 'orders.status')
      expect(
        statuses,
        'apipost snapshot documents new payment status codes; update the parser registry and the locale labels',
      ).toEqual([0, 1, 2, 3, 4, 5])
      expect(statuses.map((status) => parseRenewOrderState(status, 0).payment.kind)).not.toContain(
        'unknown',
      )

      const chargeStatuses = documentedCodes(snapshot, 'orders.charge_status')
      expect(
        chargeStatuses,
        'apipost snapshot documents new charge status codes; update the parser registry and the locale labels',
      ).toEqual([0, 1])
      expect(
        chargeStatuses.map((chargeStatus) => parseRenewOrderState(0, chargeStatus).charge.kind),
      ).not.toContain('unknown')
    })
  })

  describe('wechat payment', () => {
    const prepay = {
      appid: 'wx4cc2b3ab0de3dd13',
      partnerid: '1900000109',
      prepayid: 'wx201410272009395522657a690389285100',
      noncestr: '5K8264ILTKCH16CQ2502SI8ZNMTM67VS',
      timestamp: 1414563803,
      sign: 'C380BEC2BFD727A4B6845133519F3AD6',
      package: 'Sign=WXPay',
      sign_type: 'MD5',
    }

    it('creates a WeChat app order and passes the prepay bag through', async () => {
      weilaFetch.mockResolvedValue(ok({ order_no: 'RN20260211', trade_no: 'WX20260211', prepay }))

      await expect(
        createWechatAppOrder({
          appId: 'wx4cc2b3ab0de3dd13',
          orderNo: 'RN20260211',
          productId: 'pkg_year',
        }),
      ).resolves.toEqual({
        orderNo: 'RN20260211',
        tradeNo: 'WX20260211',
        prepay,
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/pay/create-wechat-app-order', {
        body: {
          app_id: 'wx4cc2b3ab0de3dd13',
          order_no: 'RN20260211',
          product_id: 'pkg_year',
        },
      })
    })

    it('rejects a prepay missing a field native reads', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          order_no: 'RN20260211',
          trade_no: 'WX20260211',
          prepay: { ...prepay, prepayid: undefined },
        }),
      )

      await expect(
        createWechatAppOrder({
          appId: 'wx4cc2b3ab0de3dd13',
          orderNo: 'RN20260211',
          productId: 'pkg_year',
        }),
      ).rejects.toThrow('微信支付参数不完整')
    })

    it('confirms the trade with the exact order and trade numbers', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await confirmWechatPayment({ orderNo: 'RN20260211', tradeNo: 'WX20260211' })

      expect(weilaFetch).toHaveBeenCalledWith('/v2/pay/pay-wechat-trade-success', {
        body: { order_no: 'RN20260211', trade_no: 'WX20260211' },
      })
    })
  })

  describe('groups', () => {
    const groupDto = {
      group_id: 42,
      num: 'G100',
      name: '家人',
      avatar: 'http://cdn/g.png',
      is_creator: true,
      is_admin: false,
      is_audit: true,
    }

    it('lists the groups a device joined', async () => {
      weilaFetch.mockResolvedValue(ok({ groups: [groupDto] }))

      await expect(getDeviceGroups(9)).resolves.toEqual([
        {
          groupId: 42,
          num: 'G100',
          name: '家人',
          avatar: 'http://cdn/g.png',
          isCreator: true,
          isAdmin: false,
          isAudit: true,
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-get-all', { body: { user_id: 9 } })
    })

    it('maps the member remark onto the nickname, trimming a cleared name', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          members: [
            {
              user_id: 9,
              user_num: '3001',
              nick: 'watch',
              avatar: '',
              remark: '我的名片',
              is_admin: true,
            },
            { user_id: 77, user_num: '6002', nick: '小明', avatar: '', remark: '  ' },
          ],
        }),
      )

      await expect(getGroupMembers(9, 42)).resolves.toEqual([
        {
          userId: 9,
          userNum: '3001',
          nick: 'watch',
          avatar: '',
          isAdmin: true,
          nickname: '我的名片',
        },
        { userId: 77, userNum: '6002', nick: '小明', avatar: '', isAdmin: false, nickname: '' },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-member-get-all', {
        body: { user_id: 9, group_id: 42 },
      })
    })

    it('assembles the group overview from list plus members', async () => {
      weilaFetch.mockImplementation((url: string) => {
        if (url === '/v2/subuser/group-get-all') {
          return Promise.resolve(ok({ groups: [groupDto] }))
        }
        return Promise.resolve(
          ok({
            members: [
              { user_id: 9, user_num: '3001', nick: 'watch', avatar: '', remark: '我的名片' },
              { user_id: 77, user_num: '6002', nick: '小明', avatar: '', remark: '小明' },
            ],
          }),
        )
      })

      await expect(getGroupOverview(9, 42)).resolves.toEqual({
        groupId: 42,
        num: 'G100',
        name: '家人',
        avatar: 'http://cdn/g.png',
        isCreator: true,
        isAdmin: false,
        isAudit: true,
        intro: '',
        createdAt: '',
        memberCount: 2,
        settings: { muted: false, shareLocation: false, broadcast: false, pinned: false },
        myNickname: '我的名片',
      })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-get-all', { body: { user_id: 9 } })
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-member-get-all', {
        body: { user_id: 9, group_id: 42 },
      })
    })

    it('rejects the overview when the group is not in the list', async () => {
      weilaFetch.mockImplementation((url: string) => {
        if (url === '/v2/subuser/group-get-all') {
          return Promise.resolve(ok({ groups: [] }))
        }
        return Promise.resolve(ok({ members: [] }))
      })

      await expect(getGroupOverview(9, 42)).rejects.toThrow('group not found')
    })

    it('joins a group with group_id and detail', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(joinDeviceGroup(9, 42, '申请加入')).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-join', {
        body: { user_id: 9, group_id: 42, detail: '申请加入' },
      })
    })

    it('leaves a group by group_id', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(leaveDeviceGroup(9, 42)).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-exit', {
        body: { user_id: 9, group_id: 42 },
      })
    })

    it('lists the groups the account manages', async () => {
      weilaFetch.mockResolvedValue(ok({ groups: [groupDto] }))

      await expect(getManagerGroups()).resolves.toEqual([
        {
          groupId: 42,
          num: 'G100',
          name: '家人',
          avatar: 'http://cdn/g.png',
          isCreator: true,
          isAdmin: false,
          isAudit: true,
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/manager-get-all-group')
    })

    it('searches groups by the key field', async () => {
      weilaFetch.mockResolvedValue(ok({ groups: [groupDto] }))

      await expect(searchGroups(9, '家人')).resolves.toEqual([
        {
          groupId: 42,
          num: 'G100',
          name: '家人',
          avatar: 'http://cdn/g.png',
          isCreator: true,
          isAdmin: false,
          isAudit: true,
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-search', {
        body: { user_id: 9, key: '家人' },
      })
    })

    it('invites members through member_ids', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(addGroupMembers(9, 42, [55, 56])).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-member-invite', {
        body: { user_id: 9, group_id: 42, member_ids: [55, 56] },
      })
    })

    it('removes one member by wrapping the id in member_ids', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(removeGroupMember(9, 42, 55)).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-member-delete', {
        body: { user_id: 9, group_id: 42, member_ids: [55] },
      })
    })

    it('renames the group', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(updateGroupName(9, 42, '亲人')).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-change-name', {
        body: { user_id: 9, group_id: 42, name: '亲人' },
      })
    })

    it('updates the group avatar', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(updateGroupAvatar(9, 42, 'http://cdn/g2.png')).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-change-avatar', {
        body: { user_id: 9, group_id: 42, avatar: 'http://cdn/g2.png' },
      })
    })

    it('transfers ownership with owner_id', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(transferGroupOwner(9, 42, 55)).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-change-owner', {
        body: { user_id: 9, group_id: 42, owner_id: 55 },
      })
    })

    it('updates my in-group card name through remark', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await expect(updateMyGroupNickname(9, 42, '我的名片')).resolves.toEqual({})
      expect(weilaFetch).toHaveBeenCalledWith('/v2/subuser/group-member-change-remark', {
        body: { user_id: 9, group_id: 42, remark: '我的名片' },
      })
    })
  })

  describe('reminders', () => {
    it('reads the stored reminder back into the UI model', async () => {
      weilaFetch.mockResolvedValue(ok({ reminders: [apiReminder] }))

      await expect(getDeviceReminders(1848581)).resolves.toEqual([
        {
          reminderId: 116,
          time: '09:30',
          content: '吃药',
          repeat: 'weekdays',
          repeatDays: [1, 2, 3, 4, 5],
          ringDuration: 60,
          repeatCount: 3,
          repeatInterval: 5,
        },
      ])
      expect(weilaFetch).toHaveBeenCalledWith('/v2/ext/rmdr/get-all-reminder', {
        body: { user_id: 1848581 },
      })
    })

    it('derives the repeat from the day set when the response omits the type', async () => {
      weilaFetch.mockResolvedValue(
        ok({
          reminders: [
            { ...apiReminder, repeated_type: undefined, repeated: [] },
            { ...apiReminder, repeated_type: undefined, repeated: [1, 2, 3, 4, 5, 6, 7] },
            { ...apiReminder, repeated_type: undefined, repeated: [1, 2, 3, 4, 5] },
          ],
        }),
      )

      const reminders = await getDeviceReminders(1848581)
      expect(reminders.map((item) => item.repeat)).toEqual(['once', 'daily', 'weekdays'])
    })

    it('keeps a monthly rule instead of folding it into weekdays', async () => {
      weilaFetch.mockResolvedValue(
        ok({ reminders: [{ ...apiReminder, repeated_type: 3, repeated: [15] }] }),
      )

      const reminders = await getDeviceReminders(1848581)
      expect(reminders.map((item) => [item.repeat, item.repeatDays])).toEqual([['monthly', [15]]])
    })

    it('treats a weekly rule outside Monday-Friday as custom', async () => {
      weilaFetch.mockResolvedValue(
        ok({ reminders: [{ ...apiReminder, repeated_type: 2, repeated: [6, 7] }] }),
      )

      const reminders = await getDeviceReminders(1848581)
      expect(reminders.map((item) => [item.repeat, item.repeatDays])).toEqual([['custom', [6, 7]]])
    })

    it('sends a custom weekly rule with its own day set', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDeviceReminder(1848581, 116, {
        time: '09:30',
        content: '吃药',
        repeat: 'custom',
        repeatDays: [6, 7],
        ringDuration: 60,
        repeatCount: 3,
        repeatInterval: 5,
      })

      expect(weilaFetch).toHaveBeenCalledWith('/v2/ext/rmdr/change-reminder', {
        body: {
          id: 116,
          user_id: 1848581,
          name: '吃药',
          reminder: '09:30',
          repeated_type: 2,
          repeated: [6, 7],
          duration: 60,
          again_times: 3,
          again_interval: 300,
        },
      })
    })

    it('writes the repeat type, day set and seconds the API expects', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await createDeviceReminder(1848581, {
        time: '08:00',
        content: '起床',
        repeat: 'daily',
        ringDuration: 30,
        repeatCount: 5,
        repeatInterval: 2,
      })

      expect(weilaFetch).toHaveBeenCalledWith('/v2/ext/rmdr/add-reminder', {
        body: {
          user_id: 1848581,
          name: '起床',
          reminder: '08:00',
          repeated_type: 1,
          repeated: [1, 2, 3, 4, 5, 6, 7],
          duration: 30,
          again_times: 5,
          again_interval: 120,
        },
      })
    })

    it('identifies the reminder when editing', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await updateDeviceReminder(1848581, 116, {
        time: '09:30',
        content: '吃药',
        repeat: 'once',
        ringDuration: 600,
        repeatCount: 0,
        repeatInterval: 1,
      })

      expect(weilaFetch).toHaveBeenCalledWith('/v2/ext/rmdr/change-reminder', {
        body: {
          id: 116,
          user_id: 1848581,
          name: '吃药',
          reminder: '09:30',
          repeated_type: 0,
          repeated: [],
          duration: 600,
          again_times: 0,
          again_interval: 60,
        },
      })
    })

    it('deletes the reminder by wrapping the id in reminder_ids', async () => {
      weilaFetch.mockResolvedValue(ok({}))

      await removeDeviceReminder(1848581, 116)

      expect(weilaFetch).toHaveBeenCalledWith('/v2/ext/rmdr/delete-reminder', {
        body: { user_id: 1848581, reminder_ids: [116] },
      })
    })
  })
})
