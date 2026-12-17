import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function loadClient(reactOverride = null) {
  const marker = "    return {\n      name: 'dsh-context-deck',"
  assert.ok(source.includes(marker), 'client factory return marker is present')
  const patched = source.replace(
    marker,
    "    window.__CD_TEST_INTERNALS__ = { GroupManager, GroupEditor, ScenariosPane, zh, en }\n" + marker,
  )
  let definition
  const react = reactOverride ?? {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children }
    },
    useState(initial) { return [initial, () => {}] },
    useEffect() {},
    useRef(initial) { return { current: initial } },
    useCallback(fn) { return fn },
  }
  const context = vm.createContext({
    window: {
      __ModuleLoader__: {
        load(value) { definition = value },
      },
    },
    console,
  })
  vm.runInContext(patched, context, { filename: 'client.js' })
  assert.ok(definition, 'client module was registered')
  const module = definition.factory((name) => {
    if (name === 'react') return react
    throw new Error('unexpected client require: ' + name)
  })
  assert.equal(module.name, 'dsh-context-deck')
  return context.window.__CD_TEST_INTERNALS__
}

function translator(dictionary) {
  return (key, values = {}) => {
    let text = Object.prototype.hasOwnProperty.call(dictionary, key) ? dictionary[key] : key
    for (const [name, value] of Object.entries(values)) text = text.replaceAll('{' + name + '}', String(value))
    return text
  }
}

function collectText(node, chunks) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') {
    chunks.push(String(node))
    return
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, chunks)
    return
  }
  if (typeof node === 'object' && node !== null && typeof node.type === 'function') {
    collectText(node.type(node.props), chunks)
    return
  }
  if (typeof node === 'object' && Array.isArray(node.children)) {
    for (const child of node.children) collectText(child, chunks)
  }
}

function textOf(tree) {
  const chunks = []
  collectText(tree, chunks)
  return chunks.join('')
}

function collectNodes(node, nodes) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, nodes)
    return
  }
  if (typeof node !== 'object') return
  if (typeof node.type === 'function') {
    collectNodes(node.type(node.props), nodes)
    return
  }
  nodes.push(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectNodes(child, nodes)
  }
}

function findButton(tree, label) {
  const nodes = []
  collectNodes(tree, nodes)
  return nodes.find(node => node.type === 'button' && textOf(node) === label)
}

const tools = [
  { name: 'read', description: 'Read files.' },
  { name: 'write', description: 'Write files.' },
  { name: 'bash', description: 'Run shell commands.' },
]

function makeSnap(groups = [], toolGroups = [], savedGroupSettings = null) {
  return {
    sessionId: 's1',
    groups,
    savedGroupSettings,
    tools: {
      catalog: tools,
      items: tools.map(tool => ({ ...tool, enabled: true, effective: true })),
      groups: toolGroups,
    },
    skills: { catalog: [], items: [], groups: [] },
  }
}

function renderManager(component, props) {
  return component({
    snap: makeSnap(),
    kind: 'tool',
    initialMode: 'list',
    initialGroupId: null,
    sessionId: 's1',
    call: async () => {},
    run: async () => ({ ok: true }),
    busy: {},
    onClose() {},
    ...props,
  })
}

test('Chinese and English dictionaries expose the same non-empty keys', () => {
  const { zh, en } = loadClient()
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const key of Object.keys(zh)) {
    assert.equal(typeof zh[key], 'string', 'zh.' + key)
    assert.equal(typeof en[key], 'string', 'en.' + key)
    assert.ok(zh[key].length > 0, 'zh.' + key + ' is non-empty')
    assert.ok(en[key].length > 0, 'en.' + key + ' is non-empty')
  }
})

test('empty group manager presents a focused empty state with a clear primary action', () => {
  const { GroupManager, zh } = loadClient()
  const tree = renderManager(GroupManager, { t: translator(zh) })
  const text = textOf(tree)
  assert.equal(tree.props.role, 'dialog')
  assert.ok(tree.props['aria-labelledby'])
  assert.match(text, /管理工具分组/)
  assert.match(text, /还没有工具分组/)
  assert.match(text, /把经常一起开关的工具编成一组/)
  assert.match(text, /新建分组/)
  assert.doesNotMatch(text, /还没有分组，点击/)
})

test('skill group manager uses skill-specific empty copy', () => {
  const { GroupManager, zh } = loadClient()
  const tree = renderManager(GroupManager, { t: translator(zh), kind: 'skill' })
  const text = textOf(tree)
  assert.match(text, /管理技能分组/)
  assert.match(text, /还没有技能分组/)
  assert.match(text, /把经常一起使用的技能编成一组/)
})

