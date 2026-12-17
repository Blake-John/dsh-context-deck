import test from 'node:test'
import assert from 'node:assert/strict'
import { FakeStorage, createHarness } from './fake-harness.mjs'
import { ContextDeckHost } from '../index.js'
import { BUILTIN_GROUPS } from '../lib/state.js'

async function setup(options = {}) {
  const harness = await createHarness()
  const agent = harness.addAgent({ id: 's1', ...options })
  await harness.emitAgentCreated(agent)
  return { ...harness, agent }
}

test('initial snapshot is natural-on and includes tools, skills, and full prompt', async () => {
  const { call, agent } = await setup()
  const snap = await call('snapshot', { sessionId: agent.id })
  assert.equal(snap.timing, 'next-step')
  assert.equal(snap.hasPending, false)
  assert.deepEqual(snap.tools.items.filter(item => item.effective).map(item => item.name), ['bash', 'read', 'web', 'write'])
  assert.deepEqual(snap.skills.items.filter(item => item.effective).map(item => item.name), ['alpha', 'beta', 'gamma'])
  assert.match(snap.prompt.fullText, /You are helpful\. Hello world\./)
  assert.match(snap.prompt.fullText, /Use read for files\./)
  assert.match(snap.prompt.fullText, /Prefer bash for shell work\./)
  assert.ok(snap.prompt.sections.some(section => section.name === 'core' && section.status === 'original'))
  assert.equal(snap.prompt.locked, false)
})

test('turning a tool off removes its schema and its guidance, and turning it on restores both', async () => {
  const { call, agent } = await setup()
  const off = await call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  const read = off.tools.items.find(item => item.name === 'read')
  assert.equal(read.effective, false)
  assert.equal(read.enabled, false)
  assert.doesNotMatch(off.prompt.fullText, /Use read for files\./)
  assert.ok(!(await agent.ctx.get('tools').getAll(agent)).some(tool => tool.name === 'read'))

  const on = await call('setTool', { sessionId: agent.id, name: 'read', enabled: true })
  assert.equal(on.tools.items.find(item => item.name === 'read').effective, true)
  assert.match(on.prompt.fullText, /Use read for files\./)
})

test('disabling a skill blocks both model and user invocation through the registry', async () => {
  const { call, agent } = await setup()
  const off = await call('setSkill', { sessionId: agent.id, name: 'alpha', enabled: false })
  const item = off.skills.items.find(skill => skill.name === 'alpha')
  assert.equal(item.effective, false)
  assert.equal(item.enabled, false)
  const hidden = await agent.ctx.get('skills').get('alpha')
  assert.deepEqual(hidden.invocation, { modelInvocable: false, userInvocable: false })
  assert.equal(off.skills.items.filter(skill => skill.effective).some(skill => skill.name === 'alpha'), false)

  const on = await call('setSkill', { sessionId: agent.id, name: 'alpha', enabled: true })
  assert.equal(on.skills.items.find(skill => skill.name === 'alpha').effective, true)
  const visible = await agent.ctx.get('skills').get('alpha')
  assert.deepEqual(visible.invocation, { modelInvocable: true, userInvocable: true })
})

test('a group is a bulk action with on/off/mixed state and global definitions', async () => {
  const { call, agent } = await setup()
  const saved = await call('saveGroup', {
    sessionId: agent.id,
    group: { kind: 'tool', name: 'Files', members: ['read', 'write'] },
  })
  const groupId = saved.savedGroupId
  assert.ok(saved.groups.some(group => group.id === groupId))
  assert.equal(saved.tools.groups.find(group => group.id === groupId).state, 'on')

  const off = await call('setGroup', { sessionId: agent.id, groupId, enabled: false })
  const groupOff = off.tools.groups.find(group => group.id === groupId)
  assert.equal(groupOff.state, 'off')
  assert.equal(groupOff.effectiveCount, 0)
  assert.equal(off.tools.items.find(item => item.name === 'read').effective, false)
  assert.equal(off.tools.items.find(item => item.name === 'write').effective, false)

  const on = await call('setGroup', { sessionId: agent.id, groupId, enabled: true })
  assert.equal(on.tools.groups.find(group => group.id === groupId).state, 'on')
  assert.equal(on.tools.items.find(item => item.name === 'read').effective, true)

  const mixed = await call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  assert.equal(mixed.tools.groups.find(group => group.id === groupId).state, 'mixed')

  const renamed = await call('saveGroup', {
    sessionId: agent.id,
    group: { id: groupId, kind: 'tool', name: 'Files & IO', members: ['read', 'write', 'bash'] },
  })
  assert.equal(renamed.tools.groups.find(group => group.id === groupId).name, 'Files & IO')
  // Editing group members does not alter per-session switches already recorded.
  assert.equal(renamed.tools.items.find(item => item.name === 'bash').effective, true)

  const deleted = await call('deleteGroup', { sessionId: agent.id, groupId })
  assert.equal(deleted.groups.some(group => group.id === groupId), false)
  assert.equal(deleted.tools.items.find(item => item.name === 'read').effective, false)
})

test('prompt sections can be overridden, disabled, restored, added, and removed', async () => {
  const { call, agent } = await setup()
  const overridden = await call('overrideSection', {
    sessionId: agent.id, name: 'core', text: 'Custom hello {{who}}.', interpolate: true,
  })
  const core = overridden.prompt.sections.find(section => section.name === 'core')
  assert.equal(core.status, 'overridden')
  assert.match(overridden.prompt.fullText, /Custom hello world\./)
  assert.doesNotMatch(overridden.prompt.fullText, /You are helpful\./)

  await assert.rejects(
    () => call('overrideSection', { sessionId: agent.id, name: 'core', text: 'Bad {{unknown}}', interpolate: true }),
    /unknown prompt variable/,
  )

  const disabled = await call('setSectionDisabled', { sessionId: agent.id, name: 'tail', disabled: true })
  assert.doesNotMatch(disabled.prompt.fullText, /Be brief\./)
  assert.equal(disabled.prompt.sections.find(section => section.name === 'tail').status, 'disabled')

  const restored = await call('resetSection', { sessionId: agent.id, name: 'core' })
  assert.match(restored.prompt.fullText, /You are helpful\. Hello world\./)

  const added = await call('addCustomSection', {
    sessionId: agent.id, title: 'Team rules', text: 'Always add tests.', order: 500, interpolate: false,
  })
  assert.match(added.prompt.fullText, /Always add tests\./)
  const custom = added.prompt.sections.find(section => section.title === 'Team rules')
  assert.equal(custom.status, 'custom')
  const id = custom.customId

  const updated = await call('updateCustomSection', {
    sessionId: agent.id, id, text: 'Always add focused tests.', disabled: false,
  })
  assert.match(updated.prompt.fullText, /Always add focused tests\./)

  const removed = await call('removeCustomSection', { sessionId: agent.id, id })
  assert.doesNotMatch(removed.prompt.fullText, /Always add focused tests\./)
  assert.equal(removed.prompt.sections.some(section => section.customId === id), false)
})

