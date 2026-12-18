import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { apply as applyPreset } from '../preset.js'
import {
  PRESET_BASE_PLUGINS_FILE, PRESET_SNAPSHOT_FILE, applyPresetPromptOverlay, buildPresetBundleFiles,
  composePresetControls, createPresetSnapshot, normalizePresetSnapshot, parsePresetOverlayConfig,
  presetConfigCounts, presetCustomSections, presetSkillShadows, validatePresetId,
} from '../lib/agent-preset.js'
import { presetStoreRootForProfile, resolvePresetStoreRoot } from '../lib/agent-preset-store.js'

const baseConfig = () => ({
  disabledTools: ['write', 'bash', 'write'],
  disabledSkills: ['beta'],
  prompt: {
    overrides: {
      core: { text: 'Custom {{who}}', interpolate: true },
      'tool:read': { text: 'Do not restore this guidance.', interpolate: false },
    },
    disabled: ['tail'],
    custom: [{
      id: 'rule-1', title: 'Rule', text: 'Always test.', order: 700, disabled: false, interpolate: false,
    }],
    order: ['tail', 'core', 'tool:read', 'context-deck.custom.rule-1'],
  },
})

test('preset snapshots normalize controls and only include skills when requested', () => {
  const withoutSkills = createPresetSnapshot({
    presetId: 'review-demo',
    config: baseConfig(),
    includeSkills: false,
    skillCache: { beta: { description: 'Beta', source: 'user' } },
    guidanceSections: ['tool:read'],
  })
  assert.deepEqual(withoutSkills.disabledTools, ['bash', 'write'])
  assert.deepEqual(withoutSkills.disabledSkills, [])
  assert.equal(withoutSkills.skillCache, undefined)
  assert.deepEqual(withoutSkills.guidanceSections, ['tool:read'])
  assert.equal(withoutSkills.prompt.overrides.core.text, 'Custom {{who}}')
  assert.deepEqual(withoutSkills.prompt.order, baseConfig().prompt.order)

  const withSkills = createPresetSnapshot({
    presetId: 'review-demo',
    config: baseConfig(),
    includeSkills: true,
    skillCache: {
      beta: { description: 'Beta', source: 'user', extra: 'dropped' },
      alpha: { description: 'Not disabled' },
    },
    guidanceSections: ['tool:read'],
  })
  assert.deepEqual(withSkills.disabledSkills, ['beta'])
  assert.deepEqual(withSkills.skillCache, { beta: { description: 'Beta', source: 'user' } })
  assert.deepEqual(normalizePresetSnapshot(JSON.parse(JSON.stringify(withSkills))), withSkills)
  assert.deepEqual(parsePresetOverlayConfig({ snapshot: JSON.stringify(withSkills) }), withSkills)
  assert.deepEqual(presetConfigCounts(withSkills), {
    disabledTools: 2,
    disabledSkills: 1,
    promptOverrides: 2,
    promptDisabled: 1,
    customSections: 1,
    customOrder: true,
  })
  assert.throws(() => validatePresetId('Bad_ID'), /preset id/)
  assert.throws(() => normalizePresetSnapshot({ ...withSkills, version: 2 }), /snapshot version/)
})

test('prompt overlay applies fixed overrides, disabling, order, and empty guidance rules', () => {
  const snapshot = createPresetSnapshot({
    presetId: 'review-demo',
    config: baseConfig(),
    guidanceSections: ['tool:read'],
  })
  const sections = [
    { name: 'tail', order: 10200, text: 'Be brief.' },
    { name: 'core', order: 0, text: 'Original.' },
    { name: 'tool:read', order: 1100, text: '' },
    { name: 'context-deck.custom.rule-1', order: 700, text: 'Always test.' },
  ]
  const assembly = { sections, contexts: [] }
  const result = applyPresetPromptOverlay(assembly, snapshot)
  assert.notEqual(result, assembly)
  const byName = new Map(result.sections.map(section => [section.name, section]))
  assert.equal(byName.get('core').text, 'Custom {{who}}')
  assert.equal(byName.get('core').interpolate, true)
  assert.equal(byName.get('tail').text, '')
  assert.equal(byName.get('tool:read').text, '')
  assert.equal(byName.get('context-deck.custom.rule-1').text, 'Always test.')
  assert.equal(byName.get('tail').order, 0)
  assert.equal(byName.get('core').order, 1)
  assert.equal(byName.get('tool:read').order, 2)
  assert.equal(byName.get('context-deck.custom.rule-1').order, 3)
  assert.equal(sections[1].text, 'Original.')
})

