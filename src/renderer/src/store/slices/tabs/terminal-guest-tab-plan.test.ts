import { describe, expect, it } from 'vitest'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { planTerminalGuestOpen } from './terminal-guest-tab-plan'

const guestOf = { workspace: 'origin', tabId: 't', leafId: 'l', ptyId: 'pty-1' }

function guest(id: string, ptyId: string): Tab {
  return {
    id,
    entityId: id,
    groupId: 'g',
    worktreeId: 'dest',
    contentType: 'terminal-guest',
    label: 'Terminal',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    guestOf: { ...guestOf, ptyId }
  }
}

describe('planTerminalGuestOpen', () => {
  it('refuses the origin workspace', () => {
    expect(planTerminalGuestOpen('origin', [], guestOf)).toEqual({ kind: 'refuse' })
  })

  it('shows the existing tab for the same pty', () => {
    const tabs = [guest('a', 'pty-2'), guest('b', 'pty-1')]
    expect(planTerminalGuestOpen('dest', tabs, guestOf)).toEqual({ kind: 'show', tabId: 'b' })
  })

  it('creates when no guest tab holds the pty', () => {
    expect(planTerminalGuestOpen('dest', [guest('a', 'pty-2')], guestOf)).toEqual({
      kind: 'create'
    })
  })
})
