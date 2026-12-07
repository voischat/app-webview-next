// @vitest-environment jsdom
import { describe, expect, it } from 'vite-plus/test'
import { orientationTransform, readExifOrientation } from './image-orientation'

/** A minimal JPEG carrying one EXIF orientation tag, as cameras write it. */
function jpegWithOrientation(orientation: number, little = false): Blob {
  const tiff = new DataView(new ArrayBuffer(8 + 2 + 12 + 4))
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d)
  tiff.setUint16(2, 42, little)
  tiff.setUint32(4, 8, little)
  tiff.setUint16(8, 1, little) // one IFD entry
  tiff.setUint16(10, 0x0112, little) // Orientation
  tiff.setUint16(12, 3, little) // SHORT
  tiff.setUint32(14, 1, little)
  tiff.setUint16(18, orientation, little)
  tiff.setUint32(22, 0, little) // no next IFD

  const tiffBytes = new Uint8Array(tiff.buffer)
  const exifHeader = [0x45, 0x78, 0x69, 0x66, 0, 0] // "Exif\0\0"
  const segmentLength = 2 + exifHeader.length + tiffBytes.length
  const bytes = new Uint8Array(2 + 2 + 2 + exifHeader.length + tiffBytes.length + 2)
  let at = 0
  bytes.set([0xff, 0xd8], at) // SOI
  at += 2
  bytes.set([0xff, 0xe1], at) // APP1
  at += 2
  bytes.set([segmentLength >> 8, segmentLength & 0xff], at)
  at += 2
  bytes.set(exifHeader, at)
  at += exifHeader.length
  bytes.set(tiffBytes, at)
  at += tiffBytes.length
  bytes.set([0xff, 0xd9], at) // EOI
  return new Blob([bytes], { type: 'image/jpeg' })
}

describe('readExifOrientation', () => {
  it('reads the orientation tag from a big-endian segment', async () => {
    expect(await readExifOrientation(jpegWithOrientation(6))).toBe(6)
  })

  it('reads the orientation tag from a little-endian segment', async () => {
    expect(await readExifOrientation(jpegWithOrientation(8, true))).toBe(8)
  })

  it('reports 1 when the tag says upright', async () => {
    expect(await readExifOrientation(jpegWithOrientation(1))).toBe(1)
  })

  it('reports 1 for an image without an EXIF segment', async () => {
    const jfif = new Blob([
      new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9]),
    ])
    expect(await readExifOrientation(jfif)).toBe(1)
  })

  it('reports 1 for a file that is not a JPEG', async () => {
    expect(await readExifOrientation(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]))).toBe(1)
  })

  it('reports 1 for a truncated segment', async () => {
    const truncated = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x40, 0x45, 0x78])])
    expect(await readExifOrientation(truncated)).toBe(1)
  })
})

describe('orientationTransform', () => {
  const apply = (
    matrix: [number, number, number, number, number, number],
    x: number,
    y: number,
  ): [number, number] => [
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5],
  ]

  it('leaves an upright photo alone', () => {
    const { width, height, matrix } = orientationTransform(1, 900, 1200)
    expect({ width, height }).toEqual({ width: 900, height: 1200 })
    expect(apply(matrix, 0, 0)).toEqual([0, 0])
    expect(apply(matrix, 900, 1200)).toEqual([900, 1200])
  })

  it('swaps the canvas for a quarter turn and maps the corners clockwise', () => {
    const { width, height, matrix } = orientationTransform(6, 900, 1200)
    expect({ width, height }).toEqual({ width: 1200, height: 900 })
    // Rotating 90 degrees clockwise moves the stored top left corner to the top right.
    expect(apply(matrix, 0, 0)).toEqual([1200, 0])
    expect(apply(matrix, 0, 1200)).toEqual([0, 0])
    expect(apply(matrix, 900, 0)).toEqual([1200, 900])
  })

  it('swaps the canvas for the opposite quarter turn', () => {
    const { width, height, matrix } = orientationTransform(8, 900, 1200)
    expect({ width, height }).toEqual({ width: 1200, height: 900 })
    expect(apply(matrix, 0, 0)).toEqual([0, 900])
    expect(apply(matrix, 0, 1200)).toEqual([1200, 900])
  })

  it('mirrors without resizing', () => {
    const { width, height, matrix } = orientationTransform(2, 900, 1200)
    expect({ width, height }).toEqual({ width: 900, height: 1200 })
    expect(apply(matrix, 0, 0)).toEqual([900, 0])
  })

  it('turns 180 degrees in place', () => {
    const { width, height, matrix } = orientationTransform(3, 900, 1200)
    expect({ width, height }).toEqual({ width: 900, height: 1200 })
    expect(apply(matrix, 0, 0)).toEqual([900, 1200])
  })
})
