/** Pure data helpers for Context Deck. No Cordis or DSH dependencies. */
import { isDeepStrictEqual } from 'node:util'

export const TIMINGS = ['next-step', 'next-turn']
export const DEFAULT_TIMING = 'next-step'
export const CUSTOM_SECTION_PREFIX = 'context-deck.custom.'

export function isTiming(value) {
  return value === 'next-step' || value === 'next-turn'
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function uniqueStrings(values) {
  return [...new Set(values)]
}

export function sortedStrings(values) {
  return uniqueStrings(values).sort((a, b) => a.localeCompare(b))
}

export function emptyConfig() {
  return {
    disabledTools: [],
    disabledSkills: [],
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
  }
}

export function cloneConfig(config) {
  return normalizeConfig(structuredClone(config))
}

export function createRecord(timing = DEFAULT_TIMING) {
  return {
    version: 1,
    timing,
    active: emptyConfig(),
    pending: null,
    skillCache: {},
  }
}

export function customSectionName(id) {
  return `${CUSTOM_SECTION_PREFIX}${id}`
}

export function isCustomSectionName(name) {
  return typeof name === 'string' && name.startsWith(CUSTOM_SECTION_PREFIX)
}

function requireObject(value, label) {
  if (!isPlainObject(value)) throw new Error(`${label} must be an object`)
  return value
}

function readStringArray(value, label) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || item.length === 0)) {
    throw new Error(`${label} must be an array of non-empty strings`)
  }
  return sortedStrings(value)
}

function readOverride(value, label) {
  const object = requireObject(value, label)
  if (typeof object.text !== 'string') throw new Error(`${label}.text must be a string`)
  if (object.interpolate !== undefined && typeof object.interpolate !== 'boolean') {
    throw new Error(`${label}.interpolate must be a boolean`)
  }
  return { text: object.text, interpolate: object.interpolate !== false }
}

function readCustomSection(value, label) {
  const object = requireObject(value, label)
  if (typeof object.id !== 'string' || object.id.length === 0) throw new Error(`${label}.id must be a non-empty string`)
  if (typeof object.title !== 'string') throw new Error(`${label}.title must be a string`)
  if (typeof object.text !== 'string') throw new Error(`${label}.text must be a string`)
  if (!Number.isFinite(object.order)) throw new Error(`${label}.order must be a finite number`)
  if (typeof object.disabled !== 'boolean') throw new Error(`${label}.disabled must be a boolean`)
  if (object.interpolate !== undefined && typeof object.interpolate !== 'boolean') {
    throw new Error(`${label}.interpolate must be a boolean`)
  }
  return {
    id: object.id,
    title: object.title,
    text: object.text,
    order: object.order,
    disabled: object.disabled,
    interpolate: object.interpolate === true,
  }
}

