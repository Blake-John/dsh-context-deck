import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHarness } from './fake-harness.mjs'
import { parseEntryYaml, stringifyEntryYaml } from '../lib/entry-yaml.js'
import { buildPresetBundleFiles, createPresetSnapshot } from '../lib/agent-preset.js'
import { writeGeneratedPreset } from '../lib/agent-preset-store.js'

const STANDARD_CONTENT = [
  '- id: persona',
  "  name: '@deepseek-ai/dsh-persona'",
  '  config:',
  "    prefix: 'You are a test agent.'",
  '- id: tool-bash',
  "  name: '@deepseek-ai/dsh-tool-bash'",
  '- id: tool-fs',
  "  name: '@deepseek-ai/dsh-tool-fs'",
  '',
].join('\n')

const PROBE_TOOLS = [{ name: 'read' }, { name: 'write' }, { name: 'bash' }]
const PROBE_SKILLS = [
  { name: 'alpha', description: 'Alpha', invocation: { modelInvocable: true, userInvocable: true } },
  { name: 'beta', description: 'Beta', invocation: { modelInvocable: true, userInvocable: true } },
]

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
            config: { provider: 'spawn', toolName: 'subagent', agentPreset: 'review-v2' },
          },
        ],
      },
    ],
    allowedTools: ['read', 'subagent'],
    allowedSkills: ['alpha'],
    prompt: {
      overrides: { core: { text: 'Review prompt.', interpolate: false } },
      disabled: ['tail'],
      custom: [],
      order: null,
    },
    ...overrides,
  }
}

async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'context-deck-manage-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const registered = new Map()
  registered.set('standard', {
    name: 'Standard',
    description: 'Standard mode',
    content: options.standardContent ?? STANDARD_CONTENT,
    probeTools: PROBE_TOOLS,
    probeSkills: PROBE_SKILLS,
  })
  const calls = { installs: [], removals: [], toggles: [] }
  const bundles = new Map()
  const presets = {
    defaultId: options.defaultPresetId ?? 'standard',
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
      return { key, async [Symbol.asyncDispose]() {} }
    },
  }
  const manager = {
    listBundles: async (request = {}) => {
      const names = Array.isArray(request.names) ? request.names : undefined
      return [...bundles.entries()]
        .filter(([name]) => names === undefined || names.includes(name))
        .map(([name, state]) => ({
          name, installed: true, enabled: true, removable: true, version: '1.0.0', ...state,
        }))
    },
    installBundle: async (spec, installOptions) => {
      calls.installs.push({ spec, installOptions })
      const pkg = JSON.parse(await readFile(join(spec, 'package.json'), 'utf8'))
      const patch = await readFile(join(spec, 'cordis.patch.yml'), 'utf8')
      if (typeof options.onInstall === 'function') {
        const override = await options.onInstall({
          spec, installOptions, pkg, patch, registered, calls, manager, presets, bundles,
        })
        if (override !== undefined) {
          if (override.application === 'applied' || override.changed === true) {
            bundles.set(pkg.name, { installed: true, enabled: true, removable: true })
          }
          return override
        }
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
      bundles.set(pkg.name, { installed: true, enabled: true, removable: true })
      return { changed: true, application: 'applied', stage: 'install', target: spec, bundle: pkg.name }
    },
    removeBundle: async (name) => {
      calls.removals.push(name)
      if (!bundles.has(name)) {
        return {
          changed: false, application: 'failed', stage: 'remove', target: name,
          error: { code: 'not-removable', diagnostic: 'Bundle is not installed' },
        }
      }
      bundles.delete(name)
      registered.delete(name.replace(/^dsh-context-deck-preset-/, ''))
      return { changed: true, application: 'applied', stage: 'remove', target: name }
    },
    setBundleEnabled: async (name, enabled) => {
      calls.toggles.push({ name, enabled })
      const bundle = bundles.get(name)
      if (bundle === undefined) {
        return {
          changed: false, application: 'failed', stage: 'enable', target: name,
          error: { code: 'not-removable', diagnostic: 'Bundle is not installed' },
        }
      }
      bundle.enabled = enabled
      return {
        changed: true,
        application: options.hmr === true ? 'applied' : 'restart-required',
        stage: 'enable', target: name,
        ...(options.hmr === true ? {} : { restartReason: 'no-hmr' }),
      }
    },
  }
  const harness = await createHarness({
    agentPresets: presets,
    pluginManager: manager,
    hmr: options.hmr === true,
    hostOptions: { presetRoot: root },
  })
  const agent = harness.addAgent({ id: 's1' })
  agent.ctx._agentPresetId = 'standard'
  await harness.emitAgentCreated(agent)
  return { ...harness, root, registered, presets, manager, calls, bundles, agent }
}

