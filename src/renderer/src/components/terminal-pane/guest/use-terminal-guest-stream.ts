import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Terminal } from '@xterm/xterm'
import {
  buildPreviewTerminalOptions,
  previewAdvertisesKittyKeyboard
} from '@/components/standalone-terminal/rendering/preview-terminal-options'
import {
  openStandaloneTerminal,
  type StandaloneTerminal
} from '@/components/standalone-terminal/open-standalone-terminal'
import { createPreviewGridClaim } from '@/components/dashboard/terminal-preview/geometry/preview-grid-claim'
import { createPreviewBoxFit } from '@/components/dashboard/terminal-preview/geometry/preview-terminal-box-fit'
import { replayPreviewConnectionSnapshot } from '@/components/dashboard/terminal-preview/transport/preview-terminal-snapshot-replay'
import { terminalPreviewApiFor } from '@/components/dashboard/terminal-preview/transport/terminal-preview-api'
import { TerminalKittyKeyboardModeTracker } from '../../../../../shared/terminal/protocol/input-modes/terminal-kitty-keyboard-mode-tracker'
import type {
  TerminalPreviewConnectResult,
  TerminalPreviewDataPayload
} from '../../../../../shared/terminal/replay/terminal-preview'
import { useTerminalGuestAppearance } from './use-terminal-guest-appearance'

const SNAPSHOT_SCROLLBACK_ROWS = 1000
const SCROLLBACK_BUFFER_ROWS = 1000
const FALLBACK_COLS = 80
const FALLBACK_ROWS = 24
const RESYNC_RETRY_DELAY_MS = 150

