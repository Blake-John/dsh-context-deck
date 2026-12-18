import test from 'node:test'
import assert from 'node:assert/strict'
import { isJsValue, parseEntryYaml, stringifyEntryYaml } from '../lib/entry-yaml.js'

const fixture = `- id: persona
  name: '@deepseek-ai/dsh-persona'
  config:
    prefix: >-
      You are a coding agent.
      Be concise.
- id: tool-bash
  name: '@deepseek-ai/dsh-tool-bash'
  disabled: !!js process.platform === 'win32'
  config:
    enableRunInBackground: false
    timeoutMs: 300000
- id: tool-fs
  name: '@deepseek-ai/dsh-tool-fs'
  config:
    read: true
    write: false
- id: delegation
  name: cordis:group
  group: true
  isolate:
    workflowEngine: true
  config:
    - id: tool-subagent
      name: '@deepseek-ai/dsh-tool-subagent'
      config:
        provider: spawn
        toolName: subagent
        allowedAgentPresets: [standard, review]
        modelSelection: true
    - id: tool-subagent-fork
      name: '@deepseek-ai/dsh-tool-subagent'
      config:
        provider: fork
        toolName: subagent_fork
- id: command-goal
  name: '@deepseek-ai/dsh-command-goal'
  disabled: !!js "!ctx.get('profileContext')"
- id: notes
  name: '@local/example'
  config:
    section: |-
      First line.

      Second paragraph.
    empty: []
    object: { a: 1, nested: [x, 'y z'] }
`

test('entry YAML subset parses nested entry groups, !!js tags, flow lists, and block scalars', () => {
  const rows = parseEntryYaml(fixture)
  assert.equal(Array.isArray(rows), true)
  assert.equal(rows.length, 6)
  assert.equal(rows[0].id, 'persona')
  assert.equal(rows[0].config.prefix, 'You are a coding agent. Be concise.')
  assert.deepEqual(rows[1].disabled, { $dshJs: "process.platform === 'win32'" })
  assert.equal(isJsValue(rows[1].disabled), true)
  assert.equal(rows[2].config.write, false)
  assert.equal(rows[3].group, true)
  assert.deepEqual(rows[3].isolate, { workflowEngine: true })
  assert.equal(rows[3].config.length, 2)
  assert.deepEqual(rows[3].config[0].config.allowedAgentPresets, ['standard', 'review'])
  assert.equal(rows[4].disabled.$dshJs, '"!ctx.get(\'profileContext\')"')
  assert.equal(rows[5].config.section, 'First line.\n\nSecond paragraph.')
  assert.deepEqual(rows[5].config.empty, [])
  assert.deepEqual(rows[5].config.object, { a: 1, nested: ['x', 'y z'] })
})

test('entry YAML subset round-trips unknown values and expressions', () => {
  const first = parseEntryYaml(fixture)
  const second = parseEntryYaml(stringifyEntryYaml(first))
  assert.deepEqual(second, first)
})

test('entry YAML subset supports quoted and multiline scalars without losing newlines', () => {
  const rows = parseEntryYaml([
    '- id: a',
    '  name: "@local/a"',
    '  config:',
    '    text: |-',
    '      line one',
    '      line two',
    '    trailing: "line one\\nline two\\n"',
    '    quoted: \'it\'\'s fine\'',
    '',
  ].join('\n'))
  assert.equal(rows[0].config.text, 'line one\nline two')
  assert.equal(rows[0].config.trailing, 'line one\nline two\n')
  assert.equal(rows[0].config.quoted, "it's fine")
  assert.deepEqual(parseEntryYaml(stringifyEntryYaml(rows)), rows)
})

test('entry YAML subset rejects anchors and unknown tags instead of guessing', () => {
  assert.throws(() => parseEntryYaml('- id: a\n  name: &x "@local/a"\n'), /anchor/)
  assert.throws(() => parseEntryYaml('- id: a\n  name: !custom value\n'), /tag/)
})
