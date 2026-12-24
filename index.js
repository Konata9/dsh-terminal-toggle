/** Host half: declares the synced preferences; the Client half owns all behavior. */
import z from '@deepseek-ai/schemastery'

/**
 * The terminal always toggles as a floating panel at the bottom of the window;
 * DSH's right sidebar and its terminal are native UI and not part of this
 * plugin. Both fields are volatile so they sync to the browser and stay
 * editable on the Configure page without a remount.
 */
export const Config = z.object({
  prewarm: z.boolean().default(false).volatile(),
  language: z.union(['auto', 'zh', 'en']).default('auto').volatile(),
})

/** The Client module registers the panel shortcuts, toggle behavior, and configuration page. */
export function apply(ctx) {
  void ctx
}
