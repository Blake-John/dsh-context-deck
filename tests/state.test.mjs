import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BUILTIN_GROUPS, createRecord, cloneConfig, normalizeRecord, normalizeGroups, normalizeScenarios, desiredConfig,
  setToolEnabled, setSkillEnabled, setSectionOverride, setSectionDisabled, clearSection,
  upsertCustomSection, removeCustomSection, groupState, sameConfig, emptyConfig,
  addPromptOrderItem, removePromptOrderItem, setPromptOrder, normalizePresetAssets,
  normalizePresetMaintenance,
} from '../lib/state.js'

test('empty record starts in natural-on mode', () => {
  const record = createRecord()
  assert.equal(record.timing, 'next-step')
  assert.deepEqual(record.active, emptyConfig())
  assert.equal(record.pending, null)
})

test('normalization sorts and deduplicates disabled names', () => {
  const record = normalizeRecord({
    timing: 'next-turn',
    active: { disabledTools: ['write', 'read', 'write'], disabledSkills: ['b', 'a'], prompt: {} },
  })
  assert.deepEqual(record.active.disabledTools, ['read', 'write'])
  assert.deepEqual(record.active.disabledSkills, ['a', 'b'])
})

test('pending is cleared when identical to active or when timing is next-step', () => {
  const cfg = emptyConfig()
  cfg.disabledTools = ['bash']
  const record = normalizeRecord({ timing: 'next-step', active: cfg, pending: cfg })
  assert.equal(record.pending, null)
  const same = normalizeRecord({ timing: 'next-turn', active: cfg, pending: structuredClone(cfg) })
  assert.equal(same.pending, null)
  const different = normalizeRecord({ timing: 'next-turn', active: cfg, pending: { ...structuredClone(cfg), disabledTools: ['read'] } })
  assert.notEqual(different.pending, null)
})

test('editing helpers mutate independent config objects', () => {
  const a = emptyConfig()
  const b = cloneConfig(a)
  setToolEnabled(b, 'bash', false)
  setToolEnabled(b, 'read', false)
  setSkillEnabled(b, 'skill-a', false)
  setSectionOverride(b, 'tool:bash', 'prefer rg', false)
  setSectionDisabled(b, 'tool:web', true)
  upsertCustomSection(b, { id: 'one', title: 'Extra', text: 'hello', order: 10, disabled: false, interpolate: false })
  assert.deepEqual(a.disabledTools, [])
  assert.deepEqual(b.disabledTools, ['bash', 'read'])
  assert.deepEqual(b.disabledSkills, ['skill-a'])
  assert.equal(b.prompt.overrides['tool:bash'].text, 'prefer rg')
  assert.deepEqual(b.prompt.disabled, ['tool:web'])
  assert.equal(b.prompt.custom.length, 1)
  clearSection(b, 'tool:bash')
  assert.equal(Object.hasOwn(b.prompt.overrides, 'tool:bash'), false)
  removeCustomSection(b, 'one')
  assert.equal(b.prompt.custom.length, 0)
})

test('group state classifies present members by desired enabled state', () => {
  assert.equal(groupState([], () => true), 'empty')
  assert.equal(groupState(['a', 'b'], () => true), 'on')
  assert.equal(groupState(['a', 'b'], () => false), 'off')
  assert.equal(groupState(['a', 'b'], name => name === 'a'), 'mixed')
})

test('stored groups are normalized and validated', () => {
  const groups = normalizeGroups([{ id: 'g1', kind: 'tool', name: ' Files ', members: ['b', 'a', 'a'], createdAt: 't0', updatedAt: 't1' }])
  assert.equal(groups[0].name, 'Files')
  assert.deepEqual(groups[0].members, ['a', 'b'])
  assert.throws(() => normalizeGroups([{ id: 'g1', kind: 'other', name: 'x', members: [] }]), /kind/)
})

test('built-in groups are normalized, uniquely named, and disjoint per kind', () => {
  const groups = normalizeGroups(BUILTIN_GROUPS)
  const tools = groups.filter(group => group.kind === 'tool')
  const skills = groups.filter(group => group.kind === 'skill')
  assert.equal(tools.length, 6)
  assert.equal(skills.length, 4)
  const ids = new Set()
  const names = new Set()
  for (const group of groups) {
    assert.equal(ids.has(group.id), false, `duplicate id ${group.id}`)
    ids.add(group.id)
    const nameKey = `${group.kind}:${group.name.toLocaleLowerCase()}`
    assert.equal(names.has(nameKey), false, `duplicate name ${group.name}`)
    names.add(nameKey)
    assert.ok(group.members.length > 0, `${group.name} has members`)
  }
  for (const kind of ['tool', 'skill']) {
    const seen = new Map()
    for (const group of groups.filter(entry => entry.kind === kind)) {
      for (const member of group.members) {
        assert.equal(seen.has(member), false, `${member} is in both ${seen.get(member)} and ${group.name}`)
        seen.set(member, group.name)
      }
    }
  }
  assert.ok(tools.some(group => group.name === '文件与代码' && group.members.includes('read')))
  assert.ok(tools.some(group => group.name === 'MCP 服务' && group.members.includes('mcp__codegraph__codegraph_explore')))
  assert.ok(skills.some(group => group.name === '文档与写作' && group.members.includes('office')))
  assert.ok(skills.some(group => group.name === 'DSH 插件开发' && group.members.includes('dsh-doc')))
})

