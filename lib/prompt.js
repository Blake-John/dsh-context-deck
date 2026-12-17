/** DSH-equivalent prompt interpolation and preview rendering. */
const VARIABLE_NAME = /^[a-z][a-z0-9_]*$/
const GROUP_AT = /^\{\{([^{}]*)\}\}/

/** Resolve strict `{{variable}}` references exactly as the DSH system prompt does. */
export function interpolateText(text, variables, label = 'section') {
  let result = ''
  let last = 0
  for (let open = text.indexOf('{{'); open >= 0; open = text.indexOf('{{', last)) {
    const group = GROUP_AT.exec(text.slice(open))
    if (group === null) {
      if (text.indexOf('}}', open + 2) >= 0) {
        throw new Error(`malformed prompt variable reference at "${text.slice(open, open + 16)}…" in ${label}`)
      }
      result += text.slice(last, open + 2)
      last = open + 2
      continue
    }
    const name = group[0].slice(2, -2)
    if (!VARIABLE_NAME.test(name)) {
      throw new Error(`malformed prompt variable reference "{{${name}}}" in ${label}`)
    }
    if (!Object.hasOwn(variables, name)) {
      throw new Error(`unknown prompt variable "{{${name}}}" in ${label}`)
    }
    const value = variables[name]
    if (value === undefined) {
      throw new Error(`prompt variable "{{${name}}}" has no value for this assembly (${label})`)
    }
    result += text.slice(last, open) + value
    last = open + group[0].length
  }
  return result + text.slice(last)
}

/** Rendering matches the registry's `renderPrompt`: interpolate, trim, drop empty, blank-line join. */
export function renderSections(sections, variables) {
  return sections
    .filter(section => !section.retire)
    .map(section => section.interpolate === false ? section.text : interpolateText(section.text, variables, `section "${section.name}"`))
    .map(text => text.trim())
    .filter(text => text.length > 0)
    .join('\n\n')
}

/** Resolve one section without joining; returns '' for sections that withdraw their text. */
export function renderedSectionText(section, variables) {
  if (section === undefined) return ''
  if (section.retire) return ''
  const raw = section.interpolate === false ? section.text : interpolateText(section.text, variables, `section "${section.name}"`)
  return raw.trim()
}

/** Resolve the assembly's dynamic contexts for the read-only preview. */
export function renderContexts(contexts, variables) {
  const result = []
  for (const context of contexts ?? []) {
    try {
      const text = (context.interpolate === false
        ? context.text
        : interpolateText(context.text, variables, `context "${context.name}"`)).trim()
      if (text.length > 0) result.push({ name: context.name, text })
    } catch (error) {
      result.push({ name: context.name, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return result
}

export function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}
