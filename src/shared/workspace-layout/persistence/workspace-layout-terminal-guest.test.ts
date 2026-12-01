import { describe, expect, it } from 'vitest'
import { getDefaultWorkspaceSession } from '../../orca-profiles/constants'
import { LOCAL_EXECUTION_HOST_ID } from '../../execution-host/execution-host'
import type { Tab } from '../tab-groups/tab-types'
import { loadWorkspaceLayoutWithoutReport } from './workspace-layout-load'
import { nameBasedLoadContext } from './workspace-layout-minted-ids'
import { saveWorkspaceLayout } from './workspace-layout-save'
import { workspaceSessionStateSchema } from '../../workspace-session/workspace-session-schema'

const workspace = 'repo-1::/work/a'
const guestOf = {
  workspace: 'repo-1::/work/b',
  tabId: 'tab-b',
  leafId: '00000001-0000-4000-8000-000000000000',
  ptyId: 'pty-b'
}

function guestSession() {
  const entry: Tab = {
    id: 'guest-1',
    entityId: 'guest-1',
    contentType: 'terminal-guest',
    label: 'guest',
    groupId: 'group-a',
    worktreeId: workspace,
    executionHostId: LOCAL_EXECUTION_HOST_ID,
    sortOrder: 0,
    createdAt: 1_700_000_000_000,
    customLabel: null,
    color: null,
    guestOf
  }
  return {
    ...getDefaultWorkspaceSession(),
    unifiedTabs: { [workspace]: [entry] },
    tabGroups: {
      [workspace]: [
        { id: 'group-a', worktreeId: workspace, activeTabId: 'guest-1', tabOrder: ['guest-1'] }
      ]
    },
    tabGroupLayouts: { [workspace]: { type: 'leaf' as const, groupId: 'group-a' } },
    activeGroupIdByWorktree: {}
  }
}

describe('terminal-guest tab', () => {
  it('guestOf survives save and load', () => {
    const parsed = workspaceSessionStateSchema.parse(guestSession())
    const loaded = loadWorkspaceLayoutWithoutReport(
      LOCAL_EXECUTION_HOST_ID,
      parsed,
      nameBasedLoadContext()
    )
    const saved = saveWorkspaceLayout(loaded)

    expect(saved.unifiedTabs?.[workspace]?.[0]).toMatchObject({
      contentType: 'terminal-guest',
      guestOf
    })
  })

  it('dangling guestOf loads and is kept: its origin workspace, tab and pty are gone', () => {
    const parsed = workspaceSessionStateSchema.parse(guestSession())
    expect(parsed.unifiedTabs?.[guestOf.workspace]).toBeUndefined()
    expect(parsed.terminalLayoutsByTabId).toEqual({})

    const loaded = loadWorkspaceLayoutWithoutReport(
      LOCAL_EXECUTION_HOST_ID,
      parsed,
      nameBasedLoadContext()
    )
    const tab = loaded.layout.workspaces[workspace]?.tabs.find((t) => t.id === 'guest-1')

    expect(tab).toMatchObject({ kind: 'terminal-guest', guestOf })
  })
})