/** Validate and normalize one control configuration. Arrays are deduplicated and sorted. */
export function normalizeConfig(value, label = 'config') {
  const object = requireObject(value, label)
  const prompt = object.prompt === undefined ? {} : requireObject(object.prompt, `${label}.prompt`)
  const rawOverrides = prompt.overrides === undefined ? {} : requireObject(prompt.overrides, `${label}.prompt.overrides`)
  const overrides = {}
  for (const key of Object.keys(rawOverrides).sort()) {
    overrides[key] = readOverride(rawOverrides[key], `${label}.prompt.overrides[${JSON.stringify(key)}]`)
  }
  const custom = prompt.custom === undefined
    ? []
    : (Array.isArray(prompt.custom) ? prompt.custom : (() => { throw new Error(`${label}.prompt.custom must be an array`) })())
  const seen = new Set()
  const sections = custom.map((entry, index) => {
    const section = readCustomSection(entry, `${label}.prompt.custom[${index}]`)
    if (seen.has(section.id)) throw new Error(`${label}.prompt.custom has duplicate id ${JSON.stringify(section.id)}`)
    seen.add(section.id)
    return section
  }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  return {
    disabledTools: readStringArray(object.disabledTools, `${label}.disabledTools`),
    disabledSkills: readStringArray(object.disabledSkills, `${label}.disabledSkills`),
    prompt: {
      overrides,
      disabled: readStringArray(prompt.disabled, `${label}.prompt.disabled`),
      custom: sections,
      order: readPromptOrder(prompt.order, `${label}.prompt.order`),
    },
  }
}

/** Normalize only the system-prompt policy portion of a configuration. */
export function normalizePromptConfig(value, label = 'prompt') {
  return normalizeConfig({
    disabledTools: [],
    disabledSkills: [],
    prompt: value === undefined || value === null ? {} : value,
  }, label).prompt
}

export function emptyPromptConfig() {
  return normalizePromptConfig({})
}

function readPromptOrder(value, label) {
  if (value === undefined || value === null) return null
  if (!Array.isArray(value)) throw new Error(`${label} must be an array of section names or null`)
  const order = []
  const seen = new Set()
  for (const [index, name] of value.entries()) {
    if (typeof name !== 'string' || name.length === 0) {
      throw new Error(`${label}[${index}] must be a non-empty string`)
    }
    if (seen.has(name)) continue
    seen.add(name)
    order.push(name)
  }
  return order
}

function readSkillMeta(value, label) {
  const object = requireObject(value, label)
  const result = {}
  if (object.description !== undefined) {
    if (typeof object.description !== 'string') throw new Error(`${label}.description must be a string`)
    result.description = object.description
  }
  if (object.whenToUse !== undefined) {
    if (typeof object.whenToUse !== 'string') throw new Error(`${label}.whenToUse must be a string`)
    result.whenToUse = object.whenToUse
  }
  if (object.source !== undefined) {
    if (typeof object.source !== 'string') throw new Error(`${label}.source must be a string`)
    result.source = object.source
  }
  if (object.provider !== undefined) {
    if (typeof object.provider !== 'string') throw new Error(`${label}.provider must be a string`)
    result.provider = object.provider
  }
  if (object.modelInvocable !== undefined) {
    if (typeof object.modelInvocable !== 'boolean') throw new Error(`${label}.modelInvocable must be a boolean`)
    result.modelInvocable = object.modelInvocable
  }
  if (object.userInvocable !== undefined) {
    if (typeof object.userInvocable !== 'boolean') throw new Error(`${label}.userInvocable must be a boolean`)
    result.userInvocable = object.userInvocable
  }
  return result
}

function readSkillCache(value, label) {
  if (value === undefined) return {}
  const object = requireObject(value, label)
  const cache = {}
  for (const key of Object.keys(object).sort()) {
    cache[key] = readSkillMeta(object[key], `${label}[${JSON.stringify(key)}]`)
  }
  return cache
}

/** Validate and normalize one per-session durable record. */
export function normalizeRecord(value, label = 'session record') {
  const object = requireObject(value, label)
  const timing = object.timing === undefined ? DEFAULT_TIMING : object.timing
  if (!isTiming(timing)) throw new Error(`${label}.timing must be "next-step" or "next-turn"`)
  const active = object.active === undefined ? emptyConfig() : normalizeConfig(object.active, `${label}.active`)
  let pending = object.pending === undefined || object.pending === null
    ? null
    : normalizeConfig(object.pending, `${label}.pending`)
  if (timing === 'next-step' || (pending !== null && isDeepStrictEqual(pending, active))) pending = null
  let presetBaseline = null
  if (object.presetBaseline !== undefined && object.presetBaseline !== null) {
    const baseline = requireObject(object.presetBaseline, `${label}.presetBaseline`)
    if (typeof baseline.presetId !== 'string' || baseline.presetId.length === 0) {
      throw new Error(`${label}.presetBaseline.presetId must be a non-empty string`)
    }
    if (baseline.scenarioId !== undefined && baseline.scenarioId !== null
      && (typeof baseline.scenarioId !== 'string' || baseline.scenarioId.length === 0)) {
      throw new Error(`${label}.presetBaseline.scenarioId must be a non-empty string or null`)
    }
    presetBaseline = {
      presetId: baseline.presetId,
      scenarioId: typeof baseline.scenarioId === 'string' ? baseline.scenarioId : null,
      disabledTools: baseline.disabledTools === undefined
        ? []
        : readStringArray(baseline.disabledTools, `${label}.presetBaseline.disabledTools`),
      disabledSkills: baseline.disabledSkills === undefined
        ? []
        : readStringArray(baseline.disabledSkills, `${label}.presetBaseline.disabledSkills`),
      prompt: normalizePromptConfig(baseline.prompt, `${label}.presetBaseline.prompt`),
    }
  }
  return {
    version: 1,
    timing,
    active,
    pending,
    skillCache: readSkillCache(object.skillCache, `${label}.skillCache`),
    ...(presetBaseline === null ? {} : { presetBaseline }),
  }
}

/** Validate and normalize the global group list. */
export function normalizeGroups(value, label = 'groups') {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`)
  const ids = new Set()
  return value.map((entry, index) => {
    const object = requireObject(entry, `${label}[${index}]`)
    if (typeof object.id !== 'string' || object.id.length === 0) throw new Error(`${label}[${index}].id must be a non-empty string`)
    if (ids.has(object.id)) throw new Error(`${label} has duplicate id ${JSON.stringify(object.id)}`)
    ids.add(object.id)
    if (object.kind !== 'tool' && object.kind !== 'skill') throw new Error(`${label}[${index}].kind must be "tool" or "skill"`)
    if (typeof object.name !== 'string' || object.name.trim().length === 0) throw new Error(`${label}[${index}].name must be a non-empty string`)
    const members = readStringArray(object.members, `${label}[${index}].members`)
    for (const key of ['createdAt', 'updatedAt']) {
      if (object[key] !== undefined && typeof object[key] !== 'string') throw new Error(`${label}[${index}].${key} must be a string`)
    }
    return {
      id: object.id,
      kind: object.kind,
      name: object.name.trim(),
      members,
      ...(object.createdAt === undefined ? {} : { createdAt: object.createdAt }),
      ...(object.updatedAt === undefined ? {} : { updatedAt: object.updatedAt }),
    }
  })
}

function readScenario(value, label) {
  const object = requireObject(value, label)
  if (typeof object.id !== 'string' || object.id.length === 0) throw new Error(`${label}.id must be a non-empty string`)
  if (typeof object.name !== 'string' || object.name.trim().length === 0) throw new Error(`${label}.name must be a non-empty string`)
  const name = object.name.trim()
  if (name.length > 80) throw new Error(`${label}.name must be at most 80 characters`)
  for (const key of ['createdAt', 'updatedAt']) {
    if (object[key] !== undefined && typeof object[key] !== 'string') throw new Error(`${label}.${key} must be a string`)
  }
  const kind = object.kind === undefined ? 'full' : object.kind
  if (kind !== 'full' && kind !== 'prompt') {
    throw new Error(`${label}.kind must be "full" or "prompt"`)
  }
  const config = normalizeConfig(object.config, `${label}.config`)
  if (kind === 'prompt' && (config.disabledTools.length > 0 || config.disabledSkills.length > 0)) {
    throw new Error(`${label}.config for a prompt scenario must not declare disabled tools or skills`)
  }
  let boundPresetId = null
  if (object.boundPresetId !== undefined && object.boundPresetId !== null) {
    if (kind !== 'prompt') throw new Error(`${label}.boundPresetId is only valid for prompt scenarios`)
    if (typeof object.boundPresetId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(object.boundPresetId)) {
      throw new Error(`${label}.boundPresetId must be a valid agent preset id`)
    }
    boundPresetId = object.boundPresetId
  }
  let template = null
  if (kind === 'prompt' && object.template !== undefined && object.template !== null) {
    throw new Error(`${label}.template is only valid for full scenarios`)
  }
  if (kind === 'full' && object.template !== undefined && object.template !== null) {
    template = readScenarioTemplate(object.template, `${label}.template`)
  }
  return {
    id: object.id,
    name,
    kind,
    config,
    ...(template === null ? {} : { template }),
    ...(boundPresetId === null ? {} : { boundPresetId }),
    ...(object.createdAt === undefined ? {} : { createdAt: object.createdAt }),
    ...(object.updatedAt === undefined ? {} : { updatedAt: object.updatedAt }),
  }
}

function readTemplatePluginEntry(value, label) {
  const object = requireObject(value, label)
  if (typeof object.name !== 'string' || object.name.length === 0) {
    throw new Error(`${label}.name must be a non-empty string`)
  }
  if (object.id !== undefined && (typeof object.id !== 'string' || object.id.length === 0)) {
    throw new Error(`${label}.id must be a non-empty string`)
  }
  const copy = structuredClone(object)
  if (object.group === true || object.name === 'cordis:group') {
    if (!Array.isArray(object.config)) throw new Error(`${label}.config must be a child entry list for a group`)
    copy.config = object.config.map((entry, index) => readTemplatePluginEntry(entry, `${label}.config[${index}]`))
  }
  return copy
}

function readScenarioTemplate(value, label) {
  const object = requireObject(value, label)
  if (object.version !== 1) throw new Error(`${label}.version must be 1`)
  if (!Array.isArray(object.plugins)) throw new Error(`${label}.plugins must be an array`)
  const plugins = object.plugins.map((entry, index) => readTemplatePluginEntry(entry, `${label}.plugins[${index}]`))
  const allowedTools = readStringArray(object.allowedTools, `${label}.allowedTools`).filter(name => name !== 'run_code')
  const allowedSkills = readStringArray(object.allowedSkills, `${label}.allowedSkills`)
  return { version: 1, plugins, allowedTools, allowedSkills }
}

/** Validate and normalize the global saved scenario list. */
export function normalizeScenarios(value, label = 'scenarios') {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`)
  const ids = new Set()
  return value.map((entry, index) => {
    const scenario = readScenario(entry, `${label}[${index}]`)
    if (ids.has(scenario.id)) throw new Error(`${label} has duplicate id ${JSON.stringify(scenario.id)}`)
    ids.add(scenario.id)
    return scenario
  })
}

