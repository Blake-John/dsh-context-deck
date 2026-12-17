/**
 * Context Deck — host plane.
 *
 * One per-session overlay controls tools, skills, and system-prompt sections.
 * The browser talks to this plugin through `connection.rpc` on `/context-deck`.
 * All state is owned here; the client only renders snapshots and sends intents.
 */
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  BUILTIN_GROUPS, TIMINGS, addPromptOrderItem, clearSection, cloneConfig, cloneRecord, createRecord,
  customSectionName, desiredConfig, groupState, isCustomSectionName, isPlainObject,
  normalizeGroups, normalizeRecord, normalizeScenarios, removeCustomSection, removePromptOrderItem, sameConfig, schemaFor,
  setPromptOrder, setSectionDisabled, setSectionOverride, setSkillEnabled, setToolEnabled, sortedStrings,
  upsertCustomSection,
} from './lib/state.js'
import { errorMessage, interpolateText, renderContexts, renderSections } from './lib/prompt.js'
import { arrangeCustomOrder, initialBlockOrder } from './lib/order.js'

export const name = 'context-deck'
export const inject = ['agents', 'connection', 'storageDomain']

const CHANNEL = '/context-deck'
const BYPASS = Symbol('context-deck.preview-bypass')

// DSH assigns fixed prompt positions to tool, team, plan, PTC, and MCP
// prompts. These fallbacks mirror the current DSH release; the live
// SystemPrompt service is queried first so version changes are respected.
const TOOL_PROMPT_ORDER_FALLBACKS = Object.freeze({
  PLAN_POLICY: 500,
  TEAM_POLICY: 600,
  PTC_ONLY: 800,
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
  STRUCTURED_OUTPUT: 9900,
})

const MCP_RESOURCE_TOOLS = Object.freeze([
  'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource',
])
const TEAM_TOOLS = Object.freeze([
  'team_task_create', 'team_task_list', 'team_task_get', 'team_task_update',
])
const TIMELINE_TOOLS = Object.freeze([
  'timeline_tree', 'timeline_tasks', 'timeline_pull', 'timeline_read', 'timeline_reply',
])
const FREE_SEARCH_TOOLS = Object.freeze([
  'web_search', 'web_fetch', 'platform_search', 'advanced_search', 'multi_search',
  'research', 'cache_search', 'domain_search', 'scholar_fulltext', 'scholar_citations',
])

function collectToolPromptOrders(systemPrompt) {
  const orders = new Set()
  const getOrder = systemPrompt !== undefined && systemPrompt !== null
    && typeof systemPrompt.getSectionOrder === 'function'
    ? systemPrompt.getSectionOrder.bind(systemPrompt)
    : null
  for (const [key, fallback] of Object.entries(TOOL_PROMPT_ORDER_FALLBACKS)) {
    let value = fallback
    if (getOrder !== null) {
      try {
        const current = getOrder(key)
        if (typeof current === 'number' && Number.isFinite(current)) value = current
      } catch { /* keep the built-in fallback when this DSH lacks the key */ }
    }
    if (typeof value === 'number' && Number.isFinite(value)) orders.add(value)
  }
  return orders
}

function mcpToolOwners(server, toolNames) {
  const owners = new Set()
  const prefix = `mcp__${server}__`
  for (const name of toolNames ?? []) {
    if (typeof name === 'string' && name.startsWith(prefix)) owners.add(name)
  }
  return owners
}

/**
 * Return the tools a known DSH tool/MCP prompt section belongs to. A returned
 * empty Set still marks the section as a tool prompt; `null` means no rule
 * applies. Explicit ToolDefinition guidance remains authoritative outside this
 * helper.
 */
function knownToolPromptOwners(sectionName, context) {
  if (sectionName === 'mcp-resource-servers') return new Set(MCP_RESOURCE_TOOLS)
  if (sectionName.startsWith('mcp:')) return mcpToolOwners(sectionName.slice(4), context.toolNames)
  if (sectionName.startsWith('team:')) return new Set(TEAM_TOOLS)
  if (sectionName.startsWith('timeline:')) return new Set(TIMELINE_TOOLS)
  if (sectionName.startsWith('free-search:')) return new Set(FREE_SEARCH_TOOLS)
  if (sectionName.startsWith('plan:')) return new Set(['exit_plan_mode'])
  if (sectionName === 'tools:ptc-only' || sectionName === 'tools:sdk') return new Set(['run_code'])
  if (sectionName.startsWith('computer-use:') || sectionName.startsWith('browser-use:')) return new Set()
  // MCP connectors can register a server-named prompt section at the MCP
  // section order (for example `notion` rather than `mcp:notion`).
  const connectorOwners = mcpToolOwners(sectionName, context.toolNames)
  if (connectorOwners.size > 0) return connectorOwners
  return null
}

const DOMAIN_SPEC = {
  name: 'context_deck',
  version: 1,
  global: {
    schema: schemaFor((value) => {
      if (!isPlainObject(value)) throw new Error('context_deck global must be an object')
      const savedGroups = value.savedGroups === undefined || value.savedGroups === null
        ? null
        : normalizeGroups(value.savedGroups, 'context_deck global.savedGroups')
      if (value.savedAt !== undefined && value.savedAt !== null && typeof value.savedAt !== 'string') {
        throw new Error('context_deck global.savedAt must be a string or null')
      }
      return {
        groups: normalizeGroups(value.groups),
        // Global writes from older builds carry only `groups`; treat those as
        // already seeded so upgrading never overwrites a user's own groups.
        seeded: value.seeded !== false,
        savedGroups,
        savedAt: savedGroups === null ? null : (typeof value.savedAt === 'string' ? value.savedAt : null),
        scenarios: normalizeScenarios(value.scenarios),
      }
    }),
    // Never-written profiles get an explicit first-run seed in initializeStorage.
    initial: { groups: [], seeded: false, savedGroups: null, savedAt: null, scenarios: [] },
  },
  tables: {
    sessions: {
      valueSchema: schemaFor(value => normalizeRecord(value)),
    },
  },
}

class DeckError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

function fail(code, message) {
  throw new DeckError(code, message)
}

function objectPayload(payload) {
  if (!isPlainObject(payload)) fail('BAD_REQUEST', 'A JSON object payload is required')
  return payload
}

function text(value, label, { allowEmpty = false, max = 200_000 } = {}) {
  if (typeof value !== 'string') fail('BAD_REQUEST', `${label} must be a string`)
  if (!allowEmpty && value.trim().length === 0) fail('BAD_REQUEST', `${label} must not be empty`)
  if (value.length > max) fail('BAD_REQUEST', `${label} exceeds ${max} characters`)
  return value
}

function boolean(value, label) {
  if (typeof value !== 'boolean') fail('BAD_REQUEST', `${label} must be a boolean`)
  return value
}

function finiteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('BAD_REQUEST', `${label} must be a finite number`)
  return value
}

function sessionIdOf(payload) {
  const sessionId = payload.sessionId
  if (typeof sessionId !== 'string' || sessionId.length === 0) fail('BAD_REQUEST', 'sessionId is required')
  return sessionId
}

function groupIdOf(payload) {
  if (typeof payload.groupId !== 'string' || payload.groupId.length === 0) fail('BAD_REQUEST', 'groupId is required')
  return payload.groupId
}

function timestamp() {
  return new Date().toISOString()
}

function sectionMap(sections) {
  const map = new Map()
  for (const section of sections ?? []) {
    if (section.retire) continue
    if (isCustomSectionName(section.name)) continue
    map.set(section.name, section)
  }
  return map
}

class AgentController {
  constructor(host, agent, record) {
    this.host = host
    this.agent = agent
    this.record = record
    this.userQueued = false
    this.disposed = false
    this.toolDispose = null
    this.skillShadows = new Map()
    this.customSections = []
    this.promptDispose = null
    this.toolCache = new Map()
    this.toolNameCache = new Set()
    this.guidanceCache = new Map()
    this.lastErrors = []
  }

  get id() {
    return String(this.agent.session.id)
  }

