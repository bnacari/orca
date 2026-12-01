import type { RefObject } from 'react'
import type { Terminal } from '@xterm/xterm'
import type { DashboardCardTerminalInput } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { PreviewTerminalLinkHandlers } from '../../standalone-terminal/rendering/preview-terminal-links'
import type { usePreviewTerminalAppearance } from './use-preview-terminal-appearance'

export type PreviewTerminalConnectionOptions = {
  ptyId: string
  containerRef: RefObject<HTMLDivElement | null>
  terminalRef: RefObject<Terminal | null>
  appearance: ReturnType<typeof usePreviewTerminalAppearance>
  snapshotScrollbackRows: number
  bufferScrollbackRows: number
  /** Read once per terminal: the xterm's advertisement and its mirror must never disagree. */
  terminalInput: DashboardCardTerminalInput | null
  sendInput: (data: string) => boolean | Promise<boolean>
  /** Read when the terminal is created. */
  linkHandlers?: PreviewTerminalLinkHandlers
  requestClose?: () => void
  focusOnReplay: 'always' | 'create'
  shouldClaimGrid: () => boolean
  /** End on the PTY's exit and reconnect when the same id spawns again. */
  followPtyLifecycle: boolean
  /** Null before the terminal is reset or released, then the live terminal after create or reset. */
  onTerminalChange?: (terminal: Terminal | null) => void
}
