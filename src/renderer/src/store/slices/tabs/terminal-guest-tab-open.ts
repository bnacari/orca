// Window entry point for a guest tab. Main's host and WSL refusals apply first; a twin or paired workspace draws as today.

import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { sendLayoutCommandToOwner } from '@/runtime/workspace-layout/commands/layout-owner-command'
import type { WindowRefusalCode } from '@/runtime/workspace-layout/commands/layout-apply-send'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { TerminalGuestRef } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { planTerminalGuestOpen } from './terminal-guest-tab-plan'

function guestRefusalMessage(code: WindowRefusalCode): string {
  if (code === 'host_not_owned') {
    return translate(
      'terminal.guest.refusedRemoteHost',
      "Can't show this terminal there: one of the workspaces runs on a remote host."
    )
  }
  if (code === 'other_partition') {
    return translate(
      'terminal.guest.refusedOtherHost',
      "Can't show this terminal there: the workspaces run on different hosts."
    )
  }
  if (code === 'wsl_move_in_progress') {
    return translate(
      'terminal.guest.refusedWslMove',
      "Can't show this terminal there while a WSL move is in progress."
    )
  }
  return translate('terminal.guest.refused', "Couldn't show this terminal in that workspace.")
}

function surfaceGuestTab(worktreeId: string, tabId: string): void {
  const store = useAppStore.getState()
  store.activateTab(tabId)
  store.setActiveTabType('terminal-guest', worktreeId)
  const groupId = store.getTab(tabId)?.groupId
  if (groupId) {
    store.focusGroup(worktreeId, groupId)
  }
}

function showGuestTab(worktreeId: string, guestOf: TerminalGuestRef, tabId: string, label: string) {
  const store = useAppStore.getState()
  const plan = planTerminalGuestOpen(
    worktreeId,
    store.unifiedTabsByWorktree[worktreeId] ?? [],
    guestOf
  )
  if (plan.kind === 'refuse') {
    return
  }
  if (plan.kind === 'show') {
    surfaceGuestTab(worktreeId, plan.tabId)
    return
  }
  store.createUnifiedTab(worktreeId, 'terminal-guest', {
    id: tabId,
    label,
    guestOf,
    activate: true
  })
  surfaceGuestTab(worktreeId, tabId)
}

/** Opens (or activates the existing) guest tab for `guestOf` in `worktreeId`. Returns the tab id it will show, or null when refused here. */
export function openTerminalGuestTab(
  worktreeId: string,
  guestOf: TerminalGuestRef,
  label = 'Terminal'
): string | null {
  const store = useAppStore.getState()
  const plan = planTerminalGuestOpen(
    worktreeId,
    store.unifiedTabsByWorktree[worktreeId] ?? [],
    guestOf
  )
  if (plan.kind === 'refuse') {
    return null
  }
  if (plan.kind === 'show') {
    surfaceGuestTab(worktreeId, plan.tabId)
    return plan.tabId
  }
  const newTabId = createBrowserUuid()
  const draw = (tabId: string): void => showGuestTab(worktreeId, guestOf, tabId, label)
  const sent = sendLayoutCommandToOwner(
    worktreeId,
    { type: 'openTerminalGuestTab', newTabId, guestOf },
    {
      // Main may have deduped to a tab it already holds.
      apply: (result) => draw(result.tabId ?? newTabId),
      asToday: () => draw(newTabId),
      refused: (code) => toast.error(guestRefusalMessage(code))
    }
  )
  // Not sent: a paired server's workspace, which has no route for this command; a window-only tab would not exist there.
  if (!sent) {
    toast.error(guestRefusalMessage('host_not_owned'))
    return null
  }
  return newTabId
}
