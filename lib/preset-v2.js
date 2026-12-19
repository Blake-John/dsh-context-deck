/** V2 agent preset drafts, allowlist payloads, and generated bundle files. */
import { isPlainObject, normalizeConfig } from './state.js'
import {
  PRESET_PACKAGE_PREFIX, PRESET_SCENARIO_NAME,
  createPresetControlSnapshot, normalizeAllowedList, normalizePresetDescription,
  validatePresetId, validatePresetName,
} from './agent-preset.js'
import { parsePresetOverlayConfig } from './agent-preset.js'
import { parseEntryYaml, stringifyEntryYaml, isJsValue } from './entry-yaml.js'

export const PRESET_DRAFT_FORMAT = 2
export const PRESET_DRAFT_FILE = 'preset-draft.json'
export const PRESET_CONTROL_NAME = 'dsh-context-deck/preset'
export const PRESET_PRESET_ROW_PREFIX = 'preset-'
export const PRESET_CATALOG_VERSION = 1

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function normalizeSource(value) {
  if (value === undefined || value === null) return { kind: 'blank' }
  if (!isPlainObject(value)) throw new Error('preset source must be an object')
  const kind = value.kind
  if (kind !== 'blank' && kind !== 'preset' && kind !== 'session') {
    throw new Error('preset source.kind must be "blank", "preset", or "session"')
  }
  if (kind === 'preset') {
    if (typeof value.presetId !== 'string' || value.presetId.length === 0) {
      throw new Error('preset source.presetId must be a non-empty string')
    }
    return { kind, presetId: value.presetId }
  }
  return { kind }
}

