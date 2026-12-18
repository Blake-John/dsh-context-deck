import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHarness } from './fake-harness.mjs'

const SOURCE_CONTENT = [
  '- id: persona',
  "  name: '@deepseek-ai/dsh-persona'",
  '  config:',
  "    prefix: 'You are a test agent.'",
  '- id: tool-fs',
  "  name: '@deepseek-ai/dsh-tool-fs'",
  '',
].join('\n')

function snapshotFromPatch(patch) {
  const lines = patch.split('\n')
  const start = lines.findIndex(line => line.trim() === 'snapshot: |-')
  assert.ok(start >= 0)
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

async function exists(path) {
  try {
    await readFile(path)
    return true
  } catch {
    return false
  }
}

async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'context-deck-preset-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const registered = new Map()
  registered.set('standard', {
    name: 'Standard',
    description: 'Standard mode',
    content: SOURCE_CONTENT,
    ...(options.sourceBroken === true ? { broken: 'broken source preset' } : {}),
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
      registered.set(presetId, { name: presetId, description: '', content: patch })
      return { changed: true, application: 'applied', stage: 'install', target: spec, bundle: pkg.name }
    },
    removeBundle: async (name) => {
      calls.removals.push(name)
      registered.delete(name.replace(/^dsh-context-deck-preset-/, ''))
      return { changed: true, application: 'applied', stage: 'remove', target: name }
    },
  }
  const harness = await createHarness({
    agentPresets: options.noPresets === true ? undefined : presets,
    pluginManager: options.noManager === true ? undefined : manager,
    hostOptions: { presetRoot: root },
  })
  const agent = harness.addAgent({ id: 's1' })
  agent.ctx._agentPresetId = options.presetId === undefined ? 'standard' : options.presetId
  await harness.emitAgentCreated(agent)
  return { ...harness, root, registered, presets, manager, calls, agent }
}

test('agent preset preview reports unavailable reasons from the host', async (t) => {
  {
    const { call } = await setup(t, { noPresets: true })
    const result = await call('agentPresetPreview', { sessionId: 's1' })
    assert.equal(result.available, false)
    assert.equal(result.reason, 'agent-preset-service-unavailable')
  }
  {
    const { call } = await setup(t, { noManager: true })
    const result = await call('agentPresetPreview', { sessionId: 's1' })
    assert.equal(result.available, false)
    assert.equal(result.reason, 'plugin-manager-unavailable')
  }
  {
    const { call } = await setup(t, { presetId: null })
    const result = await call('agentPresetPreview', { sessionId: 's1' })
    assert.equal(result.available, false)
    assert.equal(result.reason, 'no-agent-preset')
  }
  {
    const { call } = await setup(t, { sourceBroken: true })
    const result = await call('agentPresetPreview', { sessionId: 's1' })
    assert.equal(result.available, false)
    assert.equal(result.reason, 'source-preset-broken')
  }
})

test('agent preset preview summarizes the current desired controls', async (t) => {
  const { call } = await setup(t)
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'alpha', enabled: false })
  await call('overrideSection', {
    sessionId: 's1', name: 'core', text: 'Use the review rules.', interpolate: false,
  })
  await call('setSectionDisabled', { sessionId: 's1', name: 'tail', disabled: true })
  await call('addCustomSection', {
    sessionId: 's1', title: 'Review rule', text: 'Always verify tests.', order: 700, interpolate: false,
  })
  const preview = await call('agentPresetPreview', { sessionId: 's1' })
  assert.equal(preview.available, true)
  assert.equal(preview.sourcePreset.id, 'standard')
  assert.equal(preview.sourcePreset.name, 'Standard')
  assert.equal(preview.hasPending, false)
  assert.deepEqual(preview.counts, {
    disabledTools: 1,
    disabledSkills: 1,
    promptOverrides: 1,
    promptDisabled: 1,
    customSections: 1,
    customOrder: false,
  })
  assert.match(preview.suggestedId, /^deck-[0-9a-f]{8}$/)
  assert.deepEqual(preview.existingIds, ['standard'])
})

