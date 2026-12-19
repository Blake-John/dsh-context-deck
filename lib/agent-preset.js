/** Agent Preset snapshots, generated bundle files, and preset-scoped runtime helpers. */
import {
  customSectionName, isCustomSectionName, isPlainObject, normalizeConfig, normalizePromptConfig,
  sortedStrings,
} from './state.js'

export const PRESET_SNAPSHOT_VERSION = 1
export const PRESET_CONTROL_VERSION = 2
export const PRESET_OVERLAY_ID = 'context-deck-preset'
export const PRESET_OVERLAY_NAME = 'dsh-context-deck/preset'
export const PRESET_SCENARIO_NAME = 'dsh-context-deck/scenario'
export const PRESET_SCENARIO_ROW_PREFIX = 'context-deck-scenario-'
export const PRESET_NATIVE_REGISTRY_NAME = '@deepseek-ai/dsh-tool-registry-native'
export const PRESET_PTC_REGISTRY_NAME = '@deepseek-ai/dsh-tool-registry-ptc'
export const PRESET_TOOL_SKILL_NAME = '@deepseek-ai/dsh-tool-skill'
export const PRESET_GENERATED_FORMAT = 3
export const PRESET_PACKAGE_PREFIX = 'dsh-context-deck-preset-'
export const PRESET_METADATA_FILE = 'context-deck-preset.json'
export const PRESET_BASE_PLUGINS_FILE = 'base-plugins.yml'
export const PRESET_SNAPSHOT_FILE = 'snapshot.json'

const PRESET_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const PRESET_ID_MAX = 48

/** Validate the stable identifier stored by DSH and used as the generation directory name. */
export function validatePresetId(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > PRESET_ID_MAX || !PRESET_ID_PATTERN.test(value)) {
    throw new Error(`Agent preset id must be 1-${PRESET_ID_MAX} lowercase letters, digits, or hyphens, starting with a letter or digit`)
  }
  return value
}

/** Validate and trim the display name. */
export function validatePresetName(value) {
  if (typeof value !== 'string') throw new Error('Agent preset name must be a string')
  const name = value.trim()
  if (name.length === 0) throw new Error('Agent preset name must not be empty')
  if (name.length > 80) throw new Error('Agent preset name must be at most 80 characters')
  return name
}

/** Validate and trim the optional description. */
export function normalizePresetDescription(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new Error('Agent preset description must be a string')
  const description = value.trim()
  if (description.length > 400) throw new Error('Agent preset description must be at most 400 characters')
  return description
}

/**
 * Normalize the default-scenario payload stored in a generated preset's
 * scenario row. The scenario is a snapshot copied into new sessions; it is
 * never a live binding and is never enforced as a preset-scope restriction.
 */
export function normalizeGeneratedScenario(value) {
  const source = isPlainObject(value) ? value : {}
  return {
    prompt: normalizePromptConfig(source.prompt === undefined ? {} : source.prompt),
    disabledTools: normalizeAllowedList(source.disabledTools, 'scenario.disabledTools'),
    disabledSkills: normalizeAllowedList(source.disabledSkills, 'scenario.disabledSkills'),
  }
}

