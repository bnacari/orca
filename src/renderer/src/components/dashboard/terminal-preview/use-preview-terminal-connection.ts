import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Terminal } from '@xterm/xterm'
import { TerminalKittyKeyboardModeTracker } from '../../../../../shared/terminal/protocol/input-modes/terminal-kitty-keyboard-mode-tracker'
import type { TerminalPreviewDataPayload } from '../../../../../shared/terminal/replay/terminal-preview'
import { previewAdvertisesKittyKeyboard } from '../../standalone-terminal/rendering/preview-terminal-options'
import { openPreviewTerminal, snapshotGrid } from './preview-terminal-open'
import type { StandaloneTerminal } from '../../standalone-terminal/open-standalone-terminal'
import { createPreviewGridClaim } from './geometry/preview-grid-claim'
import { createPreviewBoxFit } from './geometry/preview-terminal-box-fit'
import { replayPreviewConnectionSnapshot } from './transport/preview-terminal-snapshot-replay'
import { terminalPreviewApiFor } from './transport/terminal-preview-api'
import {
  claimPreviewStream,
  releasePreviewStream,
  type PreviewStreamViewer
} from './transport/preview-stream-ownership'
import { watchPtyLifecycle } from './transport/pty-lifecycle-watch'
import type { PreviewTerminalConnectionOptions } from './preview-terminal-connection-options'

const RESYNC_RETRY_DELAY_MS = 150

type LivePayload = Extract<TerminalPreviewDataPayload, { type: 'data' }>

