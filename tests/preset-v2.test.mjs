import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPresetBundleV2Files, extractPresetControls, normalizePresetDraft, parseCompositionYaml,
  serializeComposition,
} from '../lib/preset-v2.js'
import { parseEntryYaml } from '../lib/entry-yaml.js'
import { parsePresetOverlayConfig } from '../lib/agent-preset.js'
import { PRESET_CATALOG } from '../lib/preset-catalog.js'

const draft = () => normalizePresetDraft({
  presetId: 'review-v2',
  name: 'Review V2',
  description: 'Allowlist preset',
  source: { kind: 'preset', presetId: 'standard' },
  plugins: [
    {
      id: 'persona',
      name: '@deepseek-ai/dsh-persona',
      config: { prefix: 'Review carefully.' },
    },
    {
      id: 'delegation',
      name: 'cordis:group',
      group: true,
      isolate: { workflowEngine: true },
      config: [
        {
          id: 'tool-subagent',
          name: '@deepseek-ai/dsh-tool-subagent',
          config: {
            provider: 'spawn',
            toolName: 'subagent',
            agentPreset: 'review-v2',
            allowedAgentPresets: ['review-v2', 'standard'],
            modelSelection: true,
            modelDiscovery: true,
          },
        },
        {
          id: 'tool-bash',
          name: '@deepseek-ai/dsh-tool-bash',
          disabled: { $dshJs: "process.platform === 'win32'" },
        },
      ],
    },
  ],
  allowedTools: ['read', 'subagent', 'subagent', 'write'],
  allowedSkills: ['alpha', 'gamma'],
  prompt: {
    overrides: { core: { text: 'Review core.', interpolate: false } },
    disabled: ['tail'],
    custom: [{ id: 'rule', title: 'Rule', text: 'Always test.', order: 700, disabled: false, interpolate: false }],
    order: ['core', 'tail'],
  },
})

test('V2 drafts keep positive allowlists, normalized prompt policy, groups, and expressions', () => {
  const value = draft()
  assert.equal(value.format, 2)
  assert.deepEqual(value.allowedTools, ['read', 'subagent', 'write'])
  assert.deepEqual(value.allowedSkills, ['alpha', 'gamma'])
  assert.equal(value.plugins[1].config[1].disabled.$dshJs, "process.platform === 'win32'")
  assert.equal(value.prompt.overrides.core.text, 'Review core.')
  assert.throws(() => normalizePresetDraft({
    ...value,
    plugins: [{ id: 'control', name: 'dsh-context-deck/preset', config: {} }],
  }), /control row/)
  assert.throws(() => normalizePresetDraft({
    ...value,
    plugins: [{ id: 'a', name: '@local/a' }, { id: 'a', name: '@local/b' }],
  }), /duplicate id/)
})

test('V2 bundle builder serializes one preset row with an appended defaults control row', () => {
  const files = buildPresetBundleV2Files({
    draft: draft(),
    sourcePresetId: 'standard',
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  assert.equal(files.packageName, 'dsh-context-deck-preset-review-v2')
  assert.equal(files.metadata.format, 2)
  assert.equal(Object.hasOwn(files.metadata, 'promptScenarioId'), false)
  assert.deepEqual(files.metadata.allowedTools, ['read', 'subagent', 'write'])
  const patch = parseEntryYaml(files.patchYaml)
  assert.equal(patch.length, 1)
  const row = patch[0].insert[0]
  assert.equal(row.id, 'preset-review-v2')
  assert.equal(row.name, '@deepseek-ai/dsh-agent-preset')
  assert.equal(row.config.id, 'review-v2')
  assert.equal(row.config.name, 'Review V2')
  assert.equal(row.config.order, 50)
  assert.equal(row.config.plugins.length, 3)
  const control = row.config.plugins.at(-1)
  assert.equal(control.name, 'dsh-context-deck/preset')
  const snapshot = parsePresetOverlayConfig(control.config)
  assert.equal(snapshot.version, 2)
  assert.deepEqual(snapshot.allowedTools, ['read', 'subagent', 'write'])
  assert.deepEqual(snapshot.allowedSkills, ['alpha', 'gamma'])
  assert.equal(Object.hasOwn(snapshot, 'disabledTools'), false)
  assert.equal(row.config.plugins[1].config[1].disabled.$dshJs, "process.platform === 'win32'")
  assert.deepEqual(parsePresetOverlayConfig({ snapshot: files.snapshotJson }), snapshot)
  assert.equal(JSON.parse(files.draftJson).name, 'Review V2')
})

test('control rows can be removed from legacy and V2 source declarations', () => {
  const v2Files = buildPresetBundleV2Files({ draft: draft() })
  const declared = parseEntryYaml(v2Files.patchYaml)[0].insert[0].config.plugins
  const extracted = extractPresetControls(declared)
  assert.equal(extracted.plugins.length, 2)
  assert.equal(extracted.controls.length, 1)
  assert.equal(extracted.controls[0].version, 2)
  const legacy = parseEntryYaml([
    '- id: persona',
    "  name: '@deepseek-ai/dsh-persona'",
    '  config:',
    "    prefix: Old",
    '- id: context-deck-preset-old',
    "  name: 'dsh-context-deck/preset'",
    '  config:',
    '    snapshot: |-',
    '      {"version":1,"presetId":"old","disabledTools":["write"],"disabledSkills":[],"prompt":{"overrides":{},"disabled":[],"custom":[],"order":null},"guidanceSections":[]}',
    '',
  ].join('\n'))
  const legacyOut = extractPresetControls(legacy)
  assert.equal(legacyOut.plugins.length, 1)
  assert.equal(legacyOut.controls[0].version, 1)
  assert.deepEqual(legacyOut.controls[0].disabledTools, ['write'])
})

test('composition YAML helpers preserve groups and reject generated control rows', () => {
  const yaml = serializeComposition(draft().plugins)
  assert.match(yaml, /cordis:group/)
  assert.match(yaml, /!!js process\.platform === 'win32'/)
  assert.deepEqual(parseCompositionYaml(yaml), draft().plugins)
  assert.throws(() => parseCompositionYaml('- name: dsh-context-deck/preset\n  config: {}\n'), /control row/)
})

test('the catalog includes subagent preset fields and first-party feature groups', () => {
  const subagent = PRESET_CATALOG.features.find(feature => feature.id === 'tool-subagent')
  assert.ok(subagent)
  const keys = subagent.fields.map(field => field.key)
  for (const key of ['agentPreset', 'allowedAgentPresets', 'provider', 'toolName', 'modelSelection', 'modelDiscovery']) {
    assert.ok(keys.includes(key), key)
  }
  assert.ok(PRESET_CATALOG.groups.delegation)
  assert.equal(PRESET_CATALOG.groups.delegation.isolate, undefined)
  assert.equal(PRESET_CATALOG.features.some(feature => feature.id === 'workflow-ptc' || feature.id === 'tool-workflow'), false)
  assert.ok(PRESET_CATALOG.features.some(feature => feature.group === 'planning'))
  assert.ok(PRESET_CATALOG.features.every(feature => typeof feature.titleKey === 'string'))
})
