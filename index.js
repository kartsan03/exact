import './polyfill'
import 'expo-router/entry'
import { Platform } from 'react-native'
import { registerWidgetTaskHandler } from 'react-native-android-widget'
import { widgetTaskHandler } from './features/widget/task-handler'

// Home-screen widget (Android): drawn by a background task from the last stored figure.
if (Platform.OS === 'android') registerWidgetTaskHandler(widgetTaskHandler)
