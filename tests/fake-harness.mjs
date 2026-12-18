/** Small, dependency-free stand-ins for the DSH services Context Deck uses. */
import { ContextDeckHost } from '../index.js'

const SECTION_ORDERS = Object.freeze({
  HARNESS_IDENTITY: -1000,
  DEPLOYMENT_PERSONA_PREFIX: 0,
  PLAN_POLICY: 500,
  TEAM_POLICY: 600,
  PTC_ONLY: 800,
  FILE_REFERENCE: 900,
  TOOL_BASH: 1000,
  TOOL_PWSH: 1010,
  TOOL_READ: 1100,
  TOOL_WRITE: 1200,
  TOOL_EDIT: 1300,
  TOOL_APPLY_PATCH: 1350,
  TOOL_GLOB: 1400,
  TOOL_GREP: 1500,
  TOOL_JOBS: 1600,
  TOOL_PTY: 1700,
  TOOL_PTY_PANEL: 1710,
  TOOL_WEB_SEARCH: 2000,
  TOOL_WEB_FETCH: 2100,
  TOOL_LSP: 2200,
  TOOL_SESSION_QUERY: 2300,
  TOOL_GOAL: 2400,
  TOOL_SCHEDULE: 2500,
  TOOL_WORKFLOW: 2600,
  TOOL_RALPH: 2700,
  TOOL_SUBAGENT: 2800,
  TOOL_REPORT: 2900,
  TOOL_COMPUTER_USE: 3000,
  MCP_SERVERS: 3100,
  TOOLS_SDK: 5000,
  DELIVERABLE_FILE_REFERENCES: 9000,
  STRUCTURED_OUTPUT: 9900,
  HARNESS_SOURCE: 10000,
  WEB_SURFACE: 10100,
  DEPLOYMENT_PERSONA_SUFFIX: 10200,
})

export class FakeClock {
  constructor() { this.value = 1 }
  now() { return this.value++ }
}

class Emitter {
  constructor() { this.listeners = new Map() }
  on(name, fn) {
    const list = this.listeners.get(name) ?? []
    list.push(fn)
    this.listeners.set(name, list)
    return () => {
      const current = this.listeners.get(name) ?? []
      this.listeners.set(name, current.filter(item => item !== fn))
    }
  }
  async emit(name, ...args) {
    for (const fn of [...(this.listeners.get(name) ?? [])]) await fn(...args)
  }
  emitSync(name, ...args) {
    for (const fn of [...(this.listeners.get(name) ?? [])]) fn(...args)
  }
}

export class FakeStorage {
  constructor() {
    this.globals = new Map()
    this.tables = new Map()
  }
  async open(spec) {
    const globals = this.globals
    const tables = this.tables
    const tableValues = tables.get(spec.name) ?? new Map()
    tables.set(spec.name, tableValues)
    const storedGlobal = globals.has(spec.name) ? globals.get(spec.name) : undefined
    const globalValue = globals.has(spec.name)
      ? (spec.global?.schema ? spec.global.schema.parse(storedGlobal) : structuredClone(storedGlobal))
      : structuredClone(spec.global?.initial)
    return {
      name: spec.name,
      global: {
        get: () => structuredClone(globalValue),
        set: async (value) => {
          const stored = spec.global?.schema ? spec.global.schema.parse(value) : value
          globals.set(spec.name, structuredClone(stored))
        },
      },
      table: (tableName) => {
        const tableSpec = spec.tables[tableName]
        return {
          get: (key) => tableValues.has(key) ? structuredClone(tableValues.get(key)) : undefined,
          put: async (key, value) => {
            tableSpec?.valueSchema?.parse(value)
            tableValues.set(key, structuredClone(value))
          },
          delete: async (key) => tableValues.delete(key),
          entries: () => tableValues.entries(),
          get size() { return tableValues.size },
        }
      },
      close: async () => {},
    }
  }
}

