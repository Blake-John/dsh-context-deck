/** Preset-scoped runtime for legacy generated presets. */
import {
  PRESET_CONTROL_VERSION, applyPresetPromptOverlay, parsePresetOverlayConfig,
  presetCustomSections, presetSkillShadows,
} from './lib/agent-preset.js'

export const name = 'context-deck-preset'
export const inject = ['tools', 'agents', 'systemPrompt', 'agentPresets']

/**
 * Legacy snapshots still apply their prompt and tool masks. V2 control
 * snapshots only carry the preset's default settings; the Host reads those
 * when a session starts, so this plugin must not permanently restrict tools or
 * skills at runtime.
 */
export function apply(ctx, config) {
  const snapshot = parsePresetOverlayConfig(config)
  if (snapshot.version === PRESET_CONTROL_VERSION) return
  applyLegacySnapshot(ctx, snapshot)
}

function applyLegacySnapshot(ctx, snapshot) {
  for (const section of presetCustomSections(snapshot)) ctx.systemPrompt.section(section)

  if (snapshot.disabledSkills.length > 0) {
    ctx.inject(['skills'], (skillCtx) => {
      const skills = skillCtx.get('skills')
      if (skills === undefined) return
      for (const shadow of presetSkillShadows(snapshot)) {
        try {
          skills.register(shadow)
        } catch (error) {
          ctx.logger?.warn?.(`context-deck preset: could not hide skill "${shadow.name}": ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    })
  }

  // Agent scopes are descendants of this preset scope, so this one listener
  // covers every Agent composed from the preset without copying the snapshot.
  // Session-level Context Deck listeners are prepended and therefore win when
  // both layers change the same section.
  ctx.on('system-prompt/assemble', async (assembly, _context, next) => {
    const base = await next()
    return applyPresetPromptOverlay(base, snapshot)
  })

  if (snapshot.disabledTools.length === 0) return

  // A restriction on the preset context would only mask inherited tools and
  // would not hide tools registered by the preset's sibling plugins. Apply the
  // mask on each Agent context so it covers the complete inherited tool set.
  const masks = new Map()
  const owns = (agent) => ctx.agentPresets.composedPreset(agent.ctx) === snapshot.presetId
  const attach = (agent) => {
    if (masks.has(agent) || !owns(agent)) return
    const tools = agent.ctx.get('tools')
    if (tools === undefined) return
    try {
      masks.set(agent, tools.restrict({ deny: snapshot.disabledTools }))
    } catch (error) {
      ctx.logger?.warn?.(`context-deck preset: could not restrict tools for ${String(agent.id)}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const detach = (agent) => {
    const dispose = masks.get(agent)
    if (dispose === undefined) return
    masks.delete(agent)
    try { dispose() } catch { /* the Agent may already be disposing */ }
  }
  const syncAgent = (session) => {
    const agent = ctx.agents.get(session.id)
    if (agent === undefined) return
    if (owns(agent)) attach(agent)
    else detach(agent)
  }

  ctx.on('agent/created', ({ agent }) => {
    attach(agent)
    return undefined
  }, { global: true })
  ctx.on('agent/disposed', ({ agent }) => { detach(agent) }, { global: true })
  ctx.on('session/event', (session, event) => {
    if (event.type === 'agent-preset/selected') syncAgent(session)
  }, { global: true })
  ctx.effect(() => {
    for (const agent of ctx.agents.list()) attach(agent)
    return () => {
      for (const dispose of masks.values()) {
        try { dispose() } catch { /* best effort */ }
      }
      masks.clear()
    }
  }, 'context-deck preset: tool masks')
}