function normalizePluginEntries(value, label, { rejectControl = true } = {}) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array of plugin entries`)
  const ids = new Set()
  const result = value.map((entry, index) => {
    const entryLabel = `${label}[${index}]`
    if (!isPlainObject(entry)) throw new Error(`${entryLabel} must be an object`)
    if (typeof entry.name !== 'string' || entry.name.length === 0) {
      throw new Error(`${entryLabel}.name must be a non-empty string`)
    }
    if ((entry.name === PRESET_CONTROL_NAME || entry.name === PRESET_SCENARIO_NAME) && rejectControl) {
      throw new Error(`${label} must not contain the Context Deck control row; it is generated automatically`)
    }
    if (entry.id !== undefined) {
      if (typeof entry.id !== 'string' || entry.id.length === 0) {
        throw new Error(`${entryLabel}.id must be a non-empty string`)
      }
      if (ids.has(entry.id)) throw new Error(`${label} has duplicate id ${JSON.stringify(entry.id)}`)
      ids.add(entry.id)
    }
    if (entry.group === true || entry.name === 'cordis:group') {
      if (!Array.isArray(entry.config)) {
        throw new Error(`${entryLabel}.config must be a child entry list for a group`)
      }
      const copy = { ...entry }
      copy.config = normalizePluginEntries(entry.config, `${entryLabel}.config`, { rejectControl })
      return copy
    }
    return cloneJson(entry)
  })
  return result
}

/**
 * Normalize a draft coming from the browser or a generated metadata file.
 * Editing YAML uses lenient mode so an incomplete draft (for example a blank
 * preset whose name has not been filled yet) can still be serialized.
 */
export function normalizePresetDraft(value, options = {}) {
  if (!isPlainObject(value)) throw new Error('Agent preset draft must be an object')
  const lenient = options.lenient === true
  const presetId = lenient
    ? (typeof value.presetId === 'string' ? value.presetId.slice(0, 200) : '')
    : validatePresetId(value.presetId)
  const name = lenient
    ? (typeof value.name === 'string' ? value.name.slice(0, 200) : '')
    : validatePresetName(value.name)
  const description = lenient
    ? (typeof value.description === 'string' ? value.description.slice(0, 1000) : '')
    : normalizePresetDescription(value.description)
  let source
  if (lenient) {
    try {
      source = normalizeSource(value.source)
    } catch {
      source = { kind: 'blank' }
    }
  } else {
    source = normalizeSource(value.source)
  }
  const plugins = normalizePluginEntries(value.plugins === undefined ? [] : value.plugins, 'plugins')
  const allowedTools = normalizeAllowedList(value.allowedTools, 'allowedTools')
  const allowedSkills = normalizeAllowedList(value.allowedSkills, 'allowedSkills')
  const disabledTools = normalizeAllowedList(value.disabledTools, 'disabledTools')
  const disabledSkills = normalizeAllowedList(value.disabledSkills, 'disabledSkills')
  const prompt = normalizeConfig({
    prompt: value.prompt === undefined || value.prompt === null ? {} : value.prompt,
  }, 'prompt').prompt
  return {
    format: PRESET_DRAFT_FORMAT,
    presetId,
    name,
    description,
    prompt,
    source,
    plugins,
    allowedTools,
    allowedSkills,
    disabledTools,
    disabledSkills,
  }
}

/** Count composed rows, including children for a readable summary. */
export function countPluginEntries(plugins) {
  let count = 0
  for (const entry of plugins) {
    if (entry.group === true || entry.name === 'cordis:group') count += 1 + countPluginEntries(entry.config ?? [])
    else count += 1
  }
  return count
}

/** Parse one plugin list from the browser's advanced YAML editor. */
export function parseCompositionYaml(yaml) {
  if (typeof yaml !== 'string') throw new Error('composition YAML must be a string')
  const value = parseEntryYaml(yaml)
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('composition YAML must be a list of plugin entries')
  return normalizePluginEntries(value, 'composition YAML')
}

/** Render one plugin list for the advanced YAML editor. */
export function serializeComposition(plugins) {
  return stringifyEntryYaml(normalizePluginEntries(plugins, 'plugins'))
}

/**
 * Remove Context Deck control rows from a source declaration and return any
 * parsed control payloads beside the clean plugin list.
 */
export function extractPresetControls(plugins) {
  if (!Array.isArray(plugins)) throw new Error('plugin composition must be an array')
  const controls = []
  const scenarios = []
  const walk = (entries) => {
    const out = []
    for (const entry of entries) {
      if (!isPlainObject(entry)) {
        out.push(entry)
        continue
      }
      if (entry.name === PRESET_CONTROL_NAME) {
        try {
          controls.push(parsePresetOverlayConfig(entry.config))
        } catch (error) {
          throw new Error(`invalid Context Deck preset control row: ${error instanceof Error ? error.message : String(error)}`)
        }
        continue
      }
      if (entry.name === PRESET_SCENARIO_NAME) {
        scenarios.push(entry.config)
        continue
      }
      if (entry.group === true || entry.name === 'cordis:group') {
        if (Array.isArray(entry.config)) {
          out.push({ ...entry, config: walk(entry.config) })
          continue
        }
      }
      out.push(entry)
    }
    return out
  }
  return { plugins: walk(plugins), controls, scenarios }
}

/** Build the patch and metadata files for one V2 generated preset bundle. */
export function buildPresetBundleV2Files({
  draft,
  sourcePresetId,
  createdAt = new Date().toISOString(),
  updatedAt = createdAt,
}) {
  const normalized = normalizePresetDraft(draft)
  const packageName = `${PRESET_PACKAGE_PREFIX}${normalized.presetId}`
  const control = createPresetControlSnapshot(normalized.presetId, normalized.allowedTools, normalized.allowedSkills)
  const plugins = [
    ...normalized.plugins,
    {
      id: `context-deck-preset-${normalized.presetId}`,
      name: PRESET_CONTROL_NAME,
      config: { snapshot: JSON.stringify(control, null, 2) },
    },
  ]
  const patchRows = [{
    insert: [{
      id: `${PRESET_PRESET_ROW_PREFIX}${normalized.presetId}`,
      name: '@deepseek-ai/dsh-agent-preset',
      config: {
        id: normalized.presetId,
        name: normalized.name,
        ...(normalized.description.length > 0 ? { description: normalized.description } : {}),
        order: 50,
        plugins,
      },
    }],
  }]
  const packageJson = `${JSON.stringify({
    name: packageName,
    version: '1.0.0',
    private: true,
    type: 'module',
    description: normalized.description || `Agent preset created by Context Deck (${normalized.presetId}).`,
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }, null, 2)}\n`
  const metadata = {
    format: 2,
    generator: 'dsh-context-deck',
    presetId: normalized.presetId,
    packageName,
    ...(typeof sourcePresetId === 'string' && sourcePresetId.length > 0 ? { sourcePresetId } : {}),
    catalogVersion: PRESET_CATALOG_VERSION,
    allowedTools: normalized.allowedTools,
    allowedSkills: normalized.allowedSkills,
    createdAt,
    updatedAt,
  }
  return {
    presetId: normalized.presetId,
    packageName,
    packageJson,
    patchYaml: stringifyEntryYaml(patchRows),
    basePluginsYaml: stringifyEntryYaml(normalized.plugins),
    snapshotJson: `${JSON.stringify(control, null, 2)}\n`,
    metadataJson: `${JSON.stringify(metadata, null, 2)}\n`,
    draftJson: `${JSON.stringify(normalized, null, 2)}\n`,
    metadata,
    draft: normalized,
  }
}

/** Is a value a JavaScript YAML expression marker? */
export { isJsValue }
