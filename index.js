/** Host half: declares the synced preferences; the Client half owns all behavior. */
import z from '@deepseek-ai/schemastery'

/**
 * Where the toggled terminal expands. Declared volatile so the value syncs to the
 * browser and stays editable on the plugin's Configure page without a remount.
 */
export const Config = z.object({
  position: z.union(['right', 'bottom']).default('right').volatile(),
  prewarm: z.boolean().default(false).volatile(),
  language: z.union(['auto', 'zh', 'en']).default('auto').volatile(),
})

/** The Client module registers the shortcut, the toggle behavior, and the configuration page. */
export function apply() {}
