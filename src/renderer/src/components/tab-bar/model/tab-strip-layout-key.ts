import {
  projectedStructuredChatTabSavedName,
  type StructuredChatTabNames
} from '@/runtime/native-chat/naming/structured-chat-tab-name'
import { normalizeRelativePath } from '../../../../../shared/file-access/cross-platform-path'
import { getPathDecoration } from '../../../../../shared/git/status/git-path-decoration'
import type { Translate } from '@/i18n/use-translate'
import { tabItemLabel } from './tab-bar-item-label'
import type { TabBarItem } from './tab-bar-item-model'

export function getTabLayoutSignature(
  item: TabBarItem,
  {
    generatedTitlesEnabled,
    isExpanded,
    status,
    chatNames
  }: {
    generatedTitlesEnabled: boolean
    isExpanded: boolean
    status?: string | null
    chatNames: StructuredChatTabNames
  },
  t?: Translate
): string {
  const label = tabItemLabel(
    item,
    generatedTitlesEnabled,
    item.type === 'agent-session'
      ? projectedStructuredChatTabSavedName(item.data, chatNames)
      : null,
    t
  )
  if (item.type === 'terminal') {
    return `${item.type}:${item.id}:${item.isPinned}:${isExpanded}:${Boolean(item.data.color)}:${label}`
  }
  if (item.type === 'browser') {
    return `${item.type}:${item.id}:${item.isPinned}:${item.data.loading}:${Boolean(item.data.loadError)}:${label}`
  }
  if (item.type === 'editor') {
    return `${item.type}:${item.id}:${item.isPinned}:${item.data.isDirty}:${item.data.isPreview}:${item.data.externalMutation ?? ''}:${status ?? ''}:${label}`
  }
  return `${item.type}:${item.id}:${item.isPinned}:${label}`
}

export function buildTabStripLayoutKey(
  items: readonly TabBarItem[],
  generatedTitlesEnabled: boolean,
  expandedPaneByTabId: Record<string, boolean>,
  statusByRelativePath: Map<string, string>,
  chatNames: StructuredChatTabNames,
  t?: Translate
): string {
  return items
    .map((item) =>
      getTabLayoutSignature(
        item,
        {
          generatedTitlesEnabled,
          chatNames,
          isExpanded: expandedPaneByTabId[item.id] === true,
          status:
            item.type === 'editor'
              ? getPathDecoration(
                  statusByRelativePath,
                  normalizeRelativePath(item.data.relativePath)
                )
              : null
        },
        t
      )
    )
    .join('\u001f')
}