type LivePayload = Extract<TerminalPreviewDataPayload, { type: 'data' }>

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Mirror one PTY through the preview stream; only a focused view claims the PTY grid or forwards keystrokes. */
export function useTerminalGuestStream({
  ptyId,
  focused,
  containerRef
}: {
  ptyId: string
  focused: boolean
  containerRef: RefObject<HTMLDivElement | null>
}): { ended: boolean; background: string | undefined } {
  const terminalRef = useRef<Terminal | null>(null)
  const focusedRef = useRef(focused)
  const gridClaimRef = useRef<ReturnType<typeof createPreviewGridClaim> | null>(null)
  const [ended, setEnded] = useState(false)
  const {
    settings,
    settingsRef,
    macOptionAsAltRef,
    terminalTheme,
    terminalMode,
    terminalForcedColors
  } = useTerminalGuestAppearance(terminalRef)

  useLayoutEffect(() => {
    focusedRef.current = focused
  }, [focused])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    let disposed = false
    let gone = false
    let standalone: StandaloneTerminal | null = null
    let terminal: Terminal | null = null
    const previewApi = terminalPreviewApiFor(ptyId)
    const kittyKeyboardModes = new TerminalKittyKeyboardModeTracker({
      kittyKeyboard: previewAdvertisesKittyKeyboard(null)
    })
    let refreshInFlight = false
    let refreshAgain = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const pendingLivePayloads: LivePayload[] = []
    const boxFit = createPreviewBoxFit({ container, getTerminal: () => terminal })
    const boxResizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            boxFit.schedule()
            gridClaimRef.current?.schedule()
          })
    if (container.parentElement) {
      boxResizeObserver?.observe(container.parentElement)
    }
    boxResizeObserver?.observe(container)

    const writeReplayed = (chunk: string, onDone?: () => void, live = false): void => {
      standalone?.write(chunk, {
        live,
        onDone: () => {
          boxFit.schedule()
          onDone?.()
        }
      })
    }
    const writeLive = (payload: LivePayload): void => {
      if (!terminal) {
        pendingLivePayloads.push(payload)
        return
      }
      writeReplayed(
        payload.data,
        () => {
          if (!disposed) {
            void previewApi.ack(ptyId, payload.bytes)
          }
        },
        true
      )
    }

    const replayConnection = (
      connection: TerminalPreviewConnectResult,
      replaceExisting: boolean
    ): void => {
      const snap = connection.snapshot!
      const cols = clamp(snap.cols ?? FALLBACK_COLS, 2, 500)
      const rows = clamp(snap.rows ?? FALLBACK_ROWS, 2, 200)
      const created = !terminal
      if (!terminal) {
        standalone = openStandaloneTerminal({
          container,
          options: buildPreviewTerminalOptions({
            settings: settingsRef.current,
            terminalInput: null,
            macOptionIsMeta: macOptionAsAltRef.current === 'true',
            theme: terminalTheme,
            appearance: { mode: terminalMode, forcedColors: terminalForcedColors },
            cols,
            rows,
            scrollback: SCROLLBACK_BUFFER_ROWS
          }),
          kittyKeyboardModes,
          sessionKey: ptyId,
          // The origin pane stays the PTY's owner; an unfocused guest must never type into it.
          sendInput: (data) => focusedRef.current && previewApi.input(ptyId, data),
          answersQueries: false,
          getSettings: () => settingsRef.current,
          getMacOptionAsAlt: () => macOptionAsAltRef.current,
          getTerminalInput: () => null
        })
        if (!standalone) {
          return
        }
        terminal = standalone.terminal
        terminalRef.current = terminal
      } else if (replaceExisting) {
        terminal.resize(cols, rows)
        terminal.reset()
      }
      replayPreviewConnectionSnapshot({
        snapshot: snap,
        replay: connection.replay,
        kittyKeyboardModes,
        write: (chunk, live) => writeReplayed(chunk, undefined, live)
      })
      for (const payload of pendingLivePayloads.splice(0)) {
        writeLive(payload)
      }
      if (connection.resyncRequired) {
        refreshAgain = false
        writeReplayed('', () => {
          if (disposed || retryTimer) {
            return
          }
          retryTimer = setTimeout(() => {
            retryTimer = null
            void setup(true)
          }, RESYNC_RETRY_DELAY_MS)
        })
      } else if (refreshAgain) {
        refreshAgain = false
        writeReplayed('', () => void setup(true))
      }
      boxFit.schedule()
      gridClaimRef.current?.schedule()
      // Resyncs keep DOM focus where the user left it, such as a tab rename field.
      if (created && focusedRef.current) {
        terminal.focus()
      }
    }

    const releaseTerminal = (): void => {
      standalone?.dispose()
      standalone = null
      terminal = null
      terminalRef.current = null
      void previewApi.unsubscribe(ptyId)
    }
    const markGone = (): void => {
      gone = true
      setEnded(true)
      releaseTerminal()
    }

    const setup = async (replaceExisting = false): Promise<void> => {
      if (refreshInFlight) {
        refreshAgain = true
        return
      }
      refreshInFlight = true
      const connection = await previewApi
        .connect(ptyId, { scrollbackRows: SNAPSHOT_SCROLLBACK_ROWS })
        .catch(() => null)
      refreshInFlight = false
      if (disposed) {
        return
      }
      if (!connection?.snapshot) {
        markGone()
        return
      }
      gone = false
      setEnded(false)
      if (!connection.resyncRequired && retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      replayConnection(connection, replaceExisting)
    }

    const offData = previewApi.onData((payload) => {
      if (payload.ptyId !== ptyId || gone) {
        return
      }
      if (payload.type === 'resync') {
        void setup(true)
        return
      }
      writeLive(payload)
    })
    const offExit = window.api.pty.onExit((event) => {
      // A restart hands the pane a new PTY id, which remounts this stream; a disowned source is not an exit.
      if (event.id === ptyId && !event.replacedByRestart && !event.ptySourceDisowned) {
        markGone()
      }
    })
    const offSpawned = window.api.pty.onSpawned((event) => {
      if (gone && event.id === ptyId) {
        void setup()
      }
    })

    void setup()

    return () => {
      disposed = true
      offData()
      offExit()
      offSpawned()
      boxFit.dispose()
      if (retryTimer) {
        clearTimeout(retryTimer)
      }
      boxResizeObserver?.disconnect()
      releaseTerminal()
    }
  }, [
    ptyId,
    containerRef,
    settingsRef,
    macOptionAsAltRef,
    terminalTheme,
    terminalMode,
    terminalForcedColors,
    settings?.terminalMinimumContrastRatio,
    settings?.terminalFontSize,
    settings?.terminalFontFamily,
    settings?.terminalFontWeight,
    settings?.terminalFontWeightBold,
    settings?.terminalLineHeight,
    settings?.terminalLigatures
  ])

  // Why a fresh claim per focus: the claim dedupes by grid, and the host may have reclaimed it since.
  useEffect(() => {
    const container = containerRef.current
    if (!focused || !container) {
      terminalRef.current?.blur()
      return
    }
    const gridClaim = createPreviewGridClaim({
      ptyId,
      container,
      getTerminal: () => terminalRef.current
    })
    gridClaimRef.current = gridClaim
    gridClaim.schedule()
    terminalRef.current?.focus()
    return () => {
      gridClaim.dispose()
      if (gridClaimRef.current === gridClaim) {
        gridClaimRef.current = null
      }
    }
  }, [focused, ptyId, containerRef])

  return { ended, background: terminalTheme?.background }
}