test('saved scenarios normalize their control config and reject invalid lists', () => {
  assert.deepEqual(normalizeScenarios(undefined), [])
  const scenarios = normalizeScenarios([{
    id: 'scenario-1',
    name: '  Writing  ',
    config: {
      disabledTools: ['write', 'write'],
      disabledSkills: ['alpha'],
      prompt: {
        overrides: { core: { text: 'Custom {{who}}.', interpolate: true } },
        disabled: ['tail'],
        custom: [{ id: 'c1', title: 'Note', text: 'Custom.', order: 10, disabled: false, interpolate: false }],
        order: ['core', 'tail'],
      },
    },
  }])
  assert.equal(scenarios[0].name, 'Writing')
  assert.deepEqual(scenarios[0].config.disabledTools, ['write'])
  assert.deepEqual(scenarios[0].config.prompt.order, ['core', 'tail'])
  assert.throws(() => normalizeScenarios([{ id: 's1', name: ' ', config: {} }]), /name/)
  assert.throws(() => normalizeScenarios([
    { id: 's1', name: 'One', config: {} },
    { id: 's1', name: 'Two', config: {} },
  ]), /duplicate id/)
})

test('full scenarios preserve optional template snapshots and validate them', () => {
  const [scenario] = normalizeScenarios([{
    id: 'scenario-template',
    name: 'Template',
    config: { disabledTools: [], disabledSkills: [], prompt: {} },
    template: {
      version: 1,
      plugins: [
        { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Hi' } },
        {
          id: 'delegation', name: 'cordis:group', group: true,
          config: [{ id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent' }],
        },
      ],
      allowedTools: ['write', 'bash', 'run_code', 'write'],
      allowedSkills: ['alpha', 'alpha'],
    },
  }])
  assert.deepEqual(scenario.template.allowedTools, ['bash', 'write'])
  assert.deepEqual(scenario.template.allowedSkills, ['alpha'])
  assert.equal(scenario.template.plugins[1].config[0].id, 'tool-subagent')

  const base = { id: 's', name: 'S', config: { disabledTools: [], disabledSkills: [], prompt: {} } }
  assert.throws(() => normalizeScenarios([{ ...base, template: { version: 2, plugins: [], allowedTools: [], allowedSkills: [] } }]), /version/)
  assert.throws(() => normalizeScenarios([{ ...base, template: { version: 1, plugins: 'bad', allowedTools: [], allowedSkills: [] } }]), /plugins/)
  assert.throws(() => normalizeScenarios([{ ...base, template: {
    version: 1,
    plugins: [{ id: 'g', name: 'cordis:group', group: true, config: 'bad' }],
    allowedTools: [], allowedSkills: [],
  } }]), /child entry list/)
  assert.throws(() => normalizeScenarios([{
    ...base, kind: 'prompt', template: { version: 1, plugins: [], allowedTools: [], allowedSkills: [] },
  }]), /only valid for full scenarios/)
})

test('prompt-only scenarios, record baselines, and reusable preset assets normalize', () => {
  const prompt = { overrides: { core: { text: 'Focus.', interpolate: false } }, disabled: ['tail'], custom: [], order: null }
  const [scenario] = normalizeScenarios([{
    id: 'prompt-1',
    name: 'Focus prompt',
    kind: 'prompt',
    boundPresetId: 'deck-focus',
    config: { disabledTools: [], disabledSkills: [], prompt },
  }])
  assert.equal(scenario.kind, 'prompt')
  assert.equal(scenario.boundPresetId, 'deck-focus')
  assert.equal(scenario.config.prompt.overrides.core.text, 'Focus.')
  assert.throws(() => normalizeScenarios([{
    id: 'bad-prompt',
    name: 'Bad prompt',
    kind: 'prompt',
    config: { disabledTools: ['write'], disabledSkills: [], prompt },
  }]), /must not declare disabled tools or skills/)
  assert.throws(() => normalizeScenarios([{
    id: 'bad-bound',
    name: 'Bad bound',
    kind: 'full',
    boundPresetId: 'deck-focus',
    config: { disabledTools: [], disabledSkills: [], prompt },
  }]), /only valid for prompt scenarios/)

  const record = normalizeRecord({
    timing: 'next-step',
    active: { disabledTools: [], disabledSkills: [], prompt },
    pending: null,
    presetBaseline: {
      presetId: 'deck-focus', scenarioId: 'prompt-1',
      disabledTools: ['write'], disabledSkills: ['beta'], prompt,
    },
  })
  assert.equal(record.presetBaseline.presetId, 'deck-focus')
  assert.equal(record.presetBaseline.scenarioId, 'prompt-1')
  assert.deepEqual(record.presetBaseline.disabledTools, ['write'])
  assert.deepEqual(record.presetBaseline.disabledSkills, ['beta'])
  assert.equal(record.presetBaseline.prompt.overrides.core.text, 'Focus.')

  const assets = normalizePresetAssets({
    toolPresets: [{ id: 'tool-preset-1', name: 'Read only', members: ['write', 'read', 'read'] }],
    skillPresets: [{ id: 'skill-preset-1', name: 'Core', members: ['alpha'] }],
  })
  assert.deepEqual(assets.toolPresets[0].members, ['read', 'write'])
  assert.deepEqual(assets.skillPresets[0].members, ['alpha'])
  assert.throws(() => normalizePresetAssets({
    toolPresets: [
      { id: 'tool-preset-1', name: 'One', members: [] },
      { id: 'tool-preset-2', name: 'one', members: [] },
    ],
  }), /duplicate name/)
})

test('pending preset maintenance records validate updates, legacy prompt updates, and deletions', () => {
  const prompt = { overrides: { core: { text: 'Staged.', interpolate: false } }, disabled: [], custom: [], order: null }
  const records = normalizePresetMaintenance([
    {
      id: 'prompt-update:deck-a', kind: 'prompt-update', presetId: 'deck-a',
      packageName: 'dsh-context-deck-preset-deck-a',
      promptScenarioId: 'scenario-12345678', scenarioName: 'Deck A',
      prompt, create: true, createdAt: '2026-12-17T00:00:00.000Z',
    },
    {
      id: 'delete:deck-b', kind: 'delete', presetId: 'deck-b',
      packageName: 'dsh-context-deck-preset-deck-b', lastError: 'waiting for manager',
    },
    {
      id: 'update:deck-c', kind: 'update', presetId: 'deck-c',
      packageName: 'dsh-context-deck-preset-deck-c', createdAt: '2026-12-17T00:00:00.000Z',
    },
  ])
  assert.equal(records.length, 3)
  assert.equal(records[0].prompt.overrides.core.text, 'Staged.')
  assert.equal(records[0].create, true)
  assert.equal(records[1].kind, 'delete')
  assert.equal(records[1].lastError, 'waiting for manager')
  assert.equal(records[2].kind, 'update')
  assert.throws(() => normalizePresetMaintenance([
    { id: 'x', kind: 'delete', presetId: 'deck-a' },
  ]), /packageName must be a non-empty string/)
  assert.throws(() => normalizePresetMaintenance([
    { id: 'x', kind: 'prompt-update', presetId: 'deck-a', packageName: 'pkg', promptScenarioId: 's', scenarioName: 'S', prompt },
    { id: 'x', kind: 'delete', presetId: 'deck-b', packageName: 'pkg2' },
  ]), /duplicate id/)
})

test('desired config follows pending when it exists', () => {
  const record = createRecord('next-turn')
  record.pending = cloneConfig(emptyConfig())
  record.pending.disabledTools = ['bash']
  assert.deepEqual(desiredConfig(record).disabledTools, ['bash'])
  assert.deepEqual(record.active.disabledTools, [])
  assert.equal(sameConfig(record.active, record.pending), false)
})

test('prompt order is optional, deduplicated, and validated', () => {
  assert.equal(emptyConfig().prompt.order, null)
  const cfg = emptyConfig()
  setPromptOrder(cfg, ['b', 'a', 'b'])
  assert.deepEqual(cfg.prompt.order, ['b', 'a'])
  addPromptOrderItem(cfg, 'c')
  addPromptOrderItem(cfg, 'c')
  assert.deepEqual(cfg.prompt.order, ['b', 'a', 'c'])
  removePromptOrderItem(cfg, 'a')
  assert.deepEqual(cfg.prompt.order, ['b', 'c'])
  setPromptOrder(cfg, null)
  assert.equal(cfg.prompt.order, null)

  const record = normalizeRecord({
    active: { prompt: { order: ['tail', 'core', 'tail'] } },
  })
  assert.deepEqual(record.active.prompt.order, ['tail', 'core'])
  assert.throws(() => normalizeRecord({ active: { prompt: { order: 'tail' } } }), /session record\.active\.prompt\.order/)
  assert.throws(() => normalizeRecord({ active: { prompt: { order: [1] } } }), /non-empty string/)
})

test('an order-only pending configuration survives normalization', () => {
  const active = emptyConfig()
  const pending = cloneConfig(active)
  pending.prompt.order = ['tail', 'core']
  const record = normalizeRecord({ timing: 'next-turn', active, pending })
  assert.notEqual(record.pending, null)
  assert.deepEqual(record.pending.prompt.order, ['tail', 'core'])
})
