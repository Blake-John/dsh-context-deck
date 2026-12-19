/**
 * Legacy Context Deck preset row.
 *
 * V2 generated presets used this row to enforce tool/skill allowlists at
 * runtime. That implementation listened to global tool changes and is the
 * source of the multi-preset feedback loop, so it is intentionally removed.
 * Generated presets are migrated to YAML `tool-registry-native` /
 * `tool-skill` config plus the `dsh-context-deck/scenario` data row.
 */
export const name = 'context-deck-preset-legacy'
export const inject = []

export function apply(ctx, config) {
  if (config !== null && typeof config === 'object' && 'snapshot' in config) {
    ctx.logger?.warn?.('dsh-context-deck: legacy preset snapshot ignored; migrate this preset to V3')
  }
}