  start() {
    this.promptDispose = this.agent.ctx.on('system-prompt/assemble', this.onAssemble)
    this.syncActiveEffects()
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const dispose of [this.promptDispose, this.toolDispose]) {
      try { if (typeof dispose === 'function') dispose() } catch { /* teardown is best-effort */ }
    }
    this.promptDispose = null
    this.toolDispose = null
    for (const dispose of this.skillShadows.values()) {
      try { if (typeof dispose === 'function') dispose() } catch { /* best-effort */ }
    }
    this.skillShadows.clear()
    this.disposeCustomSections()
  }

  setErrors(errors) {
    this.lastErrors = errors
  }

  syncActiveEffects() {
    if (this.disposed) return
    const errors = []
    this.syncToolRestriction(errors)
    this.syncSkillShadows(errors)
    this.syncCustomSections(errors)
    this.lastErrors = errors
  }

  syncToolRestriction(errors) {
    if (typeof this.toolDispose === 'function') {
      try { this.toolDispose() } catch (error) { errors.push(`tools: ${errorMessage(error)}`) }
    }
    this.toolDispose = null
    const names = this.record.active.disabledTools
    if (names.length === 0) return
    const tools = this.agent.ctx.get('tools')
    if (tools === undefined) return
    try {
      this.toolDispose = tools.restrict({ deny: names })
    } catch (error) {
      errors.push(`tools.restrict: ${errorMessage(error)}`)
      this.host.warn(`restricting tools for ${this.id} failed: ${errorMessage(error)}`)
    }
  }

  syncSkillShadows(errors) {
    const skills = this.agent.ctx.get('skills')
    const wanted = new Set(this.record.active.disabledSkills)
    for (const [skillName, dispose] of [...this.skillShadows.entries()]) {
      if (wanted.has(skillName)) continue
      try { dispose() } catch (error) { errors.push(`skills(${skillName}): ${errorMessage(error)}`) }
      this.skillShadows.delete(skillName)
    }
    if (wanted.size === 0) return
    if (skills === undefined) {
      errors.push('skills registry is unavailable for this session')
      return
    }
    for (const skillName of wanted) {
      if (this.skillShadows.has(skillName)) continue
      const meta = this.record.skillCache[skillName] ?? {}
      const description = typeof meta.description === 'string' && meta.description.trim().length > 0
        ? meta.description
        : `Disabled in this session (${skillName}).`
      try {
        const dispose = skills.register({
          name: skillName,
          description,
          ...(typeof meta.whenToUse === 'string' ? { whenToUse: meta.whenToUse } : {}),
          content: '',
          source: typeof meta.source === 'string' ? meta.source : 'runtime',
          provider: 'context-deck',
          invocation: { modelInvocable: false, userInvocable: false },
        })
        this.skillShadows.set(skillName, typeof dispose === 'function' ? dispose : () => {})
      } catch (error) {
        errors.push(`skills.register(${skillName}): ${errorMessage(error)}`)
        this.host.warn(`shadowing skill "${skillName}" for ${this.id} failed: ${errorMessage(error)}`)
      }
    }
  }

  disposeCustomSections() {
    for (const dispose of this.customSections) {
      try { if (typeof dispose === 'function') dispose() } catch { /* best-effort */ }
    }
    this.customSections = []
  }

  syncCustomSections(errors) {
    this.disposeCustomSections()
    const systemPrompt = this.agent.ctx.get('systemPrompt')
    if (systemPrompt === undefined) return
    for (const item of this.record.active.prompt.custom) {
      const id = item.id
      try {
        const dispose = systemPrompt.section({
          name: customSectionName(id),
          order: item.order,
          text: () => {
            const current = this.record.active.prompt.custom.find(section => section.id === id)
            if (current === undefined || current.disabled) return ''
            return current.text
          },
          interpolate: item.interpolate === true,
        })
        this.customSections.push(typeof dispose === 'function' ? dispose : () => {})
      } catch (error) {
        errors.push(`systemPrompt.section(${item.title || id}): ${errorMessage(error)}`)
        this.host.warn(`registering custom prompt section "${id}" for ${this.id} failed: ${errorMessage(error)}`)
      }
    }
  }

  onAssemble = async (assembly, context, next) => {
    const base = await next()
    if (this.disposed) return base
    if (context !== null && typeof context === 'object' && context[BYPASS] === true) return base
    if (context !== null && typeof context === 'object' && context.scope !== undefined && context.scope !== this.agent) return base
    const config = this.record.active
    const disabled = new Set(config.prompt.disabled)
    const overrides = config.prompt.overrides
    const order = config.prompt.order
    if (disabled.size === 0 && Object.keys(overrides).length === 0 && !Array.isArray(order)) return base
    let guidance
    const guidanceMap = () => {
      if (guidance === undefined) guidance = this.host.guidanceContext(this)
      return guidance
    }
    let sections = base.sections.map((section) => {
      if (section.retire || isCustomSectionName(section.name)) return section
      if (disabled.has(section.name)) return { ...section, text: '' }
      const override = overrides[section.name]
      if (override !== undefined) {
        // A tool's guidance section stays registered but renders empty while the
        // tool is unavailable. Do not let a stored overriding text resurrect it.
        if (typeof section.text === 'string' && section.text.trim().length === 0
          && this.host.classifyGuidanceSection(section.name, guidanceMap(), section.order) !== null) {
          return section
        }
        return { ...section, text: override.text, interpolate: override.interpolate === true }
      }
      return section
    })
    if (Array.isArray(order)) {
      const map = guidanceMap()
      const entries = sections.map((section) => {
        if (isCustomSectionName(section.name)) {
          return { name: section.name, category: 'custom', guidanceGroupId: null, nativeOrder: section.order }
        }
        const info = this.host.classifyGuidanceSection(section.name, map, section.order)
        return {
          name: section.name,
          category: info === null ? 'base' : 'guidance',
          guidanceGroupId: info === null ? null : info.guidanceGroupId,
          nativeOrder: section.order,
        }
      })
      const arranged = arrangeCustomOrder(entries, order)
      const ranks = new Map(arranged.order.map((name, index) => [name, index]))
      sections = sections.map((section) => {
        const rank = ranks.get(section.name)
        return rank === undefined ? section : { ...section, order: rank }
      })
    }
    return { ...base, sections }
  }

  handleSessionEvent(event) {
    if (event.type === 'agent/inbox/spliced') {
      const inserted = Array.isArray(event.data?.inserted) ? event.data.inserted : []
      if (inserted.some(message => message?.source?.kind === 'user')) this.userQueued = true
      return
    }
    if (event.type === 'turn/start') {
      if (this.record.pending !== null && this.host.hasQueuedUserMessage(this)) this.applyPendingNow()
      this.userQueued = false
    }
  }

  applyPendingNow() {
    if (this.record.pending === null || this.disposed) return false
    const next = normalizeRecord({
      ...cloneRecord(this.record),
      active: cloneConfig(this.record.pending),
      pending: null,
    })
    this.record = next
    this.syncActiveEffects()
    this.host.noteAsyncPersist(this.id, next)
    return true
  }

  /** Capture the current visible tool declarations in the shape prompt providers read from a ToolStep. */
  previewToolStep() {
    const tools = this.agent.ctx.get('tools')
    if (tools === undefined) return undefined
    try {
      const declarations = [...tools.getAll(this.agent)]
      const byName = new Map(declarations.map(definition => [definition.name, definition]))
      return {
        agent: this.agent,
        declarations,
        declares: definition => byName.get(definition?.name) === definition,
      }
    } catch {
      return undefined
    }
  }

  /**
   * Build the same assembly context the agent loop uses: a model selection
   * (for `{{model}}` and related variables), the Agent itself, and the tool
   * declarations that would be offered now. Without these, deployment prompt
   * sections that interpolate variables cannot render in the preview or during
   * prompt-edit validation.
   */
  assembleContext(extra = {}) {
    const agent = this.agent
    const context = { agent, session: agent.session, scope: agent }
    try {
      const selection = agent.model?.current?.()
      if (selection !== undefined) context.modelSelection = selection
    } catch { /* the session projection and agent options are fallbacks */ }
    if (context.modelSelection === undefined) {
      try {
        const snapshot = this.host.ctx.get('sessionProjections')?.getProjections?.(agent.session, ['modelSelection'])
        const selection = snapshot?.values?.modelSelection
        const fallback = selection?.next ?? selection?.lastUsed
        if (fallback !== undefined && fallback !== null) context.modelSelection = fallback
      } catch { /* no projection available */ }
    }
    const toolStep = this.previewToolStep()
    if (toolStep !== undefined) context.toolStep = toolStep
    return { ...context, ...extra }
  }

  async skillSnapshot(signal) {
    const skills = this.agent.ctx.get('skills')
    if (skills === undefined) return null
    return await skills.snapshot(await this.skillLookup(signal))
  }

  async skillLookup(signal) {
    const lookup = { scope: this.agent }
    const wd = this.host.ctx.get('workingDirectory')
    if (wd !== undefined) {
      try {
        const host = wd.host(this.agent.session)
        if (host !== undefined) {
          lookup.cwd = host.cwd
          lookup.host = host.id
        } else {
          lookup.cwd = await wd.ensure(this.agent, signal)
        }
      } catch (error) {
        this.host.warn(`resolving working directory for skills in ${this.id} failed: ${errorMessage(error)}`)
      }
    }
    if (lookup.cwd === undefined && typeof this.agent.session.header.cwd === 'string') lookup.cwd = this.agent.session.header.cwd
    if (signal !== undefined) lookup.signal = signal
    return lookup
  }

  visibleToolDefinitions() {
    const tools = this.agent.ctx.get('tools')
    if (tools === undefined) return []
    try { return [...tools.getAll(this.agent)] } catch (error) { this.host.warn(`listing tools for ${this.id} failed: ${errorMessage(error)}`); return [] }
  }
}

class ContextDeckHost {
  constructor(ctx) {
    this.ctx = ctx
    this.domain = null
    this.sessionsTable = null
    this.groups = []
    this.savedGroups = null
    this.savedAt = null
    this.scenarios = []
    this.ready = null
    this.controllers = new Map()
    this.setupPending = new Map()
    this.sessionLocks = new Map()
    this.globalLock = Promise.resolve()
    this.disposed = false
  }

  warn(message) {
    try { this.ctx.logger?.warn?.(`context-deck: ${message}`) } catch { /* logging must never break a session */ }
  }