function readStringList(value, label) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array of strings`)
  const result = []
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0) throw new Error(`${label} must contain non-empty strings`)
    result.push(item)
  }
  return sortedStrings(result)
}

function sanitizeSkillMeta(value) {
  if (!isPlainObject(value)) return undefined
  const meta = {}
  for (const key of ['description', 'whenToUse', 'source', 'provider']) {
    if (typeof value[key] === 'string') meta[key] = value[key]
  }
  for (const key of ['modelInvocable', 'userInvocable']) {
    if (typeof value[key] === 'boolean') meta[key] = value[key]
  }
  return meta
}

/** Keep the supported metadata fields used to explain hidden skills in a preset. */
export function sanitizeSkillCache(value) {
  if (!isPlainObject(value)) return {}
  const cache = {}
  for (const name of Object.keys(value).sort()) {
    const meta = sanitizeSkillMeta(value[name])
    if (meta !== undefined) cache[name] = meta
  }
  return cache
}

function pickSkillCache(value, names) {
  if (names.length === 0) return {}
  const source = isPlainObject(value) ? value : {}
  const cache = {}
  for (const name of names) {
    const meta = sanitizeSkillMeta(source[name])
    if (meta !== undefined && Object.keys(meta).length > 0) cache[name] = meta
  }
  return cache
}

/** Build the immutable configuration embedded in a generated preset. */
export function createPresetSnapshot({
  presetId, config, includeSkills = false, skillCache = undefined, guidanceSections = [],
}) {
  validatePresetId(presetId)
  const normalized = normalizeConfig(config, 'preset configuration')
  const disabledSkills = includeSkills === true ? normalized.disabledSkills : []
  const snapshot = {
    version: PRESET_SNAPSHOT_VERSION,
    presetId,
    disabledTools: normalized.disabledTools,
    disabledSkills,
    prompt: normalized.prompt,
    guidanceSections: readStringList(guidanceSections, 'guidanceSections'),
  }
  const cache = pickSkillCache(skillCache, disabledSkills)
  if (Object.keys(cache).length > 0) snapshot.skillCache = cache
  return snapshot
}

/** Validate a snapshot read back from the generated bundle. */
export function normalizePresetSnapshot(value) {
  if (!isPlainObject(value)) throw new Error('Agent preset snapshot must be an object')
  if (value.version !== PRESET_SNAPSHOT_VERSION) {
    throw new Error(`Unsupported agent preset snapshot version: ${String(value.version)}`)
  }
  validatePresetId(value.presetId)
  const normalized = normalizeConfig({
    disabledTools: value.disabledTools,
    disabledSkills: value.disabledSkills,
    prompt: value.prompt,
  }, 'preset snapshot')
  const snapshot = {
    version: PRESET_SNAPSHOT_VERSION,
    presetId: value.presetId,
    disabledTools: normalized.disabledTools,
    disabledSkills: normalized.disabledSkills,
    prompt: normalized.prompt,
    guidanceSections: readStringList(value.guidanceSections, 'snapshot guidanceSections'),
  }
  const cache = sanitizeSkillCache(value.skillCache)
  if (Object.keys(cache).length > 0) snapshot.skillCache = cache
  return snapshot
}

/** Normalize one positive capability allowlist used by V2 control snapshots. */
export function normalizeAllowedList(value, label) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array of strings`)
  const result = []
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0) throw new Error(`${label} must contain non-empty strings`)
    if (item.length > 300) throw new Error(`${label} entries must be at most 300 characters`)
    result.push(item)
  }
  if (result.length > 1000) throw new Error(`${label} must contain at most 1000 entries`)
  return sortedStrings(result)
}

/** Build the V2 control payload: positive allowlists, no disabled-name list. */
export function createPresetControlSnapshot(presetId, allowedTools, allowedSkills) {
  validatePresetId(presetId)
  return {
    version: PRESET_CONTROL_VERSION,
    presetId,
    allowedTools: normalizeAllowedList(allowedTools, 'allowedTools'),
    allowedSkills: normalizeAllowedList(allowedSkills, 'allowedSkills'),
  }
}

/** Validate a V2 allowlist payload. */
export function normalizePresetControlSnapshot(value) {
  if (!isPlainObject(value) || value.version !== PRESET_CONTROL_VERSION) {
    throw new Error('Agent preset control snapshot must use version 2')
  }
  validatePresetId(value.presetId)
  return {
    version: PRESET_CONTROL_VERSION,
    presetId: value.presetId,
    allowedTools: normalizeAllowedList(value.allowedTools, 'allowedTools'),
    allowedSkills: normalizeAllowedList(value.allowedSkills, 'allowedSkills'),
  }
}

