import { useRef } from 'react'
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
import { useTerminalGuestStream } from './use-terminal-guest-stream'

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
  // A restored or restarted origin pane gets a new PTY id in the same leaf; follow it to relink.
  const ptyId = useAppStore(
    (state) =>
      state.terminalLayoutsByTabId[guestOf.tabId]?.ptyIdsByLeafId?.[guestOf.leafId] ?? guestOf.ptyId
  )
  const originLabel = useAppStore((state) => {
    const worktree = findWorktreeById(state, guestOf.workspace)
    return worktree ? getWorktreeAttachmentLabel(worktree) : null
  })
  const { ended, background } = useTerminalGuestStream({ ptyId, focused, containerRef })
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
      <div
        aria-hidden={ended || undefined}
        className={cn('flex h-full w-full items-end overflow-hidden', ended && 'invisible')}
      >
        <div ref={containerRef} className="origin-bottom-left" />
      </div>
    </div>
  )
}
