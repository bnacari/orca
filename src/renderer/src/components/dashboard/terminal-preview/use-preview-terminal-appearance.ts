import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { ITheme, Terminal } from '@xterm/xterm'
import { composeActiveTerminalTheme } from '@/components/terminal-pane/appearance/terminal-appearance'
import { useSystemPrefersDark } from '@/hooks/theme/use-system-prefers-dark'
import { useForcedColorsPalette } from '@/hooks/theme/use-forced-colors-palette'
import { useEffectiveMacOptionAsAlt } from '@/lib/keyboard-layout/use-effective-mac-option-as-alt'
import {
  resolveEffectiveTerminalAppearance,
  terminalSettingsUnderForcedColors
} from '@/lib/terminal/appearance/terminal-theme'
import { useAppStore } from '@/store/index'
import { usePluginFontLoadKey } from '@/store/plugins/appearance/plugin-fonts'
import { buildPreviewAppearanceOptions } from '@/components/standalone-terminal/rendering/preview-terminal-options'
import { syncPreviewTerminalLigatures } from '@/components/standalone-terminal/rendering/preview-terminal-ligatures'

/** The preview terminal's theme and live appearance, applied without reconnecting the PTY. */
export function usePreviewTerminalAppearance(terminalRef: RefObject<Terminal | null>) {
  const settings = useAppStore((state) => state.settings)
  const terminalFontLoadKey = usePluginFontLoadKey(settings?.terminalFontFamily)
  const systemPrefersDark = useSystemPrefersDark()
  const macOptionAsAlt = useEffectiveMacOptionAsAlt(settings?.terminalMacOptionAsAlt)
  const forcedColors = useForcedColorsPalette()
  const settingsRef = useRef(settings)
  const macOptionAsAltRef = useRef(macOptionAsAlt)
  const {
    terminalTheme: composedTheme,
    terminalMode,
    terminalForcedColors
  } = useMemo(() => {
    if (!settings) {
      return { terminalTheme: null, terminalMode: 'dark' as const, terminalForcedColors: false }
    }
    const appearance = resolveEffectiveTerminalAppearance(settings, systemPrefersDark, forcedColors)
    const theme = composeActiveTerminalTheme(
      appearance.theme,
      terminalSettingsUnderForcedColors(settings, appearance)
    )
    return {
      terminalTheme: theme,
      terminalMode: appearance.mode,
      terminalForcedColors: appearance.forcedColors
    }
  }, [settings, systemPrefersDark, forcedColors])
  // Settings arrive as cloned snapshots; compare theme values before reconnecting.
  const retainTheme = useShallow((theme: ITheme | null) => theme)
  const terminalTheme = retainTheme(composedTheme)

  useLayoutEffect(() => {
    settingsRef.current = settings
    macOptionAsAltRef.current = macOptionAsAlt
  }, [settings, macOptionAsAlt])

  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) {
      return
    }
    Object.assign(
      terminal.options,
      buildPreviewAppearanceOptions(settings, macOptionAsAlt === 'true', terminalForcedColors)
    )
    syncPreviewTerminalLigatures(terminal, settings)
  }, [terminalRef, settings, terminalFontLoadKey, macOptionAsAlt, terminalForcedColors])

  return {
    settings,
    settingsRef,
    macOptionAsAltRef,
    terminalTheme,
    terminalMode,
    terminalForcedColors
  }
}
