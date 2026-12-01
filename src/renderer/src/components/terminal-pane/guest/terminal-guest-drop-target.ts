import type { PaneExternalDropTarget } from '@/lib/pane-manager/pane-manager-types'

const GUEST_DROP_ROW_SELECTOR = '[data-workspace-guest-drop-target][data-worktree-id]'

export type TerminalGuestDropTarget = PaneExternalDropTarget & { guestWorkspaceId: string }

/** The sidebar row of another workspace under the pointer; a workspace never guests its own pane. */
export function resolveGuestDropTarget(
  point: { x: number; y: number },
  source: { workspace: string }
): TerminalGuestDropTarget | null {
  if (typeof document === 'undefined') {
    return null
  }
  const row = document
    .elementFromPoint(point.x, point.y)
    ?.closest<HTMLElement>(GUEST_DROP_ROW_SELECTOR)
  const workspace = row?.dataset.worktreeId
  if (!row || !workspace || workspace === source.workspace) {
    return null
  }
  return {
    id: `terminal-guest:${workspace}`,
    guestWorkspaceId: workspace,
    rect: row.getBoundingClientRect()
  }
}

export function isGuestDropTarget(
  target: PaneExternalDropTarget
): target is TerminalGuestDropTarget {
  return 'guestWorkspaceId' in target && typeof target.guestWorkspaceId === 'string'
}
