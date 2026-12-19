/**
 * Context Deck default-scenario row.
 *
 * This row only carries the preset's default scenario snapshot in its config
 * (`prompt`, `disabledTools`, `disabledSkills`). Context Deck reads that
 * config when a session starts and copies it into the session record; the
 * preset never enforces it as a runtime restriction, so session edits remain
 * local and independent from the preset.
 */
export const name = 'context-deck-scenario'
export const inject = []

export function apply() {
  // The default scenario is loaded and applied by Context Deck Host.
}
