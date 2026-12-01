import { useLayoutEffect, useRef, useState } from 'react'
import type { Terminal } from '@xterm/xterm'
import { terminalPreviewUnavailableMessage } from './terminal-preview-unavailable-message'
import { cn } from '@/lib/class-names'
import { terminalPreviewApiFor } from './transport/terminal-preview-api'
import { LinkActionPopover } from '@/components/link-actions/LinkActionPopover'
import { closeLinkActionRequest } from '@/components/link-actions/link-action-request'
import type { LinkActionRequest } from '@/components/link-actions/link-action-request'
import { installDashboardPreviewLinkInteraction } from './links/dashboard-preview-link-interaction'
import { useTranslate } from '@/i18n/use-translate'
import type { PreviewTerminalLinkHandler } from '../../standalone-terminal/rendering/preview-terminal-links'
import type { DashboardCardTerminalInput } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { DashboardPreviewLinkSource } from './links/dashboard-preview-http-actions'
import { usePreviewTerminalAppearance } from './use-preview-terminal-appearance'
import { usePreviewTerminalConnection } from './use-preview-terminal-connection'
import { PreviewStreamDisplacedNotice } from './PreviewStreamDisplacedNotice'

const PREVIEW_SCROLLBACK_ROWS = 24
// Preview snapshots bound history; pane scrollback would only cost memory.
const PREVIEW_SCROLLBACK_BUFFER_ROWS = 1000

/** Claim the dialog’s grid, retaining real PTY dimensions when another owner requires scaling; stream input/output through a DOM renderer without WebGL. */
export function AgentTerminalPreview({
  ptyId,
  terminalInput = null,
  className,
  onRequestClose,
  linkSource,
  onBrowserForeground
}: {
  ptyId: string
  /** Host-input facts relayed with the card; null routes bytes by client OS. */
  terminalInput?: DashboardCardTerminalInput | null
  className?: string
  onRequestClose?: () => void
  linkSource?: DashboardPreviewLinkSource
  onBrowserForeground?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const [linkRequest, setLinkRequest] = useState<LinkActionRequest | null>(null)
  const linkSourceRef = useRef(linkSource)
  const browserForegroundRef = useRef(onBrowserForeground)
  const linkInteractionRef = useRef<ReturnType<
    typeof installDashboardPreviewLinkInteraction
  > | null>(null)
  const linkDefaultsRef = useRef<PreviewTerminalLinkHandler | undefined>(undefined)
  const appearance = usePreviewTerminalAppearance(terminalRef)
  const { settingsRef, terminalTheme } = appearance

  // Refresh committed refs in layout before xterm’s next native keydown; passive effects can miss a newly relayed input profile.
  useLayoutEffect(() => {
    linkSourceRef.current = linkSource
    browserForegroundRef.current = onBrowserForeground
  }, [linkSource, onBrowserForeground])

  const sendRawInput = (data: string): boolean | Promise<boolean> =>
    terminalPreviewApiFor(ptyId).input(ptyId, data)
  const linkHandlers = (defaults: PreviewTerminalLinkHandler): PreviewTerminalLinkHandler => {
    linkDefaultsRef.current = defaults
    return {
      activate: (event, uri, range) =>
        linkInteractionRef.current?.handlers.activate(event, uri, range),
      hover: (event, uri, range) => linkInteractionRef.current?.handlers.hover?.(event, uri, range),
      leave: (event, uri, range) => linkInteractionRef.current?.handlers.leave?.(event, uri, range)
    }
  }

  // Font changes retain the replay-driven fit, grid claim and input-owner reset.
  const {
    gone: ptyGone,
    displaced,
    takeOver
  } = usePreviewTerminalConnection({
    ptyId,
    containerRef,
    terminalRef,
    appearance,
    snapshotScrollbackRows: PREVIEW_SCROLLBACK_ROWS,
    bufferScrollbackRows: PREVIEW_SCROLLBACK_BUFFER_ROWS,
    terminalInput,
    sendInput: (data) =>
      linkInteractionRef.current ? linkInteractionRef.current.sendInput(data) : sendRawInput(data),
    ...(linkSource ? { linkHandlers } : {}),
    requestClose: onRequestClose,
    focusOnReplay: 'always',
    shouldClaimGrid: () => true,
    followPtyLifecycle: false,
    onTerminalChange: (terminal) => {
      linkInteractionRef.current?.dispose()
      linkInteractionRef.current = null
      if (!terminal || !linkSourceRef.current) {
        return
      }
      linkInteractionRef.current = installDashboardPreviewLinkInteraction(terminal, {
        getSettings: () => settingsRef.current,
        getSource: () => linkSourceRef.current,
        onForegroundOpen: () => browserForegroundRef.current,
        request: setLinkRequest,
        sendInput: sendRawInput,
        defaultHandlers: linkDefaultsRef.current
      })
    }
  })

  return (
    // Fix the box to the viewport so snapshot geometry cannot resize the dialog; fit/clip the true PTY frame at its cursor end.
    <div
      data-agent-terminal-preview
      className={cn(
        'relative h-[calc(100vh-140px)] w-full overflow-hidden bg-background p-1.5',
        className
      )}
      style={terminalTheme?.background ? { backgroundColor: terminalTheme.background } : undefined}
    >
      {linkRequest ? (
        <LinkActionPopover
          request={linkRequest}
          onClose={(dismissed) =>
            setLinkRequest((current) => closeLinkActionRequest(current, dismissed))
          }
          onOpenSettings={onBrowserForeground ?? null}
        />
      ) : null}
      {displaced && !ptyGone ? <PreviewStreamDisplacedNotice onTakeOver={takeOver} /> : null}
      {ptyGone ? (
        <div className="absolute inset-0 flex items-center justify-center px-2.5 py-8 text-center text-[11px] text-muted-foreground">
          {terminalPreviewUnavailableMessage({ ptyId }, t)}
        </div>
      ) : null}
      <div
        aria-hidden={ptyGone || undefined}
        className={cn('flex h-full w-full items-end overflow-hidden', ptyGone && 'invisible')}
      >
        <div ref={containerRef} className="origin-bottom-left" />
      </div>
    </div>
  )
}