test('an override for tool guidance disappears while the tool is disabled and returns with the tool', async () => {
  const { call, agent } = await setup()
  await call('overrideSection', {
    sessionId: agent.id, name: 'tool:read', text: 'Read only the files you need.', interpolate: false,
  })
  const off = await call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  assert.doesNotMatch(off.prompt.fullText, /Read only the files you need\./)
  assert.ok(off.prompt.sections.some(section => section.name === 'tool:read' && section.dormant === true))
  const on = await call('setTool', { sessionId: agent.id, name: 'read', enabled: true })
  assert.match(on.prompt.fullText, /Read only the files you need\./)
})

test('next-turn timing holds edits until a user turn starts', async () => {
  const { call, agent, ctx, emitSessionEvent } = await setup()
  await call('setTiming', { sessionId: agent.id, timing: 'next-turn' })
  const pending = await call('setTool', { sessionId: agent.id, name: 'write', enabled: false })
  assert.equal(pending.hasPending, true)
  const write = pending.tools.items.find(item => item.name === 'write')
  assert.equal(write.effective, true)
  assert.equal(write.enabled, false)
  assert.equal(write.pending, true)
  assert.deepEqual(pending.pendingSummary.tools, [{ name: 'write', enabled: false }])

  emitSessionEvent(agent, { type: 'turn/start', data: { turn: 1 } })
  const stillPending = await call('snapshot', { sessionId: agent.id })
  assert.equal(stillPending.hasPending, true)
  assert.equal(stillPending.tools.items.find(item => item.name === 'write').effective, true)

  ctx._inbox.set(agent.id, { 'next-turn': [{ source: { kind: 'user' }, content: [] }], 'next-step': [] })
  emitSessionEvent(agent, { type: 'turn/start', data: { turn: 2 } })
  const applied = await call('snapshot', { sessionId: agent.id })
  assert.equal(applied.hasPending, false)
  assert.equal(applied.tools.items.find(item => item.name === 'write').effective, false)
})

test('forked sessions inherit a snapshot; subagent sessions do not', async () => {
  const { call, agent, ctx, addAgent, emitAgentCreated } = await setup()
  await call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  const prefix = [
    { seq: 0, type: 'turn/start', data: { turn: 1 } },
    { seq: 1, type: 'turn/end', data: { turn: 1 } },
  ]
  ctx._sessionEvents.set(agent.id, prefix)

  const fork = addAgent({ id: 'fork-1', isSeeded: true, inheritedEventCount: 2, events: prefix })
  await emitAgentCreated(fork)
  const forkSnap = await call('snapshot', { sessionId: fork.id })
  assert.equal(forkSnap.tools.items.find(item => item.name === 'read').effective, false)

  const child = addAgent({ id: 'subagent-1', isSeeded: true, origin: 'subagent', inheritedEventCount: 2, events: prefix })
  await emitAgentCreated(child)
  const childSnap = await call('snapshot', { sessionId: child.id })
  assert.equal(childSnap.tools.items.find(item => item.name === 'read').effective, true)
})

test('switching back to next-step merges pending changes into active config', async () => {
  const { call, agent } = await setup()
  await call('setTiming', { sessionId: agent.id, timing: 'next-turn' })
  await call('setTool', { sessionId: agent.id, name: 'bash', enabled: false })
  const direct = await call('setTiming', { sessionId: agent.id, timing: 'next-step' })
  assert.equal(direct.hasPending, false)
  assert.equal(direct.tools.items.find(item => item.name === 'bash').effective, false)
})

test('state persists in the storage domain across plugin instances', async () => {
  const { call, agent, ctx } = await setup()
  await call('setTool', { sessionId: agent.id, name: 'web', enabled: false })
  const raw = ctx.storageDomain
  const stored = await raw.open({
    name: 'context_deck', version: 1,
    global: { schema: { parse: v => v }, initial: { groups: [] } },
    tables: { sessions: { valueSchema: { parse: v => v } } },
  })
  const record = stored.table('sessions').get(agent.id)
  assert.ok(record)
  assert.deepEqual(record.active.disabledTools, ['web'])
})

test('pending prompt edits are shown as pending without entering the active preview', async () => {
  const { call, agent, ctx, emitSessionEvent } = await setup()
  await call('setTiming', { sessionId: agent.id, timing: 'next-turn' })
  const added = await call('addCustomSection', {
    sessionId: agent.id, title: 'Pending rule', text: 'Do not apply yet.', order: 700, interpolate: false,
  })
  assert.equal(added.hasPending, true)
  assert.doesNotMatch(added.prompt.fullText, /Do not apply yet\./)
  const custom = added.prompt.sections.find(section => section.title === 'Pending rule')
  assert.equal(custom.pending, true)
  assert.equal(custom.status, 'custom')
  assert.equal(added.pendingSummary.sections.some(section => section.title === 'Pending rule'), true)

  const discarded = await call('discardPending', { sessionId: agent.id })
  assert.equal(discarded.hasPending, false)
  assert.equal(discarded.prompt.sections.some(section => section.title === 'Pending rule'), false)
  assert.doesNotMatch(discarded.prompt.fullText, /Do not apply yet\./)

  await call('addCustomSection', { sessionId: agent.id, title: 'Pending rule', text: 'Now apply.', order: 700, interpolate: false })
  ctx._inbox.set(agent.id, { 'next-turn': [{ source: { kind: 'user' }, content: [] }], 'next-step': [] })
  emitSessionEvent(agent, { type: 'turn/start', data: { turn: 1 } })
  const applied = await call('snapshot', { sessionId: agent.id })
  assert.equal(applied.hasPending, false)
  assert.match(applied.prompt.fullText, /Now apply\./)
})

test('a group can be toggled back on while its members are already disabled', async () => {
  const { call, agent } = await setup()
  const { savedGroupId: groupId } = await call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Core', members: ['read'] },
  })
  await call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  const before = await call('snapshot', { sessionId: agent.id })
  assert.equal(before.tools.groups.find(group => group.id === groupId).state, 'off')
  const on = await call('setGroup', { sessionId: agent.id, groupId, enabled: true })
  assert.equal(on.tools.groups.find(group => group.id === groupId).state, 'on')
  assert.equal(on.tools.items.find(item => item.name === 'read').effective, true)
})

test('validation rejects bad timing, empty overrides, and duplicate groups', async () => {
  const { call, agent } = await setup()
  await assert.rejects(() => call('setTiming', { sessionId: agent.id, timing: 'later' }), /timing/)
  await assert.rejects(() => call('overrideSection', { sessionId: agent.id, name: 'core', text: '   ', interpolate: false }), /must not be empty/)
  await call('saveGroup', { sessionId: agent.id, group: { kind: 'tool', name: 'Dup', members: ['read'] } })
  await assert.rejects(() => call('saveGroup', { sessionId: agent.id, group: { kind: 'tool', name: 'dup', members: ['write'] } }), /already exists/)
})

