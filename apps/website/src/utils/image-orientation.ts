function readHead(file: Blob, size: number): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // SAFETY: readAsArrayBuffer only ever resolves with an ArrayBuffer.
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(file.slice(0, size))
  })
}

export async function readExifOrientation(file: Blob): Promise<number> {
  const view = new DataView(await readHead(file, 256 * 1024))
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1
  let offset = 2
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) return 1
    const marker = view.getUint8(offset + 1)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) return 1
    const length = view.getUint16(offset + 2)
    if (length < 2 || offset + 2 + length > view.byteLength) return 1
    if (
      marker === 0xe1 &&
      view.getUint32(offset + 4) === 0x45786966 &&
      view.getUint16(offset + 8) === 0
    ) {
      return readTiffOrientation(view, offset + 10)
    }
    offset += 2 + length
  }
  return 1
}

function readTiffOrientation(view: DataView, start: number): number {
  if (start + 8 > view.byteLength) return 1
  const order = view.getUint16(start)
  if (order !== 0x4949 && order !== 0x4d4d) return 1
  const little = order === 0x4949
  if (view.getUint16(start + 2, little) !== 42) return 1
  const ifd = start + view.getUint32(start + 4, little)
  if (ifd + 2 > view.byteLength) return 1
  const count = view.getUint16(ifd, little)
  for (let index = 0; index < count; index++) {
    const entry = ifd + 2 + index * 12
    if (entry + 12 > view.byteLength) return 1
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

export function orientationTransform(
  orientation: number,
  sourceWidth: number,
  sourceHeight: number,
) {
  const swapped = orientation >= 5
  const [width, height] = swapped ? [sourceHeight, sourceWidth] : [sourceWidth, sourceHeight]
  const w = sourceWidth
  const h = sourceHeight
  const matrix: [number, number, number, number, number, number] = (() => {
    switch (orientation) {
      case 2:
        return [-1, 0, 0, 1, w, 0]
      case 3:
        return [-1, 0, 0, -1, w, h]
      case 4:
        return [1, 0, 0, -1, 0, h]
      case 5:
        return [0, 1, 1, 0, 0, 0]
      case 6:
        return [0, 1, -1, 0, h, 0]
      case 7:
        return [0, -1, -1, 0, h, w]
      case 8:
        return [0, -1, 1, 0, 0, w]
      default:
        return [1, 0, 0, 1, 0, 0]
    }
  })()
  return { width, height, matrix }
}

async function previewSize(file: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return { width: image.naturalWidth, height: image.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function normalizeImageOrientation(file: File): Promise<File> {
  const orientation = await readExifOrientation(file).catch(() => 1)
  if (orientation < 5) return file
  let bitmap: ImageBitmap
  let preview: { width: number; height: number }
  try {
    ;[bitmap, preview] = await Promise.all([createImageBitmap(file), previewSize(file)])
  } catch {
    return file
  }
  try {
    if (preview.width === bitmap.width && preview.height === bitmap.height) return file
    const { width, height, matrix } = orientationTransform(orientation, bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return file
    context.setTransform(...matrix)
    context.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error('The rotated image could not be encoded.')),
        'image/jpeg',
        0.95,
      )
    })
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: blob.type })
  } catch {
    return file
  } finally {
    bitmap.close()
  }
}