/** Parse the plugin row config: `{ snapshot: '<JSON>' }`. */
export function parsePresetOverlayConfig(config) {
  if (!isPlainObject(config) || typeof config.snapshot !== 'string') {
    throw new Error('context-deck preset row requires a snapshot JSON string')
  }
  let value
  try {
    value = JSON.parse(config.snapshot)
  } catch (error) {
    throw new Error(`context-deck preset snapshot is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (isPlainObject(value) && value.version === PRESET_CONTROL_VERSION) {
    return normalizePresetControlSnapshot(value)
  }
  return normalizePresetSnapshot(value)
}

/** Counts shared by the preview and scenario-style summaries. */
export function presetConfigCounts(config) {
  const prompt = isPlainObject(config?.prompt) ? config.prompt : { overrides: {}, disabled: [], custom: [], order: null }
  return {
    disabledTools: Array.isArray(config?.disabledTools) ? config.disabledTools.length : 0,
    disabledSkills: Array.isArray(config?.disabledSkills) ? config.disabledSkills.length : 0,
    promptOverrides: isPlainObject(prompt.overrides) ? Object.keys(prompt.overrides).length : 0,
    promptDisabled: Array.isArray(prompt.disabled) ? prompt.disabled.length : 0,
    customSections: Array.isArray(prompt.custom) ? prompt.custom.length : 0,
    customOrder: Array.isArray(prompt.order),
  }
}

/**
 * Combine the fixed controls of a generated source preset with the current
 * session's desired Context Deck controls. Tool and skill restrictions stack,
 * prompt overrides and custom sections are applied session-last, and an active
 * session custom order wins over the source preset's order.
 */
export function composePresetControls(baseSnapshot, sessionConfig, sessionOrder) {
  const session = normalizeConfig(sessionConfig, 'session configuration')
  const base = baseSnapshot === undefined || baseSnapshot === null
    ? undefined
    : normalizePresetSnapshot(baseSnapshot)
  const disabledTools = sortedStrings([...(base?.disabledTools ?? []), ...session.disabledTools])
  const disabledSkills = sortedStrings([...(base?.disabledSkills ?? []), ...session.disabledSkills])
  const overrides = {
    ...(base?.prompt.overrides ?? {}),
    ...session.prompt.overrides,
  }
  const disabled = sortedStrings([...(base?.prompt.disabled ?? []), ...session.prompt.disabled])
  const custom = new Map()
  for (const item of base?.prompt.custom ?? []) custom.set(item.id, item)
  for (const item of session.prompt.custom) custom.set(item.id, item)
  const prompt = {
    overrides,
    disabled,
    custom: [...custom.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    order: Array.isArray(sessionOrder)
      ? [...new Set(sessionOrder)]
      : (base?.prompt.order ?? null),
  }
  return normalizeConfig({ disabledTools, disabledSkills, prompt }, 'composed preset configuration')
}

/**
 * Apply the preset's fixed system-prompt controls. This is the same section
 * transformation as the session overlay, but with a static snapshot and no
 * per-session pending state.
 */
export function applyPresetPromptOverlay(assembly, snapshot) {
  if (!isPlainObject(assembly) || !Array.isArray(assembly.sections)) return assembly
  const disabled = new Set(snapshot.prompt.disabled)
  const overrides = snapshot.prompt.overrides
  const guidance = new Set(snapshot.guidanceSections ?? [])
  const order = Array.isArray(snapshot.prompt.order) ? snapshot.prompt.order : null
  if (disabled.size === 0 && Object.keys(overrides).length === 0 && order === null) return assembly
  const ranks = order === null ? null : new Map(order.map((name, index) => [name, index]))
  let changed = false
  const sections = assembly.sections.map((section) => {
    let next = section
    if (!section.retire && !isCustomSectionName(section.name)) {
      if (disabled.has(section.name)) {
        if (section.text !== '') {
          next = { ...next, text: '' }
          changed = true
        }
      } else {
        const override = overrides[section.name]
        if (override !== undefined) {
          const emptyGuidance = typeof section.text === 'string' && section.text.trim().length === 0
            && guidance.has(section.name)
          if (!emptyGuidance) {
            const text = override.text
            const interpolate = override.interpolate === true
            if (next.text !== text || next.interpolate !== interpolate) {
              next = { ...next, text, interpolate }
              changed = true
            }
          }
        }
      }
    }
    if (ranks !== null) {
      const rank = ranks.get(section.name)
      if (rank !== undefined && next.order !== rank) {
        next = { ...next, order: rank }
        changed = true
      }
    }
    return next
  })
  return changed ? { ...assembly, sections } : assembly
}

/** Section definitions registered in the preset scope for its custom prompt sections. */
export function presetCustomSections(snapshot) {
  return snapshot.prompt.custom.map((item) => ({
    name: customSectionName(item.id),
    order: item.order,
    text: () => (item.disabled ? '' : item.text),
    interpolate: item.interpolate === true,
  }))
}

/** Runtime skill records that hide skills disabled by the snapshot. */
export function presetSkillShadows(snapshot) {
  return snapshot.disabledSkills.map((name) => {
    const meta = snapshot.skillCache?.[name] ?? {}
    return {
      name,
      description: typeof meta.description === 'string' && meta.description.trim().length > 0
        ? meta.description
        : `Disabled in this agent preset (${name}).`,
      content: '',
      ...(typeof meta.whenToUse === 'string' ? { whenToUse: meta.whenToUse } : {}),
      source: typeof meta.source === 'string' ? meta.source : 'runtime',
      provider: typeof meta.provider === 'string' ? meta.provider : 'context-deck',
      invocation: { modelInvocable: false, userInvocable: false },
    }
  })
}

function yamlString(value) {
  return JSON.stringify(value)
}

function indentBlock(text, spaces) {
  const prefix = ' '.repeat(spaces)
  return text.split('\n').map(line => line.length === 0 ? '' : prefix + line).join('\n')
}

/**
 * Build the complete files for one generated preset bundle. The source preset
 * declaration is copied as text so `!!js` values and row structure survive.
 */
export function buildPresetBundleFiles({
  presetId,
  name,
  description = '',
  sourcePresetId,
  basePluginsYaml,
  snapshot,
  createdAt = new Date().toISOString(),
}) {
  validatePresetId(presetId)
  const displayName = validatePresetName(name)
  const displayDescription = normalizePresetDescription(description)
  if (snapshot?.presetId !== presetId) throw new Error('Preset snapshot belongs to another preset id')
  const normalizedSnapshot = normalizePresetSnapshot(snapshot)

  let base = typeof basePluginsYaml === 'string' ? basePluginsYaml.replace(/\r\n/g, '\n').replace(/\n+$/, '') : ''
  if (base.trim() === '[]') base = ''
  if (base.trim() !== '') {
    const first = base.split('\n').find(line => line.trim() !== '')
    if (first === undefined || !/^-(\s|$)/.test(first)) {
      throw new Error('Source preset composition must be a YAML list of plugin rows')
    }
  }

  const packageName = `${PRESET_PACKAGE_PREFIX}${presetId}`
  const snapshotJson = JSON.stringify(normalizedSnapshot, null, 2)
  const lines = [
    '# Generated by dsh-context-deck. Re-create the preset to refresh this snapshot.',
    '- insert:',
    `    - id: preset-${presetId}`,
    "      name: '@deepseek-ai/dsh-agent-preset'",
    '      config:',
    `        id: ${yamlString(presetId)}`,
    `        name: ${yamlString(displayName)}`,
    ...(displayDescription === '' ? [] : [`        description: ${yamlString(displayDescription)}`]),
    '        order: 50',
    '        plugins:',
  ]
  if (base !== '') lines.push(indentBlock(base, 10))
  lines.push(
    `          - id: ${PRESET_OVERLAY_ID}-${presetId}`,
    `            name: ${yamlString(PRESET_OVERLAY_NAME)}`,
    '            config:',
    '              snapshot: |-',
    indentBlock(snapshotJson, 16),
  )
  const patchYaml = `${lines.join('\n')}\n`
  const packageJson = `${JSON.stringify({
    name: packageName,
    version: '1.0.0',
    private: true,
    type: 'module',
    description: displayDescription || `Agent preset snapshot created by Context Deck from ${sourcePresetId ?? 'a source preset'}.`,
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }, null, 2)}\n`
  const metadata = {
    format: 1,
    generator: 'dsh-context-deck',
    presetId,
    packageName,
    ...(typeof sourcePresetId === 'string' && sourcePresetId.length > 0 ? { sourcePresetId } : {}),
    basePluginsFile: PRESET_BASE_PLUGINS_FILE,
    snapshotFile: PRESET_SNAPSHOT_FILE,
    createdAt,
  }
  return {
    presetId,
    packageName,
    packageJson,
    patchYaml,
    metadataJson: `${JSON.stringify(metadata, null, 2)}\n`,
    basePluginsYaml: base === '' ? '[]\n' : `${base}\n`,
    snapshotJson: `${JSON.stringify(normalizedSnapshot, null, 2)}\n`,
  }
}
