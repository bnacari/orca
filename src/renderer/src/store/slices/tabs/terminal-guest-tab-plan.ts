import type {
  Tab,
  TerminalGuestRef
} from '../../../../../shared/workspace-layout/tab-groups/tab-types'

export type TerminalGuestOpenPlan =
  | { kind: 'refuse' }
  | { kind: 'show'; tabId: string }
  | { kind: 'create' }

/** One guest tab per pty in a workspace; a workspace never guests its own pane. */
export function planTerminalGuestOpen(
  destination: string,
  tabs: readonly Tab[],
  guestOf: TerminalGuestRef
): TerminalGuestOpenPlan {
  if (destination === guestOf.workspace) {
    return { kind: 'refuse' }
  }
  const shown = tabs.find(
    (tab) => tab.contentType === 'terminal-guest' && tab.guestOf?.ptyId === guestOf.ptyId
  )
  return shown ? { kind: 'show', tabId: shown.id } : { kind: 'create' }
}