test('group cards show counts, states, members, and edit/delete actions', () => {
  const { GroupManager, zh } = loadClient()
  const groups = [
    { id: 'g1', kind: 'tool', name: 'Files', members: ['read', 'write'] },
    { id: 'g2', kind: 'tool', name: 'Shell', members: ['bash'] },
  ]
  const toolGroups = [
    { id: 'g1', state: 'on' },
    { id: 'g2', state: 'mixed' },
  ]
  const tree = renderManager(GroupManager, {
    t: translator(zh),
    snap: makeSnap(groups, toolGroups),
  })
  const text = textOf(tree)
  assert.match(text, /2 个分组/)
  assert.match(text, /Files/)
  assert.match(text, /Shell/)
  assert.match(text, /read/)
  assert.match(text, /write/)
  assert.match(text, /全开/)
  assert.match(text, /混合/)
  assert.match(text, /编辑/)
  assert.match(text, /删除/)
})

test('new group editor uses the new-group heading and structured form panels', () => {
  const { GroupManager, zh } = loadClient()
  const tree = renderManager(GroupManager, {
    t: translator(zh),
    initialMode: 'edit',
    initialGroupId: null,
  })
  const text = textOf(tree)
  assert.match(text, /新建分组/)
  assert.doesNotMatch(text, /编辑分组/)
  assert.match(text, /分组名称/)
  assert.match(text, /成员/)
  assert.match(text, /候选成员/)
  assert.match(text, /保存分组/)
  assert.match(text, /取消/)
  assert.match(text, /read/)
  assert.match(text, /bash/)
})

test('editing a deleted group shows the not-found state and a way back', () => {
  const { GroupManager, zh } = loadClient()
  const tree = renderManager(GroupManager, {
    t: translator(zh),
    initialMode: 'edit',
    initialGroupId: 'missing',
  })
  const text = textOf(tree)
  assert.match(text, /分组已不存在，可能已被删除/)
  assert.match(text, /返回分组列表/)
})

test('group manager exposes scheme actions and reflects whether settings were saved', () => {
  const { GroupManager, zh } = loadClient()
  const unsaved = renderManager(GroupManager, { t: translator(zh) })
  const unsavedText = textOf(unsaved)
  assert.match(unsavedText, /分组方案/)
  assert.match(unsavedText, /保存分组设置/)
  assert.match(unsavedText, /恢复已保存方案/)
  assert.match(unsavedText, /恢复默认分组/)
  assert.match(unsavedText, /尚未保存自定义方案/)
  assert.equal(findButton(unsaved, '保存分组设置').props.disabled, false)
  assert.equal(findButton(unsaved, '恢复已保存方案').props.disabled, true)

  const saved = renderManager(GroupManager, {
    t: translator(zh),
    snap: makeSnap([], [], { count: 2, toolCount: 1, skillCount: 1, savedAt: '2026-12-17T00:00:00.000Z' }),
  })
  assert.match(textOf(saved), /已保存方案：1 个工具分组 · 1 个技能分组/)
  assert.equal(findButton(saved, '恢复已保存方案').props.disabled, false)
})

function scenarioSnap(scenarios, extra = {}) {
  return {
    ...makeSnap(),
    scenarios,
    timing: 'next-step',
    hasPending: false,
    ...extra,
  }
}

function renderScenarios(component, props = {}) {
  const { zh } = loadClient()
  return component({
    t: translator(zh),
    snap: scenarioSnap([]),
    sessionId: 's1',
    call: async () => {},
    run: async () => ({ ok: true }),
    busy: {},
    ...props,
  })
}

test('scenario pane explains saved presets and starts with a clear save action', () => {
  const { ScenariosPane } = loadClient()
  const tree = renderScenarios(ScenariosPane)
  const text = textOf(tree)
  assert.match(text, /场景配置/)
  assert.match(text, /保存当前为场景/)
  assert.match(text, /还没有保存的场景/)
  assert.match(text, /场景不包含分组定义/)
  assert.match(text, /之后可在任意会话中加载/)
  const save = findButton(tree, '保存当前为场景')
  assert.ok(save)
  assert.equal(save.props.disabled, false)
})

