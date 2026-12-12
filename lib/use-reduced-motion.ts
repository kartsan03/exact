import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

export function useReducedMotion() {
  // Stay still until the device preference has been read.
  const [reduced, setReduced] = useState(true)
  useEffect(() => {
    let alive = true
    let changed = false
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      changed = true
      if (alive) setReduced(value)
    })
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive && !changed) setReduced(value)
      })
      .catch(() => {})
    return () => {
      alive = false
      subscription.remove()
    }
  }, [])
  return reduced
}
