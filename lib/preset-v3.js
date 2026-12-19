/** V3 generated preset bundles: native capability rows plus a snapshot scenario row. */
import { isPlainObject } from './state.js'
import {
  PRESET_GENERATED_FORMAT, PRESET_NATIVE_REGISTRY_NAME, PRESET_PACKAGE_PREFIX,
  PRESET_PTC_REGISTRY_NAME, PRESET_SCENARIO_NAME, PRESET_SCENARIO_ROW_PREFIX,
  PRESET_TOOL_SKILL_NAME, normalizeAllowedList, normalizeGeneratedScenario,
} from './agent-preset.js'
import {
  PRESET_CATALOG_VERSION, PRESET_PRESET_ROW_PREFIX, normalizePresetDraft,
} from './preset-v2.js'
import { parseEntryYaml, stringifyEntryYaml } from './entry-yaml.js'

/**
 * Walk a plugin entry list, including Cordis groups, until one entry matches.
 * Returns the exact entry object so callers can update its config in place.
 */
function findEntry(entries, predicate) {
  if (!Array.isArray(entries)) return undefined
  for (const entry of entries) {
    if (!isPlainObject(entry)) continue
    if (predicate(entry)) return entry
    if (Array.isArray(entry.config)) {
      const nested = findEntry(entry.config, predicate)
      if (nested !== undefined) return nested
    }
  }
  return undefined
}

function collectIds(entries, ids = new Set()) {
  if (!Array.isArray(entries)) return ids
  for (const entry of entries) {
    if (!isPlainObject(entry)) continue
    if (typeof entry.id === 'string') ids.add(entry.id)
    if (Array.isArray(entry.config)) collectIds(entry.config, ids)
  }
  return ids
}

function uniqueId(plugins, base) {
  const ids = collectIds(plugins)
  if (!ids.has(base)) return base
  let index = 2
  while (ids.has(`${base}-${index}`)) index += 1
  return `${base}-${index}`
}

function withConfig(entry, update) {
  entry.config = { ...(isPlainObject(entry.config) ? entry.config : {}), ...update }
}

function findPresetConfig(node, presetId) {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findPresetConfig(item, presetId)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!isPlainObject(node)) return undefined
  if (node.name === '@deepseek-ai/dsh-agent-preset'
    && isPlainObject(node.config) && node.config.id === presetId) {
    return node.config
  }
  for (const value of Object.values(node)) {
    const found = findPresetConfig(value, presetId)
    if (found !== undefined) return found
  }
  return undefined
}

/** Read the default-scenario snapshot from a generated preset declaration. */
export function readScenarioFromPatch(patchYaml, presetId) {
  if (typeof patchYaml !== 'string' || patchYaml.length === 0) return undefined
  let parsed
  try {
    parsed = parseEntryYaml(patchYaml)
  } catch {
    return undefined
  }
  const config = findPresetConfig(parsed, presetId)
  if (config === undefined || !Array.isArray(config.plugins)) return undefined
  const row = findEntry(config.plugins, entry => entry.name === PRESET_SCENARIO_NAME)
  if (row === undefined) return undefined
  return normalizeGeneratedScenario(row.config)
}

/** Read the native registry allowlist from a parsed plugin list, when present. */
export function readNativeAllowFromPlugins(plugins) {
  const row = findEntry(plugins, entry => entry.name === PRESET_NATIVE_REGISTRY_NAME)
  if (row === undefined || !isPlainObject(row.config) || !Array.isArray(row.config.allow)) return undefined
  return [...row.config.allow]
}

/**
 * Build the V3 preset bundle. Tool/skill capability boundaries are native
 * plugin config; the default scenario is a snapshot row copied into new
 * sessions by Context Deck and never enforced as a preset-scope restriction.
 */
export function buildPresetBundleV3Files({
  draft,
  sourcePresetId,
  excludedSkills,
  createdAt = new Date().toISOString(),
  updatedAt = createdAt,
}) {
  const normalized = normalizePresetDraft(draft)
  // Keep the editable draft free of generated rows; the declaration is built
  // from a clone so its native capability rows and scenario snapshot are not
  // mistaken for user-authored composition on the next edit.
  const plugins = structuredClone(normalized.plugins)
  const allowedTools = normalized.allowedTools.filter(name => name !== 'run_code')
  normalized.allowedTools = allowedTools

  const nativeRegistry = findEntry(plugins, entry => entry.name === PRESET_NATIVE_REGISTRY_NAME)
  if (nativeRegistry !== undefined) {
    withConfig(nativeRegistry, { allow: allowedTools })
  } else if (findEntry(plugins, entry => entry.name === PRESET_PTC_REGISTRY_NAME) !== undefined) {
    throw new Error('PTC presets cannot carry a native tool allowlist without changing DSH core')
  } else {
    plugins.push({
      id: uniqueId(plugins, 'tool-registry-native'),
      name: PRESET_NATIVE_REGISTRY_NAME,
      config: { allow: allowedTools },
    })
  }

  const skillTool = findEntry(plugins, entry => entry.name === PRESET_TOOL_SKILL_NAME)
  const allowedSkillSet = new Set(normalized.allowedSkills)
  if (skillTool !== undefined) {
    if (excludedSkills !== undefined) {
      withConfig(skillTool, {
        excludedSkills: normalizeAllowedList(excludedSkills, 'excludedSkills')
          .filter(name => !allowedSkillSet.has(name)),
      })
    } else if (isPlainObject(skillTool.config) && Array.isArray(skillTool.config.excludedSkills)) {
      withConfig(skillTool, {
        excludedSkills: normalizeAllowedList(skillTool.config.excludedSkills, 'excludedSkills')
          .filter(name => !allowedSkillSet.has(name)),
      })
    }
  }

  plugins.push({
    id: uniqueId(plugins, `${PRESET_SCENARIO_ROW_PREFIX}${normalized.presetId}`),
    name: PRESET_SCENARIO_NAME,
    config: {
      prompt: normalized.prompt,
      disabledTools: normalized.disabledTools,
      disabledSkills: normalized.disabledSkills,
    },
  })

  const packageName = `${PRESET_PACKAGE_PREFIX}${normalized.presetId}`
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
    format: PRESET_GENERATED_FORMAT,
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
    draftJson: `${JSON.stringify(normalized, null, 2)}\n`,
    metadataJson: `${JSON.stringify(metadata, null, 2)}\n`,
    metadata,
    draft: normalized,
  }
}