test('management lists only generated presets and marks the default preset', async (t) => {
  const { call, presets } = await setup(t, { hmr: true })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed.length, 1)
  const [item] = management.managed
  assert.equal(item.presetId, 'review-v2')
  assert.equal(item.name, 'Review V2')
  assert.equal(item.format, 2)
  assert.equal(item.legacy, false)
  assert.equal(item.canEdit, true)
  assert.equal(item.canDelete, true)
  assert.equal(item.defaultToolCount, 2)
  assert.equal(item.defaultSkillCount, 1)
  assert.equal(item.promptScenarioId, undefined)
  assert.equal(item.scenarioName, undefined)
  assert.equal(item.promptScenarioMissing, undefined)
  assert.equal(item.isDefault, false)
  assert.equal(management.managed.some(entry => entry.presetId === 'standard'), false)
  presets.defaultId = 'review-v2'
  const blocked = await call('agentPresetManagement', {})
  assert.equal(blocked.managed[0].isDefault, true)
  assert.equal(blocked.managed[0].canDelete, false)
  assert.equal(blocked.managed[0].deleteBlockedReason, 'default-preset')
})

test('edit source and HMR update keep the preset id and update the default settings', async (t) => {
  const { call, host, registered, agent, addAgent, emitAgentCreated } = await setup(t, { hmr: true })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const source = await call('agentPresetEditSource', { presetId: 'review-v2' })
  assert.equal(source.presetId, 'review-v2')
  assert.equal(source.format, 2)
  assert.equal(typeof source.revision, 'string')
  assert.deepEqual(source.draft.allowedTools, ['read', 'subagent'])
  assert.deepEqual(source.draft.allowedSkills, ['alpha'])
  assert.equal(source.draft.prompt.overrides.core.text, 'Review prompt.')
  const draft = structuredClone(source.draft)
  draft.name = 'Review V2 Updated'
  draft.description = 'Updated description'
  draft.allowedTools = ['read', 'bash']
  draft.allowedSkills = ['beta']
  draft.prompt = {
    overrides: { core: { text: 'Updated prompt.', interpolate: false } },
    disabled: ['tail'],
    custom: [],
    order: null,
  }
  const updated = await call('updateAgentPresetV2', { draft, revision: source.revision })
  assert.equal(updated.application, 'applied')
  assert.equal(updated.name, 'Review V2 Updated')
  assert.equal(updated.defaultToolCount, 2)
  assert.equal(updated.defaultSkillCount, 1)
  assert.notEqual(updated.revision, source.revision)
  assert.equal(registered.get('review-v2').name, 'Review V2 Updated')
  assert.equal(host.scenarios.length, 0)
  // A new session receives the updated baseline.
  const fresh = addAgent({ id: 's2' })
  fresh.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(fresh)
  const freshSnapshot = await call('snapshot', { sessionId: 's2' })
  assert.equal(freshSnapshot.prompt.sections.find(section => section.name === 'core').text, 'Updated prompt.')
  assert.deepEqual(freshSnapshot.active.disabledTools, ['write'])
  assert.deepEqual(freshSnapshot.active.disabledSkills, ['alpha'])
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed.length, 1)
  assert.equal(management.managed[0].name, 'Review V2 Updated')
  assert.equal(management.managed[0].health, 'ok')
  // Stale revision cannot overwrite the newer preset.
  await assert.rejects(
    () => call('updateAgentPresetV2', { draft, revision: source.revision }),
    /PRESET_CHANGED/,
  )
  const after = await call('agentPresetEditSource', { presetId: 'review-v2' })
  assert.notEqual(after.revision, source.revision)
  assert.equal(after.draft.name, 'Review V2 Updated')
  assert.equal(agent.ctx._agentPresetId, 'standard')
})