test('creating an agent preset writes and installs a new bundle with a fixed snapshot', async (t) => {
  const { call, root, calls, agent } = await setup(t)
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'alpha', enabled: false })
  await call('overrideSection', {
    sessionId: 's1', name: 'core', text: 'Use review rules.', interpolate: false,
  })
  await call('setSectionDisabled', { sessionId: 's1', name: 'tail', disabled: true })
  await call('addCustomSection', {
    sessionId: 's1', title: 'Review rule', text: 'Always verify.', order: 700, interpolate: false,
  })

  const result = await call('createAgentPreset', {
    sessionId: 's1',
    name: '  Review Deck  ',
    description: '  Review changes carefully.  ',
    presetId: 'review-deck',
    includeSkills: true,
  })
  assert.equal(result.presetId, 'review-deck')
  assert.equal(result.name, 'Review Deck')
  assert.equal(result.application, 'applied')
  assert.equal(result.packageName, 'dsh-context-deck-preset-review-deck')
  assert.equal(calls.installs.length, 1)
  assert.equal(calls.installs[0].spec, join(root, 'review-deck'))
  assert.deepEqual(calls.installs[0].installOptions.expected, {
    name: 'dsh-context-deck-preset-review-deck', version: '1.0.0',
  })
  assert.equal(agent.ctx._agentPresetId, 'standard')

  const dir = join(root, 'review-deck')
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'dsh-context-deck-preset-review-deck')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  const patch = await readFile(join(dir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: preset-review-deck/)
  assert.match(patch, /name: "Review Deck"/)
  assert.match(patch, /description: "Review changes carefully\."/)
  assert.match(patch, /prefix: 'You are a test agent\.'/)
  const base = await readFile(join(dir, 'base-plugins.yml'), 'utf8')
  assert.equal(base, SOURCE_CONTENT)
  const snapshot = snapshotFromPatch(patch)
  assert.deepEqual(snapshot.disabledTools, ['read'])
  assert.deepEqual(snapshot.disabledSkills, ['alpha'])
  assert.equal(snapshot.prompt.overrides.core.text, 'Use review rules.')
  assert.deepEqual(snapshot.prompt.disabled, ['tail'])
  assert.equal(snapshot.prompt.custom.length, 1)
  assert.equal(snapshot.skillCache.alpha.description, 'Alpha skill')
  assert.ok(Array.isArray(snapshot.guidanceSections))
})

test('skills are omitted unless requested and duplicate or invalid ids are rejected', async (t) => {
  const { call, calls, root } = await setup(t)
  await call('setSkill', { sessionId: 's1', name: 'alpha', enabled: false })
  await assert.rejects(
    () => call('createAgentPreset', { sessionId: 's1', name: 'Review', presetId: 'standard' }),
    /already exists/,
  )
  await assert.rejects(
    () => call('createAgentPreset', { sessionId: 's1', name: 'Review', presetId: 'Bad_ID' }),
    /preset id/,
  )
  await assert.rejects(
    () => call('createAgentPreset', { sessionId: 's1', name: '   ', presetId: 'review-deck' }),
    /must not be empty/,
  )
  assert.equal(calls.installs.length, 0)

  const result = await call('createAgentPreset', {
    sessionId: 's1', name: 'Review', presetId: 'review-deck', includeSkills: false,
  })
  assert.equal(result.application, 'applied')
  const snapshot = snapshotFromPatch(await readFile(join(root, 'review-deck', 'cordis.patch.yml'), 'utf8'))
  assert.deepEqual(snapshot.disabledSkills, [])
  assert.equal(snapshot.skillCache, undefined)
})

test('restart-required is reported without claiming the preset is active', async (t) => {
  const { call, registered } = await setup(t, {
    onInstall: async ({ pkg, spec }) => ({
      changed: true, application: 'restart-required', restartReason: 'no-hmr',
      stage: 'install', target: spec, bundle: pkg.name,
    }),
  })
  const result = await call('createAgentPreset', {
    sessionId: 's1', name: 'Review', presetId: 'review-deck',
  })
  assert.equal(result.application, 'restart-required')
  assert.equal(result.restartReason, 'no-hmr')
  assert.equal(registered.has('review-deck'), false)
})