test('custom sections and skill shadows describe the fixed preset controls', () => {
  const snapshot = createPresetSnapshot({
    presetId: 'review-demo',
    config: baseConfig(),
    includeSkills: true,
    skillCache: { beta: { description: 'Beta skill', whenToUse: 'For beta', source: 'user' } },
  })
  const [custom] = presetCustomSections(snapshot)
  assert.equal(custom.name, 'context-deck.custom.rule-1')
  assert.equal(custom.order, 700)
  assert.equal(custom.interpolate, false)
  assert.equal(custom.text(), 'Always test.')
  const [shadow] = presetSkillShadows(snapshot)
  assert.equal(shadow.name, 'beta')
  assert.equal(shadow.description, 'Beta skill')
  assert.equal(shadow.whenToUse, 'For beta')
  assert.deepEqual(shadow.invocation, { modelInvocable: false, userInvocable: false })
})

test('generated source controls compose with session overrides without losing either layer', () => {
  const base = createPresetSnapshot({
    presetId: 'first-deck',
    includeSkills: true,
    config: {
      disabledTools: ['write'],
      disabledSkills: ['alpha'],
      prompt: {
        overrides: {
          core: { text: 'Preset core.', interpolate: true },
          head: { text: 'Preset head.', interpolate: false },
        },
        disabled: ['tail'],
        custom: [
          { id: 'shared', title: 'Shared', text: 'Preset shared.', order: 700, disabled: false, interpolate: false },
          { id: 'base-only', title: 'Base', text: 'Base only.', order: 710, disabled: false, interpolate: false },
        ],
        order: ['core', 'tail'],
      },
    },
  })
  const session = {
    disabledTools: ['read'],
    disabledSkills: ['beta'],
    prompt: {
      overrides: { core: { text: 'Session core.', interpolate: false } },
      disabled: ['foot'],
      custom: [
        { id: 'shared', title: 'Shared', text: 'Session shared.', order: 720, disabled: false, interpolate: false },
        { id: 'session-only', title: 'Session', text: 'Session only.', order: 730, disabled: false, interpolate: false },
      ],
      order: null,
    },
  }
  const merged = composePresetControls(base, session, undefined)
  assert.deepEqual(merged.disabledTools, ['read', 'write'])
  assert.deepEqual(merged.disabledSkills, ['alpha', 'beta'])
  assert.deepEqual(merged.prompt.disabled, ['foot', 'tail'])
  assert.equal(merged.prompt.overrides.core.text, 'Session core.')
  assert.equal(merged.prompt.overrides.core.interpolate, false)
  assert.equal(merged.prompt.overrides.head.text, 'Preset head.')
  assert.deepEqual(merged.prompt.custom.map(item => item.id), ['base-only', 'shared', 'session-only'])
  assert.equal(merged.prompt.custom.find(item => item.id === 'shared').text, 'Session shared.')
  assert.deepEqual(merged.prompt.order, ['core', 'tail'])

  const reordered = composePresetControls(base, session, ['session-only', 'core'])
  assert.deepEqual(reordered.prompt.order, ['session-only', 'core'])
})

