/** Preset-scoped runtime that enforces one Context Deck policy. */
import {
  PRESET_CONTROL_VERSION, applyPresetPromptOverlay, parsePresetOverlayConfig,
  presetCustomSections, presetSkillShadows,
} from './lib/agent-preset.js'

export const name = 'context-deck-preset'
export const inject = ['tools', 'agents', 'systemPrompt', 'agentPresets']

/** Apply a legacy prompt snapshot or a V2 configured tool/skill capability set. */
export function apply(ctx, config) {
  const snapshot = parsePresetOverlayConfig(config)
  if (snapshot.version === PRESET_CONTROL_VERSION) {
    applyAllowlist(ctx, snapshot)
    return
  }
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

function unknownToolNames(error) {
  const message = error instanceof Error ? error.message : String(error)
  const match = /names unknown inherited tool(?:s)? (.+?);/.exec(message)
  if (match === null) return null
  const names = [...match[1].matchAll(/"([^"]+)"/g)].map(item => item[1])
  return names.length === 0 ? null : new Set(names)
}

function applyAllowlist(ctx, snapshot) {
  const allowedTools = new Set(snapshot.allowedTools)
  const allowedSkills = new Set(snapshot.allowedSkills)
  const toolStates = new Map()
  const skillShadows = new Map()
  let disposed = false
  let toolsRefreshing = false
  let toolsRefreshQueued = false
  let skillsService
  let skillsRefreshing = false
  let skillsRefreshQueued = false

  const owns = (agent) => {
    try {
      return ctx.agentPresets.composedPreset(agent.ctx) === snapshot.presetId
    } catch {
      return false
    }
  }

  const applyToolRestriction = (agent, state) => {
    if (state.restriction !== null) {
      try { state.restriction() } catch { /* already disposed with the Agent */ }
      state.restriction = null
    }
    const tools = agent.ctx.get('tools')
    if (tools === undefined) return
    let wanted = [...allowedTools]
    for (let attempt = 0; attempt < 32; attempt += 1) {
      try {
        state.restriction = tools.restrict({ allow: wanted })
        return
      } catch (error) {
        const unknown = unknownToolNames(error)
        if (unknown === null) {
          ctx.logger?.warn?.(`context-deck preset: could not allowlist tools for ${String(agent.id)}: ${error instanceof Error ? error.message : String(error)}`)
          return
        }
        const next = wanted.filter(name => !unknown.has(name))
        if (next.length === wanted.length) return
        wanted = next
      }
    }
  }

  const refreshTools = () => {
    if (disposed) return
    toolsRefreshing = true
    try {
      for (const [agent, state] of toolStates) {
        if (!owns(agent)) {
          detachAgent(agent)
          continue
        }
        applyToolRestriction(agent, state)
      }
    } finally {
      toolsRefreshing = false
    }
  }

  const scheduleToolsRefresh = () => {
    if (toolsRefreshing || toolsRefreshQueued) return
    toolsRefreshQueued = true
    queueMicrotask(() => {
      toolsRefreshQueued = false
      refreshTools()
    })
  }

  const attachAgent = (agent) => {
    if (disposed || toolStates.has(agent) || !owns(agent)) return
    const tools = agent.ctx.get('tools')
    if (tools === undefined) return
    let guard = null
    try {
      guard = tools.guard((exec) => {
        if (exec !== null && typeof exec === 'object' && allowedTools.has(exec.name)) return undefined
        const toolName = exec !== null && typeof exec === 'object' ? String(exec.name) : ''
        return `Tool "${toolName}" is not allowed by this Agent Preset.`
      })
    } catch (error) {
      ctx.logger?.warn?.(`context-deck preset: could not guard tools for ${String(agent.id)}: ${error instanceof Error ? error.message : String(error)}`)
    }
    const state = { guard, restriction: null }
    toolStates.set(agent, state)
    applyToolRestriction(agent, state)
  }

  const detachAgent = (agent) => {
    const state = toolStates.get(agent)
    if (state === undefined) return
    toolStates.delete(agent)
    try { if (typeof state.restriction === 'function') state.restriction() } catch { /* best effort */ }
    try { if (typeof state.guard === 'function') state.guard() } catch { /* best effort */ }
  }

  const syncAgents = (session) => {
    const agent = ctx.agents.get(session.id)
    if (agent === undefined) return
    if (owns(agent)) attachAgent(agent)
    else detachAgent(agent)
    scheduleSkillsRefresh()
  }

  ctx.on('tools/change', scheduleToolsRefresh, { global: true })
  ctx.on('agent/created', ({ agent }) => {
    attachAgent(agent)
    scheduleSkillsRefresh()
    return undefined
  }, { global: true })
  ctx.on('agent/disposed', ({ agent }) => {
    detachAgent(agent)
    scheduleSkillsRefresh()
  }, { global: true })
  ctx.on('session/event', (session, event) => {
    if (event.type === 'agent-preset/selected') syncAgents(session)
  }, { global: true })

  const skillLookup = async (agent) => {
    const lookup = { scope: agent }
    const wd = ctx.get('workingDirectory')
    if (wd !== undefined) {
      try {
        const host = wd.host(agent.session)
        if (host !== undefined) {
          lookup.cwd = host.cwd
          lookup.host = host.id
        } else if (typeof wd.ensure === 'function') {
          lookup.cwd = await wd.ensure(agent)
        }
      } catch { /* fall back to the session header */ }
    }
    if (lookup.cwd === undefined && typeof agent.session?.header?.cwd === 'string') {
      lookup.cwd = agent.session.header.cwd
    }
    return lookup
  }

  const registerSkillShadow = (name) => {
    if (skillsService === undefined || skillShadows.has(name)) return
    try {
      const dispose = skillsService.register({
        name,
        description: `Excluded by this Agent Preset's skill allowlist (${name}).`,
        content: '',
        source: 'runtime',
        provider: 'context-deck',
        invocation: { modelInvocable: false, userInvocable: false },
      })
      skillShadows.set(name, typeof dispose === 'function' ? dispose : () => {})
    } catch (error) {
      ctx.logger?.warn?.(`context-deck preset: could not filter skill "${name}": ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const refreshSkills = async () => {
    if (disposed || skillsService === undefined) return
    skillsRefreshing = true
    const targets = new Set()
    try {
      for (const agent of ctx.agents.list()) {
        if (!owns(agent)) continue
        try {
          const lookup = await skillLookup(agent)
          const snapshot = await skillsService.snapshot(lookup)
          for (const skill of snapshot?.skills ?? []) {
            const visible = skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true
            if (visible && !allowedSkills.has(skill.name)) targets.add(skill.name)
          }
        } catch (error) {
          ctx.logger?.warn?.(`context-deck preset: could not read skills for ${String(agent.id)}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    } finally {
      skillsRefreshing = false
    }
    for (const name of targets) registerSkillShadow(name)
  }

  const scheduleSkillsRefresh = () => {
    if (disposed || skillsService === undefined || skillsRefreshing || skillsRefreshQueued) return
    skillsRefreshQueued = true
    queueMicrotask(() => {
      skillsRefreshQueued = false
      void refreshSkills()
    })
  }

  const disposeSkills = () => {
    for (const dispose of skillShadows.values()) {
      try { dispose() } catch { /* best effort */ }
    }
    skillShadows.clear()
  }

  ctx.inject(['skills'], (skillCtx) => {
    skillsService = skillCtx.get('skills')
    if (skillsService === undefined) return
    skillCtx.on('skills/change', scheduleSkillsRefresh, { global: true })
    scheduleSkillsRefresh()
    skillCtx.effect(() => () => {
      skillsService = undefined
      disposeSkills()
    }, 'context-deck preset: skill allowlist')
  })

  ctx.effect(() => {
    for (const agent of ctx.agents.list()) attachAgent(agent)
    scheduleToolsRefresh()
    scheduleSkillsRefresh()
    return () => {
      disposed = true
      for (const agent of [...toolStates.keys()]) detachAgent(agent)
      disposeSkills()
    }
  }, 'context-deck preset: allowlists')
}
