// Keep transient diff/conflict/preview/check-details file facts in memory so windows can rebuild tabs with no saved file record.

import type { EditorTabView } from '../../editor/views/editor-tab-view-types'
import type { LayoutEditorFile } from '../workspace-layout-model'

export type LayoutEditorView = {
  view: EditorTabView
  file: { worktreeId?: string } & Pick<
    LayoutEditorFile,
    | 'filePath'
    | 'relativePath'
    | 'language'
    | 'runtimeEnvironmentId'
    | 'externalSshTargetId'
    | 'readOnly'
  >
}

/** One open file the window renamed or moved; `record` when it is an edit-mode file. */
export type EditorFileRename = {
  fileId: string
  newFileId: string
  record?: { fromFilePath: string; file: LayoutEditorFile }
  /** A non-plain tab's view under the file's new path. */
  view?: LayoutEditorView
}