/** Snapshot-plus-live preview of one PTY with parse-paced acks; a fresh grid claim per terminal so a remount re-claims. */
export function usePreviewTerminalConnection(options: PreviewTerminalConnectionOptions): {
  gone: boolean
  displaced: boolean
  takeOver: () => void
  reclaimGrid: () => void
} {
  const { ptyId, containerRef, terminalRef, appearance } = options
  const optionsRef = useRef(options)
  const [gone, setGone] = useState(false)
  const [displaced, setDisplaced] = useState(false)
  const controlsRef = useRef({ takeOver: () => {}, reclaimGrid: () => {} })
  const [stableControls] = useState(() => ({
    takeOver: () => controlsRef.current.takeOver(),
    reclaimGrid: () => controlsRef.current.reclaimGrid()
  }))
  const { settings, settingsRef, macOptionAsAltRef } = appearance
  const { terminalTheme, terminalMode, terminalForcedColors } = appearance

  useLayoutEffect(() => {
    optionsRef.current = options
  })

  useEffect(() => {
    setGone(false)
    setDisplaced(false)
    const container = containerRef.current
    if (!container) {
      return
    }
    let disposed = false
    let isGone = false
    let isDisplaced = false
    // The displacing view's claim replaced this one's in main; its unsubscribe released it.
    let claimLostToDisplacement = false
    let displacedDuringConnect = false
    let standalone: StandaloneTerminal | null = null
    let terminal: Terminal | null = null
    let gridClaim: ReturnType<typeof createPreviewGridClaim> | null = null
    const previewApi = terminalPreviewApiFor(ptyId)
    const mountTerminalInput = optionsRef.current.terminalInput
    // Parse the same output as the pane so input policy sees the TUI’s negotiated kitty flags.
    const kittyKeyboardModes = new TerminalKittyKeyboardModeTracker({
      kittyKeyboard: previewAdvertisesKittyKeyboard(mountTerminalInput)
    })
    let refreshInFlight = false
    let refreshAgain = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const pendingLivePayloads: LivePayload[] = []

    const boxFit = createPreviewBoxFit({ container, getTerminal: () => terminal })
    const scheduleGridClaim = (): void => {
      if (!isDisplaced && optionsRef.current.shouldClaimGrid()) {
        gridClaim?.schedule()
      }
    }
    const replaceGridClaim = (): void => {
      gridClaim?.dispose()
      gridClaim = createPreviewGridClaim({ ptyId, container, getTerminal: () => terminal })
    }
    // Box growth/shrink (window resize) changes the reachable grid.
    const boxResizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            boxFit.schedule()
            scheduleGridClaim()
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
          // A stale callback must not re-claim, resync or ack for a view that was disposed or displaced meanwhile.
          if (!disposed && !isDisplaced) {
            onDone?.()
          }
        }
      })
    }

    const writeLive = (payload: LivePayload): void => {
      if (!terminal) {
        pendingLivePayloads.push(payload)
        return
      }
      writeReplayed(payload.data, () => void previewApi.ack(ptyId, payload.bytes), true)
    }

    const replayConnection = (
      connection: Awaited<ReturnType<typeof previewApi.connect>>,
      replaceExisting: boolean
    ): void => {
      const snap = connection.snapshot!
      const created = !terminal
      if (!terminal) {
        standalone = openPreviewTerminal({
          container,
          ptyId,
          grid: snapshotGrid(snap),
          kittyKeyboardModes,
          terminalInput: mountTerminalInput,
          appearance: optionsRef.current.appearance,
          getOptions: () => optionsRef.current
        })
        if (!standalone) {
          return
        }
        terminal = standalone.terminal
        terminalRef.current = terminal
        replaceGridClaim()
        optionsRef.current.onTerminalChange?.(terminal)
      } else if (replaceExisting) {
        // Why: keep the old frame visible during capture, then atomically replace it once the authoritative snapshot arrives.
        const grid = snapshotGrid(snap)
        terminal.resize(grid.cols, grid.rows)
        optionsRef.current.onTerminalChange?.(null)
        terminal.reset()
        optionsRef.current.onTerminalChange?.(terminal)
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
        // Why: sustained output can overflow every capture; delay retries so recovery cannot spin two serializations per event-loop turn.
        writeReplayed('', () => {
          if (!retryTimer) {
            retryTimer = setTimeout(() => {
              retryTimer = null
              void setup(true)
            }, RESYNC_RETRY_DELAY_MS)
          }
        })
      } else if (refreshAgain) {
        refreshAgain = false
        // Queue behind every replay write so replacement never clears a half-parsed frame.
        writeReplayed('', () => void setup(true))
      }
      // A take-over ('Show here' or the displacing view freeing it) re-claims with a fresh claim, since the old one dedupes this grid.
      if (claimLostToDisplacement) {
        claimLostToDisplacement = false
        if (!created) {
          replaceGridClaim()
        }
      }
      boxFit.schedule()
      scheduleGridClaim()
      if (created || optionsRef.current.focusOnReplay === 'always') {
        terminal.focus()
      }
    }

    const releaseTerminal = (): void => {
      if (terminal) {
        optionsRef.current.onTerminalChange?.(null)
      }
      gridClaim?.dispose()
      gridClaim = null
      standalone?.dispose()
      standalone = null
      terminal = null
      terminalRef.current = null
      // Only the owner ends the stream: a displaced or already-released view must not end the one another view now reads.
      if (releasePreviewStream(ptyId, viewer)) {
        void previewApi.unsubscribe(ptyId)
      }
    }
    const markGone = (): void => {
      isGone = true
      setGone(true)
      releaseTerminal()
    }

    const setup = async (replaceExisting = false): Promise<void> => {
      // Claim before the in-flight check: a take-over during a connect must still win the stream back.
      isDisplaced = false
      claimPreviewStream(ptyId, viewer)
      if (refreshInFlight) {
        refreshAgain = true
        return
      }
      refreshInFlight = true
      displacedDuringConnect = false
      // Why: a failed or absent transport must show the unavailable message, not a blank view.
      const connection = await previewApi
        .connect(ptyId, { scrollbackRows: optionsRef.current.snapshotScrollbackRows })
        .catch(() => null)
      refreshInFlight = false
      if (disposed || isDisplaced) {
        return
      }
      if (!connection?.snapshot) {
        // Main ended this connect because another view displaced it, not because the terminal ended.
        void (displacedDuringConnect ? setup(true) : markGone())
        return
      }
      if (isGone) {
        isGone = false
        setGone(false)
      }
      if (!connection.resyncRequired && retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      replayConnection(connection, replaceExisting)
    }

    const takeOver = (): void => {
      if (disposed || !isDisplaced) {
        return
      }
      setDisplaced(false)
      void setup(true)
    }
    const viewer: PreviewStreamViewer = {
      onDisplaced: () => {
        isDisplaced = true
        displacedDuringConnect = true
        claimLostToDisplacement = true
        refreshAgain = false
        pendingLivePayloads.length = 0
        if (retryTimer) {
          clearTimeout(retryTimer)
          retryTimer = null
        }
        setDisplaced(true)
      },
      onFreed: takeOver
    }
    controlsRef.current = {
      takeOver,
      reclaimGrid: () => {
        if (terminal) {
          replaceGridClaim()
          scheduleGridClaim()
        }
      }
    }

    const offData = previewApi.onData((payload) => {
      if (payload.ptyId !== ptyId || isGone || isDisplaced) {
        return
      }
      if (payload.type === 'resync') {
        void setup(true)
        return
      }
      writeLive(payload)
    })
    const offLifecycle = optionsRef.current.followPtyLifecycle
      ? watchPtyLifecycle(ptyId, {
          onExit: markGone,
          onSpawned: () => isGone && void setup()
        })
      : null

    void setup()

    return () => {
      disposed = true
      offData()
      offLifecycle?.()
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
    terminalRef,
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

  return { gone, displaced, ...stableControls }
}