test('a generated preset that fails activation is rolled back', async (t) => {
  let generatedRegistered = false
  const { call, root, calls } = await setup(t, {
    onInstall: async ({ pkg, spec, patch, registered }) => {
      const id = pkg.name.replace(/^dsh-context-deck-preset-/, '')
      registered.set(id, { name: id, description: '', content: patch, broken: 'missing dependency' })
      generatedRegistered = true
      return { changed: true, application: 'applied', stage: 'install', target: spec, bundle: pkg.name }
    },
  })
  await assert.rejects(
    () => call('createAgentPreset', { sessionId: 's1', name: 'Review', presetId: 'review-deck' }),
    /failed activation: missing dependency/,
  )
  assert.equal(generatedRegistered, true)
  assert.deepEqual(calls.removals, ['dsh-context-deck-preset-review-deck'])
  assert.equal(await exists(join(root, 'review-deck', 'package.json')), false)
})

test('a failed bundle install reports the manager diagnostic and removes generated files', async (t) => {
  const { call, root } = await setup(t, {
    onInstall: async ({ pkg, spec }) => ({
      changed: true,
      application: 'failed',
      error: { code: 'incompatible-version', diagnostic: 'DSH version is too old' },
      stage: 'install',
      target: spec,
      bundle: pkg.name,
    }),
  })
  await assert.rejects(
    () => call('createAgentPreset', { sessionId: 's1', name: 'Review', presetId: 'review-deck' }),
    /incompatible-version: DSH version is too old/,
  )
  assert.equal(await exists(join(root, 'review-deck', 'package.json')), false)
})

test('a generated preset can be snapshotted again while inheriting its fixed controls', async (t) => {
  const { call, root, agent, addAgent, emitAgentCreated } = await setup(t)
  await call('setTool', { sessionId: 's1', name: 'read', enabled: false })
  await call('setSkill', { sessionId: 's1', name: 'alpha', enabled: false })
  await call('overrideSection', {
    sessionId: 's1', name: 'core', text: 'Preset core override.', interpolate: false,
  })
  await call('setSectionDisabled', { sessionId: 's1', name: 'tail', disabled: true })
  await call('addCustomSection', {
    sessionId: 's1', title: 'Preset rule', text: 'Preset custom rule.', order: 700, interpolate: false,
  })
  await call('createAgentPreset', {
    sessionId: 's1', name: 'First', presetId: 'first-deck', includeSkills: true,
  })
  const secondAgent = addAgent({ id: 's2' })
  secondAgent.ctx._agentPresetId = 'first-deck'
  await emitAgentCreated(secondAgent)
  const preview = await call('agentPresetPreview', { sessionId: 's2' })
  assert.equal(preview.available, true)
  assert.equal(preview.sourcePreset.id, 'first-deck')
  assert.deepEqual(preview.counts, {
    disabledTools: 1,
    disabledSkills: 1,
    promptOverrides: 1,
    promptDisabled: 1,
    customSections: 1,
    customOrder: false,
  })
  await call('createAgentPreset', {
    sessionId: 's2', name: 'Second', presetId: 'second-deck', includeSkills: true,
  })
  const secondPatch = await readFile(join(root, 'second-deck', 'cordis.patch.yml'), 'utf8')
  assert.equal((secondPatch.match(/name: "dsh-context-deck\/preset"/g) ?? []).length, 1)
  assert.match(secondPatch, /prefix: 'You are a test agent\.'/)
  assert.doesNotMatch(secondPatch, /id: context-deck-preset[\s\S]*id: context-deck-preset/)
  const snapshot = snapshotFromPatch(secondPatch)
  assert.deepEqual(snapshot.disabledTools, ['read'])
  assert.deepEqual(snapshot.disabledSkills, ['alpha'])
  assert.equal(snapshot.prompt.overrides.core.text, 'Preset core override.')
  assert.deepEqual(snapshot.prompt.disabled, ['tail'])
  assert.equal(snapshot.prompt.custom.length, 1)
  assert.equal(await readFile(join(root, 'second-deck', 'base-plugins.yml'), 'utf8'), SOURCE_CONTENT)
})