function makeAgent(ctx, options) {
  const id = options.id
  const sessionMap = new Map()
  const session = {
    id,
    header: {
      id,
      createdAt: options.createdAt ?? id,
      cwd: '/tmp/workspace',
      isSeeded: options.isSeeded ?? false,
      ...(options.origin === undefined ? {} : { origin: options.origin }),
      ...(options.parentSession === undefined ? {} : { parentSession: options.parentSession }),
    },
    inheritedEventCount: options.inheritedEventCount ?? 0,
    snapshotEvents: (from = 0, to = undefined) => {
      const events = ctx._sessionEvents.get(id) ?? []
      return structuredClone(events.slice(from, to ?? events.length))
    },
  }
  const toolsDefs = ctx._toolDefs
  const toolState = new Map()
  const restrictions = new Set()
  const guards = new Set()
  const visibleTools = () => [...toolsDefs].filter((def) => {
    for (const entry of restrictions) {
      if (entry.deny?.has(def.name)) return false
      if (entry.allow !== undefined && !entry.allow.has(def.name)) return false
    }
    return true
  })
  const toolsScoped = {
    getAll: (scope) => {
      if (scope === undefined) return [...toolsDefs]
      if (scope !== agent) throw new Error('fake tools getAll received an unexpected scope')
      return visibleTools()
    },
    restrict: (filter) => {
      if (!Array.isArray(filter.deny) && !Array.isArray(filter.allow)) {
        throw new Error('fake tools.restrict requires deny or allow')
      }
      if (Array.isArray(filter.allow)) {
        const known = new Set(toolsDefs.map(def => def.name))
        const unknown = filter.allow.filter(name => !known.has(name))
        if (unknown.length > 0) {
          throw new Error(`tools.restrict() names unknown inherited tool${unknown.length > 1 ? 's' : ''} ${unknown.map(name => `"${name}"`).join(', ')}; known inherited tools: ${[...known].sort().join(', ')}`)
        }
      }
      const entry = {
        ...(Array.isArray(filter.deny) ? { deny: new Set(filter.deny) } : {}),
        ...(Array.isArray(filter.allow) ? { allow: new Set(filter.allow) } : {}),
      }
      restrictions.add(entry)
      return () => restrictions.delete(entry)
    },
    guard: (guard) => {
      guards.add(guard)
      return () => guards.delete(guard)
    },
  }
  const skillsBase = ctx._skillDefs
  const shadows = new Map()
  const skillsScoped = {
    register: (skill) => {
      if (shadows.has(skill.name)) {
        // The real registry first-wins within one layer.
        return () => {}
      }
      shadows.set(skill.name, skill)
      return () => { shadows.delete(skill.name) }
    },
    snapshot: async () => {
      const merged = new Map()
      for (const skill of skillsBase) merged.set(skill.name, { ...skill })
      for (const [name, shadow] of shadows) merged.set(name, { ...shadow })
      return {
        skills: [...merged.values()].sort((a, b) => a.name.localeCompare(b.name)),
        complete: true,
        skillNames: [...merged.keys()],
      }
    },
    get: async (name) => {
      if (shadows.has(name)) {
        const skill = shadows.get(name)
        return { ...skill, content: skill.content ?? '' }
      }
      const base = skillsBase.find(skill => skill.name === name)
      return base ? { ...base, content: base.content ?? '' } : undefined
    },
  }
  const toolsScopedForCtx = {
    getAll: (scope) => toolsScoped.getAll(scope),
    restrict: (filter) => toolsScoped.restrict(filter),
    guard: (guard) => toolsScoped.guard(guard),
  }
  const sections = []
  const baseSections = ctx._baseSections
  const systemPromptScoped = {
    section: (definition) => {
      const entry = { ...definition }
      sections.push(entry)
      return () => {
        const index = sections.indexOf(entry)
        if (index >= 0) sections.splice(index, 1)
      }
    },
    getSectionOrder: (name) => {
      const order = SECTION_ORDERS[name]
      if (order === undefined) throw new Error(`unknown prompt section order: ${String(name)}`)
      return order
    },
    assemble: async (context) => {
      ctx._promptContexts.push(context)
      const visible = toolsScoped.getAll(agent)
      const base = []
      for (const def of baseSections) {
        if (def.when !== undefined && !def.when(visible)) continue
        base.push({ name: def.name, order: def.order, text: def.text, ...(def.interpolate === false ? { interpolate: false } : {}) })
      }
      // DSH keeps a tool guidance section registered even while its tool is
      // filtered out; that section then renders empty. Reproduce that shape so
      // Context Deck's handling of unavailable guidance is exercised too.
      const visibleNames = new Set(visible.map(def => def.name))
      const guidanceSections = new Map()
      const guidanceText = def => typeof def.guidance === 'string'
        ? def.guidance
        : (typeof def.guidance?.text === 'string' ? def.guidance.text : '')
      for (const def of toolsDefs) {
        if (!def.guidance) continue
        const sectionName = typeof def.guidance === 'object' && typeof def.guidance.section === 'string' && def.guidance.section.length > 0
          ? def.guidance.section
          : `tool:${def.name}`
        let section = guidanceSections.get(sectionName)
        if (section === undefined) {
          section = { name: sectionName, defs: [] }
          guidanceSections.set(sectionName, section)
        }
        section.defs.push(def)
      }
      let guidanceIndex = 0
      for (const section of guidanceSections.values()) {
        const available = section.defs.find(def => visibleNames.has(def.name))
        base.push({
          name: section.name,
          order: 1000 + base.length + guidanceIndex,
          text: available === undefined ? '' : guidanceText(available),
        })
        guidanceIndex += 1
      }
      for (const entry of sections) {
        base.push({ name: entry.name, order: entry.order, text: typeof entry.text === 'function' ? entry.text(context) : entry.text, ...(entry.interpolate === false ? { interpolate: false } : {}) })
      }
      base.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      const variables = { who: 'world', missing: undefined }
      if (context.modelSelection !== undefined) variables.model = context.modelSelection.model
      const presentation = {
        sections: base,
        contexts: [{ name: 'workspace', order: 1, text: 'Workspace context.' }],
        variables,
      }
      let current = presentation
      const dispatch = [...(ctx._promptListeners.get(id) ?? [])]
      const run = async (index) => {
        if (index >= dispatch.length) return current
        return await dispatch[index](current, { ...context, scope: agent }, async () => {
          return await run(index + 1)
        })
      }
      const transformed = await run(0)
      return {
        ...transformed,
        sections: [...transformed.sections].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
        tools: visible.map(def => ({ name: def.name, description: def.description, parameters: def.parameters ?? { type: 'object' } })),
        systemUpdates: () => [],
      }
    },
  }
  const sessionProjections = {
    getProjections: (sess, keys) => {
      if (sess !== session) throw new Error('fake sessionProjections got another session')
      return { values: { inbox: ctx._inbox.get(id) ?? { 'next-turn': [], 'next-step': [] } } }
    },
  }
  const workingDirectory = {
    host: () => undefined,
    ensure: async () => '/tmp/workspace',
  }
  const agent = {
    id,
    session,
    model: {
      current: () => ({ provider: 'mock', model: 'mock-model', reasoningEffort: 'high' }),
    },
    ctx: {
      get: (service) => {
        if (service === 'tools') return toolsScopedForCtx
        if (service === 'skills') return skillsScoped
        if (service === 'systemPrompt') return systemPromptScoped
        if (service === 'workingDirectory') return workingDirectory
        return ctx.get(service)
      },
      on: (event, fn) => {
        if (event === 'system-prompt/assemble') {
          const list = ctx._promptListeners.get(id) ?? []
          list.push(fn)
          ctx._promptListeners.set(id, list)
          return () => ctx._promptListeners.set(id, (ctx._promptListeners.get(id) ?? []).filter(item => item !== fn))
        }
        return ctx.on(event, fn)
      },
    },
  }
  session._agent = agent
  ctx._inbox.set(id, { 'next-turn': [], 'next-step': [] })
  return agent
}

