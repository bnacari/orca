/** Main keeps one preview stream per window and PTY, so a second view's connect silently ends the first one's. */
export type PreviewStreamViewer = {
  /** Another view of this window took the stream; stop reading, acking and unsubscribing. */
  onDisplaced: () => void
  /** The view that displaced this one released the stream; reconnect. */
  onFreed: () => void
}

const owners = new Map<string, PreviewStreamViewer>()
const displacedByPty = new Map<string, PreviewStreamViewer[]>()

export function claimPreviewStream(ptyId: string, viewer: PreviewStreamViewer): void {
  const previous = owners.get(ptyId)
  removeDisplaced(ptyId, viewer)
  owners.set(ptyId, viewer)
  if (previous && previous !== viewer) {
    displacedByPty.set(ptyId, [...(displacedByPty.get(ptyId) ?? []), previous])
    previous.onDisplaced()
  }
}

/** True when `viewer` owned the stream, so the caller must unsubscribe it in main. */
export function releasePreviewStream(ptyId: string, viewer: PreviewStreamViewer): boolean {
  if (owners.get(ptyId) !== viewer) {
    removeDisplaced(ptyId, viewer)
    return false
  }
  owners.delete(ptyId)
  const waiting = displacedByPty.get(ptyId)
  const next = waiting?.pop()
  if (waiting?.length === 0) {
    displacedByPty.delete(ptyId)
  }
  // Defer so main sees this view's unsubscribe before the freed view's connect.
  if (next) {
    queueMicrotask(next.onFreed)
  }
  return true
}

function removeDisplaced(ptyId: string, viewer: PreviewStreamViewer): void {
  const waiting = displacedByPty.get(ptyId)
  if (!waiting) {
    return
  }
  const remaining = waiting.filter((candidate) => candidate !== viewer)
  if (remaining.length > 0) {
    displacedByPty.set(ptyId, remaining)
  } else {
    displacedByPty.delete(ptyId)
  }
}
