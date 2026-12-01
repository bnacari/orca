import type { TerminalKittyKeyboardModeTracker } from '../../../../../shared/terminal/protocol/input-modes/terminal-kitty-keyboard-mode-tracker'
import type { DashboardCardTerminalInput } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import { buildPreviewTerminalOptions } from '../../standalone-terminal/rendering/preview-terminal-options'
import {
  openStandaloneTerminal,
  type StandaloneTerminal
} from '../../standalone-terminal/open-standalone-terminal'
import type { PreviewTerminalConnectionOptions } from './preview-terminal-connection-options'

const FALLBACK_COLS = 80
const FALLBACK_ROWS = 24

export function snapshotGrid(snap: { cols?: number; rows?: number }): {
  cols: number
  rows: number
} {
  const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value))
  return {
    cols: clamp(snap.cols ?? FALLBACK_COLS, 2, 500),
    rows: clamp(snap.rows ?? FALLBACK_ROWS, 2, 200)
  }
}

/** A DOM-rendered preview xterm at the PTY's real grid; live callbacks read the caller's latest options. */
export function openPreviewTerminal(args: {
  container: HTMLElement
  ptyId: string
  grid: { cols: number; rows: number }
  kittyKeyboardModes: TerminalKittyKeyboardModeTracker
  terminalInput: DashboardCardTerminalInput | null
  appearance: PreviewTerminalConnectionOptions['appearance']
  getOptions: () => PreviewTerminalConnectionOptions
}): StandaloneTerminal | null {
  const { settingsRef, macOptionAsAltRef, terminalTheme, terminalMode, terminalForcedColors } =
    args.appearance
  const created = args.getOptions()
  return openStandaloneTerminal({
    container: args.container,
    options: buildPreviewTerminalOptions({
      settings: settingsRef.current,
      terminalInput: args.terminalInput,
      macOptionIsMeta: macOptionAsAltRef.current === 'true',
      theme: terminalTheme,
      appearance: { mode: terminalMode, forcedColors: terminalForcedColors },
      ...args.grid,
      scrollback: created.bufferScrollbackRows
    }),
    kittyKeyboardModes: args.kittyKeyboardModes,
    sessionKey: args.ptyId,
    sendInput: (data) => args.getOptions().sendInput(data),
    ...(created.linkHandlers ? { linkHandlers: created.linkHandlers } : {}),
    answersQueries: false,
    getSettings: () => settingsRef.current,
    getMacOptionAsAlt: () => macOptionAsAltRef.current,
    getTerminalInput: () => args.getOptions().terminalInput,
    requestClose: () => args.getOptions().requestClose?.()
  })
}
