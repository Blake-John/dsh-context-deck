import test from 'node:test'
import assert from 'node:assert/strict'
import { apply as applyLegacyPreset } from '../preset.js'
import { apply as applyScenarioRow } from '../scenario.js'
import { createPresetControlSnapshot } from '../lib/agent-preset.js'

test('legacy V2 preset rows are inert and install no global tool or skill listeners', () => {
  const listeners = []
  let serviceAccesses = 0
  const ctx = {
    logger: { warn() {} },
    on: (...args) => { listeners.push(args); return () => {} },
    inject: () => { throw new Error('the legacy runtime must not inject services') },
    get: () => { serviceAccesses += 1; return undefined },
  }
  const snapshot = createPresetControlSnapshot('review-v2', ['read', 'future_tool'], ['alpha'])
  applyLegacyPreset(ctx, { snapshot: JSON.stringify(snapshot) })
  assert.equal(listeners.length, 0)
  assert.equal(serviceAccesses, 0)
})

test('the scenario row plugin only carries data and installs no runtime restrictions', () => {
  let touched = 0
  const ctx = {
    logger: { warn() {} },
    on: () => { touched += 1; return () => {} },
    inject: () => { touched += 1 },
    effect: () => { touched += 1 },
    get: () => { touched += 1; return undefined },
  }
  applyScenarioRow(ctx, {
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
    disabledTools: ['write'],
    disabledSkills: ['alpha'],
  })
  assert.equal(touched, 0)
})
