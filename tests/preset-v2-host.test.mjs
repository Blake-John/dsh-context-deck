import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHarness, FakeStorage } from './fake-harness.mjs'
import { parseEntryYaml, stringifyEntryYaml } from '../lib/entry-yaml.js'
import { buildPresetBundleV2Files, normalizePresetDraft } from '../lib/preset-v2.js'
import { writeGeneratedPresetV2 } from '../lib/agent-preset-store.js'

const STANDARD_CONTENT = [
  '- id: persona',
  "  name: '@deepseek-ai/dsh-persona'",
  '  config:',
  "    prefix: 'You are a test agent.'",
  '- id: tool-bash',
  "  name: '@deepseek-ai/dsh-tool-bash'",
  '  disabled: !!js process.platform === \'win32\'',
  '- id: tool-fs',
  "  name: '@deepseek-ai/dsh-tool-fs'",
  '',
].join('\n')

const PROBE_TOOLS = [
  { name: 'read' },
  { name: 'write' },
  { name: 'bash' },
]
const PROBE_SKILLS = [
  { name: 'alpha', description: 'Alpha', invocation: { modelInvocable: true, userInvocable: true } },
  { name: 'beta', description: 'Beta', invocation: { modelInvocable: true, userInvocable: true } },
]

async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'context-deck-v2-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const registered = new Map()
  registered.set('standard', {
    name: 'Standard',
    description: 'Standard mode',
    content: options.standardContent ?? STANDARD_CONTENT,
    probeTools: PROBE_TOOLS,
    probeSkills: PROBE_SKILLS,
  })
  const calls = { installs: [], removals: [] }
  const presets = {
    composedPreset: agentCtx => agentCtx._agentPresetId ?? null,
    resolve: async (id) => {
      const row = registered.get(id)
      if (row === undefined) throw new Error(`Unknown agent preset: ${id}`)
      return {
        id,
        ...(row.name === undefined ? {} : { name: row.name }),
        ...(row.description === undefined ? {} : { description: row.description }),
        ...(row.broken === undefined ? {} : { broken: row.broken }),
      }
    },
    readDocument: async (id) => {
      const row = registered.get(id)
      if (row === undefined) throw new Error(`Unknown agent preset: ${id}`)
      return { agentPreset: id, content: row.content, name: row.name, description: row.description }
    },
    list: async () => [...registered.entries()].map(([id, row]) => ({
      id,
      ...(row.name === undefined ? {} : { name: row.name }),
      ...(row.description === undefined ? {} : { description: row.description }),
      ...(row.broken === undefined ? {} : { broken: row.broken }),
    })),
    acquireScope: async (id) => {
      const row = registered.get(id)
      if (row === undefined) throw new Error(`Unknown agent preset: ${id}`)
      const key = {
        _probeTools: (row.probeTools ?? PROBE_TOOLS).map(tool => ({ ...tool })),
        _probeSkills: (row.probeSkills ?? PROBE_SKILLS).map(skill => ({ ...skill })),
      }
      return {
        key,
        async [Symbol.asyncDispose]() {},
      }
    },
  }
  const manager = {
    installBundle: async (spec, installOptions) => {
      calls.installs.push({ spec, installOptions })
      const pkg = JSON.parse(await readFile(join(spec, 'package.json'), 'utf8'))
      const patch = await readFile(join(spec, 'cordis.patch.yml'), 'utf8')
      if (typeof options.onInstall === 'function') {
        const override = await options.onInstall({ spec, installOptions, pkg, patch, registered, calls, manager, presets })
        if (override !== undefined) return override
      }
      const presetId = pkg.name.replace(/^dsh-context-deck-preset-/, '')
      const outer = parseEntryYaml(patch)[0].insert[0]
      registered.set(presetId, {
        name: outer.config.name,
        description: outer.config.description ?? '',
        content: stringifyEntryYaml(outer.config.plugins),
        probeTools: PROBE_TOOLS,
        probeSkills: PROBE_SKILLS,
      })
      return { changed: true, application: 'applied', stage: 'install', target: spec, bundle: pkg.name }
    },
    removeBundle: async (name) => {
      calls.removals.push(name)
      registered.delete(name.replace(/^dsh-context-deck-preset-/, ''))
      return { changed: true, application: 'applied', stage: 'remove', target: name }
    },
  }
  if (typeof options.beforeStart === 'function') {
    await options.beforeStart({ root, registered, storage: options.storage })
  }
  const harness = await createHarness({
    agentPresets: options.noPresets === true ? undefined : presets,
    pluginManager: options.noManager === true ? undefined : manager,
    ...(options.storage === undefined ? {} : { storage: options.storage }),
    hostOptions: { presetRoot: root },
  })
  const agent = harness.addAgent({ id: 's1' })
  agent.ctx._agentPresetId = 'standard'
  await harness.emitAgentCreated(agent)
  return { ...harness, root, registered, presets, manager, calls, agent }
}

