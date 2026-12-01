/** Watch one PTY id's exit and respawn; a restart hands the pane a new id and a disowned source is not an exit. */
export function watchPtyLifecycle(
  ptyId: string,
  handlers: { onExit: () => void; onSpawned: () => void }
): () => void {
  const offExit = window.api.pty.onExit((event) => {
    if (event.id === ptyId && !event.replacedByRestart && !event.ptySourceDisowned) {
      handlers.onExit()
    }
  })
  const offSpawned = window.api.pty.onSpawned((event) => {
    if (event.id === ptyId) {
      handlers.onSpawned()
    }
  })
  return () => {
    offExit()
    offSpawned()
  }
}
