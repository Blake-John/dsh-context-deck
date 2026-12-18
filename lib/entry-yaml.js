/**
 * Minimal YAML reader/writer for Cordis entry lists.
 *
 * DSH renders preset compositions with the Loader's `!!js` dialect. This
 * module implements the subset needed to inspect and rewrite those lists
 * without importing DSH internals or flattening groups:
 * mappings, block sequences, flow collections, quoted/plain scalars, block
 * scalars, and `!!js` scalars. Unsupported YAML features fail loudly so the
 * caller can keep an unmodified source document instead of guessing.
 */

export const JS_VALUE_KEY = '$dshJs'

export function isJsValue(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && typeof value[JS_VALUE_KEY] === 'string'
    && Object.keys(value).length === 1
}

export function jsValue(source) {
  return { [JS_VALUE_KEY]: source }
}

function fail(line, message) {
  throw new Error(`${message} (line ${line})`)
}

function stripComment(text) {
  let quote = null
  let bracket = 0
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quote === "'") {
      if (char === "'") {
        if (text[i + 1] === "'") i += 1
        else quote = null
      }
      continue
    }
    if (quote === '"') {
      if (char === '\\') i += 1
      else if (char === '"') quote = null
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      continue
    }
    if (char === '[' || char === '{') bracket += 1
    else if (char === ']' || char === '}') bracket = Math.max(0, bracket - 1)
    if (char === '#' && bracket === 0 && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i).trimEnd()
    }
  }
  return text.trimEnd()
}

function unquoteKey(text, line) {
  if (text.length === 0) fail(line, 'empty mapping key')
  if (text[0] === "'" && text[text.length - 1] === "'") {
    return text.slice(1, -1).replace(/''/g, "'")
  }
  if (text[0] === '"' && text[text.length - 1] === '"') {
    try {
      return JSON.parse(text)
    } catch {
      fail(line, 'invalid double-quoted key')
    }
  }
  if (/^[!&*]/.test(text) || /^[\[\]{}]/.test(text)) fail(line, 'unsupported YAML key')
  return text
}

function splitKeyValue(text, line) {
  let quote = null
  let bracket = 0
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quote === "'") {
      if (char === "'") {
        if (text[i + 1] === "'") i += 1
        else quote = null
      }
      continue
    }
    if (quote === '"') {
      if (char === '\\') i += 1
      else if (char === '"') quote = null
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      continue
    }
    if (char === '[' || char === '{') bracket += 1
    else if (char === ']' || char === '}') bracket = Math.max(0, bracket - 1)
    if (char === ':' && bracket === 0 && (i === text.length - 1 || /\s/.test(text[i + 1]))) {
      const keyText = text.slice(0, i).trim()
      return { key: unquoteKey(keyText, line), rest: text.slice(i + 1).trimStart() }
    }
  }
  return null
}

function parseSingleQuoted(text, line) {
  let out = ''
  for (let i = 1; i < text.length; i += 1) {
    const char = text[i]
    if (char === "'") {
      if (text[i + 1] === "'") {
        out += "'"
        i += 1
        continue
      }
      if (text.slice(i + 1).trim().length > 0) fail(line, 'unexpected text after quoted scalar')
      return out
    }
    out += char
  }
  fail(line, 'unterminated single-quoted scalar')
}

function parseDoubleQuoted(text, line) {
  let escaped = false
  for (let i = 1; i < text.length; i += 1) {
    const char = text[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      if (text.slice(i + 1).trim().length > 0) fail(line, 'unexpected text after quoted scalar')
      try {
        return JSON.parse(text.slice(0, i + 1))
      } catch {
        fail(line, 'invalid double-quoted scalar')
      }
    }
  }
  fail(line, 'unterminated double-quoted scalar')
}

class FlowParser {
  constructor(text, line) {
    this.text = text
    this.line = line
    this.index = 0
  }

  skip() {
    while (this.index < this.text.length && /\s/.test(this.text[this.index])) this.index += 1
  }

  peek() {
    this.skip()
    return this.text[this.index]
  }

  parse() {
    const value = this.value()
    this.skip()
    if (this.index !== this.text.length) fail(this.line, 'trailing text after flow collection')
    return value
  }