  /**
   * Collect the tool definitions that claim a prompt guidance section, in the
   * shape Context Deck needs to classify prompt sections and derive guidance
   * groups from the user's global tool groups.
   */
  guidanceContext(controller, globalTools = undefined) {
    const sectionTools = new Map()
    const toolNames = new Set()
    const addDefinition = (definition) => {
      if (definition === null || typeof definition !== 'object') return
      const name = definition.name
      if (typeof name !== 'string' || name.length === 0) return
      toolNames.add(name)
      const guidance = definition.guidance
      if (guidance === undefined || guidance === null) return
      const section = typeof guidance === 'object' && typeof guidance.section === 'string' && guidance.section.length > 0
        ? guidance.section
        : `tool:${name}`
      const owners = sectionTools.get(section) ?? new Set()
      owners.add(name)
      sectionTools.set(section, owners)
      const cached = controller.guidanceCache.get(section) ?? new Set()
      cached.add(name)
      controller.guidanceCache.set(section, cached)
    }
    for (const definition of controller.visibleToolDefinitions()) addDefinition(definition)
    if (Array.isArray(globalTools)) {
      for (const definition of globalTools) addDefinition(definition)
    } else {
      try {
        for (const definition of this.ctx.get('tools')?.getAll() ?? []) addDefinition(definition)
      } catch { /* the visible tool set still provides a useful map */ }
    }
    for (const [section, owners] of controller.guidanceCache) {
      const merged = sectionTools.get(section) ?? new Set()
      for (const owner of owners) {
        merged.add(owner)
        toolNames.add(owner)
      }
      sectionTools.set(section, merged)
    }
    for (const name of controller.toolNameCache) toolNames.add(name)
    for (const name of toolNames) controller.toolNameCache.add(name)

    const toolGroupIds = []
    const groupsByTool = new Map()
    for (const group of this.groups) {
      if (group.kind !== 'tool') continue
      toolGroupIds.push(group.id)
      for (const member of group.members) {
        const list = groupsByTool.get(member) ?? []
        list.push(group.id)
        groupsByTool.set(member, list)
      }
    }
    let systemPrompt
    try { systemPrompt = controller.agent.ctx.get('systemPrompt') } catch { systemPrompt = undefined }
    return {
      sectionTools,
      groupsByTool,
      toolGroupIds,
      toolNames,
      toolPromptOrders: collectToolPromptOrders(systemPrompt),
    }
  }

  /**
   * Classify a prompt section as tool/MCP guidance. A recorded tool guidance
   * section is authoritative; known DSH tool-prompt names and positions cover
   * prompts registered outside ToolDefinition.guidance; `tool:<name>` remains
   * the fallback for legacy raw sections and for dormant entries whose tool
   * metadata was lost.
   * @param {string} sectionName
   * @param {object} context
   * @param {number|null} [sectionOrder] Native prompt order for this section.
   * @returns {{ category: 'guidance', origin: 'tool', guidanceGroupId: string, guidanceGroupIds: string[] } | null}
   */
  classifyGuidanceSection(sectionName, context, sectionOrder = null) {
    if (typeof sectionName !== 'string' || sectionName.length === 0 || isCustomSectionName(sectionName)) return null
    let owners = context.sectionTools.get(sectionName)
    if (owners === undefined || owners.size === 0) {
      const knownOwners = knownToolPromptOwners(sectionName, context)
      if (knownOwners !== null) {
        owners = knownOwners
      } else if (sectionName.startsWith('tool:') && sectionName.length > 5) {
        owners = new Set([sectionName.slice(5)])
      } else if (typeof sectionOrder === 'number' && Number.isFinite(sectionOrder)
        && context.toolPromptOrders !== undefined && context.toolPromptOrders.has(sectionOrder)) {
        // DSH reserves these positions for tool, team, plan, PTC, and MCP
        // prompts. A section there is not part of the basic system prompt even
        // when its name does not follow the tool:* convention.
        const server = sectionName.startsWith('mcp:') ? sectionName.slice(4) : sectionName
        owners = mcpToolOwners(server, context.toolNames)
      } else {
        return null
      }
    }
    const groupIds = []
    for (const owner of owners) {
      for (const groupId of context.groupsByTool.get(owner) ?? []) {
        if (!groupIds.includes(groupId)) groupIds.push(groupId)
      }
    }
    groupIds.sort((a, b) => context.toolGroupIds.indexOf(a) - context.toolGroupIds.indexOf(b))
    const guidanceGroupId = groupIds.length === 0 ? 'ungrouped' : (groupIds.length === 1 ? groupIds[0] : 'shared')
    return { category: 'guidance', origin: 'tool', guidanceGroupId, guidanceGroupIds: groupIds }
  }

  /** Collect current present base/guidance sections and the desired custom sections as order entries. */
  async currentOrderEntries(controller, config) {
    const entries = []
    const systemPrompt = controller.agent.ctx.get('systemPrompt')
    let base
    if (systemPrompt !== undefined) {
      try { base = await systemPrompt.assemble(controller.assembleContext({ [BYPASS]: true })) } catch { base = undefined }
    }
    const guidance = this.guidanceContext(controller)
    if (base !== undefined) {
      for (const section of base.sections) {
        if (section.retire || isCustomSectionName(section.name)) continue
        const info = this.classifyGuidanceSection(section.name, guidance, section.order)
        if (info !== null && typeof section.text === 'string' && section.text.trim().length === 0) continue
        entries.push({
          name: section.name,
          category: info === null ? 'base' : 'guidance',
          guidanceGroupId: info === null ? null : info.guidanceGroupId,
          nativeOrder: section.order,
        })
      }
    }
    for (const item of config.prompt.custom) {
      entries.push({
        name: customSectionName(item.id),
        category: 'custom',
        guidanceGroupId: null,
        nativeOrder: item.order,
      })
    }
    return entries
  }

  /**
   * Build the guidance group cards for one snapshot. Group cards derive from
   * the user's tool groups; shared guidance is toggled by every relevant tool
   * group but displayed once under the synthetic shared group.
   */
  buildGuidanceGroups(sections, groupOrder, desired, active) {
    const present = sections.filter(section => section.category === 'guidance' && section.dormant !== true)
    const desiredDisabled = new Set(desired.prompt.disabled)
    const activeDisabled = new Set(active.prompt.disabled)
    const groupById = new Map(this.groups.filter(group => group.kind === 'tool').map(group => [group.id, group]))
    const orderedIds = []
    for (const id of groupOrder) if (!orderedIds.includes(id)) orderedIds.push(id)
    for (const group of this.groups) {
      if (group.kind !== 'tool' || orderedIds.includes(group.id)) continue
      if (present.some(section => (section.guidanceGroupIds ?? []).includes(group.id))) orderedIds.push(group.id)
    }

    const groups = []
    for (const id of orderedIds) {
      const synthetic = id === 'shared' || id === 'ungrouped'
      const primary = present.filter(section => section.guidanceGroupId === id)
      const targets = synthetic
        ? primary
        : present.filter(section => (section.guidanceGroupIds ?? []).includes(id))
      if (targets.length === 0) continue
      const targetNames = targets.map(section => section.name)
      const effective = targets.filter(section => !activeDisabled.has(section.name))
      const pending = targets.some(section => desiredDisabled.has(section.name) !== activeDisabled.has(section.name))
      const toolGroup = groupById.get(id)
      groups.push({
        id,
        kind: synthetic ? id : 'tool',
        ...(synthetic ? {} : { name: toolGroup?.name ?? id }),
        orderable: primary.length > 0,
        sections: primary.map(section => section.name),
        toggleSections: targetNames,
        primaryCount: primary.length,
        presentCount: targets.length,
        effectiveCount: effective.length,
        state: groupState(targetNames, name => !desiredDisabled.has(name)),
        pending,
      })
    }
    return groups
  }

  async initializeStorage() {
    const domain = await this.ctx.storageDomain.open(DOMAIN_SPEC)
    this.domain = domain
    this.sessionsTable = domain.table('sessions')
    const global = domain.global.get()
    if (global?.seeded !== true) {
      this.savedGroups = null
      this.savedAt = null
      this.scenarios = []
      await this.saveGroups(BUILTIN_GROUPS)
      return
    }
    this.groups = normalizeGroups(global?.groups ?? [])
    this.savedGroups = global?.savedGroups === undefined || global.savedGroups === null
      ? null
      : normalizeGroups(global.savedGroups)
    this.savedAt = this.savedGroups === null
      ? null
      : (typeof global?.savedAt === 'string' ? global.savedAt : null)
    this.scenarios = normalizeScenarios(global?.scenarios ?? [])
  }

  async start() {
    this.ready = this.initializeStorage()
    // Register the owner of the storage domain before any step that can throw.
    // A failed plugin activation or HMR replacement must release the domain
    // instead of leaving it reserved for the next instance.
    this.ctx.effect(() => () => this.shutdown(), 'context-deck: lifecycle')
    try {
      this.registerTransport()
      await this.ready
      if (this.disposed) return
      for (const agent of this.ctx.agents.list()) {
        try { await this.ensureAgent(agent) } catch (error) { this.warn(`initializing session ${String(agent.session.id)} failed: ${errorMessage(error)}`) }
      }
    } catch (error) {
      await this.shutdown()
      throw error
    }
  }

  async shutdown() {
    this.disposed = true
    for (const controller of [...this.controllers.values()]) controller.dispose()
    this.controllers.clear()
    if (this.ready !== null) {
      try { await this.ready } catch { /* storage may have failed to open */ }
    }
    if (this.domain !== null) {
      try { await this.domain.close() } catch { /* teardown is best-effort */ }
    }
  }

  registerTransport() {
    // The browser RPC channel is only meaningful when a WebServer is present.
    // Registering it in a child scope makes the dependency explicit and avoids
    // failing the whole plugin when a host boots the connection service before
    // the WebServer becomes available.
    this.ctx.inject(['connection', 'webServer'], (rpcCtx) => {
      rpcCtx.connection.rpc.handle(CHANNEL, async (endpoint, payload) => {
        try {
          await this.ready
          const value = await this.dispatch(String(endpoint ?? ''), payload ?? {})
          return { ok: true, value }
        } catch (error) {
          const code = error && typeof error === 'object' && typeof error.code === 'string' ? error.code : 'internal'
          return { ok: false, error: { code, message: errorMessage(error) } }
        }
      })
    })
    this.ctx.effect(() => {
      const disposeCreated = this.ctx.on('agent/created', async ({ agent }) => {
        try {
          await this.ready
          await this.ensureAgent(agent)
        } catch (error) {
          this.warn(`setting up created session ${String(agent.session.id)} failed: ${errorMessage(error)}`)
        }
        return undefined
      })
      const disposeDisposed = this.ctx.on('agent/disposed', ({ agent }) => this.releaseAgent(agent))
      const disposeEvent = this.ctx.on('session/event', (session, event) => {
        if (this.disposed) return
        const controller = this.controllers.get(String(session.id))
        if (controller !== undefined && controller.agent.session === session) controller.handleSessionEvent(event)
      })
      return async () => {
        for (const dispose of [disposeCreated, disposeDisposed, disposeEvent]) {
          try { if (typeof dispose === 'function') dispose() } catch { /* best-effort */ }
        }
      }
    }, 'context-deck: transport')
  }

