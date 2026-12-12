import { describe, expect, it } from 'vitest'
import { palettes, theme } from './theme'

type PaletteKey = keyof typeof palettes.dark
const pairs = [
  ['ink', 'canvas'],
  ['secondary', 'canvas'],
  ['ink', 'card'],
  ['secondary', 'card'],
  ['accent', 'canvas'],
  ['accent', 'card'],
  ['stopInk', 'canvas'],
  ['stopInk', 'card'],
  ['stopInk', 'stopSurface'],
  ['ink', 'stopSurface'],
  ['accent', 'accentSurface'],
  ['secondary', 'accentSurface'],
  ['highlight', 'highlightSurface'],
  ['indigoInk', 'indigo'],
  ['primaryText', 'primaryFill'],
  ['ink', 'card'], // Chip text
  ['ink', 'surface'], // Headers, active tabs and pressed rows
  ['chromeSecondary', 'surface'], // Inactive tabs
  ['accent', 'surface'], // Header links
  ['qrInk', 'qrPanel'],
] as const satisfies readonly (readonly [PaletteKey, PaletteKey])[]

function rgb(hex: string) {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
}

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((srgb) => (srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(foreground: number[], background: number[]) {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function pressed(color: string, underneath: string) {
  const background = rgb(underneath)
  return rgb(color).map(
    (channel, index) => channel * theme.pressedOpacity + background[index] * (1 - theme.pressedOpacity),
  )
}

describe.each(Object.entries(palettes))('%s palette', (_, palette) => {
  it.each(pairs)('has at least 4.5:1 contrast for %s on %s', (foreground, background) => {
    expect(contrast(rgb(palette[foreground]), rgb(palette[background]))).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps pressed text readable through the opacity change', () => {
    const pressedPairs = [
      ['ink', 'canvas', 'canvas'],
      ['ink', 'card', 'card'],
      ['ink', 'surface', 'card'],
      ['pressedAccent', 'surface', 'card'],
      ['pressedAccent', 'canvas', 'canvas'],
      ['pressedAccent', 'card', 'card'],
      ['pressedAccent', 'surface', 'surface'],
      ['primaryText', 'primaryFill', 'canvas'],
      ['primaryText', 'primaryFill', 'card'],
    ] as const
    for (const [foreground, background, underneath] of pressedPairs) {
      expect(
        contrast(pressed(palette[foreground], palette[underneath]), pressed(palette[background], palette[underneath])),
        `${foreground} on ${background}, over ${underneath}`,
      ).toBeGreaterThanOrEqual(4.5)
    }
  })
})