test('fork copies pending state as well as active state', async () => {
  const { call, agent, ctx, addAgent, emitAgentCreated } = await setup()
  await call('setTiming', { sessionId: agent.id, timing: 'next-turn' })
  await call('setTool', { sessionId: agent.id, name: 'web', enabled: false })
  const prefix = [{ seq: 0, type: 'turn/start', data: { turn: 1 } }]
  ctx._sessionEvents.set(agent.id, prefix)
  const child = addAgent({ id: 'fork-pending', isSeeded: true, inheritedEventCount: 1, events: prefix })
  await emitAgentCreated(child)
  const childSnap = await call('snapshot', { sessionId: child.id })
  assert.equal(childSnap.timing, 'next-turn')
  assert.equal(childSnap.hasPending, true)
  assert.equal(childSnap.tools.items.find(item => item.name === 'web').enabled, false)
})

test('prompt assembly carries the agent model selection and visible tool declarations', async () => {
  const harness = await createHarness({ modelVariable: true })
  const agent = harness.addAgent({ id: 'model-session' })
  await harness.emitAgentCreated(agent)

  const snap = await harness.call('snapshot', { sessionId: agent.id })
  assert.equal(snap.prompt.fullTextError, null)
  assert.match(snap.prompt.fullText, /You run on mock-model\./)
  const context = harness.ctx._promptContexts[0]
  assert.equal(context.agent, agent)
  assert.equal(context.session, agent.session)
  assert.equal(context.scope, agent)
  assert.equal(context.modelSelection.model, 'mock-model')
  assert.ok(context.toolStep.declarations.some(definition => definition.name === 'read'))
  assert.equal(typeof context.toolStep.declares, 'function')

  const overridden = await harness.call('overrideSection', {
    sessionId: agent.id, name: 'deployment:test', text: 'Override on {{model}}.', interpolate: true,
  })
  assert.match(overridden.prompt.fullText, /Override on mock-model\./)

  const added = await harness.call('addCustomSection', {
    sessionId: agent.id, title: 'Model note', text: 'Now {{model}}.', order: 9000, interpolate: true,
  })
  assert.match(added.prompt.fullText, /Now mock-model\./)

  const off = await harness.call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  assert.equal(off.prompt.fullTextError, null)
  const last = harness.ctx._promptContexts.at(-1)
  assert.equal(last.toolStep.declarations.some(definition => definition.name === 'read'), false)
})

test('tool guidance is a separate category and guidance groups batch-switch only guidance', async () => {
  const { call, agent } = await setup()
  const saved = await call('saveGroup', {
    sessionId: agent.id,
    group: { kind: 'tool', name: 'Files', members: ['read', 'write'] },
  })
  const groupId = saved.savedGroupId
  const read = saved.prompt.sections.find(section => section.name === 'tool:read')
  assert.equal(read.category, 'guidance')
  assert.equal(read.guidanceGroupId, groupId)
  assert.deepEqual(read.guidanceGroupIds, [groupId])
  assert.equal(saved.prompt.sections.find(section => section.name === 'core').category, 'base')
  assert.equal(saved.prompt.sections.find(section => section.name === 'core').guidanceGroupId, null)
  const group = saved.prompt.guidance.groups.find(item => item.id === groupId)
  assert.deepEqual(group.sections, ['tool:read'])
  assert.deepEqual(group.toggleSections, ['tool:read'])
  assert.equal(group.state, 'on')
  assert.equal(group.orderable, true)

  const off = await call('setGuidanceGroup', { sessionId: agent.id, groupId, enabled: false })
  assert.equal(off.prompt.guidance.groups.find(item => item.id === groupId).state, 'off')
  assert.equal(off.prompt.sections.find(section => section.name === 'tool:read').status, 'disabled')
  assert.doesNotMatch(off.prompt.fullText, /Use read for files\./)
  assert.equal(off.tools.items.find(item => item.name === 'read').effective, true)
  assert.ok((await agent.ctx.get('tools').getAll(agent)).some(tool => tool.name === 'read'))

  const on = await call('setGuidanceGroup', { sessionId: agent.id, groupId, enabled: true })
  assert.match(on.prompt.fullText, /Use read for files\./)
  assert.equal(on.prompt.guidance.groups.find(item => item.id === groupId).state, 'on')
})

test('guidance groups follow tool groups, handle shared sections, and show mixed state', async () => {
  const { call, agent } = await setup()
  const first = await call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Read only', members: ['read'] },
  })
  const firstId = first.savedGroupId
  const second = await call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Read and bash', members: ['read', 'bash'] },
  })
  const secondId = second.savedGroupId
  const snap = second
  const read = snap.prompt.sections.find(section => section.name === 'tool:read')
  assert.equal(read.guidanceGroupId, 'shared')
  assert.deepEqual(read.guidanceGroupIds, [firstId, secondId].sort((a, b) => snap.groups.findIndex(group => group.id === a) - snap.groups.findIndex(group => group.id === b)))
  const shared = snap.prompt.guidance.groups.find(group => group.id === 'shared')
  assert.deepEqual(shared.sections, ['tool:read'])
  assert.deepEqual(shared.toggleSections, ['tool:read'])
  const secondGroup = snap.prompt.guidance.groups.find(group => group.id === secondId)
  assert.deepEqual(secondGroup.sections, ['tool:bash'])
  assert.deepEqual([...secondGroup.toggleSections].sort(), ['tool:bash', 'tool:read'])
  assert.equal(secondGroup.orderable, true)
  const firstGroup = snap.prompt.guidance.groups.find(group => group.id === firstId)
  assert.equal(firstGroup.orderable, false)
  assert.deepEqual(firstGroup.sections, [])
  assert.deepEqual(firstGroup.toggleSections, ['tool:read'])
  assert.equal(firstGroup.presentCount, 1)

  const off = await call('setGuidanceGroup', { sessionId: agent.id, groupId: firstId, enabled: false })
  assert.equal(off.prompt.guidance.groups.find(group => group.id === 'shared').state, 'off')
  assert.equal(off.prompt.guidance.groups.find(group => group.id === secondId).state, 'mixed')
  assert.equal(off.prompt.sections.find(section => section.name === 'tool:read').status, 'disabled')
  assert.equal(off.tools.items.find(item => item.name === 'read').effective, true)
  assert.equal(off.tools.items.find(item => item.name === 'bash').effective, true)

  const mixed = await call('setSectionDisabled', { sessionId: agent.id, name: 'tool:bash', disabled: true })
  assert.equal(mixed.prompt.guidance.groups.find(group => group.id === secondId).state, 'off')
})

test('guidance groups only list guidance that is currently available and drop off tools', async () => {
  const { call, agent } = await setup()
  const saved = await call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Files', members: ['read', 'write'] },
  })
  const groupId = saved.savedGroupId
  const off = await call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  assert.deepEqual(off.prompt.guidance.groups.find(group => group.id === groupId), undefined)
  assert.equal(off.prompt.sections.some(section => section.name === 'tool:read'), false)
  const back = await call('setTool', { sessionId: agent.id, name: 'read', enabled: true })
  assert.equal(back.prompt.guidance.groups.find(group => group.id === groupId).state, 'on')
  assert.equal(back.prompt.sections.some(section => section.name === 'tool:read'), true)
})