  async ensureAgent(agent) {
    const id = String(agent.session.id)
    const existing = this.controllers.get(id)
    if (existing !== undefined && existing.agent === agent) return existing
    if (this.setupPending.has(id)) return await this.setupPending.get(id)
    const pending = (async () => {
      const current = this.controllers.get(id)
      if (current !== undefined) {
        if (current.agent === agent) return current
        current.dispose()
        this.controllers.delete(id)
      }
      let record = this.readRecord(id)
      let copied = false
      if (record === undefined) {
        const sourceId = this.findForkSource(agent)
        if (sourceId !== undefined) {
          const source = this.recordForSession(sourceId)
          if (source !== undefined) {
            record = cloneRecord(source)
            copied = true
          }
        }
        if (record === undefined) record = createRecord()
      }
      const controller = new AgentController(this, agent, record)
      this.controllers.set(id, controller)
      controller.start()
      if (copied) {
        try { await this.writeRecord(id, record) } catch (error) { this.warn(`storing inherited controls for ${id} failed: ${errorMessage(error)}`) }
      }
      return controller
    })()
    this.setupPending.set(id, pending)
    try {
      return await pending
    } finally {
      this.setupPending.delete(id)
    }
  }

  releaseAgent(agent) {
    const id = String(agent.session.id)
    const controller = this.controllers.get(id)
    if (controller === undefined || controller.agent !== agent) return
    controller.dispose()
    this.controllers.delete(id)
    if (this.setupPending.has(id)) this.setupPending.delete(id)
  }

  readRecord(id) {
    if (this.sessionsTable === undefined) return undefined
    const raw = this.sessionsTable.get(String(id))
    if (raw === undefined) return undefined
    try { return normalizeRecord(raw) } catch (error) { this.warn(`stored controls for ${id} were invalid: ${errorMessage(error)}`); return undefined }
  }

  recordForSession(id) {
    const controller = this.controllers.get(String(id))
    if (controller !== undefined) return controller.record
    return this.readRecord(id)
  }

  async writeRecord(id, record) {
    if (this.sessionsTable === undefined) throw new Error('storage is not ready')
    await this.sessionsTable.put(String(id), structuredClone(record))
  }

  noteAsyncPersist(id, record) {
    void this.writeRecord(id, record).catch(error => this.warn(`persisting session ${id} failed: ${errorMessage(error)}`))
  }

  hasQueuedUserMessage(controller) {
    const projections = this.ctx.get('sessionProjections')
    if (projections !== undefined) {
      try {
        const snapshot = projections.getProjections(controller.agent.session, ['inbox'])
        const inbox = snapshot?.values?.inbox
        if (inbox !== undefined) {
          for (const target of ['next-turn', 'next-step']) {
            if (Array.isArray(inbox[target]) && inbox[target].some(message => message?.source?.kind === 'user')) return true
          }
          return false
        }
      } catch (error) {
        this.warn(`reading inbox projection for ${controller.id} failed: ${errorMessage(error)}`)
      }
    }
    return controller.userQueued
  }

  findForkSource(agent) {
    const session = agent.session
    if (session.header.isSeeded !== true) return undefined
    if (session.header.origin === 'subagent') return undefined
    const parent = session.header.parentSession
    if (typeof parent === 'string' && parent !== String(session.id)) return parent
    const cut = Number(session.inheritedEventCount)
    if (!Number.isInteger(cut) || cut <= 0) return undefined
    let childPrefix
    try { childPrefix = session.snapshotEvents(0, cut) } catch { return undefined }
    let best
    for (const other of this.ctx.agents.list()) {
      if (other === agent || other.session === session) continue
      const otherId = String(other.session.id)
      if (otherId === String(session.id)) continue
      if (this.controllers.get(otherId)?.record === undefined && this.readRecord(otherId) === undefined) continue
      try {
        if (other.session.snapshotEvents(0, cut).length !== cut) continue
        if (!isDeepStrictEqual(other.session.snapshotEvents(0, cut), childPrefix)) continue
      } catch { continue }
      if (best === undefined || other.session.header.createdAt > best.session.header.createdAt) best = other
    }
    return best === undefined ? undefined : String(best.session.id)
  }

  async getController(sessionId) {
    await this.ready
    const id = String(sessionId)
    const agent = this.ctx.agents.get(id)
    if (agent === undefined) fail('SESSION_INACTIVE', 'This session is not active; open it before changing its context.')
    return await this.ensureAgent(agent)
  }

  withSessionLock(sessionId, fn) {
    const key = String(sessionId)
    const previous = this.sessionLocks.get(key) ?? Promise.resolve()
    const run = previous.catch(() => {}).then(fn)
    this.sessionLocks.set(key, run.catch(() => {}))
    return run
  }

  async replaceRecord(controller, nextRecord) {
    const previous = controller.record
    const normalized = normalizeRecord(nextRecord)
    const activeChanged = !isDeepStrictEqual(previous.active, normalized.active)
    controller.record = normalized
    if (activeChanged) controller.syncActiveEffects()
    try {
      await this.writeRecord(controller.id, normalized)
    } catch (error) {
      controller.record = previous
      if (activeChanged) controller.syncActiveEffects()
      throw error
    }
    return normalized
  }

  /**
   * Change the user's desired configuration. With next-step timing this is the
   * active config; with next-turn timing it accumulates in `pending`.
   */
  async editDesired(controller, recipe) {
    const previous = controller.record
    const next = cloneRecord(previous)
    if (next.timing === 'next-step') {
      recipe(next, next.active)
      next.pending = null
    } else {
      const desired = cloneConfig(desiredConfig(next))
      recipe(next, desired)
      next.pending = sameConfig(desired, next.active) ? null : desired
    }
    return await this.replaceRecord(controller, next)
  }

  async setTiming(controller, timing) {
    if (!TIMINGS.includes(timing)) fail('BAD_REQUEST', 'timing must be "next-step" or "next-turn"')
    const previous = controller.record
    if (previous.timing === timing) return previous
    const next = cloneRecord(previous)
    next.timing = timing
    if (timing === 'next-step') {
      next.active = cloneConfig(next.pending ?? next.active)
      next.pending = null
    }
    return await this.replaceRecord(controller, next)
  }

  async saveGroups(nextGroups) {
    const groups = [...nextGroups]
    await this.updateGlobal(state => ({ ...state, groups }))
  }

  /** Serialize every global group, scheme, and scenario mutation and persist it durably. */
  async updateGlobal(transform) {
    const run = this.globalLock.catch(() => {}).then(async () => {
      const current = {
        groups: this.groups,
        savedGroups: this.savedGroups,
        savedAt: this.savedAt,
        scenarios: this.scenarios,
      }
      const next = transform(current)
      const groups = normalizeGroups(next.groups)
      const savedGroups = next.savedGroups === undefined || next.savedGroups === null
        ? null
        : normalizeGroups(next.savedGroups)
      const savedAt = savedGroups === null
        ? null
        : (typeof next.savedAt === 'string' ? next.savedAt : null)
      const scenarios = normalizeScenarios(next.scenarios)
      await this.domain.global.set({ groups, seeded: true, savedGroups, savedAt, scenarios })
      this.groups = groups
      this.savedGroups = savedGroups
      this.savedAt = savedAt
      this.scenarios = scenarios
    })
    this.globalLock = run.catch(() => {})
    await run
  }

  /** Snapshot the current group definitions into the single saved scheme. */
  async saveGroupSettings() {
    await this.updateGlobal(state => ({ ...state, savedGroups: state.groups, savedAt: timestamp() }))
  }

  /** Replace the current group definitions with the saved scheme. */
  async restoreSavedGroupSettings() {
    await this.updateGlobal(state => {
      if (state.savedGroups === null) fail('GROUP_SETTINGS_NOT_SAVED', 'No saved group settings')
      return { ...state, groups: state.savedGroups }
    })
  }

  /** Replace the current group definitions with the built-in starter set. */
  async restoreDefaultGroups() {
    await this.updateGlobal(state => ({ ...state, groups: BUILTIN_GROUPS }))
  }

  savedGroupSettingsSummary() {
    if (this.savedGroups === null) return null
    let toolCount = 0
    let skillCount = 0
    for (const group of this.savedGroups) {
      if (group.kind === 'tool') toolCount += 1
      else if (group.kind === 'skill') skillCount += 1
    }
    return { count: this.savedGroups.length, toolCount, skillCount, savedAt: this.savedAt }
  }

  scenarioById(id) {
    const scenario = this.scenarios.find(item => item.id === id)
    if (scenario === undefined) fail('SCENARIO_NOT_FOUND', 'Scenario not found')
    return scenario
  }

  scenarioSummaries() {
    return this.scenarios.map((scenario) => {
      const config = scenario.config
      return {
        id: scenario.id,
        name: scenario.name,
        ...(scenario.createdAt === undefined ? {} : { createdAt: scenario.createdAt }),
        ...(scenario.updatedAt === undefined ? {} : { updatedAt: scenario.updatedAt }),
        counts: {
          disabledTools: config.disabledTools.length,
          disabledSkills: config.disabledSkills.length,
          promptOverrides: Object.keys(config.prompt.overrides).length,
          promptDisabled: config.prompt.disabled.length,
          customSections: config.prompt.custom.length,
          customOrder: Array.isArray(config.prompt.order),
        },
      }
    })
  }

