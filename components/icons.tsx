// Line icons drawn with react-native-svg on a 24-unit grid, 1.6 stroke, round caps. Decorative: every icon is hidden
// from accessibility and the control around it carries the label.
import Svg, { Circle, Path, Rect } from 'react-native-svg'

export type IconName =
  | 'home'
  | 'charge'
  | 'receipts'
  | 'scan'
  | 'paste'
  | 'image'
  | 'camera'
  | 'arrowUpRight'
  | 'arrowDownLeft'
  | 'arrowRight'
  | 'chevronRight'
  | 'chevronDown'
  | 'check'
  | 'plus'
  | 'minus'
  | 'alert'
  | 'shield'
  | 'backspace'
  | 'wallet'
  | 'split'
  | 'bill'
  | 'spark'
  | 'share'

const paths: Record<IconName, (color: string) => React.ReactNode> = {
  home: () => <Path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  charge: () => (
    <>
      <Rect x={4} y={4} width={6.5} height={6.5} rx={1.5} />
      <Rect x={13.5} y={4} width={6.5} height={6.5} rx={1.5} />
      <Rect x={4} y={13.5} width={6.5} height={6.5} rx={1.5} />
      <Path d="M13.5 13.5h2.5v2.5M20 13.5v0M13.5 20h2.5M18.5 17v3h1.5" />
    </>
  ),
  receipts: () => (
    <>
      <Path d="M6 3.5h12v17l-2.5-1.6L13 20.5l-2.5-1.6L8 20.5l-2-1.3z" />
      <Path d="M9 8.5h6M9 12h6M9 15.5h3.5" />
    </>
  ),
  scan: () => (
    <>
      <Path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
      <Path d="M4 12h16" />
    </>
  ),
  paste: () => (
    <>
      <Rect x={5.5} y={5} width={13} height={15.5} rx={2.5} />
      <Path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1M9 11h6M9 14.5h4" />
    </>
  ),
  image: () => (
    <>
      <Rect x={3.5} y={4.5} width={17} height={15} rx={3} />
      <Circle cx={9} cy={10} r={1.8} />
      <Path d="m4 17 4.5-4.2 3.5 3 3-2.6L20 17.5" />
    </>
  ),
  camera: () => (
    <>
      <Path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5L16 6.5h2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <Circle cx={12} cy={13} r={3.6} />
    </>
  ),
  arrowUpRight: () => <Path d="M7 17 17 7M8.5 7H17v8.5" />,
  arrowDownLeft: () => <Path d="M17 7 7 17M15.5 17H7V8.5" />,
  arrowRight: () => <Path d="M4.5 12h15M13.5 6l6 6-6 6" />,
  chevronRight: () => <Path d="m9.5 6 6 6-6 6" />,
  chevronDown: () => <Path d="m6 9.5 6 6 6-6" />,
  check: () => <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: () => <Path d="M12 5v14M5 12h14" />,
  minus: () => <Path d="M5 12h14" />,
  alert: () => (
    <>
      <Path d="M12 3.8 21 19.5H3z" />
      <Path d="M12 10v4.2M12 16.8v.2" />
    </>
  ),
  shield: () => (
    <>
      <Path d="M12 3.5 19 6v5.5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z" />
      <Path d="m8.8 12 2.3 2.3 4.2-4.6" />
    </>
  ),
  backspace: () => (
    <>
      <Path d="M8.5 5.5H19a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H8.5L3 12z" />
      <Path d="m11 9.5 5 5M16 9.5l-5 5" />
    </>
  ),
  wallet: () => (
    <>
      <Path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <Rect x={4} y={8} width={16.5} height={11.5} rx={2.5} />
      <Path d="M16 13.75h1.5" />
    </>
  ),
  split: () => (
    <>
      <Circle cx={8.5} cy={9} r={3} />
      <Circle cx={16.5} cy={10} r={2.5} />
      <Path d="M3.5 19c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6M14 15c.8-.5 1.6-.7 2.5-.7 2 0 3.5 1.3 4 4" />
    </>
  ),
  bill: () => (
    <>
      <Path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z" />
      <Path d="M9 9h6M9 12.5h6" />
    </>
  ),
  spark: () => (
    <Path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.6 2.6M15.4 15.4 18 18M18 6l-2.6 2.6M8.6 15.4 6 18" />
  ),
  share: () => (
    <>
      <Path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" />
      <Path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" />
    </>
  ),
}

export function Icon({ name, color, size = 20 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {paths[name](color)}
    </Svg>
  )
}
