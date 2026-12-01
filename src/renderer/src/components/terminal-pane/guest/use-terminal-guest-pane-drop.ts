import { useCallback } from 'react'
import type {
  PaneExternalDropHandler,
  PaneExternalDropResolver,
  PaneExternalDropTarget
} from '@/lib/pane-manager/pane-manager-types'
import { useAppStore } from '@/store/index'
import { openTerminalGuestTab } from '@/store/slices/tabs/terminal-guest-tab-open'
import type { TerminalGuestRef } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalPaneCloseController } from '../layout/close/use-terminal-pane-close-actions'
import { isGuestDropTarget, resolveGuestDropTarget } from './terminal-guest-drop-target'

/** Pane drops leave by the tab strip first, then onto another workspace's sidebar row as a guest tab. */
export function useTerminalGuestPaneDrop(controller: TerminalPaneCloseController): {
  resolveExternalPaneDropTarget: PaneExternalDropResolver
  handleExternalPaneDrop: PaneExternalDropHandler
} {
  const {
    managerRef,
    paneTitlesRef,
    paneTransportsRef,
    resolveExternalPaneDropTarget: resolveTabStripDropTarget,
    handleExternalPaneDrop: handleTabStripDrop,
    tabId,
    worktreeId
  } = controller
  const guestOfPane = useCallback(
    (sourcePaneId: number): TerminalGuestRef | null => {
      const leafId = managerRef.current?.getPanes().find((pane) => pane.id === sourcePaneId)?.leafId
      const ptyId = paneTransportsRef.current.get(sourcePaneId)?.getPtyId()
      return leafId && ptyId ? { workspace: worktreeId, tabId, leafId, ptyId } : null
    },
    [managerRef, paneTransportsRef, tabId, worktreeId]
  )
  const resolveExternalPaneDropTarget = useCallback<PaneExternalDropResolver>(
    (args) => {
      const tabStrip = resolveTabStripDropTarget(args)
      const guestOf = guestOfPane(args.sourcePaneId)
      const guest = guestOf
        ? resolveGuestDropTarget({ x: args.clientX, y: args.clientY }, { workspace: worktreeId })
        : null
      // TEMP-DEBUG guest drop
      console.info('[guest-drop]', {
        tabStrip: Boolean(tabStrip),
        guestOf,
        guest: guest?.guestWorkspaceId ?? null,
        under: document.elementFromPoint(args.clientX, args.clientY)?.className ?? null,
        worktreeId
      })
      return tabStrip ?? guest
    },
    [guestOfPane, resolveTabStripDropTarget, worktreeId]
  )
  const commitGuestDrop = useCallback(
    (sourcePaneId: number, target: PaneExternalDropTarget): void => {
      const guestOf = guestOfPane(sourcePaneId)
      if (!guestOf || !isGuestDropTarget(target)) {
        return
      }
      const tab = useAppStore
        .getState()
        .tabsByWorktree[worktreeId]?.find((candidate) => candidate.id === tabId)
      const label = paneTitlesRef.current[sourcePaneId] || tab?.customTitle || tab?.title
      openTerminalGuestTab(target.guestWorkspaceId, guestOf, label || undefined)
    },
    [guestOfPane, paneTitlesRef, tabId, worktreeId]
  )
  const handleExternalPaneDrop = useCallback<PaneExternalDropHandler>(
    (sourcePaneId, target) => {
      if (!isGuestDropTarget(target)) {
        return handleTabStripDrop(sourcePaneId, target)
      }
      commitGuestDrop(sourcePaneId, target)
      return true
    },
    [commitGuestDrop, handleTabStripDrop]
  )
  return { resolveExternalPaneDropTarget, handleExternalPaneDrop }
}