test('scenario cards show saved control counts and all management actions', () => {
  const { ScenariosPane } = loadClient()
  const scenarios = [
    {
      id: 'scene-writing',
      name: '写代码',
      counts: {
        disabledTools: 2, disabledSkills: 1, promptOverrides: 1,
        promptDisabled: 0, customSections: 1, customOrder: true,
      },
    },
    {
      id: 'scene-default',
      name: '全开日常',
      counts: {
        disabledTools: 0, disabledSkills: 0, promptOverrides: 0,
        promptDisabled: 0, customSections: 0, customOrder: false,
      },
    },
  ]
  const tree = renderScenarios(ScenariosPane, { snap: scenarioSnap(scenarios) })
  const text = textOf(tree)
  assert.match(text, /写代码/)
  assert.match(text, /关闭 2 个工具/)
  assert.match(text, /关闭 1 个技能/)
  assert.match(text, /系统提示：改写 1 处 · 自定义 1 个区段 · 自定义顺序/)
  assert.match(text, /全开日常/)
  assert.match(text, /工具全开/)
  assert.match(text, /技能全开/)
  assert.match(text, /系统提示：未修改/)
  const nodes = []
  collectNodes(tree, nodes)
  for (const label of ['加载', '更新为当前', '重命名', '删除']) {
    assert.equal(nodes.filter(node => node.type === 'button' && textOf(node) === label).length, 2)
  }
  assert.equal(nodes.filter(node => node.type === 'button' && textOf(node) === '保存当前为场景').length, 1)
  assert.equal(
    nodes.find(node => node.type === 'button' && textOf(node) === '加载').props['aria-label'],
    '加载场景「写代码」',
  )
})

function mountScenarios(options = {}) {
  const calls = []
  const runKeys = []
  let cells = []
  let cursor = 0
  let currentProps
  let tree
  const react = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children }
    },
    useState(initial) {
      const index = cursor++
      if (cells.length <= index) cells[index] = initial
      const set = (next) => {
        const value = typeof next === 'function' ? next(cells[index]) : next
        if (Object.is(value, cells[index])) return
        cells[index] = value
        render()
      }
      return [cells[index], set]
    },
    useEffect() {},
    useRef(initial) { return { current: initial } },
    useCallback(fn) { return fn },
  }
  const { ScenariosPane, zh } = loadClient(react)
  const call = options.call ?? (async (method, payload) => {
    calls.push({ method, payload })
    return {}
  })
  const run = options.run ?? (async (key, task) => {
    runKeys.push(key)
    try {
      return { ok: true, value: await task() }
    } catch (error) {
      return { ok: false, error: error?.message ?? String(error) }
    }
  })
  currentProps = {
    t: translator(zh),
    snap: scenarioSnap([]),
    sessionId: 's1',
    call,
    run,
    busy: {},
    ...options.props,
  }
  function render() {
    cursor = 0
    tree = ScenariosPane(currentProps)
  }
  render()
  return {
    tree: () => tree,
    setProps(next) {
      currentProps = { ...currentProps, ...next }
      render()
    },
    calls,
    runKeys,
  }
}

function findInput(tree) {
  const nodes = []
  collectNodes(tree, nodes)
  return nodes.find(node => node.type === 'input')
}

function findButtonIn(container, label) {
  return findButton(container.tree(), label)
}

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

test('scenario save form validates names, mentions pending changes, and trims the saved name', async () => {
  const mounted = mountScenarios({
    props: { snap: scenarioSnap([], { hasPending: true }) },
  })
  assert.equal(findInput(mounted.tree()), undefined)
  assert.equal(findButtonIn(mounted, '保存当前为场景').props.disabled, false)
  await findButtonIn(mounted, '保存当前为场景').props.onClick()
  let tree = mounted.tree()
  assert.ok(findInput(tree))
  assert.match(textOf(tree), /当前有尚未生效的修改/)
  assert.equal(findButtonIn(mounted, '保存当前为场景').props.disabled, true)
  assert.equal(findButtonIn(mounted, '保存场景').props.disabled, false)

  await findButtonIn(mounted, '保存场景').props.onClick()
  tree = mounted.tree()
  assert.match(textOf(tree), /请填写场景名称/)
  assert.equal(mounted.calls.length, 0)

  findInput(tree).props.onChange({ target: { value: '  研究  ' } })
  assert.equal(findInput(mounted.tree()).props.value, '  研究  ')
  await findButtonIn(mounted, '保存场景').props.onClick()
  assert.deepEqual(plain(mounted.calls), [{
    method: 'saveScenario', payload: { sessionId: 's1', name: '研究' },
  }])
  assert.equal(mounted.runKeys[0], 'scenario-save')
  assert.equal(findInput(mounted.tree()), undefined)
})

test('scenario forms reject duplicate names without sending a request', async () => {
  const scenario = {
    id: 'scene-alpha', name: 'Alpha',
    counts: {
      disabledTools: 0, disabledSkills: 0, promptOverrides: 0,
      promptDisabled: 0, customSections: 0, customOrder: false,
    },
  }
  const mounted = mountScenarios({ props: { snap: scenarioSnap([scenario]) } })
  await findButtonIn(mounted, '保存当前为场景').props.onClick()
  findInput(mounted.tree()).props.onChange({ target: { value: ' alpha ' } })
  await findButtonIn(mounted, '保存场景').props.onClick()
  assert.match(textOf(mounted.tree()), /已存在同名场景/)
  assert.equal(mounted.calls.length, 0)
})