function normalizeFragmentList(value, label) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`)
  if (value.length > 200) throw new Error(`${label} must contain at most 200 entries`)
  const ids = new Set()
  const names = new Set()
  return value.map((entry, index) => {
    const itemLabel = `${label}[${index}]`
    const object = requireObject(entry, itemLabel)
    if (typeof object.id !== 'string' || /^[a-z0-9][a-z0-9-]{0,79}$/.test(object.id) === false) {
      throw new Error(`${itemLabel}.id must be 1-80 lowercase letters, digits, or hyphens`)
    }
    if (ids.has(object.id)) throw new Error(`${label} has duplicate id ${JSON.stringify(object.id)}`)
    ids.add(object.id)
    if (typeof object.name !== 'string' || object.name.trim().length === 0) {
      throw new Error(`${itemLabel}.name must be a non-empty string`)
    }
    const name = object.name.trim()
    if (name.length > 80) throw new Error(`${itemLabel}.name must be at most 80 characters`)
    const folded = name.toLocaleLowerCase()
    if (names.has(folded)) throw new Error(`${label} has duplicate name ${JSON.stringify(name)}`)
    names.add(folded)
    const members = readStringArray(object.members, `${itemLabel}.members`)
    for (const key of ['createdAt', 'updatedAt']) {
      if (object[key] !== undefined && typeof object[key] !== 'string') {
        throw new Error(`${itemLabel}.${key} must be a string`)
      }
    }
    return {
      id: object.id,
      name,
      members,
      ...(object.createdAt === undefined ? {} : { createdAt: object.createdAt }),
      ...(object.updatedAt === undefined ? {} : { updatedAt: object.updatedAt }),
    }
  })
}

/** Normalize reusable tool/skill allowlist presets. */
export function normalizePresetAssets(value, label = 'preset assets') {
  if (value === undefined) return { toolPresets: [], skillPresets: [] }
  const object = requireObject(value, label)
  return {
    toolPresets: normalizeFragmentList(object.toolPresets, `${label}.toolPresets`),
    skillPresets: normalizeFragmentList(object.skillPresets, `${label}.skillPresets`),
  }
}

/** Validate pending generated-preset maintenance records. */
export function normalizePresetMaintenance(value, label = 'preset maintenance') {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`)
  if (value.length > 100) throw new Error(`${label} must contain at most 100 entries`)
  const ids = new Set()
  return value.map((entry, index) => {
    const itemLabel = `${label}[${index}]`
    const object = requireObject(entry, itemLabel)
    if (typeof object.id !== 'string' || object.id.length === 0) {
      throw new Error(`${itemLabel}.id must be a non-empty string`)
    }
    if (ids.has(object.id)) throw new Error(`${label} has duplicate id ${JSON.stringify(object.id)}`)
    ids.add(object.id)
    if (object.kind !== 'delete' && object.kind !== 'update' && object.kind !== 'prompt-update') {
      throw new Error(`${itemLabel}.kind must be "delete", "update", or "prompt-update"`)
    }
    if (typeof object.presetId !== 'string' || object.presetId.length === 0) {
      throw new Error(`${itemLabel}.presetId must be a non-empty string`)
    }
    if (typeof object.packageName !== 'string' || object.packageName.length === 0) {
      throw new Error(`${itemLabel}.packageName must be a non-empty string`)
    }
    for (const key of ['createdAt', 'updatedAt', 'lastError']) {
      if (object[key] !== undefined && typeof object[key] !== 'string') {
        throw new Error(`${itemLabel}.${key} must be a string`)
      }
    }
    if (object.kind === 'delete' || object.kind === 'update') {
      return {
        id: object.id,
        kind: object.kind,
        presetId: object.presetId,
        packageName: object.packageName,
        ...(object.createdAt === undefined ? {} : { createdAt: object.createdAt }),
        ...(object.updatedAt === undefined ? {} : { updatedAt: object.updatedAt }),
        ...(object.lastError === undefined ? {} : { lastError: object.lastError }),
      }
    }
    if (typeof object.promptScenarioId !== 'string' || object.promptScenarioId.length === 0) {
      throw new Error(`${itemLabel}.promptScenarioId must be a non-empty string`)
    }
    if (typeof object.scenarioName !== 'string' || object.scenarioName.trim().length === 0) {
      throw new Error(`${itemLabel}.scenarioName must be a non-empty string`)
    }
    if (object.create !== undefined && typeof object.create !== 'boolean') {
      throw new Error(`${itemLabel}.create must be a boolean`)
    }
    return {
      id: object.id,
      kind: 'prompt-update',
      presetId: object.presetId,
      packageName: object.packageName,
      promptScenarioId: object.promptScenarioId,
      scenarioName: object.scenarioName.trim(),
      prompt: normalizePromptConfig(object.prompt, `${itemLabel}.prompt`),
      create: object.create === true,
      ...(object.createdAt === undefined ? {} : { createdAt: object.createdAt }),
      ...(object.updatedAt === undefined ? {} : { updatedAt: object.updatedAt }),
      ...(object.lastError === undefined ? {} : { lastError: object.lastError }),
    }
  })
}