  value() {
    const char = this.peek()
    if (char === '[') return this.array()
    if (char === '{') return this.object()
    if (char === "'" || char === '"') return this.quoted()
    const start = this.index
    while (this.index < this.text.length && !/[\]\},]/.test(this.text[this.index])) this.index += 1
    const token = this.text.slice(start, this.index).trim()
    if (token.length === 0) fail(this.line, 'empty flow value')
    return scalarFromPlain(token)
  }

  quoted() {
    const start = this.index
    const quote = this.text[this.index]
    this.index += 1
    while (this.index < this.text.length) {
      const char = this.text[this.index]
      this.index += 1
      if (quote === "'" && char === "'") {
        if (this.text[this.index] === "'") {
          this.index += 1
          continue
        }
        return parseSingleQuoted(this.text.slice(start, this.index), this.line)
      }
      if (quote === '"' && char === '"') {
        return parseDoubleQuoted(this.text.slice(start, this.index), this.line)
      }
      if (quote === '"' && char === '\\' && this.index < this.text.length) this.index += 1
    }
    fail(this.line, 'unterminated quoted value in flow collection')
  }

  array() {
    this.index += 1
    const values = []
    while (true) {
      if (this.peek() === ']') {
        this.index += 1
        return values
      }
      if (this.peek() === undefined) fail(this.line, 'unterminated flow sequence')
      values.push(this.value())
      const next = this.peek()
      if (next === ',') {
        this.index += 1
        continue
      }
      if (next !== ']') fail(this.line, 'expected comma or ] in flow sequence')
    }
  }

  object() {
    this.index += 1
    const object = {}
    while (true) {
      if (this.peek() === '}') {
        this.index += 1
        return object
      }
      this.skip()
      let key
      if (this.text[this.index] === "'" || this.text[this.index] === '"') {
        key = this.quoted()
      } else {
        const start = this.index
        while (this.index < this.text.length && this.text[this.index] !== ':' && this.text[this.index] !== '}') {
          this.index += 1
        }
        key = this.text.slice(start, this.index).trim()
      }
      if (typeof key !== 'string' || key.length === 0) fail(this.line, 'flow mapping key must be a string')
      if (this.text[this.index] !== ':') fail(this.line, 'expected : in flow mapping')
      this.index += 1
      object[key] = this.value()
      const next = this.peek()
      if (next === ',') {
        this.index += 1
        continue
      }
      if (next !== '}') fail(this.line, 'expected comma or } in flow mapping')
    }
  }
}

