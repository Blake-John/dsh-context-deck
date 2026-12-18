import test from 'node:test'
import assert from 'node:assert/strict'
import { apply as applyPreset } from '../preset.js'
import { createPresetControlSnapshot } from '../lib/agent-preset.js'

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

function createRuntimeFixture() {
  const listeners = new Map()
  const cleanups = []
  const allTools = [{ name: 'read' }, { name: 'write' }, { name: 'bash' }]
  const baseSkills = [
    { name: 'alpha', description: 'Alpha', invocation: { modelInvocable: true, userInvocable: true } },
    { name: 'beta', description: 'Beta', invocation: { modelInvocable: true, userInvocable: true } },
    { name: 'gamma', description: 'Gamma', invocation: { modelInvocable: true, userInvocable: true } },
  ]
  const shadows = new Map()
  const agents = new Map()
  const restrictionsByAgent = new Map()
  const guardsByAgent = new Map()

  const on = (name, fn) => {
    const list = listeners.get(name) ?? []
    list.push(fn)
    listeners.set(name, list)
    return () => listeners.set(name, (listeners.get(name) ?? []).filter(item => item !== fn))
  }
  const emitSync = (name, ...args) => {
    for (const fn of [...(listeners.get(name) ?? [])]) fn(...args)
  }
  const skillsService = {
    snapshot: async () => {
      const merged = new Map()
      for (const skill of baseSkills) merged.set(skill.name, { ...skill })
      for (const [name, shadow] of shadows) merged.set(name, { ...shadow })
      return { skills: [...merged.values()], complete: true }
    },
    register: (skill) => {
      if (shadows.has(skill.name)) return () => {}
      shadows.set(skill.name, { ...skill })
      return () => shadows.delete(skill.name)
    },
  }

  const makeAgent = (id, presetId) => {
    const restrictions = new Set()
    const guards = new Set()
    restrictionsByAgent.set(id, restrictions)
    guardsByAgent.set(id, guards)
    const visible = () => allTools.filter((definition) => {
      for (const entry of restrictions) {
        if (entry.allow !== undefined && !entry.allow.has(definition.name)) return false
        if (entry.deny?.has(definition.name)) return false
      }
      return true
    })
    const agent = {
      id,
      session: { id, header: { cwd: '/tmp/workspace' } },
      ctx: {
        _presetId: presetId,
        get: (service) => {
          if (service !== 'tools') return undefined
          return {
            getAll: () => visible(),
            restrict: (filter) => {
              const entry = {
                ...(filter.allow === undefined ? {} : { allow: new Set(filter.allow) }),
                ...(filter.deny === undefined ? {} : { deny: new Set(filter.deny) }),
              }
              restrictions.add(entry)
              emitSync('tools/change')
              return () => {
                restrictions.delete(entry)
                emitSync('tools/change')
              }
            },
            guard: (guard) => {
              guards.add(guard)
              return () => guards.delete(guard)
            },
          }
        },
      },
    }
    return agent
  }

  const ctx = {
    logger: { warn() {} },
    agents: {
      list: () => [...agents.values()],
      get: id => agents.get(id),
    },
    agentPresets: {
      composedPreset: agentCtx => agentCtx._presetId ?? null,
    },
    get: (service) => service === 'skills' ? skillsService : undefined,
    on,
    inject: (_deps, callback) => callback(ctx),
    effect: (fn) => {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return cleanup
    },
  }
  return {
    ctx, allTools, baseSkills, shadows, agents, restrictionsByAgent, guardsByAgent,
    emitSync, makeAgent, cleanups, skillsService,
  }
}

test('V2 control snapshots carry defaults only and never restrict tools or skills at runtime', async () => {
  const fixture = createRuntimeFixture()
  const matching = fixture.makeAgent('matching', 'review-v2')
  const other = fixture.makeAgent('other', 'plain')
  fixture.agents.set(matching.id, matching)
  fixture.agents.set(other.id, other)
  const snapshot = createPresetControlSnapshot('review-v2', ['read'], ['alpha'])
  applyPreset(fixture.ctx, { snapshot: JSON.stringify(snapshot) })
  await flush()

  assert.deepEqual(
    matching.ctx.get('tools').getAll().map(tool => tool.name),
    ['read', 'write', 'bash'],
  )
  assert.deepEqual(
    other.ctx.get('tools').getAll().map(tool => tool.name),
    ['read', 'write', 'bash'],
  )
  assert.equal(fixture.restrictionsByAgent.get('matching').size, 0)
  assert.equal(fixture.guardsByAgent.get('matching').size, 0)
  assert.equal(fixture.shadows.size, 0)

  fixture.allTools.push({ name: 'future_tool' })
  fixture.emitSync('tools/change')
  await flush()
  assert.deepEqual(
    matching.ctx.get('tools').getAll().map(tool => tool.name),
    ['read', 'write', 'bash', 'future_tool'],
  )
  assert.equal(fixture.restrictionsByAgent.get('matching').size, 0)
  assert.equal(fixture.guardsByAgent.get('matching').size, 0)

  fixture.emitSync('session/event', matching.session, { type: 'agent-preset/selected' })
  await flush()
  assert.equal(fixture.restrictionsByAgent.get('matching').size, 0)
  assert.equal(fixture.shadows.size, 0)
  for (const cleanup of fixture.cleanups) cleanup()
})