function builtinGroup(id, kind, name, members) {
  return Object.freeze({
    id,
    kind,
    name,
    members: Object.freeze([...members].sort((a, b) => a.localeCompare(b))),
  })
}

/**
 * Starter groups written once into a profile whose stored global state has not
 * been initialized yet. They are ordinary editable group definitions: a user
 * can rename, retarget, or delete them, and an empty saved list stays empty.
 */
export const BUILTIN_GROUPS = Object.freeze([
  builtinGroup('builtin-tool-files', 'tool', '文件与代码', [
    'read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'read_image',
    'enter_worktree', 'exit_worktree',
  ]),
  builtinGroup('builtin-tool-shell', 'tool', 'Shell 与终端', [
    'bash', 'job_output', 'job_list', 'job_kill',
    'terminal_open', 'terminal_send', 'terminal_read', 'terminal_signal', 'terminal_close', 'terminal_list',
    'user_terminal_list', 'user_terminal_read',
  ]),
  builtinGroup('builtin-tool-research', 'tool', '搜索与研究', [
    'web_search', 'web_fetch', 'platform_search', 'advanced_search', 'multi_search',
    'research', 'cache_search', 'domain_search', 'scholar_fulltext', 'scholar_citations',
  ]),
  builtinGroup('builtin-tool-collaboration', 'tool', '任务与协作', [
    'timeline_tree', 'timeline_tasks', 'timeline_pull', 'timeline_read', 'timeline_reply',
    'get_goal', 'create_goal', 'update_goal',
    'team_task_create', 'team_task_list', 'team_task_get', 'team_task_update',
    'schedule_create', 'schedule_list', 'schedule_view', 'schedule_edit',
    'list_agents', 'wait_agent', 'send_message', 'list_subagent_models',
    'subagent', 'subagent_fork', 'workflow',
  ]),
  builtinGroup('builtin-tool-mcp', 'tool', 'MCP 服务', [
    'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource',
    'mcp__fff__find_files', 'mcp__fff__grep', 'mcp__fff__multi_grep',
    'mcp__codegraph__codegraph_explore',
    'mcp__deepwiki__ask_wiki_question', 'mcp__deepwiki__read_wiki_contents', 'mcp__deepwiki__read_wiki_structure',
  ]),
  builtinGroup('builtin-tool-utilities', 'tool', '插件与通用', [
    'ask_user_question', 'cordis_inspect', 'skill', 'present', 'plugin_manager', 'plugin_market',
  ]),
  builtinGroup('builtin-skill-docs', 'skill', '文档与写作', [
    'office', 'markdown-papers', 'obsidian-markdown', 'code-documenter', 'human-signal',
  ]),
  builtinGroup('builtin-skill-design', 'skill', '设计与视频', [
    'algorithmic-art', 'anything2explainer', 'motion-showreel', 'ppt-master',
  ]),
  builtinGroup('builtin-skill-dsh', 'skill', 'DSH 插件开发', [
    'dsh-doc', 'dsh-upgrade-plugin', 'dsh-market-install-card',
  ]),
  builtinGroup('builtin-skill-engineering', 'skill', '开发与测试', [
    'dev-workflow', 'search-first', 'continuous-learning-v2', 'grill-me',
    'python-pro', 'python-testing', 'pytorch-patterns',
  ]),
])