function scalarFromPlain(text) {
  const value = text.trim()
  if (value === '' || value === '~' || value === 'null' || value === 'Null' || value === 'NULL') return null
  if (/^(?:true|True|TRUE)$/.test(value)) return true
  if (/^(?:false|False|FALSE)$/.test(value)) return false
  if (/^[-+]?(?:0|[1-9]\d*)$/.test(value)) {
    const number = Number(value)
    if (Number.isSafeInteger(number)) return number
  }
  if (/^[-+]?(?:(?:0|[1-9]\d*)\.\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(value)) {
    const number = Number(value)
    if (Number.isFinite(number)) return number
  }
  return value
}

class Parser {
  constructor(text) {
    const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    this.rawLines = source.split('\n')
    this.index = 0
  }

  lineInfo(index) {
    const raw = this.rawLines[index]
    let indent = 0
    while (indent < raw.length && raw[indent] === ' ') indent += 1
    if (raw[indent] === '\t') fail(index + 1, 'tabs are not supported in YAML indentation')
    return { raw, indent, content: raw.slice(indent) }
  }

  isIgnorable(index) {
    const info = this.lineInfo(index)
    const trimmed = info.content.trim()
    return trimmed === '' || trimmed.startsWith('#') || /^(?:---|\.\.\.)$/.test(trimmed)
  }

  nextSignificant() {
    let index = this.index
    while (index < this.rawLines.length && this.isIgnorable(index)) {
      index += 1
    }
    if (index >= this.rawLines.length) {
      this.index = index
      return null
    }
    return { index, ...this.lineInfo(index) }
  }

  parseDocument() {
    const first = this.nextSignificant()
    if (first === null) return undefined
    if (first.indent !== 0) fail(first.index + 1, 'top-level YAML must start at column 0')
    const value = this.parseNode(0)
    const tail = this.nextSignificant()
    if (tail !== null) fail(tail.index + 1, 'unexpected content after YAML document')
    return value
  }

  peekIndent() {
    const next = this.nextSignificant()
    return next === null ? null : next.indent
  }

  parseNode(indent) {
    const next = this.nextSignificant()
    if (next === null) return null
    if (next.indent < indent) return null
    if (next.indent > indent) fail(next.index + 1, 'unexpected indentation')
    if (/^-(?:\s|$)/.test(next.content)) return this.parseSequence(indent)
    if (splitKeyValue(next.content, next.index + 1) !== null) return this.parseMapping(indent)
    this.index = next.index + 1
    return this.parseInline(next.content, indent, next.index + 1)
  }

  parseSequence(indent) {
    const result = []
    while (true) {
      const next = this.nextSignificant()
      if (next === null || next.indent < indent) break
      if (next.indent > indent) fail(next.index + 1, 'unexpected indentation in sequence')
      if (!/^-(?:\s|$)/.test(next.content)) break
      const lineNumber = next.index + 1
      const afterDash = next.content.replace(/^-(?:[ ]+)?/, '')
      if (afterDash.trim() === '') {
        this.index = next.index + 1
        const child = this.peekIndent()
        if (child !== null && child > indent) result.push(this.parseNode(child))
        else result.push(null)
        continue
      }
      const pair = splitKeyValue(afterDash, lineNumber)
      if (pair === null) {
        this.index = next.index + 1
        result.push(this.parseInline(afterDash.trim(), indent, lineNumber))
        continue
      }
      const mappingIndent = indent + (next.content.length - afterDash.length)
      const object = {}
      this.index = next.index + 1
      object[pair.key] = this.parseValueAfterKey(pair.rest, mappingIndent, lineNumber)
      this.parseMappingContinuation(object, mappingIndent)
      result.push(object)
    }
    return result
  }

  parseMapping(indent) {
    const object = {}
    this.parseMappingContinuation(object, indent)
    return object
  }

  parseMappingContinuation(object, indent) {
    while (true) {
      const next = this.nextSignificant()
      if (next === null || next.indent < indent) break
      if (next.indent > indent) fail(next.index + 1, 'unexpected indentation in mapping')
      if (/^-(?:\s|$)/.test(next.content)) break
      const pair = splitKeyValue(next.content, next.index + 1)
      if (pair === null) fail(next.index + 1, 'expected a mapping entry')
      const lineNumber = next.index + 1
      this.index = next.index + 1
      if (Object.hasOwn(object, pair.key)) fail(lineNumber, `duplicate mapping key ${JSON.stringify(pair.key)}`)
      object[pair.key] = this.parseValueAfterKey(pair.rest, indent, lineNumber)
    }
  }

  parseValueAfterKey(rest, indent, lineNumber) {
    const text = stripComment(rest).trim()
    if (text === '') {
      const child = this.peekIndent()
      if (child !== null && child > indent) return this.parseNode(child)
      return null
    }
    return this.parseInline(rest, indent, lineNumber)
  }

  parseInline(rest, parentIndent, lineNumber) {
    const text = stripComment(rest).trim()
    if (text === '') return null
    if (text.startsWith('!!js')) {
      const raw = text.slice(4).trimStart()
      if (raw.length === 0) fail(lineNumber, '!!js requires an expression')
      return { [JS_VALUE_KEY]: raw }
    }
    if (text.startsWith('!!')) {
      const match = /^!!(\w+)(?:\s+([\s\S]*))?$/.exec(text)
      if (match === null) fail(lineNumber, 'unsupported YAML tag')
      const tag = match[1]
      if (!['str', 'int', 'float', 'bool'].includes(tag)) fail(lineNumber, `unsupported YAML tag !!${tag}`)
      const raw = (match[2] ?? '').trim()
      if (raw === '') fail(lineNumber, `!!${tag} requires a value`)
      const inner = this.parseInline(raw, parentIndent, lineNumber)
      if (tag === 'str' && typeof inner !== 'string') return String(inner ?? '')
      return inner
    }
    if (/^[!&*]/.test(text)) fail(lineNumber, 'unsupported YAML anchor, alias, or tag')
    const block = /^([|>])([+-]?)(\d*)$/.exec(text)
    if (block !== null) return this.parseBlock(block, parentIndent)
    if (text.startsWith('[') || text.startsWith('{')) {
      return new FlowParser(text, lineNumber).parse()
    }
    if (text.startsWith("'")) return parseSingleQuoted(text, lineNumber)
    if (text.startsWith('"')) return parseDoubleQuoted(text, lineNumber)
    return scalarFromPlain(text)
  }

  parseBlock(match, parentIndent) {
    const [, style, chomp, explicit] = match
    const blockIndent = explicit.length > 0 ? parentIndent + Number(explicit) : null
    let indent = blockIndent
    const captured = []
    let start = this.index
    let lastNonEmpty = -1
    while (start < this.rawLines.length) {
      const raw = this.rawLines[start]
      if (raw.trim() === '') {
        captured.push({ raw, blank: true })
        start += 1
        continue
      }
      const lineIndent = raw.length - raw.trimStart().length
      if (indent === null) {
        if (lineIndent <= parentIndent) break
        indent = lineIndent
      }
      if (lineIndent < indent) break
      captured.push({ raw, blank: false })
      lastNonEmpty = captured.length - 1
      start += 1
    }
    if (indent === null) {
      return ''
    }
    const lines = captured.map((item, index) => {
      if (item.blank) return ''
      if (item.raw.length < indent) fail(this.index + index + 1, 'block scalar line lacks indentation')
      return item.raw.slice(indent)
    })
    if (lastNonEmpty < 0) {
      this.index = start
      return ''
    }
    const effective = lines.slice(0, lastNonEmpty + 1)
    let trailingBlank = 0
    for (let i = captured.length - 1; i > lastNonEmpty; i -= 1) trailingBlank += 1
    const core = effective
    let value
    if (style === '|') {
      value = core.join('\n')
    } else {
      let out = ''
      for (const line of core) {
        if (line === '') out += '\n'
        else {
          if (out.length > 0 && !out.endsWith('\n')) out += ' '
          out += line
        }
      }
      value = out
    }
    let suffix = ''
    if (chomp === '-') suffix = ''
    else if (chomp === '+') suffix = '\n'.repeat(1 + trailingBlank)
    else suffix = '\n'
    this.index = start
    return value + suffix
  }
}

/**
 * Parse one YAML document using the subset described in the module comment.
 * @param {string} text
 * @returns {unknown}
 */
export function parseEntryYaml(text) {
  if (typeof text !== 'string') throw new Error('YAML document must be a string')
  return new Parser(text).parseDocument()
}

function scalarString(text) {
  return JSON.stringify(text)
}

function isPlainMapping(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !isJsValue(value)
}

function isEmptyCollection(value) {
  return (Array.isArray(value) && value.length === 0)
    || (isPlainMapping(value) && Object.keys(value).length === 0)
}

function scalarText(value) {
  if (isJsValue(value)) return `!!js ${value[JS_VALUE_KEY]}`
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  if (typeof value === 'string') return scalarString(value)
  if (isEmptyCollection(value)) return Array.isArray(value) ? '[]' : '{}'
  throw new Error('expected a scalar YAML value')
}

function isBlockString(value) {
  return typeof value === 'string' && value.includes('\n') && !value.endsWith('\n')
}

function blockHeader(value) {
  return value.includes('\n') ? '|-' : scalarText(value)
}

function formatKey(key) {
  if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) return key
  return JSON.stringify(key)
}