test('guidance group actions reject missing groups and groups without guidance', async () => {
  const { call, agent } = await setup()
  await assert.rejects(
    () => call('setGuidanceGroup', { sessionId: agent.id, groupId: 'shared', enabled: false }),
    /GUIDANCE_GROUP_EMPTY/,
  )
  await assert.rejects(
    () => call('setGuidanceGroup', { sessionId: agent.id, groupId: 'group-missing', enabled: false }),
    /GROUP_NOT_FOUND/,
  )
})

test('custom prompt order is opt-in, normalizes category blocks, and resets to native', async () => {
  const { call, agent } = await setup()
  const native = await call('snapshot', { sessionId: agent.id })
  assert.equal(native.prompt.order.mode, 'native')
  assert.deepEqual(native.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['core', 'tool:read', 'tool:bash', 'tail'])

  const enabled = await call('enablePromptOrder', { sessionId: agent.id })
  assert.equal(enabled.prompt.order.mode, 'custom')
  assert.equal(enabled.prompt.order.activeMode, 'custom')
  assert.equal(enabled.prompt.order.pending, false)
  assert.deepEqual(enabled.prompt.order.categoryOrder, ['base', 'guidance', 'custom'])
  assert.deepEqual(enabled.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['core', 'tail', 'tool:read', 'tool:bash'])
  assert.ok(enabled.prompt.fullText.indexOf('You are helpful') < enabled.prompt.fullText.indexOf('Be brief'))
  assert.ok(enabled.prompt.fullText.indexOf('Be brief') < enabled.prompt.fullText.indexOf('Use read for files.'))

  const reordered = await call('setPromptOrder', {
    sessionId: agent.id,
    order: ['tool:bash', 'tool:read', 'tail', 'core'],
  })
  assert.deepEqual(reordered.prompt.order.categoryOrder, ['guidance', 'base', 'custom'])
  assert.deepEqual(reordered.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['tool:bash', 'tool:read', 'tail', 'core'])
  assert.ok(reordered.prompt.fullText.indexOf('Prefer bash') < reordered.prompt.fullText.indexOf('Be brief'))
  assert.ok(reordered.prompt.fullText.indexOf('Be brief') < reordered.prompt.fullText.indexOf('You are helpful'))

  const partial = await call('setPromptOrder', { sessionId: agent.id, order: ['tail'] })
  assert.deepEqual(partial.prompt.order.categoryOrder, ['base', 'guidance', 'custom'])
  assert.deepEqual(partial.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['tail', 'core', 'tool:read', 'tool:bash'])

  const reset = await call('resetPromptOrder', { sessionId: agent.id })
  assert.equal(reset.prompt.order.mode, 'native')
  assert.deepEqual(reset.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['core', 'tool:read', 'tool:bash', 'tail'])
  assert.ok(reset.prompt.fullText.indexOf('Use read for files.') < reset.prompt.fullText.indexOf('Be brief'))
})

test('custom prompt order follows next-turn timing and leaves the active preview alone', async () => {
  const { call, agent, ctx, emitSessionEvent } = await setup()
  await call('setTiming', { sessionId: agent.id, timing: 'next-turn' })
  const pending = await call('enablePromptOrder', { sessionId: agent.id })
  assert.equal(pending.prompt.order.mode, 'custom')
  assert.equal(pending.prompt.order.activeMode, 'native')
  assert.equal(pending.prompt.order.pending, true)
  assert.equal(pending.pendingSummary.order, true)
  assert.equal(pending.hasPending, true)
  assert.deepEqual(pending.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['core', 'tail', 'tool:read', 'tool:bash'])
  assert.ok(pending.prompt.fullText.indexOf('Use read for files.') < pending.prompt.fullText.indexOf('Be brief'))

  ctx._inbox.set(agent.id, { 'next-turn': [{ source: { kind: 'user' }, content: [] }], 'next-step': [] })
  emitSessionEvent(agent, { type: 'turn/start', data: { turn: 1 } })
  const applied = await call('snapshot', { sessionId: agent.id })
  assert.equal(applied.prompt.order.mode, 'custom')
  assert.equal(applied.prompt.order.activeMode, 'custom')
  assert.equal(applied.prompt.order.pending, false)
  assert.equal(applied.pendingSummary.order, false)
  assert.ok(applied.prompt.fullText.indexOf('Be brief') < applied.prompt.fullText.indexOf('Use read for files.'))
})

test('custom sections are appended to a custom order and removed from it with the section', async () => {
  const { call, agent } = await setup()
  await call('enablePromptOrder', { sessionId: agent.id })
  const added = await call('addCustomSection', {
    sessionId: agent.id, title: 'Last', text: 'Custom last.', order: 1, interpolate: false,
  })
  const customName = `context-deck.custom.${added.operation}`
  const names = added.prompt.sections.filter(section => !section.dormant).map(section => section.name)
  assert.equal(names[names.length - 1], customName)
  assert.equal(names.filter(name => name === customName).length, 1)

  const removed = await call('removeCustomSection', { sessionId: agent.id, id: added.operation })
  assert.equal(removed.prompt.sections.some(section => !section.dormant && section.name === customName), false)
  assert.equal(removed.active.prompt.order.includes(customName), false)
})

test('guidance sections named by tool metadata are classified and shared across tool groups', async () => {
  const harness = await createHarness()
  harness.toolDefs.push(
    { name: 'shared-a', description: 'Shared A', parameters: { type: 'object' }, guidance: { section: 'custom:shared-guidance', text: 'Shared guidance text.' } },
    { name: 'shared-b', description: 'Shared B', parameters: { type: 'object' }, guidance: { section: 'custom:shared-guidance', text: 'Shared guidance text.' } },
  )
  const agent = harness.addAgent({ id: 'shared-session' })
  await harness.emitAgentCreated(agent)
  const groupA = (await harness.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'A', members: ['shared-a'] },
  })).savedGroupId
  const groupB = (await harness.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'B', members: ['shared-b'] },
  })).savedGroupId
  const snap = await harness.call('snapshot', { sessionId: agent.id })
  const section = snap.prompt.sections.find(item => item.name === 'custom:shared-guidance')
  assert.equal(section.category, 'guidance')
  assert.equal(section.origin, 'tool')
  assert.equal(section.guidanceGroupId, 'shared')
  assert.deepEqual([...section.guidanceGroupIds].sort(), [groupA, groupB].sort())
  const shared = snap.prompt.guidance.groups.find(group => group.id === 'shared')
  assert.deepEqual(shared.sections, ['custom:shared-guidance'])
  assert.match(snap.prompt.fullText, /Shared guidance text\./)
  assert.equal(snap.prompt.sections.some(item => item.name === 'tool:shared-a'), false)

  const off = await harness.call('setGuidanceGroup', { sessionId: agent.id, groupId: groupA, enabled: false })
  assert.equal(off.prompt.sections.find(item => item.name === 'custom:shared-guidance').status, 'disabled')
  assert.equal(off.tools.items.find(item => item.name === 'shared-a').effective, true)
})