export async function createHarness(options = {}) {
  const emitter = new Emitter()
  const storage = options.storage ?? new FakeStorage()
  const toolDefs = [
    { name: 'read', description: 'Read files', parameters: { type: 'object', properties: { path: { type: 'string' } } }, guidance: 'Use read for files.' },
    { name: 'write', description: 'Write files', parameters: { type: 'object' } },
    { name: 'bash', description: 'Run shell commands', parameters: { type: 'object' }, guidance: 'Prefer bash for shell work.' },
    { name: 'web', description: 'Search the web', parameters: { type: 'object' } },
  ]
  const skillDefs = [
    { name: 'alpha', description: 'Alpha skill', invocation: { modelInvocable: true, userInvocable: true }, source: 'user', provider: 'fs', content: 'alpha body' },
    { name: 'beta', description: 'Beta skill', invocation: { modelInvocable: true, userInvocable: true }, source: 'user', provider: 'fs', content: 'beta body' },
    { name: 'gamma', description: 'Gamma skill', invocation: { modelInvocable: true, userInvocable: true }, source: 'bundled', provider: 'plugin', content: 'gamma body' },
  ]
  const baseSections = [
    ...(options.modelVariable === true
      ? [{ name: 'deployment:test', order: -50, text: 'You run on {{model}}.' }]
      : []),
    { name: 'core', order: 0, text: 'You are helpful. Hello {{who}}.' },
    { name: 'tail', order: 10200, text: 'Be brief.' },
  ]
  const ctx = {
    _toolDefs: toolDefs,
    _skillDefs: skillDefs,
    _baseSections: baseSections,
    _promptListeners: new Map(),
    _promptContexts: [],
    _inbox: new Map(),
    _sessionEvents: new Map(),
    _agents: new Map(),
    _rpc: null,
    _nextAgent: 1,
    logger: { warn() {} },
    on: (name, fn) => emitter.on(name, fn),
    effect: (fn) => {
      const cleanup = fn()
      return cleanup
    },
    inject: (_deps, callback) => callback(ctx),
    get: (service) => {
      if (service === 'tools') {
        return {
          getAll: (scope) => {
            if (scope === undefined) return [...toolDefs]
            if (scope !== null && typeof scope === 'object' && Array.isArray(scope._probeTools)) return [...scope._probeTools]
            if (scope !== null && typeof scope === 'object' && scope.ctx !== undefined) return scope.ctx.get('tools').getAll(scope)
            return [...toolDefs]
          },
        }
      }
      if (service === 'skills') {
        return {
          snapshot: async (options = {}) => {
            const scope = options?.scope
            if (scope !== null && typeof scope === 'object' && Array.isArray(scope._probeSkills)) {
              return { skills: scope._probeSkills.map(skill => ({ ...skill })), complete: true }
            }
            return {
              skills: skillDefs.map(skill => ({ ...skill })),
              complete: true,
            }
          },
          register: () => () => {},
        }
      }
      if (service === 'sessionProjections') return collection(sessionProjections)
      return undefined
    },
    connection: {
      rpc: {
        handle: (channel, handler) => {
          ctx._rpc = { channel, handler }
          return () => { if (ctx._rpc?.handler === handler) ctx._rpc = null }
        },
      },
    },
    storageDomain: storage,
    agents: {
      list: () => [...ctx._agents.values()],
      get: (id) => ctx._agents.get(String(id)),
      add: (agent) => { ctx._agents.set(String(agent.id), agent) },
      remove: (agent) => { ctx._agents.delete(String(agent.id)) },
    },
  }
  // sessionProjections needs to know about each agent session inbox; the
  // factory above belongs to one agent. Replace with a global resolver.
  const sessionProjections = {
    getProjections: (sess, keys) => ({ values: { inbox: ctx._inbox.get(String(sess.id)) ?? { 'next-turn': [], 'next-step': [] } } }),
  }
  function collection() { return sessionProjections }
  ctx._inbox = ctx._inbox ?? new Map()
  ctx.get = (service) => {
    if (service === 'sessionProjections') return sessionProjections
    if (service === 'tools') {
      return {
        getAll: (scope) => {
          if (scope === undefined) return [...toolDefs]
          if (scope !== null && typeof scope === 'object' && Array.isArray(scope._probeTools)) return [...scope._probeTools]
          if (scope !== null && typeof scope === 'object' && scope.ctx !== undefined) return scope.ctx.get('tools').getAll(scope)
          return [...toolDefs]
        },
      }
    }
    if (service === 'skills') {
      return {
        snapshot: async (options = {}) => {
          const scope = options?.scope
          if (scope !== null && typeof scope === 'object' && Array.isArray(scope._probeSkills)) {
            return { skills: scope._probeSkills.map(skill => ({ ...skill })), complete: true }
          }
          return { skills: skillDefs.map(skill => ({ ...skill })), complete: true }
        },
        register: () => () => {},
      }
    }
    if (service === 'agentPresets') return options.agentPresets
    if (service === 'pluginManager') return options.pluginManager
    if (service === 'hmr') return options.hmr === true ? {} : undefined
    if (service === 'agents') return ctx.agents
    if (service === 'storageDomain') return ctx.storageDomain
    return undefined
  }

  // Most behavior tests assume a profile with no groups. Pre-mark the stored
  // global as seeded/empty unless a test asks to exercise first-run defaults.
  if (!storage.globals.has('context_deck') && options.seedDefaults !== true) {
    storage.globals.set('context_deck', { groups: [], seeded: true })
  }
  const host = new ContextDeckHost(ctx, options.hostOptions)
  await host.start()
  const call = async (method, payload) => {
    if (ctx._rpc === null) throw new Error('no RPC channel')
    const response = await ctx._rpc.handler(method, payload)
    if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`)
    return response.value
  }
  const addAgent = (options = {}) => {
    const id = options.id ?? `session-${ctx._nextAgent++}`
    const agent = makeAgent(ctx, { ...options, id })
    ctx._agents.set(String(id), agent)
    if (options.events !== undefined) ctx._sessionEvents.set(id, options.events)
    return agent
  }
  const emitAgentCreated = async (agent) => { await emitter.emit('agent/created', { agent }) }
  const emitAgentDisposed = async (agent) => { await emitter.emit('agent/disposed', { agent }) }
  const emitSessionEvent = (agent, event) => {
    ctx._sessionEvents.set(agent.id, [...(ctx._sessionEvents.get(agent.id) ?? []), event])
    emitter.emitSync('session/event', agent.session, event)
  }
  return {
    ctx, host, storage, call, addAgent, emitAgentCreated, emitAgentDisposed, emitSessionEvent,
    // helpers
    toolDefs, skillDefs, baseSections,
  }
}
