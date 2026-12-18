import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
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
console.log('manifest ok')
