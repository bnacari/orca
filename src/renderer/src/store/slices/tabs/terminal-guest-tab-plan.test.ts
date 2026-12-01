import { describe, expect, it } from 'vitest'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { planTerminalGuestOpen } from './terminal-guest-tab-plan'

const guestOf = { workspace: 'origin', tabId: 't', leafId: 'l', ptyId: 'pty-1' }

function guest(id: string, leafId: string, ptyId = 'pty-1'): Tab {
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
    guestOf: { ...guestOf, leafId, ptyId }
  }
}

describe('planTerminalGuestOpen', () => {
  it('refuses the origin workspace', () => {
    expect(planTerminalGuestOpen('origin', [], guestOf)).toEqual({ kind: 'refuse' })
  })

  it('shows the existing tab for the same origin pane', () => {
    const tabs = [guest('a', 'other-leaf'), guest('b', 'l')]
    expect(planTerminalGuestOpen('dest', tabs, guestOf)).toEqual({ kind: 'show', tabId: 'b' })
  })

  it('shows the existing tab after the origin pane got a new pty id', () => {
    const tabs = [guest('b', 'l', 'pty-before-restart')]
    expect(planTerminalGuestOpen('dest', tabs, guestOf)).toEqual({ kind: 'show', tabId: 'b' })
  })

  it('creates when no guest tab shows the origin pane', () => {
    expect(planTerminalGuestOpen('dest', [guest('a', 'other-leaf')], guestOf)).toEqual({
      kind: 'create'
    })
  })
})