function snapshotFromPatch(patch) {
  const lines = patch.split('\n')
  const start = lines.findIndex(line => line.trim() === 'snapshot: |-')
  assert.ok(start >= 0, 'snapshot block scalar exists')
  const indent = lines[start].length - lines[start].trimStart().length
  const block = []
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (line === '') {
      block.push('')
      continue
    }
    if (!line.startsWith(' '.repeat(indent + 2))) break
    block.push(line.slice(indent + 2))
  }
  return JSON.parse(block.join('\n'))
}

test('bundle builder preserves the source declaration and appends one overlay row', () => {
  const snapshot = createPresetSnapshot({
    presetId: 'review-demo',
    config: baseConfig(),
    includeSkills: true,
    skillCache: { beta: { description: 'Beta' } },
    guidanceSections: ['tool:read'],
  })
  const basePluginsYaml = [
    "- id: persona",
    "  name: '@deepseek-ai/dsh-persona'",
    '  config:',
    '    prefix: You review.',
    '- id: tool-fs',
    '  name: "@deepseek-ai/dsh-tool-fs"',
    '',
  ].join('\n')
  const files = buildPresetBundleFiles({
    presetId: 'review-demo',
    name: 'Review Demo',
    description: 'Reviews changes',
    sourcePresetId: 'standard',
    basePluginsYaml,
    snapshot,
    createdAt: '2026-12-17T00:00:00.000Z',
  })
  const pkg = JSON.parse(files.packageJson)
  assert.equal(pkg.name, 'dsh-context-deck-preset-review-demo')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.match(files.patchYaml, /id: preset-review-demo/)
  assert.match(files.patchYaml, /name: "Review Demo"/)
  assert.match(files.patchYaml, /prefix: You review\./)
  assert.match(files.patchYaml, /name: "dsh-context-deck\/preset"/)
  assert.equal((files.patchYaml.match(/name: "dsh-context-deck\/preset"/g) ?? []).length, 1)
  assert.deepEqual(snapshotFromPatch(files.patchYaml), snapshot)
  assert.equal(files.basePluginsYaml, basePluginsYaml)
  const metadata = JSON.parse(files.metadataJson)
  assert.equal(metadata.presetId, 'review-demo')
  assert.equal(metadata.sourcePresetId, 'standard')
  assert.equal(metadata.basePluginsFile, PRESET_BASE_PLUGINS_FILE)
  assert.equal(metadata.snapshotFile, PRESET_SNAPSHOT_FILE)
  assert.deepEqual(JSON.parse(files.snapshotJson), snapshot)
})

test('bundle builder handles an empty base list and rejects malformed composition text', () => {
  const snapshot = createPresetSnapshot({ presetId: 'empty-base', config: baseConfig() })
  const files = buildPresetBundleFiles({
    presetId: 'empty-base', name: 'Empty Base', basePluginsYaml: '[]\n', snapshot,
  })
  assert.doesNotMatch(files.patchYaml, /prefix: You review/)
  const count = (files.patchYaml.match(/name: "dsh-context-deck\/preset"/g) ?? []).length
  assert.equal(count, 1)
  assert.throws(() => buildPresetBundleFiles({
    presetId: 'bad-base', name: 'Bad Base', basePluginsYaml: 'not: a list\n', snapshot: createPresetSnapshot({
      presetId: 'bad-base', config: baseConfig(),
    }),
  }), /YAML list/)
})

test('preset bundle storage resolves profile coordinates without trusting relative paths', () => {
  assert.equal(
    presetStoreRootForProfile({ home: '/tmp/dsh-home', name: 'web' }),
    join('/tmp/dsh-home', 'context-deck', 'agent-presets', 'web'),
  )
  assert.equal(
    resolvePresetStoreRoot({ DSH_HOME: '/tmp/dsh-home', DSH_PROFILE: 'web' }),
    join('/tmp/dsh-home', 'context-deck', 'agent-presets', 'web'),
  )
  assert.equal(presetStoreRootForProfile({ home: 'relative', name: 'web' }), undefined)
  assert.equal(presetStoreRootForProfile({ home: '/tmp/dsh-home', name: '../web' }), undefined)
  assert.equal(resolvePresetStoreRoot({ DSH_HOME: 'relative', DSH_PROFILE: 'web' }), undefined)
})