test('guidance group switches respect next-turn timing', async () => {
  const { call, agent, ctx, emitSessionEvent } = await setup()
  const saved = await call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Files', members: ['read'] },
  })
  const groupId = saved.savedGroupId
  await call('setTiming', { sessionId: agent.id, timing: 'next-turn' })
  const pending = await call('setGuidanceGroup', { sessionId: agent.id, groupId, enabled: false })
  const group = pending.prompt.guidance.groups.find(item => item.id === groupId)
  assert.equal(group.state, 'off')
  assert.equal(group.pending, true)
  assert.equal(pending.prompt.sections.find(section => section.name === 'tool:read').activeStatus, 'original')
  assert.match(pending.prompt.fullText, /Use read for files\./)
  assert.equal(pending.tools.items.find(item => item.name === 'read').effective, true)

  ctx._inbox.set(agent.id, { 'next-turn': [{ source: { kind: 'user' }, content: [] }], 'next-step': [] })
  emitSessionEvent(agent, { type: 'turn/start', data: { turn: 1 } })
  const applied = await call('snapshot', { sessionId: agent.id })
  assert.doesNotMatch(applied.prompt.fullText, /Use read for files\./)
  assert.equal(applied.prompt.guidance.groups.find(item => item.id === groupId).state, 'off')
  assert.equal(applied.tools.items.find(item => item.name === 'read').effective, true)
})

test('custom order picks up guidance groups created after the order was enabled', async () => {
  const { call, agent } = await setup()
  await call('enablePromptOrder', { sessionId: agent.id })
  let snap = await call('snapshot', { sessionId: agent.id })
  assert.ok(snap.prompt.guidance.groups.some(group => group.id === 'ungrouped'))
  const saved = await call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Shell and files', members: ['read', 'bash'] },
  })
  const groupId = saved.savedGroupId
  const group = saved.prompt.guidance.groups.find(item => item.id === groupId)
  assert.ok(group)
  assert.equal(group.orderable, true)
  assert.deepEqual([...group.sections].sort(), ['tool:bash', 'tool:read'])
  assert.equal(saved.prompt.guidance.groups.some(item => item.id === 'ungrouped'), false)
  assert.deepEqual(saved.prompt.sections.filter(section => !section.dormant).map(section => section.name), ['core', 'tail', 'tool:read', 'tool:bash'])
})

test('tool, team, timeline, plan, and MCP prompt sections move out of the base category', async () => {
  const harness = await createHarness()
  harness.toolDefs.push(
    { name: 'mcp__codegraph__codegraph_explore', description: 'Explore', parameters: { type: 'object' } },
    { name: 'mcp__notion__search', description: 'Search Notion', parameters: { type: 'object' } },
    { name: 'team_task_create', description: 'Create a team task', parameters: { type: 'object' } },
    { name: 'timeline_tree', description: 'Start a timeline', parameters: { type: 'object' } },
    { name: 'advanced_search', description: 'Advanced search', parameters: { type: 'object' } },
    { name: 'list_mcp_resources', description: 'List MCP resources', parameters: { type: 'object' } },
  )
  harness.baseSections.push(
    { name: 'harness:identity', order: -1000, text: 'HARNESS_IDENTITY.' },
    { name: 'deployment:persona-prefix', order: 0, text: 'PERSONA_PREFIX.' },
    { name: 'timeline:planning', order: 120, text: 'TIMELINE_PLANNING.' },
    { name: 'free-search:engines', order: 500, text: 'FREE_SEARCH_ENGINES.' },
    { name: 'team:policy', order: 600, text: 'TEAM_POLICY.' },
    { name: 'context:file-reference', order: 900, text: 'FILE_REFERENCE.' },
    { name: 'mcp-resource-servers', order: 3100, text: 'MCP_RESOURCES.' },
    { name: 'mcp:codegraph', order: 3100, text: 'MCP_CODEGRAPH.' },
    { name: 'notion', order: 3100, text: 'MCP_NOTION.' },
    { name: 'tools:ptc-only', order: 800, text: 'PTC_ONLY.' },
    { name: 'tools:sdk', order: 5000, text: 'TOOLS_SDK.' },
    { name: 'ui:deliverable-file-references', order: 9000, text: 'DELIVERABLE_REFERENCES.' },
    { name: 'harness:source', order: 10000, text: 'HARNESS_SOURCE.' },
    { name: 'app:web-surface', order: 10100, text: 'WEB_SURFACE.' },
    { name: 'deployment:persona-suffix', order: 10200, text: '' },
    { name: 'dsh-context:prompt-prefix', order: -2000, text: '' },
    { name: 'dsh-context:prompt-suffix', order: 11200, text: '' },
    { name: 'plan:policy', order: 500, text: '' },
    { name: 'plan:status', order: 501, text: '' },
  )
  const agent = harness.addAgent({ id: 'section-kinds' })
  await harness.emitAgentCreated(agent)
  const timelineGroup = (await harness.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Timeline', members: ['timeline_tree'] },
  })).savedGroupId
  const teamGroup = (await harness.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Team', members: ['team_task_create'] },
  })).savedGroupId
  const searchGroup = (await harness.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Search', members: ['advanced_search'] },
  })).savedGroupId
  const codegraphGroup = (await harness.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'tool', name: 'Codegraph', members: ['mcp__codegraph__codegraph_explore'] },
  })).savedGroupId
  const snap = await harness.call('snapshot', { sessionId: agent.id })

  const section = name => snap.prompt.sections.find(item => item.name === name)
  assert.equal(section('timeline:planning').category, 'guidance')
  assert.equal(section('timeline:planning').guidanceGroupId, timelineGroup)
  assert.equal(section('team:policy').category, 'guidance')
  assert.equal(section('team:policy').guidanceGroupId, teamGroup)
  assert.equal(section('free-search:engines').category, 'guidance')
  assert.equal(section('free-search:engines').guidanceGroupId, searchGroup)
  assert.equal(section('mcp:codegraph').category, 'guidance')
  assert.equal(section('mcp:codegraph').guidanceGroupId, codegraphGroup)
  assert.equal(section('notion').category, 'guidance')
  assert.equal(section('notion').guidanceGroupId, 'ungrouped')
  assert.equal(section('mcp-resource-servers').category, 'guidance')
  assert.equal(section('tools:ptc-only').category, 'guidance')
  assert.equal(section('tools:sdk').category, 'guidance')

  const baseNames = snap.prompt.sections
    .filter(item => item.category === 'base' && item.dormant !== true)
    .map(item => item.name)
    .sort()
  assert.deepEqual(baseNames, [
    'app:web-surface',
    'context:file-reference',
    'core',
    'deployment:persona-prefix',
    'harness:identity',
    'harness:source',
    'tail',
    'ui:deliverable-file-references',
  ])
  for (const name of ['deployment:persona-suffix', 'dsh-context:prompt-prefix', 'dsh-context:prompt-suffix', 'plan:policy', 'plan:status']) {
    assert.equal(section(name), undefined, `${name} should not be listed as an active section`)
  }
  const ungrouped = snap.prompt.guidance.groups.find(group => group.id === 'ungrouped')
  for (const name of ['mcp-resource-servers', 'notion', 'tools:ptc-only', 'tools:sdk']) {
    assert.ok(ungrouped.sections.includes(name), `${name} should be in the ungrouped guidance group`)
  }

  // Disabling a group toggles the new prompt text without turning its tools off.
  const off = await harness.call('setGuidanceGroup', { sessionId: agent.id, groupId: timelineGroup, enabled: false })
  assert.equal(off.prompt.guidance.groups.find(group => group.id === timelineGroup).state, 'off')
  assert.doesNotMatch(off.prompt.fullText, /TIMELINE_PLANNING\./)
  assert.match(off.prompt.fullText, /TEAM_POLICY\./)
  assert.equal(off.tools.items.find(item => item.name === 'timeline_tree').effective, true)
  assert.equal(off.tools.items.find(item => item.name === 'team_task_create').effective, true)
})

