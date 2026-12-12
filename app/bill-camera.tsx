import { useRef, useState } from 'react'
import { CameraView } from 'expo-camera'
import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'
import { Button, ErrorText } from '@/components/exact-ui'
import { useUi } from '@/constants/theme'
import { selectBillPhoto } from '@/features/snap/selected-photo'

export default function BillCameraRoute() {
  const ui = useUi()
  const router = useRouter()
  const camera = useRef<CameraView>(null)
  const takingPhoto = useRef(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function takePhoto() {
    const view = camera.current
    if (!ready || !view || takingPhoto.current) return
    takingPhoto.current = true
    setBusy(true)
    setError('')
    try {
      const photo = await view.takePictureAsync()
      if (camera.current === view) {
        selectBillPhoto(photo.uri)
        router.replace('/bill-check')
      }
    } catch {
      setError('Could not take a photo. Try again.')
    } finally {
      takingPhoto.current = false
      setBusy(false)
    }
  }

  return (
    <View style={ui.screen}>
      <CameraView
        ref={camera}
        style={ui.screen}
        onCameraReady={() => setReady(true)}
        onMountError={() => {
          setReady(false)
          setError('Could not open the camera. Go back and try again.')
        }}
      />
      <View style={[ui.footer, { gap: 10, paddingTop: 16, paddingBottom: 20 }]}>
        <ErrorText error={error} />
        <Text style={[ui.meta, ui.centered]}>Fit the whole bill in the frame, total line included.</Text>
        <Button
          label="Take photo"
          variant="primary"
          icon="camera"
          style={{ gap: 10 }}
          disabled={!ready || busy}
          onPress={() => {
            void takePhoto()
          }}
        />
      </View>
    </View>
  )
}