export function sameConfig(a, b) {
  return isDeepStrictEqual(a, b)
}

/** The configuration the user currently wants, before apply timing. */
export function desiredConfig(record) {
  return record.pending ?? record.active
}

export function cloneRecord(record) {
  return normalizeRecord(structuredClone(record))
}

export function setToolEnabled(config, name, enabled) {
  const disabled = new Set(config.disabledTools)
  if (enabled) disabled.delete(name)
  else disabled.add(name)
  config.disabledTools = sortedStrings([...disabled])
}

export function setSkillEnabled(config, name, enabled) {
  const disabled = new Set(config.disabledSkills)
  if (enabled) disabled.delete(name)
  else disabled.add(name)
  config.disabledSkills = sortedStrings([...disabled])
}

export function setSectionDisabled(config, name, disabled) {
  const set = new Set(config.prompt.disabled)
  if (disabled) set.add(name)
  else set.delete(name)
  config.prompt.disabled = sortedStrings([...set])
}

export function setPromptOrder(config, order) {
  config.prompt.order = order === null ? null : [...new Set(order)]
}

export function addPromptOrderItem(config, name) {
  if (!Array.isArray(config.prompt.order)) return
  if (!config.prompt.order.includes(name)) config.prompt.order = [...config.prompt.order, name]
}

