import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Terminal } from '@xterm/xterm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { getWorktreeAttachmentLabel } from '@/lib/workspace/display/worktree-attachment-label'
import { dispatchWorkspaceTabCommand } from '@/lib/workspace/tabs/workspace-tab-commands'
import { terminalPreviewUnavailableMessage } from '@/components/dashboard/terminal-preview/terminal-preview-unavailable-message'
import { isRemoteRuntimePtyId } from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import { parseAppSshPtyId } from '../../../../../shared/remote-runtime/ssh/ssh-pty-id'
import type { TerminalGuestRef } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { terminalPreviewApiFor } from '@/components/dashboard/terminal-preview/transport/terminal-preview-api'
import { usePreviewTerminalAppearance } from '@/components/dashboard/terminal-preview/use-preview-terminal-appearance'
import { usePreviewTerminalConnection } from '@/components/dashboard/terminal-preview/use-preview-terminal-connection'
import { PreviewStreamDisplacedNotice } from '@/components/dashboard/terminal-preview/PreviewStreamDisplacedNotice'

const SNAPSHOT_SCROLLBACK_ROWS = 1000
const BUFFER_SCROLLBACK_ROWS = 1000

/** A live view of another workspace's terminal pane; the origin keeps the process. */
export function TerminalGuestPane({
  tabId,
  guestOf,
  focused
}: {
  tabId: string
  guestOf: TerminalGuestRef
  focused: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const focusedRef = useRef(focused)
  // A restored or restarted origin pane gets a new PTY id in the same leaf; follow it to relink.
  const ptyId = useAppStore(
    (state) =>
      state.terminalLayoutsByTabId[guestOf.tabId]?.ptyIdsByLeafId?.[guestOf.leafId] ?? guestOf.ptyId
  )
  const originLabel = useAppStore((state) => {
    const worktree = findWorktreeById(state, guestOf.workspace)
    return worktree ? getWorktreeAttachmentLabel(worktree) : null
  })
  const appearance = usePreviewTerminalAppearance(terminalRef)
  const background = appearance.terminalTheme?.background
  useLayoutEffect(() => {
    focusedRef.current = focused
  }, [focused])
  const {
    gone: ended,
    displaced,
    takeOver,
    reclaimGrid
  } = usePreviewTerminalConnection({
    ptyId,
    containerRef,
    terminalRef,
    appearance,
    snapshotScrollbackRows: SNAPSHOT_SCROLLBACK_ROWS,
    bufferScrollbackRows: BUFFER_SCROLLBACK_ROWS,
    terminalInput: null,
    // The origin pane stays the PTY's owner; an unfocused guest must never type into it.
    sendInput: (data) => focusedRef.current && terminalPreviewApiFor(ptyId).input(ptyId, data),
    // Resyncs keep DOM focus where the user left it, such as a tab rename field.
    focusOnReplay: 'create',
    // Only the focused view sizes the PTY; others scale what they receive.
    shouldClaimGrid: () => focusedRef.current,
    followPtyLifecycle: true
  })
  // A fresh claim per focus gain: claims dedupe by grid, and the host may have reclaimed it since.
  useEffect(() => {
    if (!focused) {
      terminalRef.current?.blur()
      return
    }
    reclaimGrid()
    terminalRef.current?.focus()
  }, [focused, reclaimGrid])
  const remote = isRemoteRuntimePtyId(ptyId) || parseAppSshPtyId(ptyId) !== null

  const closeTab = (): void => {
    const worktreeId = useAppStore.getState().getTab(tabId)?.worktreeId
    if (worktreeId) {
      dispatchWorkspaceTabCommand({ type: 'close', target: { kind: 'tab', worktreeId, tabId } })
    }
  }

  return (
    <div
      data-terminal-guest-pane
      className="absolute inset-0 overflow-hidden bg-background p-1.5"
      style={background ? { backgroundColor: background } : undefined}
    >
      {originLabel ? (
        <Badge
          variant="hostContext"
          className="pointer-events-none absolute top-1.5 right-2 z-10 max-w-[40%]"
        >
          <span className="truncate">{originLabel}</span>
        </Badge>
      ) : null}
      {ended ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-sm text-muted-foreground">
            {remote
              ? terminalPreviewUnavailableMessage({ ptyId }, t)
              : t('terminal.guest.ended', 'Terminal ended')}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={closeTab}>
            {t('terminal.guest.closeTab', 'Close tab')}
          </Button>
        </div>
      ) : null}
      {displaced && !ended ? <PreviewStreamDisplacedNotice onTakeOver={takeOver} /> : null}
      <div
        aria-hidden={ended || undefined}
        className={cn('flex h-full w-full items-end overflow-hidden', ended && 'invisible')}
      >
        <div ref={containerRef} className="origin-bottom-left" />
      </div>
    </div>
  )
}
