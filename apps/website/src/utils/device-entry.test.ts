import { describe, expect, it } from 'vite-plus/test'
import { deviceEntryTarget } from './device-entry'

describe('deviceEntryTarget', () => {
  it('rewrites the native device entry', () => {
    expect(deviceEntryTarget('/devices', { 'hardware-id': '441' })).toEqual({
      path: '/devices/441',
      query: {},
    })
    expect(deviceEntryTarget('/devices/', { 'hardware-id': '441' })).toEqual({
      path: '/devices/441',
      query: {},
    })
  })

  it('rewrites the native device groups entry', () => {
    expect(deviceEntryTarget('/devices/groups', { 'hardware-id': '441' })).toEqual({
      path: '/devices/441/groups',
      query: {},
    })
  })

  it('rewrites the native fence entry to the location page', () => {
    expect(deviceEntryTarget('/devices/fence', { 'hardware-id': '441' })).toEqual({
      path: '/devices/441/location',
      query: {},
    })
    expect(deviceEntryTarget('/devices/fence/', { 'hardware-id': '441' })).toEqual({
      path: '/devices/441/location',
      query: {},
    })
  })

  it('forwards the fence payload and drops the id key', () => {
    const target = deviceEntryTarget('/devices/fence', {
      'hardware-id': '441',
      markers: '114.0668,22.6305;114.07,22.635',
      time: '1791954485000',
      coord: 'wgs84',
    })
    expect(target).toEqual({
      path: '/devices/441/location',
      query: {
        markers: '114.0668,22.6305;114.07,22.635',
        time: '1791954485000',
        coord: 'wgs84',
      },
    })
    expect(target?.query).not.toHaveProperty('hardware-id')
  })

  it('accepts a trailing slash and keeps the first of repeated values', () => {
    expect(deviceEntryTarget('/devices/groups/', { 'hardware-id': ['441', '442'] })).toEqual({
      path: '/devices/441/groups',
      query: {},
    })
  })

  it('falls back to the device list for an id-less entry', () => {
    expect(deviceEntryTarget('/devices', {})).toBeNull()
    expect(deviceEntryTarget('/devices', { 'hardware-id': 'abc' })).toBeNull()

    // The groups and fence entries must not stay on a path that matches /devices/:id.
    expect(deviceEntryTarget('/devices/groups', {})).toEqual({ path: '/devices', query: {} })
    expect(deviceEntryTarget('/devices/fence', {})).toEqual({ path: '/devices', query: {} })
    expect(deviceEntryTarget('/devices/groups/', { 'hardware-id': '0' })).toEqual({
      path: '/devices',
      query: {},
    })
    expect(deviceEntryTarget('/devices/fence/', { 'hardware-id': '0' })).toEqual({
      path: '/devices',
      query: {},
    })
  })

  it('leaves real device routes alone', () => {
    expect(deviceEntryTarget('/devices/441', {})).toBeNull()
    expect(deviceEntryTarget('/devices/441/groups', {})).toBeNull()
    expect(deviceEntryTarget('/devices/441', { 'hardware-id': '442' })).toBeNull()
  })
})
