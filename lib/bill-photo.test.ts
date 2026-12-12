import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { billPhotoBase64 } from './bill-photo'

vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: vi.fn() },
  SaveFormat: { JPEG: 'jpeg' },
}))

const image = { saveAsync: vi.fn(), release: vi.fn() }
const context = { renderAsync: vi.fn(async () => image), release: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(ImageManipulator.manipulate).mockReturnValue(context as never)
})

describe('bill photo', () => {
  it('bounds both sides at 1600 px and saves base64 JPEG at 0.7 quality', async () => {
    image.saveAsync.mockResolvedValue({ base64: 'encoded-photo' })
    await expect(billPhotoBase64('file:///bill.jpg')).resolves.toBe('encoded-photo')
    expect(ImageManipulator.manipulate).toHaveBeenCalledExactlyOnceWith('file:///bill.jpg', {
      maxWidth: 1600,
      maxHeight: 1600,
    })
    expect(image.saveAsync).toHaveBeenCalledExactlyOnceWith({ format: SaveFormat.JPEG, compress: 0.7, base64: true })
    expect(image.release).toHaveBeenCalledOnce()
    expect(context.release).toHaveBeenCalledOnce()
  })

  it('rejects an oversized encoded photo before upload', async () => {
    image.saveAsync.mockResolvedValue({ base64: 'x'.repeat(4_000_001) })
    await expect(billPhotoBase64('file:///bill.jpg')).rejects.toThrow('Could not prepare this photo.')
    expect(image.release).toHaveBeenCalledOnce()
    expect(context.release).toHaveBeenCalledOnce()
  })
})
