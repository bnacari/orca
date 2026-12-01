import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

/** Another view in this window took the PTY's preview stream; the frame here is stale until taken back. */
export function PreviewStreamDisplacedNotice({
  onTakeOver
}: {
  onTakeOver: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 px-4 text-center">
      <p className="text-sm text-muted-foreground">
        {t('dashboardPopout.terminal.streamDisplaced', 'This terminal is showing in another view.')}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onTakeOver}>
        {t('dashboardPopout.terminal.showHere', 'Show here')}
      </Button>
    </div>
  )
}
