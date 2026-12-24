import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const dshRange = pkg.engines?.dsh
if (typeof dshRange !== 'string' || !/^\^0\.4\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(dshRange)) {
  throw new Error(`package.json engines.dsh ${JSON.stringify(dshRange)} must be a caret range on the 0.4 line such as "^0.4.0-alpha.1" so all later 0.4.x releases remain accepted`)
}
const required = ['.', './preset', './client', './locale/*.json', './icon']
for (const key of required) if (!pkg.exports || pkg.exports[key] === undefined) throw new Error(`missing export ${key}`)
for (const file of [
  'index.js', 'preset.js', 'client.js', 'cordis.patch.yml', 'icon.svg',
  'locale/zh.json', 'locale/en.json', 'README.md',
  'lib/entry-yaml.js', 'lib/preset-catalog.js', 'lib/preset-v2.js',
  'lib/agent-preset.js', 'lib/agent-preset-store.js',
]) {
  if (!existsSync(resolve(root, file))) throw new Error(`missing file ${file}`)
}
for (const file of ['locale/zh.json', 'locale/en.json']) {
  const data = JSON.parse(await readFile(resolve(root, file), 'utf8'))
  if (!data.meta?.title || !data.meta?.description) throw new Error(`${file} lacks meta.title or meta.description`)
}
if (pkg.dsh?.client?.platform !== 'web') throw new Error('dsh.client.platform must be web')
if (!pkg.files?.includes('client.js') || !pkg.files?.includes('index.js')) throw new Error('package files omit runtime entries')
// DSH 0.4 removed workflow and Ralph; the preset catalog and prompt-order
// fallbacks must not offer or isolate those surfaces.
const catalogSource = await readFile(resolve(root, 'lib/preset-catalog.js'), 'utf8')
for (const removed of ['@deepseek-ai/dsh-workflow-ptc', '@deepseek-ai/dsh-tool-workflow', 'workflowEngine']) {
  if (catalogSource.includes(removed)) throw new Error(`lib/preset-catalog.js still references removed surface ${removed}`)
}
const hostSource = await readFile(resolve(root, 'index.js'), 'utf8')
for (const removed of ['TOOL_WORKFLOW', 'TOOL_RALPH', 'STRUCTURED_OUTPUT']) {
  if (hostSource.includes(removed)) throw new Error(`index.js still references removed prompt surface ${removed}`)
}
console.log('manifest ok')
