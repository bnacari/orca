import type { TerminalGuestRef } from './tab-types'

/** A guest names a pane by its origin leaf; the PTY id changes when the origin restarts or restores. */
export function isSameGuestPane(a: TerminalGuestRef | undefined, b: TerminalGuestRef): boolean {
  return (
    a !== undefined && a.workspace === b.workspace && a.tabId === b.tabId && a.leafId === b.leafId
  )
}