test('scenario rename form reuses the current name and submits the trimmed new name', async () => {
  const scenario = {
    id: 'scene-alpha', name: 'Alpha',
    counts: {
      disabledTools: 1, disabledSkills: 0, promptOverrides: 0,
      promptDisabled: 0, customSections: 0, customOrder: false,
    },
  }
  const mounted = mountScenarios({ props: { snap: scenarioSnap([scenario]) } })
  await findButtonIn(mounted, '重命名').props.onClick()
  let tree = mounted.tree()
  assert.match(textOf(tree), /重命名场景/)
  assert.equal(findInput(tree).props.value, 'Alpha')
  assert.equal(findButtonIn(mounted, '保存当前为场景').props.disabled, true)
  assert.equal(findButtonIn(mounted, '加载').props.disabled, true)

  findInput(tree).props.onChange({ target: { value: '  编码  ' } })
  await findButtonIn(mounted, '保存名称').props.onClick()
  assert.deepEqual(plain(mounted.calls), [{
    method: 'renameScenario',
    payload: { sessionId: 's1', scenarioId: 'scene-alpha', name: '编码' },
  }])
  assert.equal(mounted.runKeys[0], 'scenario-rename:scene-alpha')
  assert.equal(findInput(mounted.tree()), undefined)
})

test('scenario load confirmation can be cancelled and applies through the selected timing', async () => {
  const scenario = {
    id: 'scene-writing', name: '写代码',
    counts: {
      disabledTools: 2, disabledSkills: 1, promptOverrides: 1,
      promptDisabled: 0, customSections: 1, customOrder: true,
    },
  }
  const mounted = mountScenarios({
    props: { snap: scenarioSnap([scenario], { timing: 'next-turn', hasPending: true }) },
  })
  await findButtonIn(mounted, '加载').props.onClick()
  let tree = mounted.tree()
  assert.match(textOf(tree), /加载场景「写代码」？/)
  assert.match(textOf(tree), /会替换当前会话的工具、技能和系统提示配置/)
  assert.match(textOf(tree), /当前生效时机为“下个用户回合”/)
  assert.match(textOf(tree), /当前待生效修改也会被场景配置替换/)
  assert.match(textOf(tree), /包括当前已关闭的/)
  assert.match(textOf(tree), /不会改动分组定义/)
  assert.equal(findButton(tree, '加载'), undefined)

  await findButtonIn(mounted, '取消').props.onClick()
  assert.equal(findButtonIn(mounted, '确认加载'), undefined)
  assert.ok(findButtonIn(mounted, '加载'))

  await findButtonIn(mounted, '加载').props.onClick()
  await findButtonIn(mounted, '确认加载').props.onClick()
  assert.deepEqual(plain(mounted.calls), [{
    method: 'applyScenario', payload: { sessionId: 's1', scenarioId: 'scene-writing' },
  }])
  assert.equal(mounted.runKeys[0], 'scenario-load:scene-writing')
  assert.equal(findButtonIn(mounted, '确认加载'), undefined)
})

test('scenario update and delete actions use their own confirmations and requests', async () => {
  const scenario = {
    id: 'scene-alpha', name: 'Alpha',
    counts: {
      disabledTools: 1, disabledSkills: 0, promptOverrides: 0,
      promptDisabled: 0, customSections: 0, customOrder: false,
    },
  }
  const mounted = mountScenarios({
    props: { snap: scenarioSnap([scenario], { timing: 'next-turn', hasPending: true }) },
  })

  await findButtonIn(mounted, '更新为当前').props.onClick()
  let tree = mounted.tree()
  assert.match(textOf(tree), /用当前配置更新场景「Alpha」？/)
  assert.match(textOf(tree), /不会改变当前会话和其他场景/)
  assert.match(textOf(tree), /当前会话的待生效修改也会一并用于更新该场景/)
  await findButtonIn(mounted, '确认更新').props.onClick()
  assert.deepEqual(plain(mounted.calls.at(-1)), {
    method: 'updateScenario', payload: { sessionId: 's1', scenarioId: 'scene-alpha' },
  })
  assert.equal(mounted.runKeys.at(-1), 'scenario-update:scene-alpha')

  await findButtonIn(mounted, '删除').props.onClick()
  tree = mounted.tree()
  assert.match(textOf(tree), /删除场景「Alpha」？/)
  assert.match(textOf(tree), /不会改变当前会话配置或其他场景/)
  await findButtonIn(mounted, '确认删除').props.onClick()
  assert.deepEqual(plain(mounted.calls.at(-1)), {
    method: 'deleteScenario', payload: { sessionId: 's1', scenarioId: 'scene-alpha' },
  })
  assert.equal(mounted.runKeys.at(-1), 'scenario-delete:scene-alpha')
})
