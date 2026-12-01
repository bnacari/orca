import { describe, expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '../../execution-host/execution-host'
import { applyLayoutCommand } from '../workspace-layout-commands'
import type { CommandOf, LayoutContext } from '../workspace-layout-command-types'
import type { WorkspaceLayoutModel } from '../workspace-layout-model'

const ORIGIN = 'repo-1::/work/origin'
const DEST = 'repo-1::/work/dest'

function context(): LayoutContext {
  let next = 0
  return {
    mintId: () => `minted-${next++}`,
    mintLeafId: () => `00000000-0000-4000-8000-00000000000${next++}`,
    now: () => 1_700_000_000_000
  }
}

function model(workspaces: string[]): WorkspaceLayoutModel {
  return {
    hostId: LOCAL_EXECUTION_HOST_ID,
    workspaces: Object.fromEntries(
      workspaces.map((key) => [
        key,
        { worktreeId: key, tabs: [], groups: [{ id: `group-${key}`, tabOrder: [] }] }
      ])
    ),
    records: {},
    legacy: { terminalRowOwners: {} }
  }
}

function open(
  workspace: string,
  newTabId: string,
  ptyId: string,
  originWorkspace = ORIGIN
): CommandOf<'openTerminalGuestTab'> {
  return {
    type: 'openTerminalGuestTab',
    workspace,
    newTabId,
    guestOf: { workspace: originWorkspace, tabId: 'tab-o', leafId: 'leaf-o', ptyId }
  }
}

describe('openTerminalGuestTab', () => {
  it('refuses same workspace', () => {
    const result = applyLayoutCommand(model([ORIGIN]), open(ORIGIN, 'guest-1', 'pty-1'), context())
    expect(result).toEqual({ ok: false, code: 'invalid_params' })
  })

  it('refuses unknown origin', () => {
    const result = applyLayoutCommand(
      model([DEST]),
      open(DEST, 'guest-1', 'pty-1', 'repo-1::/work/gone'),
      context()
    )
    expect(result).toEqual({ ok: false, code: 'workspace_not_found' })
  })

  it('dedupes by ptyId', () => {
    const first = applyLayoutCommand(
      model([ORIGIN, DEST]),
      open(DEST, 'guest-1', 'pty-1'),
      context()
    )
    if (!first.ok) {
      throw new Error('first open refused')
    }
    const second = applyLayoutCommand(first.model, open(DEST, 'guest-2', 'pty-1'), context())
    if (!second.ok) {
      throw new Error('second open refused')
    }
    expect(second.model.workspaces[DEST]?.tabs.map((tab) => tab.id)).toEqual(['guest-1'])
    expect(second.result.tabId).toBe('guest-1')
  })
})