function sampleDraft(overrides = {}) {
  return {
    presetId: 'review-v2',
    name: 'Review V2',
    description: 'Allowlist preset',
    source: { kind: 'blank' },
    plugins: [
      { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Review carefully.' } },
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
            },
          },
        ],
      },
    ],
    allowedTools: ['read', 'subagent'],
    allowedSkills: ['alpha'],
    prompt: {
      overrides: { core: { text: 'Review prompt.', interpolate: false } },
      disabled: ['tail'],
      custom: [{ id: 'rule', title: 'Rule', text: 'Always test.', order: 700, disabled: false, interpolate: false }],
      order: null,
    },
    ...overrides,
  }
}

test('workspace exposes presets, catalog, positive allowlists, assets, and prompt scenarios', async (t) => {
  const { call } = await setup(t)
  const workspace = await call('agentPresetWorkspace', { sessionId: 's1' })
  assert.equal(workspace.available, true)
  assert.equal(workspace.canInstall, true)
  assert.equal(workspace.currentPresetId, 'standard')
  assert.ok(workspace.presets.some(item => item.id === 'standard'))
  assert.ok(workspace.catalog.features.some(feature => feature.id === 'tool-subagent'))
  assert.ok(workspace.tools.includes('read'))
  assert.equal(workspace.tools.includes('run_code'), false)
  assert.ok(workspace.skills.includes('alpha'))
  assert.deepEqual(workspace.assets, { toolPresets: [], skillPresets: [] })
  assert.equal(typeof workspace.suggestedPresetId, 'string')
  assert.match(workspace.suggestedPresetId, /^deck-/)
})

test('source copy reads composition and probes tools/skills without mutating the session', async (t) => {
  const { call, agent } = await setup(t)
  const before = await call('snapshot', { sessionId: 's1' })
  const source = await call('agentPresetSource', {
    sessionId: 's1', source: { kind: 'preset', presetId: 'standard' },
  })
  assert.equal(source.promptSource, 'empty')
  assert.deepEqual(source.draft.allowedTools, ['bash', 'read', 'write'])
  assert.deepEqual(source.draft.allowedSkills, ['alpha', 'beta'])
  assert.equal(source.draft.plugins.length, 3)
  assert.equal(source.draft.plugins[1].disabled.$dshJs, "process.platform === 'win32'")
  assert.equal(source.draft.prompt.overrides.core, undefined)
  const after = await call('snapshot', { sessionId: 's1' })
  assert.deepEqual(after.desired, before.desired)

  const blank = await call('agentPresetSource', { sessionId: 's1', source: { kind: 'blank' } })
  assert.deepEqual(blank.draft.plugins, [])
  assert.deepEqual(blank.draft.allowedTools, [])
  assert.deepEqual(blank.draft.allowedSkills, [])
  assert.equal(blank.draft.name, '')
  assert.equal(agent.ctx._agentPresetId, 'standard')
})