test('update rolls back files and bundle when activation fails', async (t) => {
  let installs = 0
  const { call, registered, root } = await setup(t, {
    hmr: true,
    onInstall: async ({ pkg, spec, registered: rows, bundles }) => {
      if (pkg.name !== 'dsh-context-deck-preset-review-v2') return undefined
      installs += 1
      if (installs === 2) {
        rows.set('review-v2', {
          name: 'Broken V2',
          content: '- id: broken\n  name: broken\n',
          broken: 'missing dependency',
        })
        bundles.set(pkg.name, { installed: true, enabled: true, removable: true })
        return { changed: true, application: 'applied', stage: 'install', target: spec, bundle: pkg.name }
      }
      return undefined
    },
  })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const source = await call('agentPresetEditSource', { presetId: 'review-v2' })
  const draft = structuredClone(source.draft)
  draft.allowedTools = ['bash']
  draft.prompt.overrides.core.text = 'Broken update.'
  await assert.rejects(
    () => call('updateAgentPresetV2', { draft, revision: source.revision }),
    /PRESET_UPDATE_FAILED/,
  )
  assert.equal(installs, 3)
  assert.equal(registered.get('review-v2').name, 'Review V2')
  assert.equal(registered.get('review-v2').broken, undefined)
  const files = JSON.parse(await readFile(join(root, 'review-v2', 'preset-draft.json'), 'utf8'))
  assert.deepEqual(files.allowedTools, ['read', 'subagent'])
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed[0].health, 'ok')
  assert.equal(management.managed[0].canEdit, true)
  const names = await readdir(root)
  assert.equal(names.some(name => name.startsWith('.backup-')), false)
})

test('update rolls back cleanly when the replacement bundle fails to install', async (t) => {
  let installs = 0
  const { call, registered } = await setup(t, {
    hmr: true,
    onInstall: async ({ pkg, spec }) => {
      if (pkg.name !== 'dsh-context-deck-preset-review-v2') return undefined
      installs += 1
      if (installs === 2) {
        return {
          changed: false, application: 'failed', stage: 'install', target: spec,
          error: { code: 'activation-failed', diagnostic: 'replacement failed to load' },
        }
      }
      return undefined
    },
  })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const source = await call('agentPresetEditSource', { presetId: 'review-v2' })
  const draft = structuredClone(source.draft)
  draft.name = 'Failed Update'
  await assert.rejects(
    () => call('updateAgentPresetV2', { draft, revision: source.revision }),
    (error) => {
      assert.match(error.message, /PRESET_UPDATE_FAILED/)
      assert.doesNotMatch(error.message, /Rollback incomplete/)
      return true
    },
  )
  assert.equal(installs, 3)
  assert.equal(registered.get('review-v2').name, 'Review V2')
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed[0].name, 'Review V2')
  assert.equal(management.managed[0].health, 'ok')
})

