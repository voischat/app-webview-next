import { describe, expect, it } from 'vite-plus/test'
import { previewUrlHref } from './preview-url'

const phoneUrl = new URL('http://192.168.0.1:7890/?access-token=x#/settings')

describe('previewUrlHref', () => {
  it('takes the whole edited URL, path, query and hash included', () => {
    expect(previewUrlHref('http://localhost:3029/#/devices/1848581/location', phoneUrl)).toBe(
      'http://localhost:3029/#/devices/1848581/location',
    )
  })

  it('changes only the port when that is the only edit', () => {
    expect(previewUrlHref('http://192.168.0.1:7891/?access-token=x#/settings', phoneUrl)).toBe(
      'http://192.168.0.1:7891/?access-token=x#/settings',
    )
  })

  it('resolves a relative edit against the page the phone opened', () => {
    expect(previewUrlHref('#/devices/1848581/location', phoneUrl)).toBe(
      'http://192.168.0.1:7890/?access-token=x#/devices/1848581/location',
    )
    expect(previewUrlHref('/a/b?x=1#/c', phoneUrl)).toBe('http://192.168.0.1:7890/a/b?x=1#/c')
  })

  it('ignores surrounding whitespace', () => {
    expect(previewUrlHref('  http://localhost:3029/#/help  ', phoneUrl)).toBe(
      'http://localhost:3029/#/help',
    )
  })

  it.each([
    ['', 'empty'],
    ['   ', 'blank'],
    ['javascript:alert(1)', 'script scheme'],
    ['mailto:a@b.c', 'mail scheme'],
    ['ftp://192.168.0.1/file', 'file scheme'],
    ['http://', 'malformed'],
    ['http://a b', 'space in host'],
  ])('rejects %s (%s)', (value) => {
    expect(previewUrlHref(value, phoneUrl)).toBeNull()
  })

  it('does not mutate the base it is given', () => {
    previewUrlHref('http://localhost:3029/#/help', phoneUrl)
    expect(phoneUrl.href).toBe('http://192.168.0.1:7890/?access-token=x#/settings')
  })
})