test('an empty base section stays hidden until it has stored edits', async () => {
  const { call, agent, baseSections } = await setup()
  baseSections.push({ name: 'deployment:persona-suffix', order: 10200, text: '' })
  const initial = await call('snapshot', { sessionId: agent.id })
  assert.equal(initial.prompt.sections.some(section => section.name === 'deployment:persona-suffix'), false)

  const overridden = await call('overrideSection', {
    sessionId: agent.id, name: 'deployment:persona-suffix', text: 'PERSONA_SUFFIX.', interpolate: false,
  })
  const section = overridden.prompt.sections.find(item => item.name === 'deployment:persona-suffix')
  assert.ok(section)
  assert.equal(section.category, 'base')
  assert.equal(section.status, 'overridden')
  assert.match(overridden.prompt.fullText, /PERSONA_SUFFIX\./)

  const restored = await call('resetSection', { sessionId: agent.id, name: 'deployment:persona-suffix' })
  assert.equal(restored.prompt.sections.some(item => item.name === 'deployment:persona-suffix'), false)
})


test('a failed host start releases the storage domain', async () => {
  let closed = false
  const cleanups = []
  const fakeCtx = {
    logger: { warn() {} },
    agents: { list: () => [] },
    connection: { rpc: { handle: () => () => {} } },
    storageDomain: {
      open: async () => ({
        table: () => ({ get() {}, put: async () => {} }),
        global: { get() { throw new Error('storage read failed') } },
        close: async () => { closed = true },
      }),
    },
    effect: (fn) => {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return cleanup
    },
    inject: (_deps, callback) => callback(fakeCtx),
    on: () => () => {},
  }
  const host = new ContextDeckHost(fakeCtx)
  await assert.rejects(host.start(), /storage read failed/)
  assert.equal(closed, true)
  for (const cleanup of cleanups) await cleanup()
})

test('a fresh profile seeds the built-in tool and skill groups once', async () => {
  const harness = await createHarness({ seedDefaults: true })
  const stored = harness.storage.globals.get('context_deck')
  assert.equal(stored.seeded, true)
  assert.deepEqual(stored.groups.map(group => group.id).sort(), BUILTIN_GROUPS.map(group => group.id).sort())

  const agent = harness.addAgent({ id: 'seeded-groups' })
  await harness.emitAgentCreated(agent)
  const snap = await harness.call('snapshot', { sessionId: agent.id })
  assert.equal(snap.groups.filter(group => group.kind === 'tool').length, 6)
  assert.equal(snap.groups.filter(group => group.kind === 'skill').length, 4)
  assert.ok(snap.tools.groups.some(group => group.id === 'builtin-tool-files'))
  assert.ok(snap.skills.groups.some(group => group.id === 'builtin-skill-docs'))
})

test('stored groups from earlier builds are never replaced by built-ins', async () => {
  const storage = new FakeStorage()
  storage.globals.set('context_deck', {
    groups: [{ id: 'legacy-tools', kind: 'tool', name: 'My tools', members: ['read'] }],
  })
  const harness = await createHarness({ storage })
  const agent = harness.addAgent({ id: 'legacy-groups' })
  await harness.emitAgentCreated(agent)
  const snap = await harness.call('snapshot', { sessionId: agent.id })
  assert.deepEqual(snap.groups.map(group => group.id), ['legacy-tools'])
})

test('an empty saved group list stays empty after the host restarts', async () => {
  const storage = new FakeStorage()
  const first = await createHarness({ storage, seedDefaults: true })
  for (const group of BUILTIN_GROUPS) await first.call('deleteGroup', { groupId: group.id })
  const stored = storage.globals.get('context_deck')
  assert.equal(stored.seeded, true)
  assert.deepEqual(stored.groups, [])
  await first.host.shutdown()

  const second = await createHarness({ storage })
  const agent = second.addAgent({ id: 'after-delete' })
  await second.emitAgentCreated(agent)
  const snap = await second.call('snapshot', { sessionId: agent.id })
  assert.deepEqual(snap.groups, [])
  await second.host.shutdown()
})

function groupIds(groups) {
  return groups.map(group => group.id).sort()
}

test('saving a custom group scheme can be restored after edits without changing session toggles', async () => {
  const { call, agent, storage } = await setup()
  await call('setTool', { sessionId: agent.id, name: 'bash', enabled: false })
  await call('saveGroup', { sessionId: agent.id, group: { kind: 'tool', name: 'Read and web', members: ['read', 'web'] } })
  await call('saveGroup', { sessionId: agent.id, group: { kind: 'skill', name: 'Alpha', members: ['alpha'] } })
  const before = await call('snapshot', { sessionId: agent.id })
  const schemeIds = groupIds(before.groups)

  const saved = await call('saveGroupSettings', { sessionId: agent.id })
  assert.deepEqual(groupIds(saved.groups), schemeIds)
  assert.equal(saved.savedGroupSettings.count, 2)
  assert.equal(saved.savedGroupSettings.toolCount, 1)
  assert.equal(saved.savedGroupSettings.skillCount, 1)
  assert.equal(typeof saved.savedGroupSettings.savedAt, 'string')

  const readAndWeb = before.groups.find(group => group.name === 'Read and web')
  await call('deleteGroup', { sessionId: agent.id, groupId: readAndWeb.id })
  await call('saveGroup', { sessionId: agent.id, group: { kind: 'tool', name: 'Later', members: ['read'] } })
  const afterEdit = await call('snapshot', { sessionId: agent.id })
  assert.equal(afterEdit.savedGroupSettings.count, 2)
  assert.equal(afterEdit.savedGroupSettings.savedAt, saved.savedGroupSettings.savedAt)
  assert.deepEqual(groupIds(storage.globals.get('context_deck').savedGroups), schemeIds)

  const restored = await call('restoreSavedGroupSettings', { sessionId: agent.id })
  assert.deepEqual(groupIds(restored.groups), schemeIds)
  assert.equal(restored.savedGroupSettings.count, 2)
  assert.equal(restored.savedGroupSettings.savedAt, saved.savedGroupSettings.savedAt)
  assert.equal(restored.tools.items.find(item => item.name === 'bash').effective, false)
  assert.deepEqual(groupIds(storage.globals.get('context_deck').groups), schemeIds)
})