test('delete blocks the default preset and preflight reports live sessions and references', async (t) => {
  const { call, host, presets, registered, root, addAgent, emitAgentCreated } = await setup(t, { hmr: true })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  await call('createAgentPresetV2', {
    draft: sampleDraft({
      presetId: 'consumer-v2', name: 'Consumer V2', allowedTools: ['read'],
      plugins: [{ id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Consumer.' } }],
    }),
  })
  registered.set('consumer', {
    name: 'Consumer',
    description: 'References review-v2',
    content: stringifyEntryYaml([{
      id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent',
      config: { provider: 'spawn', agentPreset: 'review-v2', allowedAgentPresets: ['review-v2'] },
    }]),
    probeTools: PROBE_TOOLS,
    probeSkills: PROBE_SKILLS,
  })
  const user = addAgent({ id: 'user-1' })
  user.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(user)
  presets.defaultId = 'review-v2'
  const blocked = await call('agentPresetDeletePreflight', { presetId: 'review-v2' })
  assert.equal(blocked.isDefault, true)
  assert.equal(blocked.canDelete, false)
  assert.equal(blocked.blockedReason, 'default-preset')
  assert.ok(blocked.liveSessions >= 1)
  assert.deepEqual(blocked.referencedBy, ['consumer'])
  assert.ok(blocked.warnings.length >= 2)
  await assert.rejects(() => call('deleteAgentPresetV2', { presetId: 'review-v2' }), /PRESET_IS_DEFAULT/)
  assert.equal(registered.has('review-v2'), true)
  assert.equal(host.scenarios.length, 0)
  presets.defaultId = 'standard'
  const allowed = await call('agentPresetDeletePreflight', { presetId: 'review-v2' })
  assert.equal(allowed.canDelete, true)
  const deleted = await call('deleteAgentPresetV2', { presetId: 'review-v2' })
  assert.equal(deleted.application, 'applied')
  assert.equal(registered.has('review-v2'), false)
  assert.equal(host.scenarios.length, 0)
  await assert.rejects(() => readFile(join(root, 'review-v2', 'package.json')), /ENOENT/)
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed.some(item => item.presetId === 'review-v2'), false)
})

test('no-HMR update stages defaults and draft until restart maintenance runs', async (t) => {
  const { call, host, calls, addAgent, emitAgentCreated } = await setup(t, { hmr: false })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const source = await call('agentPresetEditSource', { presetId: 'review-v2' })
  const draft = structuredClone(source.draft)
  draft.name = 'Review V2 Staged'
  draft.allowedTools = ['read', 'bash']
  draft.prompt = {
    overrides: { core: { text: 'Staged prompt.', interpolate: false } },
    disabled: ['tail'],
    custom: [],
    order: null,
  }
  const installsBefore = calls.installs.length
  const updated = await call('updateAgentPresetV2', { draft, revision: source.revision })
  assert.equal(updated.application, 'restart-required')
  assert.equal(updated.restartReason, 'no-hmr')
  assert.equal(calls.installs.length, installsBefore)
  assert.equal(host.maintenance.length, 1)
  assert.equal(host.maintenance[0].kind, 'update')
  assert.equal(host.scenarios.length, 0)
  const staged = await call('agentPresetEditSource', { presetId: 'review-v2' })
  assert.equal(staged.draft.name, 'Review V2 Staged')
  assert.deepEqual(staged.draft.allowedTools, ['bash', 'read'])
  assert.equal(staged.draft.prompt.overrides.core.text, 'Staged prompt.')
  assert.ok(staged.warnings.some(message => /waiting for a restart/.test(message)))
  // New sessions before the restart keep using the old defaults.
  const beforeRestart = addAgent({ id: 'before-restart' })
  beforeRestart.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(beforeRestart)
  let snap = await call('snapshot', { sessionId: 'before-restart' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  assert.deepEqual(snap.active.disabledTools, ['bash', 'write'])
  await host.runPresetMaintenance()
  assert.equal(host.maintenance.length, 0)
  // After the restart point, new sessions use the saved defaults.
  const afterRestart = addAgent({ id: 'after-restart' })
  afterRestart.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(afterRestart)
  snap = await call('snapshot', { sessionId: 'after-restart' })
  assert.equal(snap.prompt.sections.find(section => section.name === 'core').text, 'Staged prompt.')
  assert.deepEqual(snap.active.disabledTools, ['write'])
  assert.deepEqual(snap.active.disabledSkills, ['beta'])
})

test('HMR update stages instead of replacing a preset that a live session is using', async (t) => {
  const { call, host, addAgent, emitAgentCreated, calls } = await setup(t, { hmr: true })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const user = addAgent({ id: 'live-user' })
  user.ctx._agentPresetId = 'review-v2'
  await emitAgentCreated(user)
  const source = await call('agentPresetEditSource', { presetId: 'review-v2' })
  const draft = structuredClone(source.draft)
  draft.name = 'Review V2 In Use'
  draft.prompt = {
    overrides: { core: { text: 'In-use staged prompt.', interpolate: false } },
    disabled: ['tail'],
    custom: [],
    order: null,
  }
  const installsBefore = calls.installs.length
  const updated = await call('updateAgentPresetV2', { draft, revision: source.revision })
  assert.equal(updated.application, 'restart-required')
  assert.equal(updated.restartReason, 'preset-in-use')
  assert.equal(calls.installs.length, installsBefore)
  assert.equal(host.maintenance[0].kind, 'update')
  assert.equal(host.scenarios.length, 0)
  const liveSnap = await call('snapshot', { sessionId: 'live-user' })
  assert.equal(liveSnap.prompt.sections.find(section => section.name === 'core').text, 'Review prompt.')
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed[0].pending, 'update')
  assert.equal(management.managed[0].health, 'pending-update')
  assert.equal(management.managed[0].liveSessions, 1)
})

test('no-HMR delete stages removal and startup maintenance removes bundle and files', async (t) => {
  const { call, host, registered, root, bundles, calls } = await setup(t, { hmr: false })
  await call('createAgentPresetV2', { draft: sampleDraft() })
  const deleted = await call('deleteAgentPresetV2', { presetId: 'review-v2' })
  assert.equal(deleted.application, 'restart-required')
  assert.equal(deleted.restartReason, 'no-hmr')
  assert.equal(registered.has('review-v2'), true)
  assert.equal(bundles.get('dsh-context-deck-preset-review-v2').enabled, false)
  assert.equal(host.scenarios.length, 0)
  assert.equal(host.maintenance.length, 1)
  assert.equal(host.maintenance[0].kind, 'delete')
  assert.deepEqual(calls.toggles.at(-1), { name: 'dsh-context-deck-preset-review-v2', enabled: false })
  await host.runPresetMaintenance()
  assert.equal(registered.has('review-v2'), false)
  assert.equal(bundles.has('dsh-context-deck-preset-review-v2'), false)
  assert.equal(host.scenarios.length, 0)
  await assert.rejects(() => readFile(join(root, 'review-v2', 'package.json')), /ENOENT/)
  assert.equal(host.maintenance.length, 0)
})

test('legacy generated presets are listed read-only and can be deleted', async (t) => {
  const { call, host, registered, root, bundles } = await setup(t, { hmr: true })
  const snapshot = createPresetSnapshot({
    presetId: 'legacy-v1',
    config: { disabledTools: [], disabledSkills: [], prompt: { overrides: {}, disabled: [], custom: [], order: null } },
  })
  const files = buildPresetBundleFiles({
    presetId: 'legacy-v1', name: 'Legacy V1', description: 'Old generated preset',
    sourcePresetId: 'standard', basePluginsYaml: STANDARD_CONTENT, snapshot,
    createdAt: '2026-12-17T00:00:00.000Z',
  })
  await writeGeneratedPreset(root, 'legacy-v1', files)
  const outer = parseEntryYaml(files.patchYaml)[0].insert[0]
  registered.set('legacy-v1', {
    name: 'Legacy V1', description: 'Old generated preset',
    content: stringifyEntryYaml(outer.config.plugins),
    probeTools: PROBE_TOOLS, probeSkills: PROBE_SKILLS,
  })
  bundles.set('dsh-context-deck-preset-legacy-v1', { installed: true, enabled: true, removable: true })
  const management = await call('agentPresetManagement', {})
  assert.equal(management.managed.length, 1)
  assert.equal(management.managed[0].presetId, 'legacy-v1')
  assert.equal(management.managed[0].format, 1)
  assert.equal(management.managed[0].legacy, true)
  assert.equal(management.managed[0].canEdit, false)
  assert.equal(management.managed[0].canDelete, true)
  await assert.rejects(() => call('agentPresetEditSource', { presetId: 'legacy-v1' }), /PRESET_NOT_EDITABLE/)
  const deleted = await call('deleteAgentPresetV2', { presetId: 'legacy-v1' })
  assert.equal(deleted.application, 'applied')
  assert.equal(registered.has('legacy-v1'), false)
  assert.equal(host.scenarios.some(item => item.boundPresetId === 'legacy-v1'), false)
  await assert.rejects(() => readFile(join(root, 'legacy-v1', 'package.json')), /ENOENT/)
})