  groupById(id) {
    const group = this.groups.find(item => item.id === id)
    if (group === undefined) fail('GROUP_NOT_FOUND', 'Group not found')
    return group
  }

  async validatePromptInterpolation(controller, promptText, interpolate) {
    if (interpolate !== true || !promptText.includes('{{')) return
    const systemPrompt = controller.agent.ctx.get('systemPrompt')
    if (systemPrompt === undefined) return
    let variables = {}
    try {
      const base = await systemPrompt.assemble(controller.assembleContext({ [BYPASS]: true }))
      variables = base.variables ?? {}
    } catch {
      variables = {}
    }
    try {
      interpolateText(promptText, variables, 'session override')
    } catch (error) {
      fail('INVALID_PROMPT_TEXT', errorMessage(error))
    }
  }

  async snapshot(controller) {
    const agent = controller.agent
    const record = controller.record
    const active = record.active
    const desired = desiredConfig(record)
    const activeDisabledTools = new Set(active.disabledTools)
    const desiredDisabledTools = new Set(desired.disabledTools)
    const activeDisabledSkills = new Set(active.disabledSkills)
    const desiredDisabledSkills = new Set(desired.disabledSkills)

    const warnings = [...controller.lastErrors]
    let effectiveAssembly
    let baseAssembly
    const systemPrompt = agent.ctx.get('systemPrompt')
    if (systemPrompt !== undefined) {
      try {
        baseAssembly = await systemPrompt.assemble(controller.assembleContext({ [BYPASS]: true }))
      } catch (error) {
        warnings.push(`Could not assemble the base system prompt: ${errorMessage(error)}`)
      }
      try {
        effectiveAssembly = await systemPrompt.assemble(controller.assembleContext())
      } catch (error) {
        warnings.push(`Could not assemble the effective system prompt: ${errorMessage(error)}`)
      }
    }

    const effectiveTools = Array.isArray(effectiveAssembly?.tools) ? effectiveAssembly.tools : []
    if (effectiveAssembly === undefined) {
      for (const definition of controller.visibleToolDefinitions()) {
        effectiveTools.push({ name: definition.name, description:definition.description ?? '', parameters: {} })
      }
    }
    const effectiveToolNames = new Set(effectiveTools.map(tool => tool.name))
    for (const tool of effectiveTools) {
      controller.toolCache.set(tool.name, { description: tool.description ?? '', parameters: tool.parameters ?? {} })
    }

    let globalTools = []
    try { globalTools = [...(this.ctx.get('tools')?.getAll() ?? [])] } catch { globalTools = [] }
    const globalToolMap = new Map()
    for (const definition of globalTools) {
      if (typeof definition?.name === 'string' && !globalToolMap.has(definition.name)) {
        globalToolMap.set(definition.name, { name: definition.name, description: definition.description ?? '' })
      }
    }
    for (const [toolName, meta] of controller.toolCache) {
      if (!globalToolMap.has(toolName)) globalToolMap.set(toolName, { name: toolName, description: meta.description ?? '' })
    }

    const toolItems = new Map()
    const addToolItem = (toolName) => {
      if (toolItems.has(toolName)) return
      const effectiveTool = effectiveTools.find(tool => tool.name === toolName)
      const cached = controller.toolCache.get(toolName)
      const global = globalToolMap.get(toolName)
      toolItems.set(toolName, {
        name: toolName,
        description: effectiveTool?.description ?? cached?.description ?? global?.description ?? '',
        parameters: effectiveTool?.parameters ?? cached?.parameters ?? null,
        effective: effectiveToolNames.has(toolName),
        enabled: !desiredDisabledTools.has(toolName),
        pending: activeDisabledTools.has(toolName) !== desiredDisabledTools.has(toolName),
      })
    }
    for (const name of effectiveToolNames) addToolItem(name)
    for (const name of active.disabledTools) addToolItem(name)
    for (const name of desired.disabledTools) addToolItem(name)
    for (const group of this.groups) if (group.kind === 'tool') for (const member of group.members) if (effectiveToolNames.has(member) || activeDisabledTools.has(member) || desiredDisabledTools.has(member)) addToolItem(member)
    const sortedToolItems = [...toolItems.values()].sort((a, b) => a.name.localeCompare(b.name))

    const describeGroups = (kind, present, effective) => this.groups.filter(group => group.kind === kind).map((group) => {
      const members = group.members.map((member) => ({
        name: member,
        present: present.has(member),
        effective: effective.has(member),
        enabled: !(kind === 'tool' ? desiredDisabledTools : desiredDisabledSkills).has(member),
        activeEnabled: !(kind === 'tool' ? activeDisabledTools : activeDisabledSkills).has(member),
      }))
      const presentNames = members.filter(member => member.present).map(member => member.name)
      return {
        ...group,
        members,
        state: groupState(presentNames, member => !(kind === 'tool' ? desiredDisabledTools : desiredDisabledSkills).has(member)),
        presentCount: presentNames.length,
        effectiveCount: members.filter(member => member.effective).length,
      }
    })

    const presentToolNames = new Set([...effectiveToolNames, ...active.disabledTools, ...desired.disabledTools])
    const toolGroups = describeGroups('tool', presentToolNames, effectiveToolNames)

    const skillSnapshot = await controller.skillSnapshot().catch((error) => {
      warnings.push(`Could not read skills: ${errorMessage(error)}`)
      return null
    })
    const allSkills = Array.isArray(skillSnapshot?.skills) ? skillSnapshot.skills : []
    const visibleSkills = allSkills.filter(skill => skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)
    const effectiveSkillNames = new Set(visibleSkills.map(skill => skill.name))
    const skillItems = new Map()
    for (const skill of visibleSkills) {
      skillItems.set(skill.name, {
        name: skill.name,
        description: skill.description ?? '',
        whenToUse: skill.whenToUse,
        source: skill.source,
        provider: skill.provider,
        modelInvocable: skill.invocation?.modelInvocable === true,
        userInvocable: skill.invocation?.userInvocable === true,
        effective: true,
        enabled: !desiredDisabledSkills.has(skill.name),
        pending: activeDisabledSkills.has(skill.name) !== desiredDisabledSkills.has(skill.name),
      })
    }
    const disabledSkillNames = new Set([...active.disabledSkills, ...desired.disabledSkills])
    for (const skillName of disabledSkillNames) {
      if (skillItems.has(skillName)) continue
      const meta = record.skillCache[skillName] ?? {}
      skillItems.set(skillName, {
        name: skillName,
        description: meta.description ?? '',
        whenToUse: meta.whenToUse,
        source: meta.source,
        provider: meta.provider,
        modelInvocable: meta.modelInvocable === true,
        userInvocable: meta.userInvocable === true,
        effective: effectiveSkillNames.has(skillName),
        enabled: !desiredDisabledSkills.has(skillName),
        pending: activeDisabledSkills.has(skillName) !== desiredDisabledSkills.has(skillName),
      })
    }
    for (const group of this.groups) {
      if (group.kind !== 'skill') continue
      for (const member of group.members) {
        if (effectiveSkillNames.has(member) || disabledSkillNames.has(member)) continue
        // Present but not currently effective or user-disabled: show it so group
        // state and per-skill viewing remain understandable.
      }
    }
    const sortedSkillItems = [...skillItems.values()].sort((a, b) => a.name.localeCompare(b.name))
    const presentSkillNames = new Set([...effectiveSkillNames, ...active.disabledSkills, ...desired.disabledSkills])
    const skillGroups = describeGroups('skill', presentSkillNames, effectiveSkillNames)

    const guidance = this.guidanceContext(controller, globalTools)
    const baseSections = baseAssembly !== undefined ? sectionMap(baseAssembly.sections) : new Map()
    const effectiveSectionByName = effectiveAssembly !== undefined
      ? new Map(effectiveAssembly.sections.filter(section => !section.retire).map(section => [section.name, section]))
      : new Map()
    const promptSections = []
    const baseNames = new Set()
    for (const [sectionName, base] of baseSections) {
      const guidanceInfo = this.classifyGuidanceSection(sectionName, guidance, base.order)
      const desiredOverride = desired.prompt.overrides[sectionName]
      const activeOverride = active.prompt.overrides[sectionName]
      const desiredDisabled = desired.prompt.disabled.includes(sectionName)
      const activeDisabled = active.prompt.disabled.includes(sectionName)
      const stored = desiredOverride !== undefined || activeOverride !== undefined || desiredDisabled || activeDisabled
      const empty = typeof base.text === 'string' && base.text.trim().length === 0
      // Empty registry placeholders (for example an unused persona suffix)
      // are not part of the visible system prompt. Keep one only when the user
      // has a stored edit; an unavailable guidance section with stored state is
      // surfaced later as dormant instead.
      if (empty && (guidanceInfo !== null || !stored)) continue
      baseNames.add(sectionName)
      const pending = desiredDisabled !== activeDisabled
        || !isDeepStrictEqual(desiredOverride ?? null, activeOverride ?? null)
      promptSections.push({
        name: sectionName,
        title: sectionName,
        order: base.order,
        nativeOrder: base.order,
        origin: guidanceInfo === null ? 'system' : 'tool',
        category: guidanceInfo === null ? 'base' : 'guidance',
        guidanceGroupId: guidanceInfo === null ? null : guidanceInfo.guidanceGroupId,
        guidanceGroupIds: guidanceInfo === null ? [] : guidanceInfo.guidanceGroupIds,
        basePresent: true,
        custom: false,
        removable: false,
        editable: true,
        status: desiredDisabled ? 'disabled' : desiredOverride !== undefined ? 'overridden' : 'original',
        activeStatus: activeDisabled ? 'disabled' : activeOverride !== undefined ? 'overridden' : 'original',
        baseText: base.text,
        text: desiredOverride?.text ?? base.text,
        activeText: effectiveSectionByName.get(sectionName)?.text ?? '',
        interpolate: desiredOverride?.interpolate ?? base.interpolate !== false,
        baseInterpolate: base.interpolate !== false,
        desiredDisabled,
        activeDisabled,
        pending,
      })
    }
    for (const section of effectiveSectionByName.values()) {
      if (isCustomSectionName(section.name) || baseNames.has(section.name)) continue
      const guidanceInfo = this.classifyGuidanceSection(section.name, guidance, section.order)
      if (typeof section.text === 'string' && section.text.trim().length === 0) continue
      baseNames.add(section.name)
      promptSections.push({
        name: section.name,
        title: section.name,
        order: section.order,
        nativeOrder: section.order,
        origin: guidanceInfo === null ? 'system' : 'tool',
        category: guidanceInfo === null ? 'base' : 'guidance',
        guidanceGroupId: guidanceInfo === null ? null : guidanceInfo.guidanceGroupId,
        guidanceGroupIds: guidanceInfo === null ? [] : guidanceInfo.guidanceGroupIds,
        basePresent: true,
        custom: false,
        removable: false,
        editable: true,
        status: 'original',
        activeStatus: 'original',
        baseText: section.text,
        text: section.text,
        activeText: section.text,
        interpolate: section.interpolate !== false,
        baseInterpolate: section.interpolate !== false,
        desiredDisabled: false,
        activeDisabled: false,
        pending: false,
      })
    }

    const customIds = new Set([...desired.prompt.custom.map(item => item.id), ...active.prompt.custom.map(item => item.id)])
    for (const id of customIds) {
      const wanted = desired.prompt.custom.find(item => item.id === id)
      const applied = active.prompt.custom.find(item => item.id === id)
      const source = wanted ?? applied
      const pending = !isDeepStrictEqual(wanted ?? null, applied ?? null)
      const section = {
        name: customSectionName(id),
        title: source.title,
        order: source.order,
        nativeOrder: source.order,
        origin: 'custom',
        category: 'custom',
        guidanceGroupId: null,
        guidanceGroupIds: [],
        basePresent: false,
        custom: true,
        customId: id,
        removable: wanted !== undefined,
        editable: wanted !== undefined,
        status: wanted === undefined ? 'removing' : wanted.disabled ? 'custom-disabled' : 'custom',
        activeStatus: applied === undefined ? 'absent' : applied.disabled ? 'custom-disabled' : 'custom',
        baseText: null,
        text: source.text,
        activeText: applied !== undefined && !applied.disabled ? applied.text : '',
        interpolate: source.interpolate === true,
        baseInterpolate: false,
        desiredDisabled: source.disabled === true,
        activeDisabled: applied?.disabled === true,
        pending,
        disabled: source.disabled === true,
      }
      promptSections.push(section)
    }

    const knownNames = new Set(promptSections.map(section => section.name))
    const dormantNames = new Set()
    for (const name of [
      ...Object.keys(desired.prompt.overrides), ...Object.keys(active.prompt.overrides),
      ...desired.prompt.disabled, ...active.prompt.disabled,
    ]) {
      if (!knownNames.has(name) && !isCustomSectionName(name)) dormantNames.add(name)
    }
    for (const name of [...dormantNames].sort()) {
      const guidanceInfo = this.classifyGuidanceSection(name, guidance)
      const desiredOverride = desired.prompt.overrides[name]
      const activeOverride = active.prompt.overrides[name]
      const desiredDisabled = desired.prompt.disabled.includes(name)
      const activeDisabled = active.prompt.disabled.includes(name)
      promptSections.push({
        name,
        title: name,
        order: null,
        nativeOrder: null,
        origin: guidanceInfo === null ? 'system' : 'tool',
        category: guidanceInfo === null ? 'base' : 'guidance',
        guidanceGroupId: guidanceInfo === null ? null : guidanceInfo.guidanceGroupId,
        guidanceGroupIds: guidanceInfo === null ? [] : guidanceInfo.guidanceGroupIds,
        basePresent: false,
        custom: false,
        removable: false,
        editable: false,
        dormant: true,
        status: desiredDisabled ? 'disabled' : desiredOverride !== undefined ? 'overridden' : 'original',
        activeStatus: activeDisabled ? 'disabled' : activeOverride !== undefined ? 'overridden' : 'original',
        baseText: null,
        text: desiredOverride?.text ?? activeOverride?.text ?? '',
        activeText: '',
        interpolate: desiredOverride?.interpolate ?? activeOverride?.interpolate ?? false,
        baseInterpolate: false,
        desiredDisabled,
        activeDisabled,
        pending: desiredDisabled !== activeDisabled || !isDeepStrictEqual(desiredOverride ?? null, activeOverride ?? null),
      })
    }

    const orderEntries = promptSections
      .filter(section => section.dormant !== true)
      .map(section => ({
        name: section.name,
        category: section.category,
        guidanceGroupId: section.guidanceGroupId,
        nativeOrder: section.nativeOrder,
      }))
    const desiredOrderLayout = desired.prompt.order
    const desiredOrderView = Array.isArray(desiredOrderLayout)
      ? arrangeCustomOrder(orderEntries, desiredOrderLayout)
      : initialBlockOrder(orderEntries)
    const desiredRank = Array.isArray(desiredOrderLayout)
      ? new Map(desiredOrderView.order.map((name, index) => [name, index]))
      : null
    for (const section of promptSections) {
      if (section.dormant) section.order = null
      else if (desiredRank !== null) section.order = desiredRank.get(section.name) ?? section.nativeOrder
      else section.order = section.nativeOrder
    }

    const activeOrderByName = new Map()
    if (effectiveAssembly !== undefined) {
      let activeIndex = 0
      for (const section of effectiveAssembly.sections) {
        if (section.retire) continue
        activeOrderByName.set(section.name, activeIndex)
        activeIndex += 1
      }
    }
    for (const section of promptSections) {
      section.activeOrder = section.dormant ? null : (activeOrderByName.get(section.name) ?? null)
    }

    const orderedSections = promptSections.filter(section => !section.dormant).sort((a, b) => {
      if (a.order === null || b.order === null) return 0
      return a.order - b.order || a.name.localeCompare(b.name)
    }).concat(promptSections.filter(section => section.dormant))
    const orderPending = !isDeepStrictEqual(desired.prompt.order, active.prompt.order)
    const guidanceGroups = this.buildGuidanceGroups(orderedSections, desiredOrderView.guidanceGroupOrder, desired, active)

    const completePrompt = effectiveAssembly !== undefined && effectiveAssembly.sections.some(section => section.complete === true)
      || baseAssembly !== undefined && baseAssembly.sections.some(section => section.complete === true)
    if (completePrompt) warnings.push('This session has a complete system prompt section; section-level edits cannot change it.')
    let fullText = ''
    let fullTextError = null
    if (effectiveAssembly !== undefined) {
      try {
        fullText = renderSections(effectiveAssembly.sections, effectiveAssembly.variables ?? {})
      } catch (error) {
        fullTextError = errorMessage(error)
        warnings.push(`Could not render the effective system prompt: ${fullTextError}`)
      }
    }
    const contexts = effectiveAssembly !== undefined
      ? renderContexts(effectiveAssembly.contexts, effectiveAssembly.variables ?? {})
      : []

    const desiredGroupTools = sortedToolItems.filter(item => item.pending)
    const desiredGroupSkills = sortedSkillItems.filter(item => item.pending)
    const pendingSections = orderedSections.filter(section => section.pending)

    return {
      sessionId: controller.id,
      timing: record.timing,
      hasPending: record.pending !== null,
      active,
      pending: record.pending,
      desired,
      groups: this.groups.map(group => ({ ...group, members: [...group.members] })),
      savedGroupSettings: this.savedGroupSettingsSummary(),
      scenarios: this.scenarioSummaries(),
      tools: {
        items: sortedToolItems,
        groups: toolGroups,
        catalog: [...globalToolMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
      },
      skills: {
        items: sortedSkillItems,
        groups: skillGroups,
        catalog: [
          ...visibleSkills.map(skill => ({ name: skill.name, description: skill.description ?? '' })),
          ...[...disabledSkillNames]
            .filter(name => !effectiveSkillNames.has(name))
            .map(name => ({ name, description: record.skillCache[name]?.description ?? '' })),
        ].sort((a, b) => a.name.localeCompare(b.name)),
      },
      prompt: {
        sections: orderedSections,
        fullText,
        fullTextError,
        contexts,
        locked: completePrompt,
        warnings,
        order: {
          mode: Array.isArray(desired.prompt.order) ? 'custom' : 'native',
          activeMode: Array.isArray(active.prompt.order) ? 'custom' : 'native',
          pending: orderPending,
          categoryOrder: desiredOrderView.categoryOrder,
        },
        guidance: {
          groups: guidanceGroups,
        },
      },
      pendingSummary: {
        tools: desiredGroupTools.map(item => ({ name: item.name, enabled: item.enabled })),
        skills: desiredGroupSkills.map(item => ({ name: item.name, enabled: item.enabled })),
        sections: pendingSections.map(section => ({ name: section.name, title: section.title, status: section.status, custom: section.custom, removing: section.status === 'removing' })),
        order: orderPending,
      },
    }
  }

  async dispatch(method, payload) {
    switch (method) {
      case 'snapshot': return await this.snapshot(await this.getController(sessionIdOf(payload)))
      case 'setTiming': return await this.mutateSession(payload, async (controller, body) => {
        const timing = body.timing
        if (!TIMINGS.includes(timing)) fail('BAD_REQUEST', 'timing must be "next-step" or "next-turn"')
        await this.setTiming(controller, timing)
      })
      case 'discardPending': return await this.mutateSession(payload, async (controller) => {
        if (controller.record.pending === null) return
        const next = cloneRecord(controller.record)
        next.pending = null
        await this.replaceRecord(controller, next)
      })
      case 'setGuidanceGroup': return await this.handleSetGuidanceGroup(payload)
      case 'enablePromptOrder': return await this.mutateSession(payload, async (controller) => {
        if (Array.isArray(desiredConfig(controller.record).prompt.order)) return
        const entries = await this.currentOrderEntries(controller, desiredConfig(controller.record))
        const view = initialBlockOrder(entries)
        await this.editDesired(controller, (_record, config) => { setPromptOrder(config, view.order) })
      })
      case 'setPromptOrder': return await this.mutateSession(payload, async (controller, body) => {
        const requested = body.order
        if (!Array.isArray(requested) || requested.some(name => typeof name !== 'string' || name.length === 0)) {
          fail('BAD_REQUEST', 'order must be an array of non-empty section names')
        }
        if (requested.length > 2000) fail('BAD_REQUEST', 'order is too large')
        const config = desiredConfig(controller.record)
        const entries = await this.currentOrderEntries(controller, config)
        const requestedSet = new Set(requested)
        if (entries.length > 0 && !entries.some(entry => requestedSet.has(entry.name))) {
          fail('INVALID_ORDER', 'order does not name any current prompt section')
        }
        const view = arrangeCustomOrder(entries, requested)
        await this.editDesired(controller, (_record, target) => { setPromptOrder(target, view.order) })
      })
      case 'resetPromptOrder': return await this.mutateSession(payload, async (controller) => {
        await this.editDesired(controller, (_record, config) => { setPromptOrder(config, null) })
      })
      case 'setTool': return await this.mutateSession(payload, async (controller, body) => {
        const toolName = text(body.name, 'name', { max: 200 })
        const enabled = boolean(body.enabled, 'enabled')
        await this.editDesired(controller, (_record, config) => setToolEnabled(config, toolName, enabled))
      })
      case 'setSkill': return await this.mutateSession(payload, async (controller, body) => {
        const skillName = text(body.name, 'name', { max: 200 })
        const enabled = boolean(body.enabled, 'enabled')
        const meta = enabled ? undefined : await this.skillMeta(controller, skillName)
        await this.editDesired(controller, (record, config) => {
          setSkillEnabled(config, skillName, enabled)
          if (meta !== undefined) record.skillCache[skillName] = meta
        })
      })
      case 'setGroup': return await this.mutateSession(payload, async (controller, body) => {
        const groupId = groupIdOf(body)
        const enabled = boolean(body.enabled, 'enabled')
        const group = this.groupById(groupId)
        const sk = await controller.skillSnapshot().catch(() => null)
        const effectiveSkills = new Set((sk?.skills ?? [])
          .filter(skill => skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)
          .map(skill => skill.name))
        const effectiveTools = new Set(controller.visibleToolDefinitions().map(definition => definition.name))
        const active = controller.record.active
        const desired = desiredConfig(controller.record)
        const relevantEffective = group.kind === 'tool' ? effectiveTools : effectiveSkills
        const disabledNow = new Set((group.kind === 'tool' ? desired.disabledTools : desired.disabledSkills))
        const disabledActive = new Set((group.kind === 'tool' ? active.disabledTools : active.disabledSkills))
        const present = group.members.filter(name => relevantEffective.has(name) || disabledNow.has(name) || disabledActive.has(name))
        const cache = {}
        if (group.kind === 'skill') {
          for (const skill of sk?.skills ?? []) {
            if (present.includes(skill.name) && (skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)) {
              cache[skill.name] = this.metaOfSkill(skill)
            }
          }
        }
        await this.editDesired(controller, (record, config) => {
          const set = group.kind === 'tool' ? setToolEnabled : setSkillEnabled
          for (const name of present) set(config, name, enabled)
          if (group.kind === 'skill') {
            for (const [skillName, meta] of Object.entries(cache)) record.skillCache[skillName] = meta
          }
        })
      })
      case 'saveGroup': return await this.handleSaveGroup(payload)
      case 'deleteGroup': return await this.handleDeleteGroup(payload)
      case 'saveGroupSettings': return await this.handleSaveGroupSettings(payload)
      case 'restoreSavedGroupSettings': return await this.handleRestoreSavedGroupSettings(payload)
      case 'restoreDefaultGroups': return await this.handleRestoreDefaultGroups(payload)
      case 'saveScenario': return await this.handleSaveScenario(payload)
      case 'applyScenario': return await this.handleApplyScenario(payload)
      case 'updateScenario': return await this.handleUpdateScenario(payload)
      case 'renameScenario': return await this.handleRenameScenario(payload)
      case 'deleteScenario': return await this.handleDeleteScenario(payload)
      case 'overrideSection': return await this.mutateSession(payload, async (controller, body) => {
        const sectionName = text(body.name, 'name', { max: 300 })
        if (isCustomSectionName(sectionName)) fail('BAD_REQUEST', 'Custom sections use their own operation')
        const value = text(body.text, 'text', { max: 200_000 })
        const interpolate = body.interpolate === undefined ? true : boolean(body.interpolate, 'interpolate')
        await this.validatePromptInterpolation(controller, value, interpolate)
        await this.editDesired(controller, (_record, config) => setSectionOverride(config, sectionName, value, interpolate))
      })
      case 'resetSection': return await this.mutateSession(payload, async (controller, body) => {
        const sectionName = text(body.name, 'name', { max: 300 })
        if (isCustomSectionName(sectionName)) fail('BAD_REQUEST', 'Custom sections use their own operation')
        await this.editDesired(controller, (_record, config) => clearSection(config, sectionName))
      })
      case 'setSectionDisabled': return await this.mutateSession(payload, async (controller, body) => {
        const sectionName = text(body.name, 'name', { max: 300 })
        if (isCustomSectionName(sectionName)) fail('BAD_REQUEST', 'Custom sections use their own operation')
        const disabled = boolean(body.disabled, 'disabled')
        await this.editDesired(controller, (_record, config) => setSectionDisabled(config, sectionName, disabled))
      })
      case 'addCustomSection': return await this.mutateSession(payload, async (controller, body) => {
        const title = text(body.title, 'title', { max: 160 }).trim()
        const value = text(body.text, 'text', { max: 200_000 })
        const order = finiteNumber(body.order, 'order')
        const interpolate = body.interpolate === true
        await this.validatePromptInterpolation(controller, value, interpolate)
        const id = `custom-${randomUUID().slice(0, 8)}`
        await this.editDesired(controller, (_record, config) => {
          upsertCustomSection(config, { id, title, text: value, order, disabled: false, interpolate })
          addPromptOrderItem(config, customSectionName(id))
        })
        return id
      })
      case 'updateCustomSection': return await this.mutateSession(payload, async (controller, body) => {
        const id = text(body.id, 'id', { max: 120 })
        const desired = desiredConfig(controller.record)
        const current = desired.prompt.custom.find(item => item.id === id)
        if (current === undefined) fail('SECTION_NOT_FOUND', 'Custom section not found')
        const next = { ...current }
        if (body.title !== undefined) next.title = text(body.title, 'title', { max: 160 }).trim()
        if (body.text !== undefined) next.text = text(body.text, 'text', { max: 200_000 })
        if (body.order !== undefined) next.order = finiteNumber(body.order, 'order')
        if (body.disabled !== undefined) next.disabled = boolean(body.disabled, 'disabled')
        if (body.interpolate !== undefined) next.interpolate = boolean(body.interpolate, 'interpolate')
        if (body.text !== undefined || body.interpolate !== undefined) {
          await this.validatePromptInterpolation(controller, next.text, next.interpolate === true)
        }
        await this.editDesired(controller, (_record, config) => upsertCustomSection(config, next))
      })
      case 'removeCustomSection': return await this.mutateSession(payload, async (controller, body) => {
        const id = text(body.id, 'id', { max: 120 })
        await this.editDesired(controller, (_record, config) => {
          removeCustomSection(config, id)
          removePromptOrderItem(config, customSectionName(id))
        })
      })
      case 'skillBody': return await this.handleSkillBody(payload)
      default:
        fail('UNKNOWN_METHOD', `Unknown method: ${method}`)
    }
  }

  metaOfSkill(skill) {
    return {
      ...(typeof skill.description === 'string' ? { description: skill.description } : {}),
      ...(typeof skill.whenToUse === 'string' ? { whenToUse: skill.whenToUse } : {}),
      ...(typeof skill.source === 'string' ? { source: skill.source } : {}),
      ...(typeof skill.provider === 'string' ? { provider: skill.provider } : {}),
      modelInvocable: skill.invocation?.modelInvocable === true,
      userInvocable: skill.invocation?.userInvocable === true,
    }
  }

  async skillMeta(controller, skillName) {
    const snapshot = await controller.skillSnapshot().catch(() => null)
    const skill = (snapshot?.skills ?? []).find(item => item.name === skillName)
    return skill === undefined ? undefined : this.metaOfSkill(skill)
  }

  async mutateSession(payload, recipe) {
    const sessionId = sessionIdOf(payload)
    const body = objectPayload(payload)
    return await this.withSessionLock(sessionId, async () => {
      const controller = await this.getController(sessionId)
      const result = await recipe(controller, body)
      const snap = await this.snapshot(controller)
      if (result !== undefined) snap.operation = result
      return snap
    })
  }

  async handleSetGuidanceGroup(payload) {
    return await this.mutateSession(payload, async (controller, body) => {
      const groupId = text(body.groupId, 'groupId', { max: 300 })
      const enabled = boolean(body.enabled, 'enabled')
      const synthetic = groupId === 'shared' || groupId === 'ungrouped'
      if (!synthetic && !this.groups.some(group => group.id === groupId && group.kind === 'tool')) {
        fail('GROUP_NOT_FOUND', 'Tool group not found')
      }
      const systemPrompt = controller.agent.ctx.get('systemPrompt')
      if (systemPrompt === undefined) fail('PROMPT_UNAVAILABLE', 'The system prompt service is unavailable in this session')
      let base
      try {
        base = await systemPrompt.assemble(controller.assembleContext({ [BYPASS]: true }))
      } catch (error) {
        fail('PROMPT_UNAVAILABLE', `Could not assemble the system prompt: ${errorMessage(error)}`)
      }
      const guidance = this.guidanceContext(controller)
      const targets = []
      for (const section of base.sections ?? []) {
        if (section.retire) continue
        const info = this.classifyGuidanceSection(section.name, guidance, section.order)
        if (info === null) continue
        if (typeof section.text === 'string' && section.text.trim().length === 0) continue
        const hit = synthetic ? info.guidanceGroupId === groupId : info.guidanceGroupIds.includes(groupId)
        if (hit) targets.push(section.name)
      }
      if (targets.length === 0) fail('GUIDANCE_GROUP_EMPTY', 'This group has no guidance sections in the current system prompt')
      await this.editDesired(controller, (_record, config) => {
        for (const name of targets) setSectionDisabled(config, name, !enabled)
      })
    })
  }

  async handleSaveGroup(payload) {
    const body = objectPayload(payload)
    const input = isPlainObject(body.group) ? body.group : fail('BAD_REQUEST', 'group is required')
    const kind = input.kind
    if (kind !== 'tool' && kind !== 'skill') fail('BAD_REQUEST', 'group.kind must be "tool" or "skill"')
    const groupName = text(input.name, 'name', { max: 80 }).trim()
    if (!Array.isArray(input.members)) fail('BAD_REQUEST', 'group.members must be an array')
    const members = sortedStrings(input.members.map(member => text(member, 'member', { max: 200 })))
    const now = timestamp()
    const existingIndex = typeof input.id === 'string'
      ? this.groups.findIndex(group => group.id === input.id)
      : -1
    if (typeof input.id === 'string' && existingIndex === -1) fail('GROUP_NOT_FOUND', 'Group not found')
    const duplicate = this.groups.some((group, index) => index !== existingIndex && group.kind === kind && group.name.toLocaleLowerCase() === groupName.toLocaleLowerCase())
    if (duplicate) fail('GROUP_NAME_TAKEN', `A ${kind} group named "${groupName}" already exists`)
    let saved
    const groups = [...this.groups]
    if (existingIndex === -1) {
      const id = `group-${randomUUID().slice(0, 8)}`
      saved = { id, kind, name: groupName, members, createdAt: now, updatedAt: now }
      groups.push(saved)
    } else {
      saved = { ...this.groups[existingIndex], kind, name: groupName, members, updatedAt: now }
      groups[existingIndex] = saved
    }
    await this.saveGroups(groups)
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.length > 0 ? body.sessionId : undefined
    if (sessionId === undefined) return { groups: this.groups.map(group => ({ ...group, members: [...group.members] })) }
    const controller = await this.getController(sessionId)
    const snap = await this.snapshot(controller)
    snap.savedGroupId = saved.id
    return snap
  }

  async handleDeleteGroup(payload) {
    const body = objectPayload(payload)
    const groupId = groupIdOf(body)
    this.groupById(groupId)
    await this.saveGroups(this.groups.filter(group => group.id !== groupId))
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.length > 0 ? body.sessionId : undefined
    if (sessionId === undefined) return { groups: this.groups.map(group => ({ ...group, members: [...group.members] })) }
    return await this.snapshot(await this.getController(sessionId))
  }

  async groupSettingsResult(body) {
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.length > 0 ? body.sessionId : undefined
    if (sessionId === undefined) {
      return {
        groups: this.groups.map(group => ({ ...group, members: [...group.members] })),
        savedGroupSettings: this.savedGroupSettingsSummary(),
      }
    }
    return await this.snapshot(await this.getController(sessionId))
  }

  async handleSaveGroupSettings(payload) {
    const body = objectPayload(payload)
    await this.saveGroupSettings()
    return await this.groupSettingsResult(body)
  }

  async handleRestoreSavedGroupSettings(payload) {
    const body = objectPayload(payload)
    await this.restoreSavedGroupSettings()
    return await this.groupSettingsResult(body)
  }

  async handleRestoreDefaultGroups(payload) {
    const body = objectPayload(payload)
    await this.restoreDefaultGroups()
    return await this.groupSettingsResult(body)
  }

  async scenarioResult(body) {
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.length > 0 ? body.sessionId : undefined
    if (sessionId === undefined) return { scenarios: this.scenarioSummaries() }
    return await this.snapshot(await this.getController(sessionId))
  }

  async handleSaveScenario(payload) {
    return await this.mutateSession(payload, async (controller, body) => {
      const name = text(body.name, 'name', { max: 80 }).trim()
      const config = cloneConfig(desiredConfig(controller.record))
      const id = `scenario-${randomUUID().slice(0, 8)}`
      const now = timestamp()
      const scenario = { id, name, config, createdAt: now, updatedAt: now }
      await this.updateGlobal(state => {
        if (state.scenarios.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
          fail('SCENARIO_NAME_TAKEN', `A scenario named "${name}" already exists`)
        }
        return { ...state, scenarios: [...state.scenarios, scenario] }
      })
      return { scenarioId: id }
    })
  }

  async handleApplyScenario(payload) {
    return await this.mutateSession(payload, async (controller, body) => {
      const id = text(body.scenarioId, 'scenarioId', { max: 200 })
      const config = cloneConfig(this.scenarioById(id).config)
      const cache = {}
      if (config.disabledSkills.length > 0) {
        const snapshot = await controller.skillSnapshot().catch(() => null)
        const disabled = new Set(config.disabledSkills)
        for (const skill of snapshot?.skills ?? []) {
          if (disabled.has(skill.name) && (skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)) {
            cache[skill.name] = this.metaOfSkill(skill)
          }
        }
      }
      await this.editDesired(controller, (record, target) => {
        target.disabledTools = config.disabledTools
        target.disabledSkills = config.disabledSkills
        target.prompt = config.prompt
        for (const [skillName, meta] of Object.entries(cache)) record.skillCache[skillName] = meta
      })
      return { scenarioId: id }
    })
  }

  async handleUpdateScenario(payload) {
    return await this.mutateSession(payload, async (controller, body) => {
      const id = text(body.scenarioId, 'scenarioId', { max: 200 })
      const config = cloneConfig(desiredConfig(controller.record))
      const now = timestamp()
      await this.updateGlobal(state => {
        const index = state.scenarios.findIndex(item => item.id === id)
        if (index === -1) fail('SCENARIO_NOT_FOUND', 'Scenario not found')
        const scenarios = [...state.scenarios]
        scenarios[index] = { ...state.scenarios[index], config, updatedAt: now }
        return { ...state, scenarios }
      })
      return { scenarioId: id }
    })
  }

  async handleRenameScenario(payload) {
    const body = objectPayload(payload)
    const id = text(body.scenarioId, 'scenarioId', { max: 200 })
    const name = text(body.name, 'name', { max: 80 }).trim()
    const now = timestamp()
    await this.updateGlobal(state => {
      const index = state.scenarios.findIndex(item => item.id === id)
      if (index === -1) fail('SCENARIO_NOT_FOUND', 'Scenario not found')
      if (state.scenarios.some((item, current) => current !== index && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        fail('SCENARIO_NAME_TAKEN', `A scenario named "${name}" already exists`)
      }
      const scenarios = [...state.scenarios]
      scenarios[index] = { ...state.scenarios[index], name, updatedAt: now }
      return { ...state, scenarios }
    })
    return await this.scenarioResult(body)
  }

  async handleDeleteScenario(payload) {
    const body = objectPayload(payload)
    const id = text(body.scenarioId, 'scenarioId', { max: 200 })
    await this.updateGlobal(state => {
      if (!state.scenarios.some(item => item.id === id)) fail('SCENARIO_NOT_FOUND', 'Scenario not found')
      return { ...state, scenarios: state.scenarios.filter(item => item.id !== id) }
    })
    return await this.scenarioResult(body)
  }

  async handleSkillBody(payload) {
    const body = objectPayload(payload)
    const controller = await this.getController(sessionIdOf(body))
    const skillName = text(body.name, 'name', { max: 200 })
    const skills = controller.agent.ctx.get('skills')
    if (skills === undefined) fail('SKILLS_UNAVAILABLE', 'The skills service is unavailable in this session')
    const lookup = await controller.skillLookup()
    const skill = await skills.get(skillName, lookup)
    if (skill === undefined || (skill.invocation?.modelInvocable !== true && skill.invocation?.userInvocable !== true)) {
      fail('SKILL_NOT_FOUND', 'Skill not found or disabled in this session')
    }
    return { name: skill.name, content: skill.content, description: skill.description, source: skill.source, provider: skill.provider }
  }
}

export async function apply(ctx) {
  const host = new ContextDeckHost(ctx)
  await host.start()
}

export { ContextDeckHost }
