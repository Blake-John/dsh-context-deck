/**
 * Context Deck — host plane.
 *
 * One per-session overlay controls tools, skills, and system-prompt sections.
 * The browser talks to this plugin through `connection.rpc` on `/context-deck`.
 * All state is owned here; the client only renders snapshots and sends intents.
 */
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  BUILTIN_GROUPS, TIMINGS, addPromptOrderItem, clearSection, cloneConfig, cloneRecord, createRecord, emptyPromptConfig,
  customSectionName, desiredConfig, groupState, isCustomSectionName, isPlainObject,
  normalizeGroups, normalizePresetAssets, normalizePresetMaintenance, normalizePromptConfig, normalizeRecord, normalizeScenarios,
  removeCustomSection, removePromptOrderItem, sameConfig, schemaFor,
  setPromptOrder, setSectionDisabled, setSectionOverride, setSkillEnabled, setToolEnabled, sortedStrings,
  upsertCustomSection,
} from './lib/state.js'
import { errorMessage, interpolateText, renderContexts, renderSections } from './lib/prompt.js'
import { arrangeCustomOrder, initialBlockOrder } from './lib/order.js'
import { PRESET_CATALOG } from './lib/preset-catalog.js'
import {
  buildPresetBundleFiles, composePresetControls, createPresetSnapshot, presetConfigCounts,
  validatePresetId, validatePresetName, normalizePresetDescription, normalizeGeneratedScenario,
} from './lib/agent-preset.js'
import {
  discardGeneratedPresetBackup, listGeneratedPresets, presetStoreRootForProfile, readGeneratedPreset,
  readGeneratedPresetRecord, readGeneratedPresetV2, readGeneratedPresetV3, removeGeneratedPreset,
  replaceGeneratedPresetV2, replaceGeneratedPresetV3,
  resolvePresetStoreRoot, restoreGeneratedPresetV2, writeGeneratedPreset, writeGeneratedPresetV2,
  writeGeneratedPresetV3,
} from './lib/agent-preset-store.js'
import {
  buildPresetBundleV2Files, extractPresetControls, normalizePresetDraft, parseCompositionYaml, serializeComposition,
} from './lib/preset-v2.js'
import { buildPresetBundleV3Files, readNativeAllowFromPlugins, readScenarioFromPatch } from './lib/preset-v3.js'
import { parseEntryYaml, stringifyEntryYaml } from './lib/entry-yaml.js'
import { PRESET_CONTROL_VERSION, normalizeAllowedList } from './lib/agent-preset.js'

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
  TOOL_SUBAGENT: 2800,
  TOOL_REPORT: 2900,
  TOOL_COMPUTER_USE: 3000,
  MCP_SERVERS: 3100,
  TOOLS_SDK: 5000,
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

const PRESET_OVERLAY_LINE = /^[ \t]*(?:-[ \t]+)?name:[ \t]*['"]?dsh-context-deck\/preset['"]?[ \t]*$/m

const PRESET_PREVIEW_REASONS = Object.freeze({
  AGENT_PRESETS_UNAVAILABLE: 'agent-preset-service-unavailable',
  PLUGIN_MANAGER_UNAVAILABLE: 'plugin-manager-unavailable',
  PRESET_STORE_UNAVAILABLE: 'preset-store-unavailable',
  SESSION_INACTIVE: 'session-inactive',
  NO_AGENT_PRESET: 'no-agent-preset',
  AGENT_PRESET_BROKEN: 'source-preset-broken',
  AGENT_PRESET_UNREADABLE: 'source-preset-unreadable',
  GENERATED_PRESET_UNREADABLE: 'generated-source-unreadable',
  SOURCE_PRESET_UNSUPPORTED: 'source-preset-unsupported',
})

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
      const assets = normalizePresetAssets(value.assets, 'context_deck global.assets')
      const maintenance = normalizePresetMaintenance(value.maintenance, 'context_deck global.maintenance')
      return {
        groups: normalizeGroups(value.groups),
        // Global writes from older builds carry only `groups`; treat those as
        // already seeded so upgrading never overwrites a user's own groups.
        seeded: value.seeded !== false,
        savedGroups,
        savedAt: savedGroups === null ? null : (typeof value.savedAt === 'string' ? value.savedAt : null),
        scenarios: normalizeScenarios(value.scenarios),
        assets,
        maintenance,
      }
    }),
    // Never-written profiles get an explicit first-run seed in initializeStorage.
    initial: {
      groups: [], seeded: false, savedGroups: null, savedAt: null, scenarios: [],
      assets: { toolPresets: [], skillPresets: [] },
      maintenance: [],
    },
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

function valueReferencesPreset(value, targetId) {
  if (Array.isArray(value)) return value.some(item => valueReferencesPreset(item, targetId))
  if (!isPlainObject(value)) return false
  if (value.agentPreset === targetId) return true
  if (Array.isArray(value.allowedAgentPresets) && value.allowedAgentPresets.includes(targetId)) return true
  for (const item of Object.values(value)) {
    if (valueReferencesPreset(item, targetId)) return true
  }
  return false
}

function changeApplied(result) {
  return result?.application === 'applied'
}