test('source copy can convert a 0.2 embedded snapshot into a V2 allowlist draft', async (t) => {
  const { call, registered } = await setup(t)
  const legacy = parseEntryYaml(STANDARD_CONTENT).slice(0, 2)
  legacy.push({
    id: 'old-control',
    name: 'dsh-context-deck/preset',
    config: {
      snapshot: JSON.stringify({
        version: 1,
        presetId: 'old-v1',
        disabledTools: ['write'],
        disabledSkills: ['beta'],
        prompt: {
          overrides: { core: { text: 'Legacy prompt.', interpolate: false } },
          disabled: [],
          custom: [],
          order: null,
        },
        guidanceSections: [],
      }),
    },
  })
  registered.set('old-v1', {
    name: 'Old V1',
    description: 'Legacy generated preset',
    content: stringifyEntryYaml(legacy),
    probeTools: PROBE_TOOLS,
    probeSkills: PROBE_SKILLS,
  })
  const source = await call('agentPresetSource', {
    sessionId: 's1', source: { kind: 'preset', presetId: 'old-v1' },
  })
  assert.equal(source.promptSource, 'legacy-snapshot')
  assert.deepEqual(source.draft.allowedTools, ['bash', 'read'])
  assert.deepEqual(source.draft.allowedSkills, ['alpha'])
  assert.equal(source.draft.prompt.overrides.core.text, 'Legacy prompt.')
  assert.equal(source.draft.plugins.some(entry => entry.name === 'dsh-context-deck/preset'), false)
  assert.equal(source.draft.plugins.length, 2)
})

test('source copy from the current session captures its current allowlists and desired prompt', async (t) => {
  const { call } = await setup(t)
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'alpha', enabled: false })
  await call('overrideSection', {
    sessionId: 's1', name: 'core', text: 'Session-only prompt.', interpolate: false,
  })
  const source = await call('agentPresetSource', { sessionId: 's1', source: { kind: 'session' } })
  assert.equal(source.promptSource, 'session')
  assert.equal(source.draft.allowedTools.includes('read'), false)
  assert.ok(source.draft.allowedTools.includes('bash'))
  assert.equal(source.draft.allowedSkills.includes('alpha'), false)
  assert.ok(source.draft.allowedSkills.includes('beta'))
  assert.equal(source.draft.prompt.overrides.core.text, 'Session-only prompt.')
  assert.equal(source.draft.plugins.some(entry => entry.name === 'dsh-context-deck/preset'), false)
  assert.equal(source.draft.plugins.length, 3)
})

test('composition YAML RPCs round-trip draft plugins and reject control rows', async (t) => {
  const { call } = await setup(t)
  const draft = sampleDraft()
  const { yaml } = await call('agentPresetComposeYaml', { plugins: draft.plugins })
  assert.match(yaml, /cordis:group/)
  const parsed = await call('agentPresetParseYaml', { yaml })
  assert.deepEqual(parsed.plugins, draft.plugins)
  await assert.rejects(
    () => call('agentPresetParseYaml', { yaml: '- name: dsh-context-deck/preset\n  config: {}\n' }),
    /control row/,
  )
})

test('configuration YAML round-trips the complete preset draft', async (t) => {
  const { call } = await setup(t)
  const draft = normalizePresetDraft(sampleDraft())
  const { yaml } = await call('agentPresetConfigYaml', { draft })
  assert.match(yaml, /^presetId: "review-v2"$/m)
  assert.match(yaml, /^allowedTools:$/m)
  assert.match(yaml, /^allowedSkills:$/m)
  assert.match(yaml, /^plugins:$/m)
  assert.match(yaml, /^prompt:$/m)
  const parsed = await call('agentPresetParseConfigYaml', { yaml })
  assert.deepEqual(parsed.draft, draft)
  assert.equal(parsed.yaml, yaml)

  // An unfinished blank draft can still be previewed; applying it is validated.
  const blank = await call('agentPresetConfigYaml', {
    draft: {
      presetId: '', name: '', description: '', source: { kind: 'blank' }, plugins: [],
      allowedTools: [], allowedSkills: [], prompt: { overrides: {}, disabled: [], custom: [], order: null },
    },
  })
  assert.match(blank.yaml, /^presetId: ""$/m)
  assert.match(blank.yaml, /^name: ""$/m)
  await assert.rejects(
    () => call('agentPresetParseConfigYaml', { yaml: blank.yaml }),
    /Agent preset id must be|Agent preset name must not be empty/,
  )

  await assert.rejects(
    () => call('agentPresetParseConfigYaml', { yaml: '- id: persona\n  name: "@deepseek-ai/dsh-persona"\n' }),
    /must be a mapping/,
  )
  await assert.rejects(
    () => call('agentPresetParseConfigYaml', {
      yaml: 'presetId: review-v2\nname: Review\nplugins:\n  - name: dsh-context-deck/preset\n',
    }),
    /control row/,
  )
})