test('restoring default groups replaces custom groups but keeps the saved scheme', async () => {
  const harness = await createHarness({ seedDefaults: true })
  const agent = harness.addAgent({ id: 'scheme-defaults' })
  await harness.emitAgentCreated(agent)
  await harness.call('saveGroup', { sessionId: agent.id, group: { kind: 'tool', name: 'Mine', members: ['read'] } })
  const before = await harness.call('snapshot', { sessionId: agent.id })
  const schemeIds = groupIds(before.groups)
  const saved = await harness.call('saveGroupSettings', { sessionId: agent.id })
  assert.equal(saved.savedGroupSettings.count, 11)

  await harness.call('deleteGroup', { sessionId: agent.id, groupId: 'builtin-tool-mcp' })
  await harness.call('saveGroup', { sessionId: agent.id, group: { kind: 'skill', name: 'Extra skill', members: ['alpha'] } })
  await harness.call('setTool', { sessionId: agent.id, name: 'read', enabled: false })

  const defaults = await harness.call('restoreDefaultGroups', { sessionId: agent.id })
  assert.deepEqual(groupIds(defaults.groups), BUILTIN_GROUPS.map(group => group.id).sort())
  assert.equal(defaults.savedGroupSettings.count, 11)
  assert.equal(defaults.savedGroupSettings.savedAt, saved.savedGroupSettings.savedAt)
  assert.equal(defaults.tools.items.find(item => item.name === 'read').effective, false)

  const restored = await harness.call('restoreSavedGroupSettings', { sessionId: agent.id })
  assert.deepEqual(groupIds(restored.groups), schemeIds)
  assert.equal(restored.savedGroupSettings.count, 11)
  assert.equal(restored.tools.items.find(item => item.name === 'read').effective, false)
  assert.deepEqual(groupIds(harness.storage.globals.get('context_deck').savedGroups), schemeIds)
})

test('saved group settings survive a host restart and restore fails when none were saved', async () => {
  const storage = new FakeStorage()
  const first = await createHarness({ storage, seedDefaults: true })
  await assert.rejects(() => first.call('restoreSavedGroupSettings', {}), /No saved group settings/)
  const saved = await first.call('saveGroupSettings', {})
  assert.equal(saved.savedGroupSettings.count, BUILTIN_GROUPS.length)
  await first.host.shutdown()

  const second = await createHarness({ storage })
  const agent = second.addAgent({ id: 'restart-scheme' })
  await second.emitAgentCreated(agent)
  const snap = await second.call('snapshot', { sessionId: agent.id })
  assert.equal(snap.savedGroupSettings.count, BUILTIN_GROUPS.length)
  assert.deepEqual(groupIds(snap.groups), BUILTIN_GROUPS.map(group => group.id).sort())
  await second.host.shutdown()
})

test('a scenario saves and restores the full control config in another session', async () => {
  const harness = await createHarness()
  const source = harness.addAgent({ id: 'scenario-source' })
  await harness.emitAgentCreated(source)
  await harness.call('setTool', { sessionId: source.id, name: 'read', enabled: false })
  await harness.call('setSkill', { sessionId: source.id, name: 'alpha', enabled: false })
  await harness.call('overrideSection', {
    sessionId: source.id, name: 'core', text: 'Scene core {{model}}.', interpolate: true,
  })
  await harness.call('setSectionDisabled', { sessionId: source.id, name: 'tail', disabled: true })
  const added = await harness.call('addCustomSection', {
    sessionId: source.id, title: 'Scene note', text: 'Scene custom text.', order: 700, interpolate: false,
  })
  await harness.call('enablePromptOrder', { sessionId: source.id })
  const original = await harness.call('snapshot', { sessionId: source.id })

  const saved = await harness.call('saveScenario', { sessionId: source.id, name: '  Writing  ' })
  const scenarioId = saved.operation.scenarioId
  const summary = saved.scenarios.find(item => item.id === scenarioId)
  assert.equal(summary.name, 'Writing')
  assert.equal(typeof summary.createdAt, 'string')
  assert.equal(typeof summary.updatedAt, 'string')
  assert.deepEqual(summary.counts, {
    disabledTools: 1,
    disabledSkills: 1,
    promptOverrides: 1,
    promptDisabled: 1,
    customSections: 1,
    customOrder: true,
  })
  const stored = harness.storage.globals.get('context_deck').scenarios
    .find(item => item.id === scenarioId)
  assert.deepEqual(stored.config, original.desired)
  assert.equal(stored.config.prompt.overrides.core.interpolate, true)
  assert.ok(Array.isArray(stored.config.prompt.order))

  const target = harness.addAgent({ id: 'scenario-target' })
  await harness.emitAgentCreated(target)
  const before = await harness.call('snapshot', { sessionId: target.id })
  assert.deepEqual(before.active.disabledTools, [])
  assert.deepEqual(before.active.disabledSkills, [])
  assert.equal(before.prompt.order.mode, 'native')

  const applied = await harness.call('applyScenario', { sessionId: target.id, scenarioId })
  assert.equal(applied.operation.scenarioId, scenarioId)
  assert.deepEqual(applied.active, original.desired)
  assert.deepEqual(applied.desired, original.desired)
  assert.equal(applied.tools.items.find(item => item.name === 'read').effective, false)
  assert.equal(applied.skills.items.find(item => item.name === 'alpha').effective, false)
  assert.equal(applied.prompt.sections.find(section => section.name === 'tail').status, 'disabled')
  assert.equal(applied.prompt.sections.find(section => section.name === 'core').status, 'overridden')
  assert.equal(applied.prompt.sections.find(section => section.title === 'Scene note').status, 'custom')
  assert.equal(applied.prompt.order.mode, 'custom')
  assert.deepEqual(applied.prompt.order.categoryOrder, original.prompt.order.categoryOrder)
  assert.match(applied.prompt.fullText, /Scene core mock-model\./)
  assert.match(applied.prompt.fullText, /Scene custom text\./)
  assert.doesNotMatch(applied.prompt.fullText, /Be brief\./)
  assert.equal(added.operation !== undefined, true)

  const sourceAfter = await harness.call('snapshot', { sessionId: source.id })
  assert.deepEqual(sourceAfter.active, original.active)
  assert.deepEqual(sourceAfter.scenarios, saved.scenarios)
  assert.deepEqual(applied.groups, before.groups)
  assert.equal(applied.savedGroupSettings, null)
})

