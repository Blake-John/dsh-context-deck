import test from 'node:test'
import assert from 'node:assert/strict'
import { arrangeCustomOrder, initialBlockOrder } from '../lib/order.js'

const entries = [
  { name: 'core', category: 'base', nativeOrder: 0 },
  { name: 'tool:bash', category: 'guidance', guidanceGroupId: 'ungrouped', nativeOrder: 1000 },
  { name: 'tool:read', category: 'guidance', guidanceGroupId: 'files', nativeOrder: 1100 },
  { name: 'custom-1', category: 'custom', nativeOrder: 9000 },
  { name: 'tail', category: 'base', nativeOrder: 10200 },
]

test('initial custom order reconciles categories and guidance groups into blocks', () => {
  const view = initialBlockOrder(entries)
  assert.deepEqual(view.order, ['core', 'tail', 'tool:bash', 'tool:read', 'custom-1'])
  assert.deepEqual(view.categoryOrder, ['base', 'guidance', 'custom'])
  assert.deepEqual(view.guidanceGroupOrder, ['ungrouped', 'files'])
})

test('custom order uses stored blocks, appends new members and ignores stale names', () => {
  const withNew = [...entries, { name: 'middle', category: 'base', nativeOrder: 50 }]
  const view = arrangeCustomOrder(withNew, [
    'tail', 'stale', 'custom-1', 'tool:read', 'core', 'tool:bash', 'tool:read',
  ])
  assert.deepEqual(view.order, ['tail', 'core', 'middle', 'custom-1', 'tool:read', 'tool:bash'])
  assert.deepEqual(view.categoryOrder, ['base', 'custom', 'guidance'])
  assert.deepEqual(view.guidanceGroupOrder, ['files', 'ungrouped'])
})

test('missing categories and guidance groups default after the stored ones', () => {
  const view = arrangeCustomOrder(entries, ['tool:bash'])
  assert.deepEqual(view.order, ['tool:bash', 'tool:read', 'core', 'tail', 'custom-1'])
  assert.deepEqual(view.categoryOrder, ['guidance', 'base', 'custom'])
  assert.deepEqual(view.guidanceGroupOrder, ['ungrouped', 'files'])
})

test('empty stored order falls back to native block order', () => {
  const view = arrangeCustomOrder(entries, [])
  assert.deepEqual(view.order, ['core', 'tail', 'tool:bash', 'tool:read', 'custom-1'])
  assert.deepEqual(view.categoryOrder, ['base', 'guidance', 'custom'])
})
