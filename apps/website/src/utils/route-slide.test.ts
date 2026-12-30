import { describe, expect, it } from 'vite-plus/test'
import { pageSlideName, routeDepth } from './route-slide'

describe('routeDepth', () => {
  it('counts path segments', () => {
    expect(routeDepth('/')).toBe(0)
    expect(routeDepth('/devices')).toBe(1)
    expect(routeDepth('/devices/441')).toBe(2)
    expect(routeDepth('/devices/441/contacts/add')).toBe(4)
  })
})

describe('pageSlideName', () => {
  it('slides forward when the destination is deeper', () => {
    expect(pageSlideName('/devices/441', '/devices')).toBe('page-slide-forward')
  })

  it('slides back when the destination is shallower', () => {
    expect(pageSlideName('/devices', '/devices/441')).toBe('page-slide-back')
  })

  it('slides forward between sibling routes', () => {
    expect(pageSlideName('/settings', '/help')).toBe('page-slide-forward')
  })
})