test('scenario save captures pending changes and loading follows next-turn timing', async () => {
  const harness = await createHarness()
  const source = harness.addAgent({ id: 'scenario-pending-source' })
  await harness.emitAgentCreated(source)
  await harness.call('setTiming', { sessionId: source.id, timing: 'next-turn' })
  await harness.call('setTool', { sessionId: source.id, name: 'read', enabled: false })
  const saved = await harness.call('saveScenario', { sessionId: source.id, name: 'Pending scene' })
  const scenarioId = saved.operation.scenarioId
  assert.equal(saved.hasPending, true)
  assert.equal(saved.scenarios[0].counts.disabledTools, 1)
  const stored = harness.storage.globals.get('context_deck').scenarios
    .find(item => item.id === scenarioId)
  assert.deepEqual(stored.config.disabledTools, ['read'])

  const target = harness.addAgent({ id: 'scenario-pending-target' })
  await harness.emitAgentCreated(target)
  await harness.call('setTiming', { sessionId: target.id, timing: 'next-turn' })
  const loaded = await harness.call('applyScenario', { sessionId: target.id, scenarioId })
  assert.equal(loaded.hasPending, true)
  assert.deepEqual(loaded.active.disabledTools, [])
  assert.deepEqual(loaded.pending.disabledTools, ['read'])
  const readBeforeTurn = loaded.tools.items.find(item => item.name === 'read')
  assert.equal(readBeforeTurn.enabled, false)
  assert.equal(readBeforeTurn.effective, true)

  harness.ctx._inbox.set(target.id, {
    'next-turn': [{ source: { kind: 'user' }, content: [] }],
    'next-step': [],
  })
  harness.emitSessionEvent(target, { type: 'turn/start', data: { turn: 1 } })
  const afterTurn = await harness.call('snapshot', { sessionId: target.id })
  assert.equal(afterTurn.hasPending, false)
  assert.deepEqual(afterTurn.active.disabledTools, ['read'])
  assert.equal(afterTurn.tools.items.find(item => item.name === 'read').effective, false)
})

test('scenario create, update, rename, and delete preserve group data and survive restart', async () => {
  const storage = new FakeStorage()
  const first = await createHarness({ storage })
  const agent = first.addAgent({ id: 'scenario-crud' })
  await first.emitAgentCreated(agent)
  const grouped = await first.call('saveGroup', {
    sessionId: agent.id, group: { kind: 'skill', name: 'Scene skills', members: ['alpha'] },
  })
  const groupId = grouped.savedGroupId
  const scheme = await first.call('saveGroupSettings', { sessionId: agent.id })
  const schemeCount = scheme.savedGroupSettings.count
  assert.equal(schemeCount, 1)

  const alphaSaved = await first.call('saveScenario', { sessionId: agent.id, name: 'Alpha' })
  const alphaId = alphaSaved.operation.scenarioId
  await assert.rejects(
    () => first.call('saveScenario', { sessionId: agent.id, name: ' alpha ' }),
    /already exists/,
  )
  await assert.rejects(
    () => first.call('saveScenario', { sessionId: agent.id, name: '   ' }),
    /must not be empty/,
  )

  await first.call('setTool', { sessionId: agent.id, name: 'read', enabled: false })
  const betaSaved = await first.call('saveScenario', { sessionId: agent.id, name: 'Beta' })
  const betaId = betaSaved.operation.scenarioId
  const beforeUpdate = await first.call('snapshot', { sessionId: agent.id })
  const updated = await first.call('updateScenario', { sessionId: agent.id, scenarioId: alphaId })
  assert.equal(updated.scenarios.find(item => item.id === alphaId).counts.disabledTools, 1)
  assert.deepEqual(updated.active, beforeUpdate.active)
  assert.deepEqual(updated.desired, beforeUpdate.desired)
  assert.ok(updated.groups.some(group => group.id === groupId))
  assert.equal(updated.savedGroupSettings.count, schemeCount)

  const renamed = await first.call('renameScenario', {
    sessionId: agent.id, scenarioId: betaId, name: 'Beta renamed',
  })
  assert.equal(renamed.scenarios.find(item => item.id === betaId).name, 'Beta renamed')
  assert.deepEqual(renamed.active, updated.active)
  await assert.rejects(
    () => first.call('renameScenario', { sessionId: agent.id, scenarioId: betaId, name: 'ALPHA' }),
    /already exists/,
  )

  const deleted = await first.call('deleteScenario', { sessionId: agent.id, scenarioId: alphaId })
  assert.deepEqual(deleted.scenarios.map(item => item.name), ['Beta renamed'])
  assert.deepEqual(deleted.active, renamed.active)
  assert.ok(deleted.groups.some(group => group.id === groupId))
  assert.equal(deleted.savedGroupSettings.count, schemeCount)
  await assert.rejects(
    () => first.call('deleteScenario', { sessionId: agent.id, scenarioId: alphaId }),
    /Scenario not found/,
  )
  await first.host.shutdown()

  const second = await createHarness({ storage })
  const nextAgent = second.addAgent({ id: 'scenario-crud-next' })
  await second.emitAgentCreated(nextAgent)
  const reloaded = await second.call('snapshot', { sessionId: nextAgent.id })
  assert.deepEqual(reloaded.scenarios.map(item => item.name), ['Beta renamed'])
  assert.equal(reloaded.scenarios[0].counts.disabledTools, 1)
  assert.equal(reloaded.scenarios[0].counts.disabledSkills, 0)
  assert.ok(reloaded.groups.some(group => group.id === groupId))
  assert.equal(reloaded.savedGroupSettings.count, schemeCount)
  await second.host.shutdown()
})

test('a loaded scenario keeps disabled names that the target session does not offer', async () => {
  const harness = await createHarness()
  const source = harness.addAgent({ id: 'scenario-missing-source' })
  await harness.emitAgentCreated(source)
  await harness.call('setTool', { sessionId: source.id, name: 'future-tool', enabled: false })
  await harness.call('setSkill', { sessionId: source.id, name: 'future-skill', enabled: false })
  const saved = await harness.call('saveScenario', { sessionId: source.id, name: 'Future setup' })
  const scenarioId = saved.operation.scenarioId
  assert.equal(saved.scenarios[0].counts.disabledTools, 1)
  assert.equal(saved.scenarios[0].counts.disabledSkills, 1)

  const target = harness.addAgent({ id: 'scenario-missing-target' })
  await harness.emitAgentCreated(target)
  const before = await harness.call('snapshot', { sessionId: target.id })
  assert.equal(before.tools.items.some(item => item.name === 'future-tool'), false)
  const applied = await harness.call('applyScenario', { sessionId: target.id, scenarioId })
  assert.deepEqual(applied.desired.disabledTools, ['future-tool'])
  assert.deepEqual(applied.desired.disabledSkills, ['future-skill'])
})