test('preset runtime applies tool masks to matching agents and layers prompt controls', async () => {
  const snapshot = createPresetSnapshot({
    presetId: 'review-demo',
    config: baseConfig(),
    includeSkills: true,
    skillCache: { beta: { description: 'Beta' } },
    guidanceSections: ['tool:read'],
  })
  const listeners = new Map()
  const sections = []
  const skillRegistrations = []
  const cleanups = []
  const agents = new Map()
  const on = (name, fn) => {
    const list = listeners.get(name) ?? []
    list.push(fn)
    listeners.set(name, list)
    return () => {
      listeners.set(name, (listeners.get(name) ?? []).filter(item => item !== fn))
    }
  }
  const skills = {
    register: (skill) => {
      skillRegistrations.push(skill)
      return () => {}
    },
  }
  const ctx = {
    logger: { warn() {} },
    agents: {
      list: () => [...agents.values()],
      get: id => agents.get(id),
    },
    agentPresets: { composedPreset: agentCtx => agentCtx.presetId ?? null },
    systemPrompt: {
      section: (definition) => {
        sections.push(definition)
        return () => {}
      },
    },
    on,
    effect: (fn) => {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return cleanup
    },
    inject: (_deps, callback) => callback(ctx),
    get: (service) => service === 'skills' ? skills : undefined,
  }
  const emit = async (name, ...args) => {
    for (const listener of [...(listeners.get(name) ?? [])]) await listener(...args)
  }
  const makeAgent = (id, presetId) => {
    const restrictions = []
    const agentCtx = {
      presetId,
      get: (service) => {
        if (service !== 'tools') return undefined
        return {
          restrict: (filter) => {
            restrictions.push(filter)
            return () => { restrictions.push('disposed') }
          },
        }
      },
    }
    return { id, session: { id }, ctx: agentCtx, restrictions }
  }

  applyPreset(ctx, { snapshot: JSON.stringify(snapshot) })
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'context-deck.custom.rule-1')
  assert.equal(skillRegistrations[0].name, 'beta')

  const matching = makeAgent('matching', 'review-demo')
  const other = makeAgent('other', 'plain')
  agents.set(matching.id, matching)
  agents.set(other.id, other)
  await emit('agent/created', { agent: matching }, {})
  await emit('agent/created', { agent: other }, {})
  assert.deepEqual(matching.restrictions, [{ deny: ['bash', 'write'] }])
  assert.deepEqual(other.restrictions, [])

  let promptListener
  for (const listener of listeners.get('system-prompt/assemble') ?? []) promptListener = listener
  assert.ok(promptListener)
  const baseSections = [
    { name: 'tail', order: 10200, text: 'Tail.' },
    { name: 'core', order: 0, text: 'Core.' },
  ]
  const transformed = await promptListener({ sections: baseSections }, {}, async () => ({ sections: baseSections }))
  assert.equal(transformed.sections.find(section => section.name === 'tail').text, '')
  assert.equal(transformed.sections.find(section => section.name === 'core').text, 'Custom {{who}}')

  matching.ctx.presetId = 'plain'
  await emit('session/event', matching.session, { type: 'agent-preset/selected' })
  assert.equal(matching.restrictions.at(-1), 'disposed')

  const newMatching = makeAgent('matching-2', 'review-demo')
  agents.set(newMatching.id, newMatching)
  await emit('session/event', newMatching.session, { type: 'agent-preset/selected' })
  assert.deepEqual(newMatching.restrictions, [{ deny: ['bash', 'write'] }])
  agents.delete(newMatching.id)
  await emit('agent/disposed', { agent: newMatching }, {})
  assert.equal(newMatching.restrictions.at(-1), 'disposed')
  for (const cleanup of cleanups) cleanup()
})
