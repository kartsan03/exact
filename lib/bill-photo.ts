import type { ImageRef } from 'expo-image'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'

export async function billPhotoBase64(source: string | ImageRef): Promise<string> {
  const context = ImageManipulator.manipulate(source, { maxWidth: 1600, maxHeight: 1600 })
  try {
    const image = await context.renderAsync()
    try {
      const { base64 } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true })
      if (!base64 || base64.length > 4_000_000) throw new Error('Could not prepare this photo.')
      return base64
    } finally {
      image.release()
    }
  } finally {
    context.release()
  }
}