export function removePromptOrderItem(config, name) {
  if (!Array.isArray(config.prompt.order)) return
  config.prompt.order = config.prompt.order.filter(item => item !== name)
}

export function setSectionOverride(config, name, text, interpolate) {
  config.prompt.overrides = { ...config.prompt.overrides, [name]: { text, interpolate: interpolate === true } }
}

export function clearSection(config, name) {
  if (Object.hasOwn(config.prompt.overrides, name)) {
    const overrides = { ...config.prompt.overrides }
    delete overrides[name]
    config.prompt.overrides = overrides
  }
  config.prompt.disabled = config.prompt.disabled.filter(item => item !== name)
}

/** Add or replace a custom section, then return it. */
export function upsertCustomSection(config, section) {
  const next = config.prompt.custom.filter(item => item.id !== section.id)
  next.push(section)
  next.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  config.prompt.custom = next
}

export function removeCustomSection(config, id) {
  config.prompt.custom = config.prompt.custom.filter(item => item.id !== id)
}

/**
 * Classify a group from its present members and their desired enabled state.
 * @returns {'empty'|'on'|'off'|'mixed'}
 */
export function groupState(presentMembers, enabledOf) {
  if (presentMembers.length === 0) return 'empty'
  let enabled = 0
  for (const name of presentMembers) if (enabledOf(name)) enabled += 1
  if (enabled === presentMembers.length) return 'on'
  if (enabled === 0) return 'off'
  return 'mixed'
}

/** Schema object accepted by the DSH storage-domain durable boundary. */
export function schemaFor(reader) {
  return {
    parse(value) {
      return reader(value)
    },
  }
}
