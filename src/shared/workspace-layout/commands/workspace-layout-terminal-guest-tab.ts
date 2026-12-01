// A guest tab shows another workspace's terminal pane; the origin keeps the process and its layout.

import { applied, refuse, type Applied } from './workspace-layout-command-steps'
import type { CommandOf, LayoutContext } from '../workspace-layout-command-types'
import { drawnTabOpen, withSendersGroup } from './workspace-layout-content-commands'
import type { WorkspaceLayoutModel } from '../workspace-layout-model'
import { placeContentTab } from './workspace-layout-tab-commands'
import { isSameGuestPane } from '../tab-groups/terminal-guest-ref'

export function openTerminalGuestTab(
  model: WorkspaceLayoutModel,
  command: CommandOf<'openTerminalGuestTab'>,
  context: LayoutContext
): Applied {
  const key = command.workspace
  const { guestOf } = command
  if (key === guestOf.workspace) {
    return refuse('invalid_params')
  }
  if (!model.workspaces[guestOf.workspace]) {
    return refuse('workspace_not_found')
  }
  const workspace = model.workspaces[key]
  const shown = workspace?.tabs.find(
    (tab) => tab.kind === 'terminal-guest' && isSameGuestPane(tab.guestOf, guestOf)
  )
  if (shown) {
    return applied(model, { tabId: shown.id })
  }
  const drawn = drawnTabOpen(
    model,
    key,
    command.newTabId,
    (tab) => tab.kind === 'terminal-guest',
    true
  )
  if (drawn) {
    return drawn
  }
  if (
    command.groupId &&
    workspace?.groups.length &&
    !workspace.groups.some((entry) => entry.id === command.groupId)
  ) {
    return refuse('group_not_found')
  }
  const tab = {
    id: command.newTabId,
    entityId: command.newTabId,
    kind: 'terminal-guest' as const,
    createdAt: command.createdAt ?? context.now(),
    customTitle: null,
    color: null,
    guestOf
  }
  const target = withSendersGroup(model, key, command.groupId)
  return applied(placeContentTab(target, key, tab, command, context).model, { tabId: tab.id })
}