function changeDiagnostic(result, fallback) {
  if (result?.error === undefined) return fallback
  return [result.error.code, result.error.diagnostic, result.error.message]
    .filter(value => typeof value === 'string' && value.length > 0)
    .join(': ') || fallback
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
    // Session-level overrides run outside a generated preset's fixed prompt
    // layer, so a user can still adjust a session without mutating the preset.
    this.promptDispose = this.agent.ctx.on('system-prompt/assemble', this.onAssemble, { prepend: true })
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
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.presetRootOverride = typeof options.presetRoot === 'string' && options.presetRoot.length > 0
      ? options.presetRoot
      : null
    this.domain = null
    this.sessionsTable = null
    this.groups = []
    this.savedGroups = null
    this.savedAt = null
    this.scenarios = []
    this.assets = { toolPresets: [], skillPresets: [] }
    this.maintenance = []
    this.ready = null
    this.controllers = new Map()
    this.setupPending = new Map()
    this.sessionLocks = new Map()
    this.presetSwitchPending = new Map()
    this.presetLocks = new Map()
    this.presetDefaultsCache = new Map()
    this.globalLock = Promise.resolve()
    this.maintenanceRunning = false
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
  async currentOrderEntries(controller, config, { includeInheritedCustom = false } = {}) {
    const entries = []
    const systemPrompt = controller.agent.ctx.get('systemPrompt')
    let base
    if (systemPrompt !== undefined) {
      try { base = await systemPrompt.assemble(controller.assembleContext({ [BYPASS]: true })) } catch { base = undefined }
    }
    const guidance = this.guidanceContext(controller)
    if (base !== undefined) {
      for (const section of base.sections) {
        if (section.retire) continue
        if (isCustomSectionName(section.name)) {
          if (includeInheritedCustom
            && !config.prompt.custom.some(item => customSectionName(item.id) === section.name)) {
            entries.push({
              name: section.name,
              category: 'custom',
              guidanceGroupId: null,
              nativeOrder: section.order,
            })
          }
          continue
        }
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
      this.assets = { toolPresets: [], skillPresets: [] }
      this.maintenance = []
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
    this.assets = normalizePresetAssets(global?.assets, 'context_deck global.assets')
    this.maintenance = normalizePresetMaintenance(global?.maintenance, 'context_deck global.maintenance')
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
      try {
        await this.runPresetMaintenance()
      } catch (error) {
        this.warn(`completing pending preset maintenance failed: ${errorMessage(error)}`)
      }
      try {
        await this.removeLegacyBoundPromptScenarios()
      } catch (error) {
        this.warn(`removing legacy linked prompt scenarios failed: ${errorMessage(error)}`)
      }
      // The profile plugin manager may become available after this plugin
      // starts. Retry pending bundle cleanup when it does.
      this.ctx.inject(['pluginManager'], () => {
        void this.ready.then(() => this.runPresetMaintenance()).catch((error) => {
          this.warn(`retrying pending preset maintenance failed: ${errorMessage(error)}`)
        })
      })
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
        if (controller !== undefined && controller.agent.session === session) {
          controller.handleSessionEvent(event)
          if (event.type === 'agent-preset/selected') this.queuePresetSwitch(controller)
        }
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
      let seeded = false
      if (record === undefined) {
        const sourceId = this.findForkSource(agent)
        if (sourceId !== undefined) {
          const source = this.recordForSession(sourceId)
          if (source !== undefined) {
            record = cloneRecord(source)
            copied = true
          }
        }
        if (record === undefined) {
          record = createRecord()
          const baseline = await this.presetDefaultsBaseline(agent)
          if (baseline !== null) {
            record.active.disabledTools = structuredClone(baseline.disabledTools)
            record.active.disabledSkills = structuredClone(baseline.disabledSkills)
            record.active.prompt = structuredClone(baseline.prompt)
            record = normalizeRecord({ ...record, presetBaseline: baseline })
            seeded = true
          }
        }
      }
      const controller = new AgentController(this, agent, record)
      this.controllers.set(id, controller)
      controller.start()
      if (copied || seeded) {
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

  /**
   * Apply a preset switch in the background while tracking it per session.
   *
   * Applying defaults reads the generated preset from disk, so an RPC that
   * arrives right after the event can otherwise observe the previous preset.
   * Queue switches in event order and let {@link getController} wait for the
   * in-flight application before serving any snapshot or mutation.
   * @param controller - session controller whose preset changed.
   */
  queuePresetSwitch(controller) {
    const id = controller.id
    const previous = this.presetSwitchPending.get(id) ?? Promise.resolve()
    const pending = previous.catch(() => {}).then(() => this.handleAgentPresetSelected(controller))
    this.presetSwitchPending.set(id, pending)
    const settle = () => {
      if (this.presetSwitchPending.get(id) === pending) this.presetSwitchPending.delete(id)
    }
    void pending.then(settle, settle)
  }

  promptScenarioForPreset(presetId) {
    return this.scenarios.find(scenario => (scenario.kind ?? 'full') === 'prompt'
      && scenario.boundPresetId === presetId)
  }

  async readGeneratedPresetDefaults(presetId) {
    const root = this.presetStoreRoot()
    if (typeof root !== 'string' || root.length === 0) return null
    let record
    try {
      record = await readGeneratedPresetRecord(root, presetId)
    } catch {
      return null
    }
    if (record === undefined || (record.format !== 2 && record.format !== 3)) return null
    if (record.format === 3) {
      const scenario = readScenarioFromPatch(record.patchYaml, presetId)
      return {
        allowedTools: record.draft !== null
          ? [...record.draft.allowedTools]
          : normalizeAllowedList(record.metadata.allowedTools ?? [], 'allowedTools'),
        allowedSkills: record.draft !== null
          ? [...record.draft.allowedSkills]
          : normalizeAllowedList(record.metadata.allowedSkills ?? [], 'allowedSkills'),
        prompt: normalizePromptConfig(structuredClone(
          scenario?.prompt ?? record.draft?.prompt ?? emptyPromptConfig(),
        )),
        disabledTools: scenario?.disabledTools ?? record.draft?.disabledTools ?? [],
        disabledSkills: scenario?.disabledSkills ?? record.draft?.disabledSkills ?? [],
      }
    }
    if (record.draft !== null) {
      return {
        allowedTools: [...record.draft.allowedTools],
        allowedSkills: [...record.draft.allowedSkills],
        prompt: structuredClone(record.draft.prompt),
        disabledTools: record.draft.disabledTools ?? [],
        disabledSkills: record.draft.disabledSkills ?? [],
      }
    }
    const scenario = this.promptScenarioForPreset(presetId)
    return {
      allowedTools: normalizeAllowedList(record.metadata.allowedTools ?? [], 'allowedTools'),
      allowedSkills: normalizeAllowedList(record.metadata.allowedSkills ?? [], 'allowedSkills'),
      prompt: scenario === undefined
        ? emptyPromptConfig()
        : normalizePromptConfig(structuredClone(scenario.config.prompt)),
      disabledTools: [],
      disabledSkills: [],
    }
  }

  async generatedPresetDefaults(presetId, options = {}) {
    const fresh = options.fresh === true
    if (!fresh && this.presetDefaultsCache.has(presetId)) return this.presetDefaultsCache.get(presetId)
    const defaults = await this.readGeneratedPresetDefaults(presetId)
    this.presetDefaultsCache.set(presetId, defaults)
    return defaults
  }

  /** Default controls an Agent's current composition should receive. */
  async presetDefaultsBaseline(agent) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) return null
    let presetId
    try {
      presetId = presets.composedPreset(agent.ctx)
    } catch {
      return null
    }
    if (typeof presetId !== 'string' || presetId.length === 0) return null
    const defaults = await this.generatedPresetDefaults(presetId)
    if (defaults === null) {
      return {
        presetId,
        scenarioId: null,
        disabledTools: [],
        disabledSkills: [],
        prompt: emptyPromptConfig(),
      }
    }
    return {
      presetId,
      scenarioId: null,
      disabledTools: [...defaults.disabledTools],
      disabledSkills: [...defaults.disabledSkills],
      prompt: normalizePromptConfig(structuredClone(defaults.prompt)),
    }
  }

  /**
   * Capability boundary configured by a generated V2 preset, or null when the
   * session's preset has no Context Deck capability boundary (for example
   * standard or third-party presets).
   */
  async sessionCapability(controller) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) return null
    let presetId
    try {
      presetId = presets.composedPreset(controller.agent.ctx)
    } catch {
      return null
    }
    if (typeof presetId !== 'string' || presetId.length === 0) return null
    const defaults = await this.generatedPresetDefaults(presetId)
    if (defaults === null) return null
    return {
      tools: new Set(defaults.allowedTools),
      skills: new Set(defaults.allowedSkills),
    }
  }

  async handleAgentPresetSelected(controller) {
    if (this.disposed) return
    try {
      const record = controller.record
      const previous = record.presetBaseline
      if (previous === undefined || previous === null || record.pending !== null) return
      const previousConfig = {
        disabledTools: previous.disabledTools ?? [],
        disabledSkills: previous.disabledSkills ?? [],
        prompt: previous.prompt,
      }
      if (!isDeepStrictEqual(desiredConfig(record), previousConfig)) return
      const baseline = await this.presetDefaultsBaseline(controller.agent)
      if (baseline === null) return
      const baselineConfig = {
        disabledTools: baseline.disabledTools,
        disabledSkills: baseline.disabledSkills,
        prompt: baseline.prompt,
      }
      if (previous.presetId === baseline.presetId && isDeepStrictEqual(previousConfig, baselineConfig)) return
      const next = cloneRecord(record)
      next.active = cloneConfig(structuredClone(baselineConfig))
      next.presetBaseline = baseline
      await this.replaceRecord(controller, next)
    } catch (error) {
      this.warn(`applying preset defaults after a preset switch failed: ${errorMessage(error)}`)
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
    const controller = await this.ensureAgent(agent)
    while (true) {
      const pending = this.presetSwitchPending.get(id)
      if (pending === undefined) return controller
      await pending.catch(() => {})
      if (this.presetSwitchPending.get(id) === pending) this.presetSwitchPending.delete(id)
    }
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
        assets: this.assets,
        maintenance: this.maintenance,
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
      const assets = normalizePresetAssets(next.assets, 'context_deck global.assets')
      const maintenance = normalizePresetMaintenance(next.maintenance, 'context_deck global.maintenance')
      await this.domain.global.set({ groups, seeded: true, savedGroups, savedAt, scenarios, assets, maintenance })
      this.groups = groups
      this.savedGroups = savedGroups
      this.savedAt = savedAt
      this.scenarios = scenarios
      this.assets = assets
      this.maintenance = maintenance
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
        kind: scenario.kind ?? 'full',
        ...(scenario.boundPresetId === undefined ? {} : { boundPresetId: scenario.boundPresetId }),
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

  presetStoreRoot() {
    if (this.presetRootOverride !== null) return this.presetRootOverride
    const profile = this.ctx.get('profileContext')
    if (profile !== undefined) return presetStoreRootForProfile(profile)
    return resolvePresetStoreRoot(process.env)
  }

  suggestPresetId(existingIds) {
    const used = new Set(existingIds)
    while (true) {
      const id = `deck-${randomUUID().slice(0, 8)}`
      if (!used.has(id)) return id
    }
  }

  async readAgentPresetSource(controller) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
    let sourceId
    try {
      sourceId = presets.composedPreset(controller.agent.ctx)
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Could not read the session's agent preset: ${errorMessage(error)}`)
    }
    if (typeof sourceId !== 'string' || sourceId.length === 0) {
      fail('NO_AGENT_PRESET', 'This session is not composed under an agent preset')
    }
    let resolved
    try {
      resolved = await presets.resolve(sourceId)
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Could not resolve source preset "${sourceId}": ${errorMessage(error)}`)
    }
    if (typeof resolved?.broken === 'string' && resolved.broken.length > 0) {
      fail('AGENT_PRESET_BROKEN', `Source agent preset "${sourceId}" failed activation: ${resolved.broken}`)
    }
    let document
    try {
      document = await presets.readDocument(sourceId)
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Could not read source preset "${sourceId}": ${errorMessage(error)}`)
    }
    if (document === null || typeof document !== 'object' || typeof document.content !== 'string') {
      fail('AGENT_PRESET_UNREADABLE', `Source preset "${sourceId}" has no readable plugin declaration`)
    }

    let basePluginsYaml = document.content
    let baseSnapshot
    const root = this.presetStoreRoot()
    const safeSourceId = /^[a-z0-9][a-z0-9-]{0,47}$/.test(sourceId)
    if (typeof root === 'string' && root.length > 0 && safeSourceId) {
      let generated
      try {
        generated = await readGeneratedPreset(root, sourceId)
      } catch (error) {
        fail('GENERATED_PRESET_UNREADABLE', `Could not read generated preset "${sourceId}": ${errorMessage(error)}`)
      }
      if (generated !== undefined) {
        basePluginsYaml = generated.basePluginsYaml
        baseSnapshot = generated.snapshot
      } else if (PRESET_OVERLAY_LINE.test(document.content)) {
        fail('SOURCE_PRESET_UNSUPPORTED', `Source preset "${sourceId}" already contains a Context Deck control layer`)
      }
    } else if (PRESET_OVERLAY_LINE.test(document.content)) {
      fail('SOURCE_PRESET_UNSUPPORTED', `Source preset "${sourceId}" already contains a Context Deck control layer`)
    }

    return {
      presets,
      sourceId,
      name: typeof document.name === 'string' && document.name.length > 0 ? document.name : sourceId,
      description: typeof document.description === 'string' ? document.description : '',
      basePluginsYaml,
      ...(baseSnapshot === undefined ? {} : { baseSnapshot }),
    }
  }

  async analyzePresetCreation(sessionId) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
    const manager = this.ctx.get('pluginManager')
    if (manager === undefined || typeof manager.installBundle !== 'function') {
      fail('PLUGIN_MANAGER_UNAVAILABLE', 'The profile plugin manager is unavailable')
    }
    const root = this.presetStoreRoot()
    if (typeof root !== 'string' || root.length === 0) {
      fail('PRESET_STORE_UNAVAILABLE', 'The current profile storage directory is unavailable')
    }
    const controller = await this.getController(sessionId)
    const source = await this.readAgentPresetSource(controller)
    const sessionConfig = cloneConfig(desiredConfig(controller.record))
    let sessionOrder
    if (Array.isArray(sessionConfig.prompt.order)) {
      const entries = await this.currentOrderEntries(controller, sessionConfig, { includeInheritedCustom: true })
      sessionOrder = arrangeCustomOrder(entries, sessionConfig.prompt.order).order
    }
    const config = composePresetControls(source.baseSnapshot, sessionConfig, sessionOrder)
    const assembled = await this.snapshot(controller)
    const guidanceSections = [...new Set((assembled.prompt?.sections ?? [])
      .filter(section => section.category === 'guidance' && typeof section.name === 'string')
      .map(section => section.name)
      .concat(source.baseSnapshot?.guidanceSections ?? []))]
    let rows
    try {
      rows = await presets.list()
    } catch (error) {
      fail('AGENT_PRESETS_UNAVAILABLE', `Could not list agent presets: ${errorMessage(error)}`)
    }
    return {
      controller,
      presets,
      manager,
      root,
      source,
      config,
      guidanceSections,
      existingIds: rows.map(row => row.id),
      counts: presetConfigCounts(config),
      hasPending: controller.record.pending !== null,
      record: controller.record,
    }
  }

  async previewAgentPreset(payload) {
    const body = objectPayload(payload)
    const sessionId = sessionIdOf(body)
    try {
      const data = await this.analyzePresetCreation(sessionId)
      return {
        available: true,
        sourcePreset: {
          id: data.source.sourceId,
          name: data.source.name,
          description: data.source.description,
        },
        hasPending: data.hasPending,
        counts: data.counts,
        suggestedId: this.suggestPresetId(data.existingIds),
        existingIds: data.existingIds,
      }
    } catch (error) {
      if (error instanceof DeckError) {
        const reason = PRESET_PREVIEW_REASONS[error.code]
        if (reason !== undefined) {
          return { available: false, reason, message: error.message }
        }
      }
      throw error
    }
  }

  async rollbackGeneratedPreset(analysis, presetId, packageName) {
    let removal
    try {
      removal = await analysis.manager.removeBundle(packageName)
    } catch (error) {
      return { removed: false, detail: errorMessage(error) }
    }
    if (removal?.error !== undefined) {
      const detail = [removal.error.code, removal.error.diagnostic].filter(Boolean).join(': ')
      return { removed: false, detail: detail || 'bundle removal failed' }
    }
    if (removal?.application === 'restart-required') {
      return { removed: false, detail: 'bundle removal requires a restart' }
    }
    try {
      await removeGeneratedPreset(analysis.root, presetId)
    } catch (error) {
      return { removed: true, detail: errorMessage(error) }
    }
    return { removed: true }
  }

  async handleCreateAgentPreset(payload) {
    const body = objectPayload(payload)
    const sessionId = sessionIdOf(body)
    let name
    try {
      name = validatePresetName(text(body.name, 'name', { max: 80 }))
    } catch (error) {
      fail('BAD_REQUEST', errorMessage(error))
    }
    let description
    try {
      description = normalizePresetDescription(text(body.description ?? '', 'description', {
        allowEmpty: true, max: 400,
      }))
    } catch (error) {
      fail('BAD_REQUEST', errorMessage(error))
    }
    const includeSkills = body.includeSkills === undefined ? false : boolean(body.includeSkills, 'includeSkills')
    let requestedId
    if (body.presetId !== undefined && body.presetId !== null && body.presetId !== '') {
      try {
        requestedId = validatePresetId(text(body.presetId, 'presetId', { max: 48 }).trim())
      } catch (error) {
        fail('BAD_REQUEST', errorMessage(error))
      }
    }

    const analysis = await this.withSessionLock(sessionId, () => this.analyzePresetCreation(sessionId))
    const presetId = requestedId ?? this.suggestPresetId(analysis.existingIds)
    if (analysis.existingIds.includes(presetId)) {
      fail('PRESET_ID_TAKEN', `An agent preset with id "${presetId}" already exists`)
    }

    const skillCache = { ...(analysis.source.baseSnapshot?.skillCache ?? {}) }
    if (includeSkills) {
      for (const skillName of analysis.config.disabledSkills) {
        const meta = analysis.record.skillCache?.[skillName] ?? skillCache[skillName]
        if (meta !== undefined) skillCache[skillName] = meta
      }
    }

    let snapshot
    let files
    try {
      snapshot = createPresetSnapshot({
        presetId,
        config: analysis.config,
        includeSkills,
        skillCache,
        guidanceSections: analysis.guidanceSections,
      })
      files = buildPresetBundleFiles({
        presetId,
        name,
        description,
        sourcePresetId: analysis.source.sourceId,
        basePluginsYaml: analysis.source.basePluginsYaml,
        snapshot,
      })
    } catch (error) {
      fail('PRESET_BUILD_FAILED', errorMessage(error))
    }

    let directory
    try {
      directory = await writeGeneratedPreset(analysis.root, presetId, files)
    } catch (error) {
      if (error?.code === 'PRESET_BUNDLE_EXISTS') {
        fail('PRESET_ID_TAKEN', `An agent preset with id "${presetId}" already exists`)
      }
      fail('PRESET_WRITE_FAILED', `Could not write the generated preset bundle: ${errorMessage(error)}`)
    }

    let result
    try {
      result = await analysis.manager.installBundle(directory, {
        expected: { name: files.packageName, version: '1.0.0' },
      })
    } catch (error) {
      await removeGeneratedPreset(analysis.root, presetId).catch(() => {})
      fail('PRESET_INSTALL_FAILED', `Could not install the generated preset bundle: ${errorMessage(error)}`)
    }

    const failureDetail = result?.error === undefined
      ? undefined
      : [result.error.code, result.error.diagnostic].filter(Boolean).join(': ') || 'installation did not apply'
    if (result?.application === 'restart-required') {
      return {
        presetId,
        name,
        description,
        sourcePresetId: analysis.source.sourceId,
        packageName: files.packageName,
        application: result.application,
        ...(result.restartReason === undefined ? {} : { restartReason: result.restartReason }),
        ...(Array.isArray(result.warnings) && result.warnings.length > 0 ? { warnings: result.warnings } : {}),
      }
    }
    if (result?.application !== 'applied') {
      let rollback = null
      if (result?.bundle === files.packageName || result?.changed === true) {
        rollback = await this.rollbackGeneratedPreset(analysis, presetId, files.packageName)
      } else {
        try {
          await removeGeneratedPreset(analysis.root, presetId)
          rollback = { removed: true }
        } catch (error) {
          rollback = { removed: false, detail: errorMessage(error) }
        }
      }
      const suffix = rollback?.removed
        ? ' The generated bundle was removed.'
        : ` Rollback incomplete: ${rollback?.detail ?? 'unknown error'}`
      fail('PRESET_INSTALL_FAILED', `${failureDetail || 'The generated preset bundle did not apply'}.${suffix}`)
    }

    let verified
    try {
      verified = await analysis.presets.resolve(presetId)
    } catch (error) {
      const rollback = await this.rollbackGeneratedPreset(analysis, presetId, files.packageName)
      const suffix = rollback.removed ? ' The generated bundle was removed.' : ` Rollback incomplete: ${rollback.detail ?? 'unknown error'}`
      fail('PRESET_ACTIVATION_FAILED', `The installed preset could not be resolved: ${errorMessage(error)}.${suffix}`)
    }
    if (typeof verified?.broken === 'string' && verified.broken.length > 0) {
      const rollback = await this.rollbackGeneratedPreset(analysis, presetId, files.packageName)
      const suffix = rollback.removed ? ' The generated bundle was removed.' : ` Rollback incomplete: ${rollback.detail ?? 'unknown error'}`
      fail('PRESET_ACTIVATION_FAILED', `The generated agent preset failed activation: ${verified.broken}.${suffix}`)
    }
    return {
      presetId,
      name,
      description,
      sourcePresetId: analysis.source.sourceId,
      packageName: files.packageName,
      application: result.application,
      ...(result.restartReason === undefined ? {} : { restartReason: result.restartReason }),
      ...(Array.isArray(result.warnings) && result.warnings.length > 0 ? { warnings: result.warnings } : {}),
    }
  }

  /** Probe a source preset's visible tool and skill definitions without creating an Agent. */
  async probePresetCapabilities(presetId, cwd) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined || typeof presets.acquireScope !== 'function') {
      return { tools: [], skills: [], warnings: ['The runtime does not expose preset scope probing.'] }
    }
    const warnings = []
    let scope
    try {
      scope = await presets.acquireScope(presetId)
    } catch (error) {
      return { tools: [], skills: [], warnings: [`Could not probe source preset "${presetId}": ${errorMessage(error)}`] }
    }
    try {
      let tools = []
      const toolService = this.ctx.get('tools')
      if (toolService !== undefined) {
        try {
          // `getAll` is the public scoped enumeration; do not rely on the
          // service's private `names()` helper, which is not a contract.
          tools = [...new Set((toolService.getAll(scope.key) ?? [])
            .map(definition => definition?.name)
            .filter(name => typeof name === 'string' && name.length > 0))]
        } catch (error) {
          warnings.push(`Could not list tools from source preset "${presetId}": ${errorMessage(error)}`)
        }
      }
      let skills = []
      const skillService = this.ctx.get('skills')
      if (skillService !== undefined) {
        try {
          const lookup = { scope: scope.key, ...(typeof cwd === 'string' && cwd.length > 0 ? { cwd } : {}) }
          const snapshot = await skillService.snapshot(lookup)
          skills = [...new Set((snapshot?.skills ?? [])
            .filter(skill => skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)
            .map(skill => skill.name)
            .filter(name => typeof name === 'string' && name.length > 0))]
        } catch (error) {
          warnings.push(`Could not list skills from source preset "${presetId}": ${errorMessage(error)}`)
        }
      }
      return { tools: tools.sort((a, b) => a.localeCompare(b)), skills: skills.sort((a, b) => a.localeCompare(b)), warnings }
    } finally {
      try {
        if (typeof scope[Symbol.asyncDispose] === 'function') await scope[Symbol.asyncDispose]()
      } catch { /* best effort */ }
    }
  }

  catalogToolNames() {
    const names = new Set()
    for (const feature of PRESET_CATALOG.features) {
      for (const name of feature.tools ?? []) names.add(name)
    }
    for (const name of ['list_subagent_models', 'subagent', 'subagent_fork', 'send_message', 'wait_agent', 'list_agents']) names.add(name)
    names.delete('run_code')
    return [...names]
  }

  /**
   * Best-effort universe used to materialize the static V3 skill snapshot.
   * Native `tool-skill.excludedSkills` is computed at generation time; new
   * skills are picked up by saving/refreshing the preset again.
   */
  async knownSkillUniverse(extra = []) {
    const names = new Set(extra)
    const skills = this.ctx.get('skills')
    if (skills !== undefined) {
      try {
        const listed = typeof skills.list === 'function'
          ? await skills.list({})
          : (await skills.snapshot({}))?.skills ?? []
        for (const skill of listed) {
          if (typeof skill?.name === 'string' && skill.name.length > 0) names.add(skill.name)
        }
      } catch { /* catalog unavailable */ }
    }
    for (const controller of this.controllers.values()) {
      try {
        const snapshot = await controller.skillSnapshot()
        for (const skill of snapshot?.skills ?? []) {
          if (typeof skill?.name === 'string' && skill.name.length > 0) names.add(skill.name)
        }
      } catch { /* session may be disposing */ }
    }
    try {
      const root = this.presetStoreRoot()
      if (typeof root === 'string' && root.length > 0) {
        for (const item of await listGeneratedPresets(root)) {
          for (const name of item.record?.draft?.allowedSkills ?? []) names.add(name)
        }
      }
    } catch { /* generated preset storage unavailable */ }
    return names
  }

  async excludedSkillsForDraft(draft) {
    const allowed = new Set(draft.allowedSkills)
    const universe = await this.knownSkillUniverse(draft.allowedSkills)
    const walk = (entries) => {
      if (!Array.isArray(entries)) return
      for (const entry of entries) {
        if (entry?.name === '@deepseek-ai/dsh-tool-skill' && Array.isArray(entry.config?.excludedSkills)) {
          for (const name of entry.config.excludedSkills) {
            if (typeof name === 'string' && name.length > 0) universe.add(name)
          }
        }
        if (Array.isArray(entry?.config)) walk(entry.config)
      }
    }
    walk(draft.plugins)
    return [...universe].filter(name => !allowed.has(name)).sort((a, b) => a.localeCompare(b))
  }

  uniqueScenarioNameIn(scenarios, baseName) {
    const base = (typeof baseName === 'string' && baseName.trim().length > 0 ? baseName.trim() : 'Agent').slice(0, 80)
    const taken = new Set(scenarios.map(item => item.name.toLocaleLowerCase()))
    if (!taken.has(base.toLocaleLowerCase())) return base
    let index = 2
    while (true) {
      const suffix = ` (${index})`
      const candidate = `${base.slice(0, 80 - suffix.length)}${suffix}`
      if (!taken.has(candidate.toLocaleLowerCase())) return candidate
      index += 1
    }
  }

  async removeScenarioRecord(id) {
    await this.updateGlobal(state => {
      if (!state.scenarios.some(item => item.id === id)) return state
      return { ...state, scenarios: state.scenarios.filter(item => item.id !== id) }
    })
  }

  /** Everything the Agent tab needs to start authoring without touching a preset. */
  async agentPresetWorkspace(payload) {
    const body = payload === undefined || payload === null ? {} : objectPayload(payload)
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.length > 0 ? body.sessionId : undefined
    const presetsService = this.ctx.get('agentPresets')
    const manager = this.ctx.get('pluginManager')
    let controller
    let sessionError
    if (sessionId !== undefined) {
      try { controller = await this.getController(sessionId) } catch (error) { sessionError = errorMessage(error) }
    }
    let presets = []
    if (presetsService !== undefined) {
      try {
        presets = await presetsService.list()
      } catch (error) {
        sessionError = sessionError ?? errorMessage(error)
      }
    }
    let currentPresetId = null
    if (controller !== undefined && presetsService !== undefined) {
      try { currentPresetId = presetsService.composedPreset(controller.agent.ctx) ?? null } catch { /* unavailable */ }
    }
    let snap = null
    if (controller !== undefined) {
      try { snap = await this.snapshot(controller) } catch (error) { sessionError = sessionError ?? errorMessage(error) }
    }
    const tools = new Set(this.catalogToolNames())
    for (const item of snap?.tools?.catalog ?? []) if (typeof item?.name === 'string') tools.add(item.name)
    for (const item of snap?.tools?.items ?? []) if (typeof item?.name === 'string') tools.add(item.name)
    const skills = new Set()
    for (const item of snap?.skills?.catalog ?? []) if (typeof item?.name === 'string') skills.add(item.name)
    for (const item of snap?.skills?.items ?? []) if (typeof item?.name === 'string') skills.add(item.name)
    tools.delete('run_code')
    const existingIds = presets.map(item => item.id)
    const scenarios = this.scenarios.map(scenario => ({
      id: scenario.id,
      name: scenario.name,
      kind: scenario.kind ?? 'full',
      ...(scenario.boundPresetId === undefined ? {} : { boundPresetId: scenario.boundPresetId }),
      config: cloneConfig(scenario.config),
      ...(scenario.template === undefined ? {} : { template: structuredClone(scenario.template) }),
      ...(scenario.createdAt === undefined ? {} : { createdAt: scenario.createdAt }),
      ...(scenario.updatedAt === undefined ? {} : { updatedAt: scenario.updatedAt }),
    }))
    const available = presetsService !== undefined
    const canInstall = manager !== undefined && typeof manager.installBundle === 'function'
      && typeof manager.removeBundle === 'function' && this.presetStoreRoot() !== undefined
    return {
      available,
      canInstall,
      reason: !available
        ? 'agent-preset-service-unavailable'
        : !canInstall ? 'plugin-manager-unavailable' : undefined,
      sessionAvailable: controller !== undefined,
      ...(sessionError === undefined ? {} : { sessionError }),
      currentPresetId,
      suggestedPresetId: this.suggestPresetId(existingIds),
      presets: presets.map(item => ({
        id: item.id,
        ...(typeof item.name === 'string' ? { name: item.name } : {}),
        ...(typeof item.description === 'string' ? { description: item.description } : {}),
        ...(typeof item.order === 'number' ? { order: item.order } : {}),
        ...(typeof item.broken === 'string' && item.broken.length > 0 ? { broken: item.broken } : {}),
      })),
      catalog: PRESET_CATALOG,
      tools: [...tools].sort((a, b) => a.localeCompare(b)),
      skills: [...skills].sort((a, b) => a.localeCompare(b)),
      assets: structuredClone(this.assets),
      scenarios,
      ...(controller === undefined ? {} : { currentPrompt: normalizePromptConfig(structuredClone(desiredConfig(controller.record).prompt)) }),
    }
  }

  async draftFromPresetSource(sourceId, suggestedPresetId, cwd) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
    let resolved
    try {
      resolved = await presets.resolve(sourceId)
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Could not resolve source preset "${sourceId}": ${errorMessage(error)}`)
    }
    if (typeof resolved?.broken === 'string' && resolved.broken.length > 0) {
      fail('AGENT_PRESET_BROKEN', `Source agent preset "${sourceId}" failed activation: ${resolved.broken}`)
    }
    let document
    try {
      document = await presets.readDocument(sourceId)
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Could not read source preset "${sourceId}": ${errorMessage(error)}`)
    }
    if (document === null || typeof document !== 'object' || typeof document.content !== 'string') {
      fail('AGENT_PRESET_UNREADABLE', `Source preset "${sourceId}" has no readable plugin declaration`)
    }
    let parsed
    try {
      parsed = parseEntryYaml(document.content)
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Source preset "${sourceId}" uses YAML outside the supported entry subset: ${errorMessage(error)}`)
    }
    if (parsed !== undefined && !Array.isArray(parsed)) {
      fail('AGENT_PRESET_UNREADABLE', `Source preset "${sourceId}" composition is not a plugin list`)
    }
    let extracted
    try {
      extracted = extractPresetControls(parsed ?? [])
    } catch (error) {
      fail('AGENT_PRESET_UNREADABLE', `Could not inspect source preset "${sourceId}": ${errorMessage(error)}`)
    }
    const control = extracted.controls.find(item => item.version === PRESET_CONTROL_VERSION) ?? extracted.controls[0]
    const probe = await this.probePresetCapabilities(sourceId, cwd)
    const warnings = [...probe.warnings]
    let allowedTools
    let allowedSkills
    let disabledTools = []
    let disabledSkills = []
    let prompt = emptyPromptConfig()
    let promptSource = 'empty'
    const generated = await this.generatedPresetDefaults(sourceId, { fresh: true })
    if (control?.version === PRESET_CONTROL_VERSION) {
      if (generated !== null) {
        allowedTools = [...generated.allowedTools]
        allowedSkills = [...generated.allowedSkills]
        prompt = normalizePromptConfig(structuredClone(generated.prompt))
        promptSource = 'preset-default'
      } else {
        allowedTools = [...control.allowedTools]
        allowedSkills = [...control.allowedSkills]
        const scenario = this.promptScenarioForPreset(sourceId)
        if (scenario !== undefined) {
          prompt = normalizePromptConfig(structuredClone(scenario.config.prompt))
          promptSource = 'linked-scenario'
        }
      }
    } else if (control !== undefined) {
      allowedTools = probe.tools.filter(name => !control.disabledTools.includes(name) && name !== 'run_code')
      allowedSkills = probe.skills.filter(name => !control.disabledSkills.includes(name))
      prompt = normalizePromptConfig(control.prompt)
      promptSource = 'legacy-snapshot'
    } else if (generated !== null) {
      allowedTools = [...generated.allowedTools]
      allowedSkills = [...generated.allowedSkills]
      disabledTools = [...(generated.disabledTools ?? [])]
      disabledSkills = [...(generated.disabledSkills ?? [])]
      prompt = normalizePromptConfig(structuredClone(generated.prompt))
      promptSource = 'preset-default'
    } else {
      allowedTools = probe.tools.filter(name => name !== 'run_code')
      allowedSkills = probe.skills
    }
    const sourceName = typeof document.name === 'string' && document.name.trim().length > 0
      ? document.name.trim().slice(0, 80)
      : sourceId
    return {
      suggestedPresetId,
      promptSource,
      warnings,
      availableTools: [...new Set([...probe.tools, ...allowedTools, ...this.catalogToolNames()])].filter(name => name !== 'run_code').sort((a, b) => a.localeCompare(b)),
      availableSkills: [...new Set([...probe.skills, ...allowedSkills])].sort((a, b) => a.localeCompare(b)),
      draft: {
        format: 2,
        presetId: suggestedPresetId,
        name: sourceName,
        description: typeof document.description === 'string' ? document.description : '',
        plugins: extracted.plugins,
        allowedTools: sortedStrings(allowedTools),
        allowedSkills: sortedStrings(allowedSkills),
        disabledTools: sortedStrings(disabledTools),
        disabledSkills: sortedStrings(disabledSkills),
        prompt,
        source: { kind: 'preset', presetId: sourceId },
      },
    }
  }

  async draftFromSessionSource(controller, suggestedPresetId) {
    const presets = this.ctx.get('agentPresets')
    let sourcePresetId = null
    if (presets !== undefined) {
      try { sourcePresetId = presets.composedPreset(controller.agent.ctx) ?? null } catch { /* none */ }
    }
    const warnings = []
    let plugins = []
    let sourceName = sourcePresetId ?? 'Session'
    let description = ''
    let baseAllowedTools = []
    let baseAllowedSkills = []
    if (sourcePresetId !== null) {
      const cwd = typeof controller.agent.session?.header?.cwd === 'string'
        ? controller.agent.session.header.cwd
        : undefined
      const fromPreset = await this.draftFromPresetSource(sourcePresetId, suggestedPresetId, cwd)
      plugins = fromPreset.draft.plugins
      sourceName = fromPreset.draft.name
      description = fromPreset.draft.description
      baseAllowedTools = fromPreset.draft.allowedTools
      baseAllowedSkills = fromPreset.draft.allowedSkills
      warnings.push(...fromPreset.warnings.filter(item => typeof item === 'string' && item.includes('Prompt scenario') === false))
    } else {
      warnings.push('The current session has no composed Agent Preset; only its current controls and available tools are copied.')
    }
    const desired = desiredConfig(controller.record)
    let visibleTools = []
    try { visibleTools = controller.visibleToolDefinitions().map(definition => definition.name) } catch { visibleTools = [] }
    let visibleSkills = []
    try {
      const snap = await controller.skillSnapshot()
      visibleSkills = (snap?.skills ?? [])
        .filter(skill => skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)
        .map(skill => skill.name)
    } catch { /* no skill catalog */ }
    const disabledTools = new Set(desired.disabledTools)
    const disabledSkills = new Set(desired.disabledSkills)
    const allowedTools = sortedStrings([...new Set([...baseAllowedTools, ...visibleTools])]
      .filter(name => name !== 'run_code' && !disabledTools.has(name)))
    const allowedSkills = sortedStrings([...new Set([...baseAllowedSkills, ...visibleSkills])]
      .filter(name => !disabledSkills.has(name)))
    const prompt = normalizePromptConfig(structuredClone(desired.prompt))
    return {
      suggestedPresetId,
      promptSource: 'session',
      warnings,
      availableTools: allowedTools,
      availableSkills: allowedSkills,
      draft: {
        format: 2,
        presetId: suggestedPresetId,
        name: sourceName.slice(0, 80),
        description,
        plugins,
        allowedTools,
        allowedSkills,
        prompt,
        source: { kind: 'session' },
      },
    }
  }

  async agentPresetSource(payload) {
    const body = objectPayload(payload)
    const sessionId = typeof body.sessionId === 'string' && body.sessionId.length > 0 ? body.sessionId : undefined
    const sourceInput = body.source === undefined || body.source === null ? { kind: 'blank' } : objectPayload(body.source)
    const kind = sourceInput.kind
    if (kind !== 'blank' && kind !== 'preset' && kind !== 'session') {
      fail('BAD_REQUEST', 'source.kind must be "blank", "preset", or "session"')
    }
    const presets = this.ctx.get('agentPresets')
    const existing = presets === undefined ? [] : await presets.list()
    const suggestedPresetId = this.suggestPresetId(existing.map(item => item.id))
    if (kind === 'blank') {
      return {
        suggestedPresetId,
        promptSource: 'empty',
        warnings: [],
        availableTools: [],
        availableSkills: [],
        draft: {
          format: 2,
          presetId: suggestedPresetId,
          name: '',
          description: '',
          plugins: [],
          allowedTools: [],
          allowedSkills: [],
          prompt: emptyPromptConfig(),
          source: { kind: 'blank' },
        },
      }
    }
    let controller
    let cwd
    if (sessionId !== undefined) {
      try {
        controller = await this.getController(sessionId)
        if (typeof controller.agent.session?.header?.cwd === 'string') cwd = controller.agent.session.header.cwd
      } catch (error) {
        fail('SESSION_INACTIVE', `Could not read the active session: ${errorMessage(error)}`)
      }
    }
    if (kind === 'preset') {
      const sourceId = text(sourceInput.presetId, 'source.presetId', { max: 200 })
      return await this.draftFromPresetSource(sourceId, suggestedPresetId, cwd)
    }
    if (controller === undefined) fail('SESSION_INACTIVE', 'A session is required to copy the current session state')
    return await this.draftFromSessionSource(controller, suggestedPresetId)
  }

  async agentPresetCompositionYaml(payload) {
    const body = objectPayload(payload)
    try {
      return { yaml: serializeComposition(body.plugins ?? []) }
    } catch (error) {
      fail('INVALID_COMPOSITION', errorMessage(error))
    }
  }

  async agentPresetCompositionFromYaml(payload) {
    const body = objectPayload(payload)
    const yaml = text(body.yaml, 'yaml', { allowEmpty: true, max: 1_000_000 })
    try {
      return { plugins: parseCompositionYaml(yaml) }
    } catch (error) {
      fail('INVALID_COMPOSITION', errorMessage(error))
    }
  }

  configurationYamlObject(draft) {
    return {
      presetId: draft.presetId,
      name: draft.name,
      description: draft.description,
      source: draft.source,
      plugins: draft.plugins,
      allowedTools: draft.allowedTools,
      allowedSkills: draft.allowedSkills,
      prompt: draft.prompt,
    }
  }

  /** Render the complete editable preset configuration, not only plugins. */
  async agentPresetConfigurationYaml(payload) {
    const body = objectPayload(payload)
    let draft
    try {
      draft = normalizePresetDraft(body.draft, { lenient: true })
    } catch (error) {
      fail('INVALID_PRESET_DRAFT', errorMessage(error))
    }
    return { yaml: stringifyEntryYaml(this.configurationYamlObject(draft)) }
  }

  /** Apply one complete configuration YAML document back into the draft. */
  async agentPresetConfigurationFromYaml(payload) {
    const body = objectPayload(payload)
    const yaml = text(body.yaml, 'yaml', { allowEmpty: true, max: 1_000_000 })
    let parsed
    try {
      parsed = parseEntryYaml(yaml)
    } catch (error) {
      fail('INVALID_CONFIG_YAML', errorMessage(error))
    }
    if (!isPlainObject(parsed)) {
      fail('INVALID_CONFIG_YAML', 'Current configuration YAML must be a mapping with presetId, name, plugins, allowedTools, allowedSkills, and prompt')
    }
    let draft
    try {
      draft = normalizePresetDraft(parsed)
    } catch (error) {
      fail('INVALID_CONFIG_YAML', errorMessage(error))
    }
    return { draft, yaml: stringifyEntryYaml(this.configurationYamlObject(draft)) }
  }

  async rollbackV2Creation({ root, presetId, files, manager, installedChanged, written }) {
    const problems = []
    if (installedChanged && manager !== undefined && typeof manager.removeBundle === 'function') {
      try {
        const removal = await manager.removeBundle(files.packageName)
        if (removal?.error !== undefined) {
          problems.push([removal.error.code, removal.error.diagnostic].filter(Boolean).join(': ') || 'bundle removal failed')
        } else if (removal?.application === 'restart-required') {
          problems.push('bundle removal requires a restart')
        }
      } catch (error) {
        problems.push(`bundle removal failed: ${errorMessage(error)}`)
      }
    }
    if (written) {
      try {
        await removeGeneratedPreset(root, presetId)
      } catch (error) {
        problems.push(`generated files could not be removed: ${errorMessage(error)}`)
      }
    }
    return problems
  }

  hasHmr() {
    return this.ctx.get('hmr') !== undefined
  }

  async withPresetLock(presetId, task) {
    const previous = this.presetLocks.get(presetId) ?? Promise.resolve()
    const run = previous.catch(() => {}).then(task)
    this.presetLocks.set(presetId, run.catch(() => {}))
    return await run
  }

  async loadManagedPreset(presetId) {
    const root = this.presetStoreRoot()
    if (typeof root !== 'string' || root.length === 0) {
      fail('PRESET_STORE_UNAVAILABLE', 'The current profile storage directory is unavailable')
    }
    let record
    try {
      record = await readGeneratedPresetRecord(root, presetId)
    } catch (error) {
      fail('PRESET_UNREADABLE', `Could not read generated preset "${presetId}": ${errorMessage(error)}`)
    }
    if (record === undefined) {
      fail('PRESET_NOT_MANAGED', `Preset "${presetId}" is not a Context Deck generated preset`)
    }
    return { root, record }
  }

  async managedDefaultPresetId(presets) {
    if (presets === undefined) return undefined
    try {
      if (typeof presets.defaultId === 'string') return presets.defaultId
    } catch { /* fall through to the roster */ }
    try {
      if (typeof presets.remoteExportList === 'function') {
        const roster = await presets.remoteExportList()
        return roster?.presets?.find(item => item.isDefault === true)?.id
      }
    } catch { /* no default is known */ }
    return undefined
  }

  async managedBundleMap(names) {
    const manager = this.ctx.get('pluginManager')
    if (manager === undefined || typeof manager.listBundles !== 'function' || names.length === 0) return new Map()
    try {
      const list = await manager.listBundles({ names })
      return new Map((Array.isArray(list) ? list : []).map(item => [item.name, item]))
    } catch (error) {
      this.warn(`listing generated preset bundles failed: ${errorMessage(error)}`)
      return new Map()
    }
  }

  livePresetUsers() {
    const users = new Map()
    const agents = this.ctx.get('agents')
    const presets = this.ctx.get('agentPresets')
    if (agents === undefined || presets === undefined) return users
    let list = []
    try { list = agents.list() ?? [] } catch { return users }
    for (const agent of list) {
      try {
        const id = presets.composedPreset(agent.ctx)
        if (typeof id === 'string' && id.length > 0) users.set(id, (users.get(id) ?? 0) + 1)
      } catch { /* unavailable agents do not count */ }
    }
    return users
  }

  managedPresetRevision(record, pending) {
    const hash = createHash('sha256')
    hash.update(record?.metadataText ?? (record?.metadata ? JSON.stringify(record.metadata) : ''))
    hash.update(record?.patchYaml ?? record?.basePluginsYaml ?? '')
    hash.update(record?.draftJson ?? '')
    hash.update(record?.snapshotJson ?? JSON.stringify(record?.snapshot ?? null))
    hash.update(JSON.stringify(pending ?? null))
    return hash.digest('hex')
  }

  async managedPresetInventory() {
    const root = this.presetStoreRoot()
    if (typeof root !== 'string' || root.length === 0) return { managed: [], warnings: [] }
    let listed
    try {
      listed = await listGeneratedPresets(root)
    } catch (error) {
      return { managed: [], warnings: [`Could not list generated presets: ${errorMessage(error)}`] }
    }
    const warnings = []
    const records = []
    for (const entry of listed) {
      if (entry.record !== undefined) records.push(entry.record)
      else warnings.push(`Generated preset "${entry.presetId}" could not be read: ${entry.error ?? 'unknown error'}`)
    }
    const presets = this.ctx.get('agentPresets')
    let rows = []
    if (presets !== undefined) {
      try { rows = await presets.list() } catch (error) { warnings.push(`Could not list agent presets: ${errorMessage(error)}`) }
    }
    const rowById = new Map(rows.map(row => [row.id, row]))
    const bundleMap = await this.managedBundleMap(records.map(record => record.metadata.packageName))
    const defaultId = await this.managedDefaultPresetId(presets)
    const liveUsers = this.livePresetUsers()
    const manager = this.ctx.get('pluginManager')
    const canManageBundles = manager !== undefined
      && typeof manager.installBundle === 'function' && typeof manager.removeBundle === 'function'
    const managed = records.map((record) => {
      const presetId = record.metadata.presetId
      const row = rowById.get(presetId)
      const bundle = bundleMap.get(record.metadata.packageName)
      const pendingItems = this.maintenance.filter(item => item.presetId === presetId)
      const pending = pendingItems.find(item => item.kind === 'delete') ?? pendingItems[0]
      const format = record.format
      const isDefault = defaultId === presetId
      const draft = record.draft ?? null
      const preferDraft = pending?.kind === 'prompt-update' || pending?.kind === 'update'
      const name = (preferDraft ? draft?.name : row?.name) ?? row?.name ?? draft?.name ?? presetId
      const description = (preferDraft ? draft?.description : row?.description) ?? row?.description ?? draft?.description ?? ''
      const pendingDelete = pending?.kind === 'delete'
      const canEdit = (format === 2 || format === 3) && row !== undefined && canManageBundles && !pendingDelete
      const canDelete = canManageBundles && !isDefault && !pendingDelete
      const health = pendingDelete
        ? 'pending-delete'
        : pending !== undefined ? 'pending-update' : typeof row?.broken === 'string' && row.broken.length > 0
          ? 'broken' : row === undefined ? 'unavailable' : 'ok'
      return {
        presetId,
        name,
        description,
        format,
        legacy: format === 1,
        packageName: record.metadata.packageName,
        ...(typeof draft?.source?.presetId === 'string'
          ? { sourcePresetId: draft.source.presetId }
          : record.metadata.sourcePresetId === undefined ? {} : { sourcePresetId: record.metadata.sourcePresetId }),
        defaultToolCount: draft?.allowedTools?.length ?? record.metadata.allowedTools?.length ?? 0,
        defaultSkillCount: draft?.allowedSkills?.length ?? record.metadata.allowedSkills?.length ?? 0,
        health,
        ...(typeof row?.broken === 'string' && row.broken.length > 0 ? { broken: row.broken } : {}),
        isDefault,
        liveSessions: liveUsers.get(presetId) ?? 0,
        installed: bundle?.installed ?? null,
        enabled: bundle?.enabled ?? null,
        canEdit,
        canDelete,
        ...(isDefault ? { deleteBlockedReason: 'default-preset' }
          : pendingDelete ? { deleteBlockedReason: 'delete-pending' }
            : !canManageBundles ? { deleteBlockedReason: 'plugin-manager-unavailable' } : {}),
        pending: pending === undefined ? null : pending.kind === 'delete' ? 'delete' : 'update',
        ...(pending?.lastError === undefined ? {} : { pendingError: pending.lastError }),
        ...(record.metadata.updatedAt === undefined && record.metadata.createdAt === undefined
          ? {}
          : { updatedAt: record.metadata.updatedAt ?? record.metadata.createdAt }),
      }
    }).sort((a, b) => a.name.localeCompare(b.name) || a.presetId.localeCompare(b.presetId))
    return { managed, warnings, hasHmr: this.hasHmr(), defaultPresetId: defaultId }
  }

  async agentPresetManagement() {
    const inventory = await this.managedPresetInventory()
    return {
      managed: inventory.managed,
      warnings: inventory.warnings,
      hasHmr: inventory.hasHmr,
      ...(inventory.defaultPresetId === undefined ? {} : { defaultPresetId: inventory.defaultPresetId }),
    }
  }

  async findPresetReferences(targetId) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) return []
    let rows
    try { rows = await presets.list() } catch { return [] }
    const references = []
    for (const row of rows) {
      if (row.id === targetId) continue
      try {
        const document = await presets.readDocument(row.id)
        const parsed = parseEntryYaml(document.content)
        if (parsed !== undefined && valueReferencesPreset(parsed, targetId)) references.push(row.id)
      } catch { /* unreadable presets cannot contribute a reliable reference */ }
    }
    return sortedStrings(references)
  }

  async agentPresetDeletePreflight(payload) {
    const body = objectPayload(payload)
    const presetId = text(body.presetId, 'presetId', { max: 200 })
    const inventory = await this.managedPresetInventory()
    const item = inventory.managed.find(entry => entry.presetId === presetId)
    if (item === undefined) fail('PRESET_NOT_MANAGED', `Preset "${presetId}" is not a Context Deck generated preset`)
    const referencedBy = await this.findPresetReferences(presetId)
    const warnings = []
    if (item.liveSessions > 0) {
      warnings.push(`This preset is currently used by ${item.liveSessions} live session${item.liveSessions === 1 ? '' : 's'}; those sessions keep the old composition until closed.`)
    }
    if (referencedBy.length > 0) {
      warnings.push(`Other presets reference this preset: ${referencedBy.join(', ')}.`)
    }
    return {
      ...item,
      referencedBy,
      warnings,
      canDelete: item.canDelete,
      ...(item.deleteBlockedReason === undefined ? {} : { blockedReason: item.deleteBlockedReason }),
    }
  }

  async agentPresetEditSource(payload) {
    const body = objectPayload(payload)
    const presetId = text(body.presetId, 'presetId', { max: 200 })
    return await this.withPresetLock(presetId, async () => {
      const { root, record } = await this.loadManagedPreset(presetId)
      if (record.format !== 2 && record.format !== 3) fail('PRESET_NOT_EDITABLE', 'Legacy generated presets are read-only; delete it or copy it into a new preset')
      const pendingItems = this.maintenance.filter(item => item.presetId === presetId)
      if (pendingItems.some(item => item.kind === 'delete')) {
        fail('PRESET_DELETE_PENDING', 'This preset is waiting for a restart to finish deletion')
      }
      const pending = pendingItems[0]
      const presets = this.ctx.get('agentPresets')
      if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
      let rows
      try { rows = await presets.list() } catch (error) { fail('AGENT_PRESETS_UNAVAILABLE', `Could not list agent presets: ${errorMessage(error)}`) }
      const row = rows.find(item => item.id === presetId)
      if (row === undefined) fail('PRESET_NOT_AVAILABLE', 'This generated preset is not currently available in the preset list')
      const warnings = []
      const draftBase = record.draft === null ? null : structuredClone(record.draft)
      let draft = null
      let document
      const stagedUpdate = pending?.kind === 'update' || pending?.kind === 'prompt-update'
      if (stagedUpdate && draftBase === null) {
        fail('PRESET_UNREADABLE', 'The staged preset draft is missing or unreadable')
      }
      if (stagedUpdate && draftBase !== null) {
        draft = normalizePresetDraft(draftBase)
        if (pending?.kind === 'prompt-update') {
          draft.prompt = normalizePromptConfig(structuredClone(pending.prompt))
        }
        warnings.push('A saved update is waiting for a restart; the latest saved draft is shown.')
      } else {
        try {
          document = await presets.readDocument(presetId)
        } catch (error) {
          warnings.push(`Could not read the active preset declaration: ${errorMessage(error)}`)
        }
      }
      if (draft === null && document !== undefined && typeof document?.content === 'string') {
        try {
          const parsed = parseEntryYaml(document.content)
          if (parsed !== undefined && !Array.isArray(parsed)) throw new Error('composition is not a plugin list')
          const extracted = extractPresetControls(parsed ?? [])
          const control = extracted.controls.find(item => item.version === PRESET_CONTROL_VERSION) ?? extracted.controls[0]
          const scenarioRaw = extracted.scenarios.length > 0
            ? extracted.scenarios[extracted.scenarios.length - 1]
            : undefined
          const scenario = scenarioRaw === undefined ? undefined : normalizeGeneratedScenario(scenarioRaw)
          const nativeAllow = readNativeAllowFromPlugins(extracted.plugins)
          draft = normalizePresetDraft({
            format: 2,
            presetId,
            name: row.name ?? draftBase?.name ?? presetId,
            description: row.description ?? draftBase?.description ?? '',
            plugins: extracted.plugins,
            allowedTools: (record.format === 3 ? nativeAllow : undefined) ?? draftBase?.allowedTools ?? nativeAllow
              ?? (control?.version === PRESET_CONTROL_VERSION ? control.allowedTools : []),
            allowedSkills: draftBase?.allowedSkills
              ?? (control?.version === PRESET_CONTROL_VERSION ? control.allowedSkills : []),
            disabledTools: scenario?.disabledTools ?? draftBase?.disabledTools ?? [],
            disabledSkills: scenario?.disabledSkills ?? draftBase?.disabledSkills ?? [],
            prompt: scenario?.prompt ?? draftBase?.prompt ?? emptyPromptConfig(),
            source: draftBase?.source ?? (typeof record.metadata.sourcePresetId === 'string'
              ? { kind: 'preset', presetId: record.metadata.sourcePresetId }
              : { kind: 'blank' }),
          })
        } catch (error) {
          warnings.push(`Could not inspect the active preset declaration: ${errorMessage(error)}; the last saved draft is used.`)
          draft = null
        }
      }
      if (draft === null) {
        if (draftBase === null) fail('PRESET_UNREADABLE', 'Neither the active preset declaration nor the saved draft is readable')
        try {
          draft = normalizePresetDraft(draftBase)
        } catch (error) {
          fail('PRESET_UNREADABLE', `The saved preset draft is invalid: ${errorMessage(error)}`)
        }
        if (pending?.kind === 'prompt-update') {
          draft.prompt = normalizePromptConfig(structuredClone(pending.prompt))
        }
      }
      const availableTools = new Set([...this.catalogToolNames(), ...draft.allowedTools])
      const availableSkills = new Set(draft.allowedSkills)
      try {
        const probe = await this.probePresetCapabilities(presetId, undefined)
        for (const name of probe.tools) availableTools.add(name)
        for (const name of probe.skills) availableSkills.add(name)
        warnings.push(...probe.warnings)
      } catch (error) {
        warnings.push(`Could not probe the current preset capabilities: ${errorMessage(error)}`)
      }
      return {
        presetId,
        format: record.format,
        name: draft.name,
        description: draft.description,
        packageName: record.metadata.packageName,
        liveSessions: this.livePresetUsers().get(presetId) ?? 0,
        revision: this.managedPresetRevision(record, pending),
        draft,
        availableTools: [...availableTools].sort((a, b) => a.localeCompare(b)),
        availableSkills: [...availableSkills].sort((a, b) => a.localeCompare(b)),
        warnings,
      }
    })
  }

  async replaceBoundPromptScenario({ presetId, scenarioId, scenarioName, prompt, now }) {
    let savedName = scenarioName
    await this.updateGlobal(state => {
      const index = state.scenarios.findIndex(item => item.id === scenarioId)
      if (index !== -1) {
        const existing = state.scenarios[index]
        if ((existing.kind ?? 'full') !== 'prompt'
          || (existing.boundPresetId !== undefined && existing.boundPresetId !== presetId)) {
          fail('SCENARIO_ID_TAKEN', 'The linked prompt scenario id belongs to another scenario')
        }
        savedName = existing.name
        const scenarios = [...state.scenarios]
        scenarios[index] = {
          ...existing,
          kind: 'prompt',
          boundPresetId: presetId,
          config: { disabledTools: [], disabledSkills: [], prompt: structuredClone(prompt) },
          updatedAt: now,
        }
        return { ...state, scenarios }
      }
      savedName = this.uniqueScenarioNameIn(state.scenarios, scenarioName || presetId)
      const scenario = {
        id: scenarioId,
        name: savedName,
        kind: 'prompt',
        boundPresetId: presetId,
        config: { disabledTools: [], disabledSkills: [], prompt: structuredClone(prompt) },
        createdAt: now,
        updatedAt: now,
      }
      return { ...state, scenarios: [...state.scenarios, scenario] }
    })
    return { scenarioId, scenarioName: savedName }
  }

  async removeBoundPromptScenarios(presetId) {
    let removed = 0
    await this.updateGlobal(state => {
      const scenarios = state.scenarios.filter((item) => {
        if (item.boundPresetId !== presetId) return true
        removed += 1
        return false
      })
      return removed === 0 ? state : { ...state, scenarios }
    })
    return removed
  }

  /** Bound prompt scenarios belonged to the old "preset owns a scenario" model. */
  async removeLegacyBoundPromptScenarios() {
    const bound = this.scenarios.some(item => (item.kind ?? 'full') === 'prompt'
      && typeof item.boundPresetId === 'string' && item.boundPresetId.length > 0)
    if (!bound) return 0
    let removed = 0
    await this.updateGlobal(state => {
      const scenarios = state.scenarios.filter((item) => {
        const isBoundPrompt = (item.kind ?? 'full') === 'prompt'
          && typeof item.boundPresetId === 'string' && item.boundPresetId.length > 0
        if (isBoundPrompt) removed += 1
        return !isBoundPrompt
      })
      return removed === 0 ? state : { ...state, scenarios }
    })
    return removed
  }

  async clearPresetMaintenance(presetId) {
    await this.updateGlobal(state => {
      const maintenance = state.maintenance.filter(item => item.presetId !== presetId)
      return maintenance.length === state.maintenance.length ? state : { ...state, maintenance }
    })
  }

  async putPresetMaintenance(record, replaceKinds) {
    await this.updateGlobal(state => ({
      ...state,
      maintenance: [
        ...state.maintenance.filter(item => item.presetId !== record.presetId || !replaceKinds.includes(item.kind)),
        record,
      ],
    }))
  }

  async removePresetMaintenance(id) {
    await this.updateGlobal(state => {
      const maintenance = state.maintenance.filter(item => item.id !== id)
      return maintenance.length === state.maintenance.length ? state : { ...state, maintenance }
    })
  }

  async markPresetMaintenanceError(id, message) {
    await this.updateGlobal(state => ({
      ...state,
      maintenance: state.maintenance.map(item => item.id === id
        ? { ...item, lastError: message, updatedAt: timestamp() }
        : item),
    }))
  }

  async updateManagedPresetHmr({ root, record, presets, manager, draft, files }) {
    const presetId = draft.presetId
    const packageName = record.metadata.packageName
    let fileBackup = null
    let bundleDirty = false
    const warnings = []
    try {
      const replaced = await replaceGeneratedPresetV3(root, presetId, files)
      fileBackup = replaced.backup
      const removal = await manager.removeBundle(packageName)
      if (!changeApplied(removal)) {
        throw new Error(changeDiagnostic(removal, 'The profile plugin manager could not remove the previous bundle'))
      }
      bundleDirty = true
      const installation = await manager.installBundle(join(root, presetId), {
        expected: { name: packageName, version: '1.0.0' },
      })
      if (!changeApplied(installation)) {
        throw new Error(changeDiagnostic(installation, 'The updated preset bundle did not apply'))
      }
      let verified
      try {
        verified = await presets.resolve(presetId)
      } catch (error) {
        throw new Error(`The updated preset could not be resolved: ${errorMessage(error)}`)
      }
      if (typeof verified?.broken === 'string' && verified.broken.length > 0) {
        throw new Error(`The updated preset failed activation: ${verified.broken}`)
      }
      this.presetDefaultsCache.delete(presetId)
      try {
        await this.clearPresetMaintenance(presetId)
      } catch (error) {
        warnings.push(`Pending maintenance could not be cleared: ${errorMessage(error)}`)
      }
      await discardGeneratedPresetBackup(fileBackup).catch(error => {
        warnings.push(`The previous bundle backup could not be removed: ${errorMessage(error)}`)
      })
      let revision
      try {
        const fresh = await readGeneratedPresetV3(root, presetId)
        if (fresh !== undefined) {
          revision = this.managedPresetRevision(fresh, this.maintenance.find(item => item.presetId === presetId))
        }
      } catch { /* the saved result is still authoritative */ }
      return {
        presetId,
        name: draft.name,
        description: draft.description,
        packageName,
        defaultToolCount: draft.allowedTools.length,
        defaultSkillCount: draft.allowedSkills.length,
        application: 'applied',
        ...(revision === undefined ? {} : { revision }),
        ...(warnings.length === 0 ? {} : { warnings }),
      }
    } catch (error) {
      const problems = []
      if (bundleDirty) {
        let bundleInstalled = true
        if (typeof manager.listBundles === 'function') {
          try {
            const list = await manager.listBundles({ names: [packageName] })
            const info = (Array.isArray(list) ? list : []).find(entry => entry.name === packageName)
            bundleInstalled = info?.installed === true
          } catch { /* assume the bundle may be installed and try to remove it */ }
        }
        if (bundleInstalled) {
          try {
            const removal = await manager.removeBundle(packageName)
            if (!changeApplied(removal) && removal?.application !== 'failed') {
              problems.push(changeDiagnostic(removal, 'the partially installed bundle could not be removed'))
            }
          } catch (rollbackError) {
            problems.push(`the partially installed bundle could not be removed: ${errorMessage(rollbackError)}`)
          }
        }
      }
      if (fileBackup !== null) {
        try {
          await restoreGeneratedPresetV2(root, presetId, fileBackup)
          fileBackup = null
        } catch (rollbackError) {
          problems.push(`the previous files could not be restored: ${errorMessage(rollbackError)}`)
        }
      }
      if (bundleDirty) {
        try {
          const restored = await manager.installBundle(join(root, presetId), {
            expected: { name: packageName, version: '1.0.0' },
          })
          if (!changeApplied(restored)) {
            problems.push(changeDiagnostic(restored, 'the previous bundle could not be reinstalled'))
          }
        } catch (rollbackError) {
          problems.push(`the previous bundle could not be reinstalled: ${errorMessage(rollbackError)}`)
        }
      }
      if (fileBackup !== null) await discardGeneratedPresetBackup(fileBackup).catch(() => {})
      const suffix = problems.length === 0
        ? ' The previous bundle was restored.'
        : ` Rollback incomplete: ${problems.join('; ')}`
      fail('PRESET_UPDATE_FAILED', `${errorMessage(error)}.${suffix}`)
    }
  }

  async handleUpdateAgentPresetV2(payload) {
    const body = objectPayload(payload)
    let draft
    try {
      draft = normalizePresetDraft(body.draft)
    } catch (error) {
      fail('INVALID_PRESET_DRAFT', errorMessage(error))
    }
    const revision = text(body.revision, 'revision', { max: 200 })
    const presetId = draft.presetId
    return await this.withPresetLock(presetId, async () => {
      const { root, record } = await this.loadManagedPreset(presetId)
      if (record.format !== 2 && record.format !== 3) fail('PRESET_NOT_EDITABLE', 'Legacy generated presets are read-only')
      const pendingItems = this.maintenance.filter(item => item.presetId === presetId)
      if (pendingItems.some(item => item.kind === 'delete')) {
        fail('PRESET_DELETE_PENDING', 'This preset is waiting for a restart to finish deletion')
      }
      const pending = pendingItems[0]
      const presets = this.ctx.get('agentPresets')
      if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
      const manager = this.ctx.get('pluginManager')
      if (manager === undefined || typeof manager.installBundle !== 'function' || typeof manager.removeBundle !== 'function') {
        fail('PLUGIN_MANAGER_UNAVAILABLE', 'The profile plugin manager is unavailable')
      }
      let rows
      try { rows = await presets.list() } catch (error) { fail('AGENT_PRESETS_UNAVAILABLE', `Could not list agent presets: ${errorMessage(error)}`) }
      if (!rows.some(item => item.id === presetId)) {
        fail('PRESET_NOT_AVAILABLE', 'This generated preset is not currently available in the preset list')
      }
      const currentRevision = this.managedPresetRevision(record, pending)
      if (currentRevision !== revision) {
        fail('PRESET_CHANGED', 'This preset changed since it was opened; reload it before saving')
      }
      const baseDraft = record.draft === null ? null : record.draft
      const source = baseDraft?.source ?? (typeof record.metadata.sourcePresetId === 'string'
        ? { kind: 'preset', presetId: record.metadata.sourcePresetId }
        : { kind: 'blank' })
      draft = normalizePresetDraft({ ...draft, source })
      const now = timestamp()
      let files
      try {
        files = buildPresetBundleV3Files({
          draft,
          sourcePresetId: record.metadata.sourcePresetId,
          excludedSkills: await this.excludedSkillsForDraft(draft),
          createdAt: record.metadata.createdAt ?? now,
          updatedAt: now,
        })
      } catch (error) {
        fail('PRESET_BUILD_FAILED', `Could not build the preset configuration: ${errorMessage(error)}`)
      }
      if (files.packageName !== record.metadata.packageName) {
        fail('PRESET_PACKAGE_MISMATCH', 'The generated preset package name does not match its metadata')
      }
      const liveUsers = this.livePresetUsers().get(presetId) ?? 0
      if (!this.hasHmr() || liveUsers > 0) {
        const maintenance = {
          id: `update:${presetId}`,
          kind: 'update',
          presetId,
          packageName: record.metadata.packageName,
          createdAt: now,
          updatedAt: now,
        }
        const previousMaintenance = structuredClone(this.maintenance)
        let replaced = null
        try {
          if (!this.presetDefaultsCache.has(presetId)) {
            const oldDefaults = await this.readGeneratedPresetDefaults(presetId)
            this.presetDefaultsCache.set(presetId, oldDefaults)
          }
          replaced = await replaceGeneratedPresetV3(root, presetId, files)
          await this.putPresetMaintenance(maintenance, ['update', 'prompt-update'])
        } catch (error) {
          if (replaced !== null) {
            await restoreGeneratedPresetV2(root, presetId, replaced.backup).catch(() => {})
          }
          try {
            await this.updateGlobal(state => ({ ...state, maintenance: previousMaintenance }))
          } catch { /* the original pending state could not be restored */ }
          fail('PRESET_UPDATE_FAILED', `Could not stage the updated preset: ${errorMessage(error)}`)
        }
        if (replaced !== null) await discardGeneratedPresetBackup(replaced.backup).catch(() => {})
        return {
          presetId,
          name: draft.name,
          description: draft.description,
          packageName: record.metadata.packageName,
          defaultToolCount: draft.allowedTools.length,
          defaultSkillCount: draft.allowedSkills.length,
          application: 'restart-required',
          restartReason: !this.hasHmr() ? 'no-hmr' : 'preset-in-use',
        }
      }
      return await this.updateManagedPresetHmr({
        root, record, presets, manager, draft, files,
      })
    })
  }

  async handleDeleteAgentPresetV2(payload) {
    const body = objectPayload(payload)
    const presetId = text(body.presetId, 'presetId', { max: 200 })
    return await this.withPresetLock(presetId, async () => {
      const { root, record } = await this.loadManagedPreset(presetId)
      const manager = this.ctx.get('pluginManager')
      if (manager === undefined || typeof manager.removeBundle !== 'function') {
        fail('PLUGIN_MANAGER_UNAVAILABLE', 'The profile plugin manager is unavailable')
      }
      const presets = this.ctx.get('agentPresets')
      if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
      if (this.maintenance.some(item => item.presetId === presetId && item.kind === 'delete')) {
        fail('PRESET_DELETE_PENDING', 'This preset is already waiting for a restart to finish deletion')
      }
      const defaultId = await this.managedDefaultPresetId(presets)
      if (defaultId === presetId) {
        fail('PRESET_IS_DEFAULT', 'This preset is the current default; choose another default preset before deleting it')
      }
      const packageName = record.metadata.packageName
      const bundleMap = await this.managedBundleMap([packageName])
      const bundle = bundleMap.get(packageName)
      const hmr = this.hasHmr()
      if (!hmr) {
        const canInspectBundle = typeof manager.listBundles === 'function'
        const knownAbsent = canInspectBundle && bundle === undefined
        if (knownAbsent || (bundle?.installed === false && bundle?.enabled === false)) {
          await this.removeBoundPromptScenarios(presetId)
          await removeGeneratedPreset(root, presetId)
          await this.clearPresetMaintenance(presetId)
          this.presetDefaultsCache.delete(presetId)
          return { presetId, packageName, application: 'applied' }
        }
        const previousMaintenance = structuredClone(this.maintenance)
        const now = timestamp()
        const pending = {
          id: `delete:${presetId}`,
          kind: 'delete',
          presetId,
          packageName,
          createdAt: now,
          updatedAt: now,
        }
        await this.putPresetMaintenance(pending, ['delete', 'update', 'prompt-update'])
        try {
          if (typeof manager.setBundleEnabled !== 'function') {
            throw new Error('The profile plugin manager cannot deselect bundles')
          }
          const disabled = await manager.setBundleEnabled(packageName, false)
          if (disabled?.application === 'failed') {
            throw new Error(changeDiagnostic(disabled, 'The bundle could not be deselected'))
          }
        } catch (error) {
          await this.updateGlobal(state => ({ ...state, maintenance: previousMaintenance })).catch(() => {})
          fail('PRESET_DELETE_FAILED', `Could not mark the preset bundle for removal: ${errorMessage(error)}`)
        }
        return {
          presetId,
          packageName,
          application: 'restart-required',
          restartReason: 'no-hmr',
        }
      }
      if (typeof manager.listBundles !== 'function'
        || (bundle !== undefined && (bundle.installed === true || bundle.enabled === true))) {
        const removal = await manager.removeBundle(packageName)
        if (!changeApplied(removal)) {
          if (removal?.application === 'restart-required') {
            const now = timestamp()
            await this.putPresetMaintenance({
              id: `delete:${presetId}`,
              kind: 'delete',
              presetId,
              packageName,
              createdAt: now,
              updatedAt: now,
            }, ['delete', 'update', 'prompt-update'])
            return {
              presetId,
              packageName,
              application: 'restart-required',
              restartReason: removal.restartReason ?? 'no-hmr',
            }
          }
          fail('PRESET_DELETE_FAILED', changeDiagnostic(removal, 'The generated preset bundle could not be removed'))
        }
      }
      const warnings = []
      let cleanupFailed = false
      try {
        await this.removeBoundPromptScenarios(presetId)
      } catch (error) {
        cleanupFailed = true
        warnings.push(`The linked prompt scenario could not be removed: ${errorMessage(error)}`)
      }
      try {
        await removeGeneratedPreset(root, presetId)
      } catch (error) {
        cleanupFailed = true
        warnings.push(`Generated preset files could not be removed: ${errorMessage(error)}`)
      }
      if (cleanupFailed) {
        const now = timestamp()
        await this.putPresetMaintenance({
          id: `delete:${presetId}`,
          kind: 'delete',
          presetId,
          packageName,
          createdAt: now,
          updatedAt: now,
        }, ['delete', 'update', 'prompt-update']).catch(() => {})
      } else {
        this.presetDefaultsCache.delete(presetId)
        await this.clearPresetMaintenance(presetId).catch(error => {
          warnings.push(`Pending maintenance could not be cleared: ${errorMessage(error)}`)
        })
      }
      return {
        presetId,
        packageName,
        application: 'applied',
        ...(warnings.length === 0 ? {} : { warnings }),
      }
    })
  }

  async runPresetMaintenance() {
    if (this.disposed) return
    if (this.maintenance.length === 0) return
    if (this.maintenanceRunning) return
    this.maintenanceRunning = true
    const root = this.presetStoreRoot()
    const manager = this.ctx.get('pluginManager')
    try {
      for (const item of [...this.maintenance]) {
        try {
          if (item.kind === 'delete') {
            if (manager === undefined || typeof manager.removeBundle !== 'function') {
              this.warn(`pending deletion for "${item.presetId}" waits for the profile plugin manager`)
              continue
            }
            let bundle
            let canInspectBundle = false
            if (typeof manager.listBundles === 'function') {
              canInspectBundle = true
              const list = await manager.listBundles({ names: [item.packageName] })
              bundle = (Array.isArray(list) ? list : []).find(entry => entry.name === item.packageName)
            }
            const installed = canInspectBundle ? bundle?.installed === true : true
            const enabled = canInspectBundle ? bundle?.enabled === true : true
            if (installed || enabled) {
              if (enabled && !this.hasHmr()) {
                if (typeof manager.setBundleEnabled === 'function') {
                  await manager.setBundleEnabled(item.packageName, false)
                }
                continue
              }
              const removal = await manager.removeBundle(item.packageName)
              if (removal?.application === 'restart-required') continue
              if (!changeApplied(removal)) {
                throw new Error(changeDiagnostic(removal, 'the pending bundle could not be removed'))
              }
            }
            await this.removeBoundPromptScenarios(item.presetId)
            if (typeof root === 'string' && root.length > 0) {
              await removeGeneratedPreset(root, item.presetId)
            }
            this.presetDefaultsCache.delete(item.presetId)
            await this.removePresetMaintenance(item.id)
          } else if (item.kind === 'prompt-update') {
            await this.replaceBoundPromptScenario({
              presetId: item.presetId,
              scenarioId: item.promptScenarioId,
              scenarioName: item.scenarioName,
              prompt: item.prompt,
              now: timestamp(),
            })
            await this.removePresetMaintenance(item.id)
          } else if (item.kind === 'update') {
            this.presetDefaultsCache.delete(item.presetId)
            await this.removePresetMaintenance(item.id)
          }
        } catch (error) {
          this.warn(`pending preset maintenance for "${item.presetId}" failed: ${errorMessage(error)}`)
          await this.markPresetMaintenanceError(item.id, errorMessage(error)).catch(() => {})
        }
      }
    } finally {
      this.maintenanceRunning = false
    }
  }

  async handleCreateAgentPresetV2(payload) {
    const body = objectPayload(payload)
    let draft
    try {
      draft = normalizePresetDraft(body.draft)
    } catch (error) {
      fail('INVALID_PRESET_DRAFT', errorMessage(error))
    }
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) fail('AGENT_PRESETS_UNAVAILABLE', 'The agent preset service is unavailable')
    const manager = this.ctx.get('pluginManager')
    if (manager === undefined || typeof manager.installBundle !== 'function' || typeof manager.removeBundle !== 'function') {
      fail('PLUGIN_MANAGER_UNAVAILABLE', 'The profile plugin manager is unavailable')
    }
    const root = this.presetStoreRoot()
    if (typeof root !== 'string' || root.length === 0) {
      fail('PRESET_STORE_UNAVAILABLE', 'The current profile storage directory is unavailable')
    }
    let existing
    try {
      existing = await presets.list()
    } catch (error) {
      fail('AGENT_PRESETS_UNAVAILABLE', `Could not list agent presets: ${errorMessage(error)}`)
    }
    if (existing.some(item => item.id === draft.presetId)) {
      fail('PRESET_ID_TAKEN', `An agent preset with id "${draft.presetId}" already exists`)
    }
    let files
    try {
      files = buildPresetBundleV3Files({
        draft,
        sourcePresetId: draft.source.kind === 'preset' ? draft.source.presetId : undefined,
        excludedSkills: await this.excludedSkillsForDraft(draft),
      })
    } catch (error) {
      fail('PRESET_BUILD_FAILED', `Could not build the preset configuration: ${errorMessage(error)}`)
    }
    try {
      await writeGeneratedPresetV3(root, draft.presetId, files)
    } catch (error) {
      if (error?.code === 'PRESET_BUNDLE_EXISTS') {
        fail('PRESET_ID_TAKEN', `An agent preset with id "${draft.presetId}" already exists`)
      }
      fail('PRESET_WRITE_FAILED', `Could not write the generated preset bundle: ${errorMessage(error)}`)
    }
    let result
    try {
      this.presetDefaultsCache.delete(draft.presetId)
      result = await manager.installBundle(join(root, draft.presetId), {
        expected: { name: files.packageName, version: '1.0.0' },
      })
    } catch (error) {
      const problems = await this.rollbackV2Creation({
        root, presetId: draft.presetId, files, manager,
        installedChanged: false, written: true,
      })
      const suffix = problems.length === 0 ? ' Generated files were removed.' : ` Rollback incomplete: ${problems.join('; ')}`
      fail('PRESET_INSTALL_FAILED', `Could not install the generated preset bundle: ${errorMessage(error)}.${suffix}`)
    }
    const installedChanged = result?.bundle === files.packageName || result?.changed === true
    if (result?.application === 'restart-required') {
      return {
        presetId: draft.presetId,
        name: draft.name,
        description: draft.description,
        packageName: files.packageName,
        defaultToolCount: draft.allowedTools.length,
        defaultSkillCount: draft.allowedSkills.length,
        source: draft.source,
        application: result.application,
        ...(result.restartReason === undefined ? {} : { restartReason: result.restartReason }),
        ...(Array.isArray(result.warnings) && result.warnings.length > 0 ? { warnings: result.warnings } : {}),
      }
    }
    if (result?.application !== 'applied') {
      const failureDetail = result?.error === undefined
        ? 'The generated preset bundle did not apply'
        : ([result.error.code, result.error.diagnostic].filter(Boolean).join(': ') || 'The generated preset bundle did not apply')
      const problems = await this.rollbackV2Creation({
        root, presetId: draft.presetId, files, manager,
        installedChanged, written: true,
      })
      const suffix = problems.length === 0 ? ' Generated files were removed.' : ` Rollback incomplete: ${problems.join('; ')}`
      fail('PRESET_INSTALL_FAILED', `${failureDetail}.${suffix}`)
    }
    let verified
    try {
      verified = await presets.resolve(draft.presetId)
    } catch (error) {
      const problems = await this.rollbackV2Creation({
        root, presetId: draft.presetId, files, manager,
        installedChanged, written: true,
      })
      const suffix = problems.length === 0 ? ' Generated files were removed.' : ` Rollback incomplete: ${problems.join('; ')}`
      fail('PRESET_ACTIVATION_FAILED', `The installed preset could not be resolved: ${errorMessage(error)}.${suffix}`)
    }
    if (typeof verified?.broken === 'string' && verified.broken.length > 0) {
      const problems = await this.rollbackV2Creation({
        root, presetId: draft.presetId, files, manager,
        installedChanged, written: true,
      })
      const suffix = problems.length === 0 ? ' Generated files were removed.' : ` Rollback incomplete: ${problems.join('; ')}`
      fail('PRESET_ACTIVATION_FAILED', `The generated agent preset failed activation: ${verified.broken}.${suffix}`)
    }
    return {
      presetId: draft.presetId,
      name: draft.name,
      description: draft.description,
      packageName: files.packageName,
      defaultToolCount: draft.allowedTools.length,
      defaultSkillCount: draft.allowedSkills.length,
      source: draft.source,
      application: result.application,
      ...(result.restartReason === undefined ? {} : { restartReason: result.restartReason }),
      ...(Array.isArray(result.warnings) && result.warnings.length > 0 ? { warnings: result.warnings } : {}),
    }
  }

  async saveFragmentPreset(payload) {
    const body = objectPayload(payload)
    const kind = body.kind
    if (kind !== 'tool' && kind !== 'skill') fail('BAD_REQUEST', 'kind must be "tool" or "skill"')
    const name = text(body.name, 'name', { max: 80 }).trim()
    if (name.length === 0) fail('BAD_REQUEST', 'name must not be empty')
    let members
    try {
      members = normalizeAllowedList(body.members ?? [], 'members')
    } catch (error) {
      fail('BAD_REQUEST', errorMessage(error))
    }
    const bucket = kind === 'tool' ? 'toolPresets' : 'skillPresets'
    const now = timestamp()
    let saved
    await this.updateGlobal(state => {
      const list = state.assets[bucket]
      if (list.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        fail('ASSET_NAME_TAKEN', `A ${kind} preset named "${name}" already exists`)
      }
      let id
      do {
        id = `${kind}-preset-${randomUUID().slice(0, 8)}`
      } while (state.assets.toolPresets.some(item => item.id === id) || state.assets.skillPresets.some(item => item.id === id))
      saved = { id, name, members, createdAt: now, updatedAt: now }
      return { ...state, assets: { ...state.assets, [bucket]: [...list, saved] } }
    })
    return { asset: structuredClone(saved) }
  }

  async deleteFragmentPreset(payload) {
    const body = objectPayload(payload)
    const kind = body.kind
    if (kind !== 'tool' && kind !== 'skill') fail('BAD_REQUEST', 'kind must be "tool" or "skill"')
    const id = text(body.id, 'id', { max: 200 })
    const bucket = kind === 'tool' ? 'toolPresets' : 'skillPresets'
    await this.updateGlobal(state => {
      const list = state.assets[bucket]
      if (!list.some(item => item.id === id)) fail('ASSET_NOT_FOUND', 'Preset fragment not found')
      return { ...state, assets: { ...state.assets, [bucket]: list.filter(item => item.id !== id) } }
    })
    return { deleted: id }
  }

  async savePromptPreset(payload) {
    const body = objectPayload(payload)
    const name = text(body.name, 'name', { max: 80 }).trim()
    if (name.length === 0) fail('BAD_REQUEST', 'name must not be empty')
    let prompt
    try {
      prompt = normalizePromptConfig(body.prompt === undefined ? {} : body.prompt, 'prompt')
    } catch (error) {
      fail('BAD_REQUEST', errorMessage(error))
    }
    let id
    do {
      id = `scenario-${randomUUID().slice(0, 8)}`
    } while (this.scenarios.some(item => item.id === id))
    const now = timestamp()
    await this.updateGlobal(state => {
      if (state.scenarios.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        fail('SCENARIO_NAME_TAKEN', `A scenario named "${name}" already exists`)
      }
      const scenario = {
        id,
        name,
        kind: 'prompt',
        config: { disabledTools: [], disabledSkills: [], prompt: structuredClone(prompt) },
        createdAt: now,
        updatedAt: now,
      }
      return { ...state, scenarios: [...state.scenarios, scenario] }
    })
    return { scenario: { id, name, kind: 'prompt', prompt: structuredClone(prompt) } }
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
        const capability = await this.sessionCapability(controller)
        if (capability !== null && !capability.tools.has(toolName)) {
          fail('TOOL_NOT_CONFIGURED', `Tool "${toolName}" is not configured in this preset`)
        }
        await this.editDesired(controller, (_record, config) => setToolEnabled(config, toolName, enabled))
      })
      case 'setSkill': return await this.mutateSession(payload, async (controller, body) => {
        const skillName = text(body.name, 'name', { max: 200 })
        const enabled = boolean(body.enabled, 'enabled')
        const capability = await this.sessionCapability(controller)
        if (capability !== null && !capability.skills.has(skillName)) {
          fail('SKILL_NOT_CONFIGURED', `Skill "${skillName}" is not configured in this preset`)
        }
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
        const capability = await this.sessionCapability(controller)
        const allowed = capability === null ? null : (group.kind === 'tool' ? capability.tools : capability.skills)
        const present = group.members.filter(name => (allowed === null || allowed.has(name))
          && (relevantEffective.has(name) || disabledNow.has(name) || disabledActive.has(name)))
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
      case 'agentPresetPreview': return await this.previewAgentPreset(payload)
      case 'createAgentPreset': return await this.handleCreateAgentPreset(payload)
      case 'agentPresetWorkspace': return await this.agentPresetWorkspace(payload)
      case 'agentPresetSource': return await this.agentPresetSource(payload)
      case 'agentPresetComposeYaml': return await this.agentPresetCompositionYaml(payload)
      case 'agentPresetParseYaml': return await this.agentPresetCompositionFromYaml(payload)
      case 'agentPresetConfigYaml': return await this.agentPresetConfigurationYaml(payload)
      case 'agentPresetParseConfigYaml': return await this.agentPresetConfigurationFromYaml(payload)
      case 'createAgentPresetV2': return await this.handleCreateAgentPresetV2(payload)
      case 'agentPresetManagement': return await this.agentPresetManagement(payload)
      case 'agentPresetDeletePreflight': return await this.agentPresetDeletePreflight(payload)
      case 'agentPresetEditSource': return await this.agentPresetEditSource(payload)
      case 'updateAgentPresetV2': return await this.handleUpdateAgentPresetV2(payload)
      case 'deleteAgentPresetV2': return await this.handleDeleteAgentPresetV2(payload)
      case 'saveFragmentPreset': return await this.saveFragmentPreset(payload)
      case 'deleteFragmentPreset': return await this.deleteFragmentPreset(payload)
      case 'savePromptPreset': return await this.savePromptPreset(payload)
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
      const kind = body.kind === undefined ? 'full' : body.kind
      if (kind !== 'full' && kind !== 'prompt') fail('BAD_REQUEST', 'kind must be "full" or "prompt"')
      const desired = cloneConfig(desiredConfig(controller.record))
      const config = kind === 'prompt'
        ? { disabledTools: [], disabledSkills: [], prompt: desired.prompt }
        : desired
      const template = kind === 'full' ? await this.captureScenarioTemplate(controller) : undefined
      const id = `scenario-${randomUUID().slice(0, 8)}`
      const now = timestamp()
      const scenario = {
        id,
        name,
        kind,
        config,
        ...(template === undefined ? {} : { template }),
        createdAt: now,
        updatedAt: now,
      }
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
      const scenario = this.scenarioById(id)
      const kind = scenario.kind ?? 'full'
      const config = cloneConfig(scenario.config)
      if (kind === 'prompt') {
        await this.editDesired(controller, (record, target) => {
          target.prompt = config.prompt
          delete record.presetBaseline
        })
        return { scenarioId: id }
      }
      const capability = await this.sessionCapability(controller)
      const disabledTools = capability === null
        ? config.disabledTools
        : config.disabledTools.filter(name => capability.tools.has(name))
      const disabledSkills = capability === null
        ? config.disabledSkills
        : config.disabledSkills.filter(name => capability.skills.has(name))
      const cache = {}
      if (disabledSkills.length > 0) {
        const snapshot = await controller.skillSnapshot().catch(() => null)
        const disabled = new Set(disabledSkills)
        for (const skill of snapshot?.skills ?? []) {
          if (disabled.has(skill.name) && (skill.invocation?.modelInvocable === true || skill.invocation?.userInvocable === true)) {
            cache[skill.name] = this.metaOfSkill(skill)
          }
        }
      }
      await this.editDesired(controller, (record, target) => {
        target.disabledTools = disabledTools
        target.disabledSkills = disabledSkills
        target.prompt = config.prompt
        delete record.presetBaseline
        for (const [skillName, meta] of Object.entries(cache)) record.skillCache[skillName] = meta
      })
      return { scenarioId: id }
    })
  }

  async handleUpdateScenario(payload) {
    return await this.mutateSession(payload, async (controller, body) => {
      const id = text(body.scenarioId, 'scenarioId', { max: 200 })
      const scenario = this.scenarioById(id)
      const desired = cloneConfig(desiredConfig(controller.record))
      const config = (scenario.kind ?? 'full') === 'prompt'
        ? { disabledTools: [], disabledSkills: [], prompt: desired.prompt }
        : desired
      const template = (scenario.kind ?? 'full') === 'full'
        ? await this.captureScenarioTemplate(controller)
        : undefined
      const now = timestamp()
      await this.updateGlobal(state => {
        const index = state.scenarios.findIndex(item => item.id === id)
        if (index === -1) fail('SCENARIO_NOT_FOUND', 'Scenario not found')
        const scenarios = [...state.scenarios]
        const { template: _previousTemplate, ...base } = state.scenarios[index]
        scenarios[index] = {
          ...base,
          config,
          ...(template === undefined ? {} : { template }),
          updatedAt: now,
        }
        return { ...state, scenarios }
      })
      return { scenarioId: id }
    })
  }

  /**
   * Capture enough information for preset creation to rebuild the scenario's
   * feature composition and exact tool/skill switches without guessing from the
   * current profile catalog.
   */
  async captureScenarioTemplate(controller) {
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined || typeof presets.readDocument !== 'function') return undefined
    let presetId
    try {
      presetId = presets.composedPreset(controller.agent.ctx)
    } catch {
      return undefined
    }
    if (typeof presetId !== 'string' || presetId.length === 0) return undefined
    let document
    try {
      document = await presets.readDocument(presetId)
    } catch {
      return undefined
    }
    if (document === null || typeof document !== 'object' || typeof document.content !== 'string') return undefined
    let parsed
    try {
      parsed = parseEntryYaml(document.content)
    } catch {
      return undefined
    }
    if (parsed !== undefined && !Array.isArray(parsed)) return undefined
    let extracted
    try {
      extracted = extractPresetControls(parsed ?? [])
    } catch {
      return undefined
    }
    let plugins
    try {
      plugins = normalizePresetDraft({
        presetId: 'scenario-template',
        name: 'Scenario template',
        plugins: extracted.plugins,
      }).plugins
    } catch {
      return undefined
    }
    let snap
    try {
      snap = await this.snapshot(controller)
    } catch {
      return undefined
    }
    const enabledTools = (snap.tools?.items ?? [])
      .filter(item => item !== null && typeof item === 'object' && item.enabled === true)
      .map(item => item.name)
    const enabledSkills = (snap.skills?.items ?? [])
      .filter(item => item !== null && typeof item === 'object' && item.enabled === true && item.effective === true)
      .map(item => item.name)
    return {
      version: 1,
      plugins,
      allowedTools: sortedStrings(enabledTools.filter(name => typeof name === 'string' && name.length > 0 && name !== 'run_code')),
      allowedSkills: sortedStrings(enabledSkills.filter(name => typeof name === 'string' && name.length > 0)),
    }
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
    const scenario = this.scenarioById(id)
    if (scenario.boundPresetId !== undefined) {
      fail('SCENARIO_BOUND', 'This prompt scenario is bound to an Agent Preset and cannot be deleted independently')
    }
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
