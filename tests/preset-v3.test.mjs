import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePresetDraft } from '../lib/preset-v2.js'
import { buildPresetBundleV3Files, readScenarioFromPatch } from '../lib/preset-v3.js'
import { parseEntryYaml } from '../lib/entry-yaml.js'

const baseDraft = (overrides = {}) => ({
  presetId: 'v3-demo',
  name: 'V3 Demo',
  description: 'V3',
  source: { kind: 'blank' },
  plugins: [
    { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
    { id: 'tool-read', name: '@deepseek-ai/dsh-tool-fs' },
  ],
  allowedTools: ['read', 'bash', 'run_code'],
  allowedSkills: ['alpha'],
  disabledTools: ['read'],
  disabledSkills: ['beta'],
  prompt: {
    overrides: { core: { text: 'V3 prompt.', interpolate: false } },
    disabled: [],
    custom: [],
    order: null,
  },
  ...overrides,
})

test('V3 bundle writes native tool/skill config and a data-only scenario row', () => {
  const files = buildPresetBundleV3Files({
    draft: baseDraft(),
    sourcePresetId: 'source-preset',
    excludedSkills: ['beta', 'gamma'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  })
  assert.equal(files.metadata.format, 3)
  assert.doesNotMatch(files.patchYaml, /dsh-context-deck\/preset/)
  assert.match(files.patchYaml, /@deepseek-ai\/dsh-tool-registry-native/)
  assert.match(files.patchYaml, /@deepseek-ai\/dsh-tool-skill/)
  assert.match(files.patchYaml, /excludedSkills:/)
  assert.match(files.patchYaml, /- "gamma"/)
  assert.match(files.patchYaml, /dsh-context-deck\/scenario/)
  assert.doesNotMatch(files.patchYaml, /run_code/)
  // The editable draft keeps only the source composition; generated rows are
  // not mistaken for user plugins when the preset is edited again.
  assert.equal(files.draft.plugins.some(entry => entry.name === 'dsh-context-deck/scenario'), false)
  assert.equal(files.draft.plugins.some(entry => entry.name === '@deepseek-ai/dsh-tool-registry-native'), false)
  assert.deepEqual(files.draft.allowedTools, ['bash', 'read'])
  assert.deepEqual(files.draft.disabledTools, ['read'])
  assert.deepEqual(files.draft.disabledSkills, ['beta'])
  assert.deepEqual(readScenarioFromPatch(files.patchYaml, 'v3-demo'), {
    prompt: {
      overrides: { core: { text: 'V3 prompt.', interpolate: false } },
      disabled: [],
      custom: [],
      order: null,
    },
    disabledTools: ['read'],
    disabledSkills: ['beta'],
  })
})

test('V3 bundle updates an existing native registry and preserves source groups', () => {
  const draft = baseDraft({
    plugins: [
      {
        id: 'registry',
        name: '@deepseek-ai/dsh-tool-registry-native',
        config: { allow: ['old'], notes: 'keep' },
      },
      {
        id: 'group',
        name: 'cordis:group',
        group: true,
        config: [{ id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' }],
      },
    ],
    allowedTools: ['read', 'write'],
    allowedSkills: ['alpha'],
  })
  const files = buildPresetBundleV3Files({ draft, excludedSkills: ['gamma'] })
  const parsed = parseEntryYaml(files.patchYaml)
  const plugins = parsed[0].insert[0].config.plugins
  const registries = plugins.filter(entry => entry.name === '@deepseek-ai/dsh-tool-registry-native')
  assert.equal(registries.length, 1)
  assert.deepEqual(registries[0].config.allow, ['read', 'write'])
  assert.equal(registries[0].config.notes, 'keep')
  assert.ok(plugins.some(entry => entry.name === 'cordis:group'))
  assert.equal(plugins.some(entry => entry.name === 'dsh-context-deck/preset'), false)
})

test('V3 builder rejects PTC root registries and generated control rows in drafts', () => {
  assert.throws(() => buildPresetBundleV3Files({
    draft: baseDraft({
      plugins: [{ id: 'ptc', name: '@deepseek-ai/dsh-tool-registry-ptc', config: {} }],
    }),
  }), /PTC presets cannot carry a native tool allowlist/)
  assert.throws(() => normalizePresetDraft(baseDraft({
    plugins: [{ id: 'scenario', name: 'dsh-context-deck/scenario', config: {} }],
  })), /control row/)
})