test('creating a V2 preset saves defaults without creating a bound prompt scenario', async (t) => {
  const { call, root, registered, calls } = await setup(t)
  const result = await call('createAgentPresetV2', { draft: sampleDraft() })
  assert.equal(result.application, 'applied')
  assert.equal(result.presetId, 'review-v2')
  assert.equal(result.promptScenarioId, undefined)
  assert.equal(result.scenarioName, undefined)
  assert.equal(result.defaultToolCount, 2)
  assert.equal(result.defaultSkillCount, 1)
  assert.equal(calls.installs.length, 1)
  assert.equal(calls.installs[0].installOptions.expected.name, 'dsh-context-deck-preset-review-v2')
  const patch = await readFile(join(root, 'review-v2', 'cordis.patch.yml'), 'utf8')
  assert.doesNotMatch(patch, /dsh-context-deck\/preset/)
  assert.match(patch, /dsh-context-deck\/scenario/)
  assert.match(patch, /@deepseek-ai\/dsh-tool-registry-native/)
  assert.match(patch, /allow:/)
  assert.match(patch, /disabledTools: \[\]/)
  assert.match(patch, /disabledSkills: \[\]/)
  const snap = await call('snapshot', { sessionId: 's1' })
  assert.equal(snap.scenarios.some(item => item.boundPresetId === 'review-v2'), false)
  assert.equal(snap.scenarios.length, 0)
  assert.equal(registered.get('review-v2').content.includes('tool-subagent'), true)
  // A session that explicitly exists keeps a record independent of the new preset.
  const before = await call('snapshot', { sessionId: 's1' })
  assert.equal(before.active.disabledTools.includes('write'), false)
})

test('duplicate IDs, invalid drafts, and failed installs roll back generated files', async (t) => {
  {
    const { call } = await setup(t)
    await assert.rejects(
      () => call('createAgentPresetV2', { draft: sampleDraft({ presetId: 'standard' }) }),
      /already exists/,
    )
    await assert.rejects(
      () => call('createAgentPresetV2', { draft: sampleDraft({ plugins: [{ id: 'x', name: 'dsh-context-deck/preset', config: {} }] }) }),
      /control row/,
    )
  }
  {
    const { call, root } = await setup(t, {
      onInstall: async ({ pkg, spec }) => ({
        changed: true,
        application: 'failed',
        error: { code: 'incompatible-version', diagnostic: 'DSH too old' },
        stage: 'install',
        target: spec,
        bundle: pkg.name,
      }),
    })
    await assert.rejects(
      () => call('createAgentPresetV2', { draft: sampleDraft() }),
      /incompatible-version: DSH too old/,
    )
    const snap = await call('snapshot', { sessionId: 's1' })
    assert.equal(snap.scenarios.length, 0)
    await assert.rejects(() => readFile(join(root, 'review-v2', 'package.json')), /ENOENT/)
  }
  {
    // Simulate an installed preset that fails activation verification.
    const { call: call2, root: root2 } = await setup(t, {
      onInstall: async ({ pkg, registered }) => {
        registered.set('review-v2', { name: 'Broken', content: '- name: broken\n', broken: 'missing dependency' })
        return { changed: true, application: 'applied', stage: 'install', bundle: pkg.name }
      },
    })
    await assert.rejects(
      () => call2('createAgentPresetV2', { draft: sampleDraft() }),
      /failed activation: missing dependency/,
    )
    const snap = await call2('snapshot', { sessionId: 's1' })
    assert.equal(snap.scenarios.length, 0)
    await assert.rejects(() => readFile(join(root2, 'review-v2', 'package.json')), /ENOENT/)
  }
  {
    const { call } = await setup(t, {
      onInstall: async ({ pkg, spec }) => ({
        changed: false,
        application: 'restart-required',
        restartReason: 'HMR unavailable',
        stage: 'install',
        target: spec,
        bundle: pkg.name,
      }),
    })
    const result = await call('createAgentPresetV2', { draft: sampleDraft() })
    assert.equal(result.application, 'restart-required')
    assert.equal(result.restartReason, 'HMR unavailable')
    assert.equal(result.defaultToolCount, 2)
    const snap = await call('snapshot', { sessionId: 's1' })
    assert.equal(snap.scenarios.length, 0)
  }
})

