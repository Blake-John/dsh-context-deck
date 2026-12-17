import test from 'node:test'
import assert from 'node:assert/strict'
import { interpolateText, renderSections, renderContexts } from '../lib/prompt.js'

test('interpolates strict variable references and preserves unmatched braces', () => {
  assert.equal(interpolateText('Hello {{name}}.', { name: 'Ada' }), 'Hello Ada.')
  assert.equal(interpolateText('Literal {{ text', {}), 'Literal {{ text')
  assert.equal(interpolateText('{{name', { name: 'Ada' }), '{{name')
  assert.throws(() => interpolateText('{{ and }}', {}), /malformed prompt variable/)
  assert.throws(() => interpolateText('{{unknown}}', {}), /unknown prompt variable/)
  assert.throws(() => interpolateText('{{Bad}}', {}), /malformed prompt variable/)
})

test('literal sections do not interpolate and empty sections are dropped', () => {
  const text = renderSections([
    { name: 'a', text: 'A {{x}}', interpolate: true },
    { name: 'b', text: 'B {{x}}', interpolate: false },
    { name: 'c', text: '   ' },
    { name: 'd', text: 'gone', retire: true },
  ], { x: 'value' })
  assert.equal(text, 'A value\n\nB {{x}}')
})

test('contexts report interpolation failures per item', () => {
  const contexts = renderContexts([
    { name: 'ok', text: 'Hello {{x}}' },
    { name: 'bad', text: 'Hello {{missing}}' },
  ], { x: 'world' })
  assert.deepEqual(contexts[0], { name: 'ok', text: 'Hello world' })
  assert.match(contexts[1].error, /unknown prompt variable/)
})
