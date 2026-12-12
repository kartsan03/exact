import { Text } from 'react-native'
import { useUi } from '@/constants/theme'

export type AppStatusProps = {
  description: string
  status: 'danger' | 'success'
  title: string
}

export function AppStatus({ description, status, title }: AppStatusProps) {
  const ui = useUi()
  return (
    <Text style={[ui.text, status === 'danger' ? ui.danger : ui.verified]}>
      {title}: {description}
    </Text>
  )
}
