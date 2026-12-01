import type {
  Tab,
  TerminalGuestRef
} from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { isSameGuestPane } from '../../../../../shared/workspace-layout/tab-groups/terminal-guest-ref'

export type TerminalGuestOpenPlan =
  | { kind: 'refuse' }
  | { kind: 'show'; tabId: string }
  | { kind: 'create' }

/** One guest tab per origin pane in a workspace; a workspace never guests its own pane. */
export function planTerminalGuestOpen(
  destination: string,
  tabs: readonly Tab[],
  guestOf: TerminalGuestRef
): TerminalGuestOpenPlan {
  if (destination === guestOf.workspace) {
    return { kind: 'refuse' }
  }
  const shown = tabs.find(
    (tab) => tab.contentType === 'terminal-guest' && isSameGuestPane(tab.guestOf, guestOf)
  )
  return shown ? { kind: 'show', tabId: shown.id } : { kind: 'create' }
}