function emitBlockBody(value, indent, lines) {
  for (const line of value.split('\n')) lines.push(line === '' ? '' : `${' '.repeat(indent)}${line}`)
}

function emitValueForKey(key, value, contentIndent, lines, firstPrefix) {
  if (value === undefined) return
  const prefix = firstPrefix ?? ' '.repeat(contentIndent)
  const head = `${prefix}${formatKey(key)}:`
  if (isEmptyCollection(value)) {
    lines.push(`${head} ${Array.isArray(value) ? '[]' : '{}'}`)
    return
  }
  if (Array.isArray(value) || isPlainMapping(value)) {
    lines.push(head)
    if (Array.isArray(value)) emitSequence(value, contentIndent + 2, lines)
    else emitMap(value, contentIndent + 2, lines)
    return
  }
  if (isBlockString(value)) {
    lines.push(`${head} |-`)
    emitBlockBody(value, contentIndent + 2, lines)
    return
  }
  lines.push(`${head} ${scalarText(value)}`)
}

function emitMap(value, indent, lines) {
  for (const [key, child] of Object.entries(value)) {
    emitValueForKey(key, child, indent, lines)
  }
}

function emitSequence(value, indent, lines) {
  for (const item of value) {
    if (isPlainMapping(item) && Object.keys(item).length > 0) {
      const keys = Object.keys(item)
      const firstKey = keys[0]
      emitValueForKey(firstKey, item[firstKey], indent + 2, lines, `${' '.repeat(indent)}- `)
      for (const key of keys.slice(1)) {
        emitValueForKey(key, item[key], indent + 2, lines)
      }
    } else if (Array.isArray(item) && item.length > 0) {
      lines.push(`${' '.repeat(indent)}-`)
      emitSequence(item, indent + 2, lines)
    } else if (isBlockString(item)) {
      lines.push(`${' '.repeat(indent)}- |-`)
      emitBlockBody(item, indent + 2, lines)
    } else {
      lines.push(`${' '.repeat(indent)}- ${scalarText(item)}`)
    }
  }
}

/**
 * Serialize an entry list (or any supported YAML value) to the subset dialect.
 * @param {unknown} value
 * @returns {string}
 */
export function stringifyEntryYaml(value) {
  if (value === undefined) return ''
  const lines = []
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]\n'
    emitSequence(value, 0, lines)
  } else if (isPlainMapping(value)) {
    if (Object.keys(value).length === 0) return '{}\n'
    emitMap(value, 0, lines)
  } else if (isBlockString(value)) {
    lines.push('|-')
    emitBlockBody(value, 2, lines)
  } else {
    lines.push(scalarText(value))
  }
  return `${lines.join('\n')}\n`
}