test('a V2 preset source can be copied again and keeps its default tools, skills, and prompt', async (t) => {
  const { call, registered } = await setup(t)
  const created = await call('createAgentPresetV2', { draft: sampleDraft() })
  const source = await call('agentPresetSource', {
    sessionId: 's1', source: { kind: 'preset', presetId: 'review-v2' },
  })
  assert.equal(source.draft.plugins.some(entry => entry.name === 'dsh-context-deck/preset'), false)
  assert.deepEqual(source.draft.allowedTools, ['read', 'subagent'])
  assert.deepEqual(source.draft.allowedSkills, ['alpha'])
  assert.equal(source.draft.prompt.overrides.core.text, 'Review prompt.')
  assert.equal(source.promptSource, 'preset-default')
  assert.equal(source.draft.plugins.length, 3)
  assert.ok(source.draft.plugins.some(entry => entry.name === '@deepseek-ai/dsh-tool-registry-native'))
  assert.ok(registered.has(created.presetId))
})

test('new sessions start with configured capabilities and default prompt, and are not coupled to scenarios', async (t) => {
  const { call, addAgent, emitAgentCreated } = await setup(t)
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const first = addAgent({ id: 'v2-first' })
  first.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(first)
  let snap = await call('snapshot', { sessionId: 'v2-first' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  assert.equal(snap.prompt.sections.find(section => section.name === 'tail').status, 'disabled')
  assert.equal(snap.prompt.sections.find(section => section.name === 'tail').activeText, '')
  assert.deepEqual(snap.active.disabledTools, [])
  assert.deepEqual(snap.active.disabledSkills, [])
  assert.equal(snap.tools.items.find(item => item.name === 'read').enabled, true)
  assert.equal(snap.skills.items.find(item => item.name === 'alpha').enabled, true)

  // Session controls can turn configured items off and back on.
  await call('setTool', { sessionId: 'v2-first', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 'v2-first', name: 'alpha', enabled: false })
  snap = await call('snapshot', { sessionId: 'v2-first' })
  assert.deepEqual(snap.active.disabledTools, ['read'])
  assert.deepEqual(snap.active.disabledSkills, ['alpha'])
  await call('setTool', { sessionId: 'v2-first', name: 'read', enabled: true })
  await call('setSkill', { sessionId: 'v2-first', name: 'alpha', enabled: true })
  snap = await call('snapshot', { sessionId: 'v2-first' })
  assert.deepEqual(snap.active.disabledTools, [])
  assert.deepEqual(snap.active.disabledSkills, [])
  assert.ok(snap.tools.items.filter(item => item.effective).some(item => item.name === 'read'))
  assert.ok(snap.skills.items.filter(item => item.effective).some(item => item.name === 'alpha'))

  // A normal saved scenario is just a template. Saving or editing it does not
  // change the preset defaults or sessions that already started.
  const editor = addAgent({ id: 'v2-editor' })
  editor.ctx._agentPresetId = 'standard'
  await emitAgentCreated(editor)
  await call('overrideSection', {
    sessionId: 'v2-editor', name: 'core', text: 'Edited scenario prompt.', interpolate: false,
  })
  const saved = await call('saveScenario', { sessionId: 'v2-editor', name: 'Edited template' })
  const scenarioId = saved.operation.scenarioId

  const second = addAgent({ id: 'v2-second' })
  second.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(second)
  snap = await call('snapshot', { sessionId: 'v2-second' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  assert.deepEqual(snap.active.disabledTools, [])
  assert.deepEqual(snap.active.disabledSkills, [])

  // Loading a full scenario overrides preset defaults in that session.
  const applied = await call('applyScenario', { sessionId: 'v2-first', scenarioId })
  assert.equal(applied.active.disabledTools.length, 0)
  assert.equal(applied.active.disabledSkills.length, 0)
  assert.equal(applied.prompt.sections.find(section => section.name === 'core').text, 'Edited scenario prompt.')

  // "Update to current" captures the session state, including re-enabled items.
  await call('setTool', { sessionId: 'v2-first', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 'v2-first', name: 'alpha', enabled: false })
  await call('overrideSection', {
    sessionId: 'v2-first', name: 'core', text: 'Updated from session.', interpolate: false,
  })
  const updated = await call('updateScenario', { sessionId: 'v2-first', scenarioId })
  const updatedScenario = updated.scenarios.find(item => item.id === scenarioId)
  assert.equal(updatedScenario.counts.disabledTools, 1)
  assert.equal(updatedScenario.counts.disabledSkills, 1)
  assert.equal(updatedScenario.counts.promptOverrides, 1)
  const third = addAgent({ id: 'v2-third' })
  third.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(third)
  const loaded = await call('applyScenario', { sessionId: 'v2-third', scenarioId })
  assert.deepEqual(loaded.active.disabledTools, ['read'])
  assert.deepEqual(loaded.active.disabledSkills, ['alpha'])
  assert.equal(loaded.prompt.sections.find(section => section.name === 'core').text, 'Updated from session.')
})

test('switching a pristine pre-turn session to a V2 preset applies its defaults', async (t) => {
  const { call, addAgent, emitAgentCreated, emitSessionEvent } = await setup(t)
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const agent = addAgent({ id: 'switch-target' })
  agent.ctx._agentPresetId = 'standard'
  await emitAgentCreated(agent)
  let snap = await call('snapshot', { sessionId: 'switch-target' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'You are helpful. Hello {{who}}.')
  agent.ctx._agentPresetId = 'review-v2'
  emitSessionEvent(agent, { type: 'agent-preset/selected', data: { agentPreset: 'review-v2' } })
  // The snapshot RPC must wait for the in-flight preset switch, whose file
  // reads can outlast a fixed tick count on a slow runner.
  snap = await call('snapshot', { sessionId: 'switch-target' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  assert.deepEqual(snap.active.disabledTools, [])
  assert.deepEqual(snap.active.disabledSkills, [])
})

test('generated preset sessions clamp scenarios and toggles to configured capabilities', async (t) => {
  const { call, addAgent, emitAgentCreated } = await setup(t)
  await call('createAgentPresetV2', { draft: sampleDraft() })
  await call('setTool', { sessionId: 's1', name: 'bash', enabled: false })
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'beta', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'alpha', enabled: false })
  const saved = await call('saveScenario', { sessionId: 's1', name: 'Mixed scenario' })
  const scenarioId = saved.operation.scenarioId

  const agent = addAgent({ id: 'clamped' })
  agent.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(agent)
  const applied = await call('applyScenario', { sessionId: 'clamped', scenarioId })
  assert.deepEqual(applied.active.disabledTools, ['read'])
  assert.deepEqual(applied.active.disabledSkills, ['alpha'])

  await assert.rejects(
    () => call('setTool', { sessionId: 'clamped', name: 'bash', enabled: true }),
    /not configured in this preset/,
  )
  await assert.rejects(
    () => call('setSkill', { sessionId: 'clamped', name: 'beta', enabled: true }),
    /not configured in this preset/,
  )
  const toolOn = await call('setTool', { sessionId: 'clamped', name: 'read', enabled: true })
  const skillOn = await call('setSkill', { sessionId: 'clamped', name: 'alpha', enabled: true })
  assert.deepEqual(toolOn.active.disabledTools, [])
  assert.deepEqual(skillOn.active.disabledSkills, [])

  // Presets without a capability boundary keep the full scenario disabled list.
  const standard = addAgent({ id: 'std-clamp' })
  standard.ctx._agentPresetId = 'standard'
  await emitAgentCreated(standard)
  const stdApplied = await call('applyScenario', { sessionId: 'std-clamp', scenarioId })
  assert.deepEqual(stdApplied.active.disabledTools, ['bash', 'read'])
  assert.deepEqual(stdApplied.active.disabledSkills, ['alpha', 'beta'])
})

test('prompt-only user scenarios stay independent and apply or update prompt settings only', async (t) => {
  const { call } = await setup(t)
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  const promptPreset = await call('savePromptPreset', {
    name: 'My prompt preset',
    prompt: { overrides: { core: { text: 'Saved prompt.', interpolate: false } }, disabled: [], custom: [], order: null },
  })
  const target = await call('snapshot', { sessionId: 's1' })
  assert.equal(target.scenarios.some(item => item.id === promptPreset.scenario.id && item.kind === 'prompt'), true)
  assert.equal(target.scenarios.some(item => item.boundPresetId !== undefined), false)
  const applied = await call('applyScenario', {
    sessionId: 's1', scenarioId: promptPreset.scenario.id,
  })
  assert.equal(applied.prompt.sections.find(section => section.name === 'core').text, 'Saved prompt.')
  assert.equal(applied.desired.disabledTools.includes('read'), true)
  const deleted = await call('deleteScenario', { sessionId: 's1', scenarioId: promptPreset.scenario.id })
  assert.equal(deleted.scenarios.some(item => item.id === promptPreset.scenario.id), false)
})

test('startup removes legacy bound prompt scenarios and keeps defaults from the preset draft', async (t) => {
  const storage = new FakeStorage()
  const emptyPrompt = { overrides: {}, disabled: [], custom: [], order: null }
  storage.globals.set('context_deck', {
    groups: [],
    seeded: true,
    scenarios: [
      {
        id: 'scenario-legacy-bound', name: 'Legacy bound', kind: 'prompt', boundPresetId: 'review-v2',
        config: {
          disabledTools: [], disabledSkills: [],
          prompt: { overrides: { core: { text: 'Stale bound prompt.', interpolate: false } }, disabled: [], custom: [], order: null },
        },
      },
      {
        id: 'scenario-user-prompt', name: 'User prompt', kind: 'prompt',
        config: {
          disabledTools: [], disabledSkills: [],
          prompt: { overrides: { core: { text: 'User prompt scenario.', interpolate: false } }, disabled: [], custom: [], order: null },
        },
      },
      {
        id: 'scenario-full', name: 'Full scene', kind: 'full',
        config: { disabledTools: [], disabledSkills: [], prompt: emptyPrompt },
      },
    ],
    assets: { toolPresets: [], skillPresets: [] },
    maintenance: [],
  })
  const draft = normalizePresetDraft(sampleDraft())
  const files = buildPresetBundleV2Files({ draft })
  const { call, host, addAgent, emitAgentCreated } = await setup(t, {
    storage,
    beforeStart: async ({ root, registered }) => {
      await writeGeneratedPresetV2(root, draft.presetId, files)
      const outer = parseEntryYaml(files.patchYaml)[0].insert[0]
      registered.set(draft.presetId, {
        name: outer.config.name,
        description: outer.config.description ?? '',
        content: stringifyEntryYaml(outer.config.plugins),
        probeTools: PROBE_TOOLS,
        probeSkills: PROBE_SKILLS,
      })
    },
  })

  assert.equal(host.scenarios.some(item => item.boundPresetId !== undefined), false)
  assert.deepEqual(host.scenarios.map(item => item.id).sort(), ['scenario-full', 'scenario-user-prompt'])

  const migrated = addAgent({ id: 'migrated' })
  migrated.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(migrated)
  const snap = await call('snapshot', { sessionId: 'migrated' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  assert.deepEqual(snap.active.disabledTools, [])
  assert.deepEqual(snap.active.disabledSkills, [])
  assert.equal(snap.scenarios.some(item => item.id === 'scenario-legacy-bound'), false)
})

test('tool/skill fragment presets can be saved, loaded through workspace, and deleted', async (t) => {
  const { call } = await setup(t)
  const toolSaved = await call('saveFragmentPreset', {
    kind: 'tool', name: 'Read only', members: ['read', 'read'],
  })
  assert.deepEqual(toolSaved.asset.members, ['read'])
  const skillSaved = await call('saveFragmentPreset', {
    kind: 'skill', name: 'Alpha only', members: ['alpha'],
  })
  assert.deepEqual(skillSaved.asset.members, ['alpha'])
  const workspace = await call('agentPresetWorkspace', { sessionId: 's1' })
  assert.equal(workspace.assets.toolPresets.length, 1)
  assert.equal(workspace.assets.toolPresets[0].name, 'Read only')
  assert.equal(workspace.assets.skillPresets.length, 1)
  await assert.rejects(
    () => call('saveFragmentPreset', { kind: 'tool', name: 'read only', members: [] }),
    /already exists/,
  )
  await call('deleteFragmentPreset', { kind: 'tool', id: toolSaved.asset.id })
  const after = await call('agentPresetWorkspace', { sessionId: 's1' })
  assert.equal(after.assets.toolPresets.length, 0)
})

test('saving and updating scenarios captures a preset template and exact enabled tools/skills', async (t) => {
  const { call, presets } = await setup(t)
  await call('setTool', { sessionId: 's1', name: 'bash', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'beta', enabled: false })
  const saved = await call('saveScenario', { sessionId: 's1', name: 'Template scene' })
  const scenarioId = saved.operation.scenarioId
  let workspace = await call('agentPresetWorkspace', { sessionId: 's1' })
  let scenario = workspace.scenarios.find(item => item.id === scenarioId)
  assert.equal(scenario.template.version, 1)
  assert.deepEqual(scenario.template.plugins.map(entry => entry.id), ['persona', 'tool-bash', 'tool-fs'])
  assert.equal(typeof scenario.template.plugins[1].disabled.$dshJs, 'string')
  assert.deepEqual([...scenario.template.allowedTools], ['read', 'web', 'write'])
  assert.deepEqual([...scenario.template.allowedSkills], ['alpha', 'gamma'])
  assert.deepEqual([...scenario.config.disabledTools], ['bash'])
  assert.deepEqual([...scenario.config.disabledSkills], ['beta'])

  // Prompt-only scenarios never carry a template.
  const promptSaved = await call('savePromptPreset', {
    name: 'Prompt template',
    prompt: { overrides: { core: { text: 'Prompt only.', interpolate: false } }, disabled: [], custom: [], order: null },
  })
  workspace = await call('agentPresetWorkspace', { sessionId: 's1' })
  assert.equal(workspace.scenarios.find(item => item.id === promptSaved.scenario.id).template, undefined)

  // Updating from current refreshes the template's exact enabled sets.
  await call('setTool', { sessionId: 's1', name: 'bash', enabled: true })
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  await call('updateScenario', { sessionId: 's1', scenarioId })
  workspace = await call('agentPresetWorkspace', { sessionId: 's1' })
  scenario = workspace.scenarios.find(item => item.id === scenarioId)
  assert.deepEqual([...scenario.template.allowedTools], ['bash', 'web', 'write'])
  assert.deepEqual(scenario.template.plugins.map(entry => entry.id), ['persona', 'tool-bash', 'tool-fs'])

  // Older scenarios (or a failed capture) still save without a template.
  const originalRead = presets.readDocument
  presets.readDocument = async () => { throw new Error('not readable') }
  const legacy = await call('saveScenario', { sessionId: 's1', name: 'Legacy scene' })
  workspace = await call('agentPresetWorkspace', { sessionId: 's1' })
  assert.equal(workspace.scenarios.find(item => item.id === legacy.operation.scenarioId).template, undefined)
  presets.readDocument = originalRead
})

test('V3 preset stores scenario defaults in config and copies them into every new session', async (t) => {
  const { call, root, addAgent, emitAgentCreated } = await setup(t)
  const draft = sampleDraft({
    plugins: [
      ...sampleDraft().plugins,
      { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
    ],
    disabledTools: ['read'],
    disabledSkills: ['alpha'],
  })
  await call('createAgentPresetV2', { draft })
  const patch = await readFile(join(root, 'review-v2', 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /@deepseek-ai\/dsh-tool-skill/)
  assert.match(patch, /excludedSkills:\n\s+- "beta"\n\s+- "gamma"/)
  assert.match(patch, /disabledTools:\n\s+- "read"/)
  assert.match(patch, /disabledSkills:\n\s+- "alpha"/)

  const first = addAgent({ id: 'v3-first' })
  first.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(first)
  let snap = await call('snapshot', { sessionId: 'v3-first' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  assert.deepEqual(snap.active.disabledTools, ['read'])
  assert.deepEqual(snap.active.disabledSkills, ['alpha'])

  // Editing the session's scenario copy must not touch the preset config.
  await call('setTool', { sessionId: 'v3-first', name: 'read', enabled: true })
  await call('setSkill', { sessionId: 'v3-first', name: 'alpha', enabled: true })
  snap = await call('snapshot', { sessionId: 'v3-first' })
  assert.deepEqual(snap.active.disabledTools, [])
  assert.deepEqual(snap.active.disabledSkills, [])
  const unchanged = await readFile(join(root, 'review-v2', 'cordis.patch.yml'), 'utf8')
  assert.equal(unchanged, patch)

  // A later session receives a fresh copy of the preset's defaults.
  const second = addAgent({ id: 'v3-second' })
  second.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(second)
  snap = await call('snapshot', { sessionId: 'v3-second' })
  assert.deepEqual(snap.active.disabledTools, ['read'])
  assert.deepEqual(snap.active.disabledSkills, ['alpha'])
})
