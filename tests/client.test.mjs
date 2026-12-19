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
    "    window.__CD_TEST_INTERNALS__ = { GroupManager, GroupEditor, ScenariosPane, AgentPresetCreator, AgentPane, zh, en }\n" + marker,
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

function mountAgentPresetCreator(options = {}) {
  const calls = []
  const runKeys = []
  const hooks = []
  let cursor = 0
  let tree
  const react = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { kind: 'state', value: typeof initial === 'function' ? initial() : initial }
      const set = (next) => {
        const value = typeof next === 'function' ? next(hooks[index].value) : next
        if (Object.is(value, hooks[index].value)) return
        hooks[index].value = value
        render()
      }
      return [hooks[index].value, set]
    },
    useEffect() {},
    useRef(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { kind: 'ref', current: initial }
      return hooks[index]
    },
    useCallback(fn) { return fn },
  }
  const { AgentPresetCreator, zh } = loadClient(react)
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
  const props = {
    t: translator(zh),
    sessionId: 's1',
    call: async (method, payload) => {
      if (options.recordCalls !== false) calls.push({ method, payload })
      return await call(method, payload)
    },
    run,
    disabled: false,
    ...options.props,
  }
  function render() {
    cursor = 0
    tree = AgentPresetCreator(props)
  }
  render()
  return { tree: () => tree, calls, runKeys }
}

function nodeById(tree, id) {
  const nodes = []
  collectNodes(tree, nodes)
  return nodes.find(node => node.props && node.props.id === id)
}

test('agent preset creator previews current controls and submits a fixed snapshot', async () => {
  const preview = {
    available: true,
    sourcePreset: { id: 'standard', name: 'Standard' },
    hasPending: true,
    counts: {
      disabledTools: 1, disabledSkills: 1, promptOverrides: 1,
      promptDisabled: 1, customSections: 1, customOrder: false,
    },
    suggestedId: 'deck-12345678',
    existingIds: ['standard'],
  }
  const created = {
    presetId: 'review-deck',
    name: '代码审查',
    description: '审查改动',
    packageName: 'dsh-context-deck-preset-review-deck',
    application: 'applied',
  }
  const mounted = mountAgentPresetCreator({
    call: async (method) => method === 'agentPresetPreview' ? preview : created,
  })
  let tree = mounted.tree()
  assert.match(textOf(tree), /Agent Preset/)
  const openButton = findButton(tree, '创建 Agent Preset…')
  assert.ok(openButton)
  assert.equal(openButton.props.disabled, false)
  await openButton.props.onClick()
  tree = mounted.tree()
  assert.deepEqual(plain(mounted.calls[0]), { method: 'agentPresetPreview', payload: { sessionId: 's1' } })
  assert.match(textOf(tree), /创建 Agent Preset/)
  assert.match(textOf(tree), /来源预设：Standard（standard）/)
  assert.match(textOf(tree), /关闭 1 个工具/)
  assert.match(textOf(tree), /关闭 1 个技能（不固化）/)
  assert.match(textOf(tree), /系统提示：改写 1 处 · 禁用 1 个区段 · 自定义 1 个区段/)
  assert.match(textOf(tree), /当前有尚未生效的修改/)
  assert.match(textOf(tree), /会原样复制来源预设的完整插件声明/)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-id').props.value, 'deck-12345678')
  assert.equal(nodeById(tree, 'cdeck-agentpreset-skills').props.checked, false)

  await findButton(tree, '生成并安装').props.onClick()
  tree = mounted.tree()
  assert.match(textOf(tree), /请填写 Agent Preset 名称/)
  assert.equal(mounted.calls.length, 1)

  nodeById(tree, 'cdeck-agentpreset-name').props.onChange({ target: { value: '  代码审查  ' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-id').props.onChange({ target: { value: 'standard' } })
  tree = mounted.tree()
  await findButton(tree, '生成并安装').props.onClick()
  tree = mounted.tree()
  assert.match(textOf(tree), /已有使用该 ID 的 Agent Preset/)
  assert.equal(mounted.calls.length, 1)

  nodeById(tree, 'cdeck-agentpreset-id').props.onChange({ target: { value: 'review-deck' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-description').props.onChange({ target: { value: ' 审查改动 ' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-skills').props.onChange({ target: { checked: true } })
  tree = mounted.tree()
  assert.match(textOf(tree), /关闭 1 个技能/)
  assert.doesNotMatch(textOf(tree), /（不固化）/)
  await findButton(tree, '生成并安装').props.onClick()
  tree = mounted.tree()
  assert.deepEqual(mounted.runKeys, ['agent-preset:create'])
  assert.deepEqual(plain(mounted.calls[1]), {
    method: 'createAgentPreset',
    payload: {
      sessionId: 's1', name: '代码审查', description: '审查改动',
      presetId: 'review-deck', includeSkills: true,
    },
  })
  assert.match(textOf(tree), /Agent Preset 已创建/)
  assert.match(textOf(tree), /已安装「代码审查」（review-deck）/)
  assert.match(textOf(tree), /请刷新页面/)
  assert.ok(findButton(tree, '完成'))
})

test('agent preset creator explains unavailable prerequisites without showing the form', async () => {
  const mounted = mountAgentPresetCreator({
    call: async () => ({ available: false, reason: 'no-agent-preset', message: 'not composed under a preset' }),
  })
  await findButton(mounted.tree(), '创建 Agent Preset…').props.onClick()
  let tree = mounted.tree()
  assert.match(textOf(tree), /暂时无法创建 Agent Preset/)
  assert.match(textOf(tree), /当前会话没有绑定 Agent Preset/)
  assert.equal(findButton(tree, '生成并安装'), undefined)
  await findButton(tree, '关闭').props.onClick()
  tree = mounted.tree()
  assert.ok(findButton(tree, '创建 Agent Preset…'))
})

test('agent preset creator reports a restart-required installation instead of claiming immediate availability', async () => {
  const preview = {
    available: true,
    sourcePreset: { id: 'standard', name: 'Standard' },
    counts: {
      disabledTools: 0, disabledSkills: 0, promptOverrides: 0,
      promptDisabled: 0, customSections: 0, customOrder: false,
    },
    suggestedId: 'deck-restart',
    existingIds: ['standard'],
  }
  const mounted = mountAgentPresetCreator({
    call: async (method) => method === 'agentPresetPreview'
      ? preview
      : { presetId: 'deck-restart', name: 'Restart Review', application: 'restart-required', restartReason: 'no-hmr' },
  })
  await findButton(mounted.tree(), '创建 Agent Preset…').props.onClick()
  let tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-name').props.onChange({ target: { value: 'Restart Review' } })
  tree = mounted.tree()
  await findButton(tree, '生成并安装').props.onClick()
  tree = mounted.tree()
  assert.match(textOf(tree), /需要重启 DSH/)
  assert.doesNotMatch(textOf(tree), /请在新会话的模式选择器中选择它/)
})

function nodesWithProp(tree, attr, value) {
  const nodes = []
  collectNodes(tree, nodes)
  return nodes.filter(node => node.props && node.props[attr] === value)
}

function findFieldControl(tree, featureId, fieldKey, extra = {}) {
  const nodes = []
  collectNodes(tree, nodes)
  return nodes.find(node => node.props
    && node.props['data-feature'] === featureId
    && node.props['data-field'] === fieldKey
    && (node.type === 'input' || node.type === 'select' || node.type === 'textarea')
    && Object.entries(extra).every(([key, value]) => node.props[key] === value))
}

function findToolCheckbox(tree, name) {
  return nodesWithProp(tree, 'data-tool', name).find(node => node.type === 'input')
}

function findSkillCheckbox(tree, name) {
  return nodesWithProp(tree, 'data-skill', name).find(node => node.type === 'input')
}

function mountAgentPane(options = {}) {
  const calls = []
  const cells = []
  let cursor = 0
  let tree = null
  let currentProps
  const pendingEffects = []
  let rendering = false
  let scheduled = false

  const react = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children }
    },
    useState(initial) {
      const index = cursor++
      if (cells[index] === undefined) {
        cells[index] = { kind: 'state', value: typeof initial === 'function' ? initial() : initial }
      }
      const cell = cells[index]
      const set = (next) => {
        const value = typeof next === 'function' ? next(cell.value) : next
        if (Object.is(value, cell.value)) return
        cell.value = value
        if (rendering) {
          scheduled = true
          return
        }
        render()
      }
      return [cell.value, set]
    },
    useEffect(effect, deps) {
      const index = cursor++
      let cell = cells[index]
      if (cell === undefined) {
        cell = cells[index] = { kind: 'effect', deps, cleanup: undefined }
        pendingEffects.push({ index, effect })
        return
      }
      const previous = cell.deps
      const changed = deps === undefined || previous === undefined || deps.length !== previous.length
        || deps.some((dep, i) => !Object.is(dep, previous[i]))
      cell.deps = deps
      if (changed) pendingEffects.push({ index, effect })
    },
    useRef(initial) {
      const index = cursor++
      if (cells[index] === undefined) cells[index] = { kind: 'ref', current: initial }
      return cells[index]
    },
    useCallback(fn) { return fn },
  }
  const { AgentPane, zh } = loadClient(react)
  const call = async (method, payload) => {
    calls.push({ method, payload: payload === undefined ? payload : JSON.parse(JSON.stringify(payload)) })
    if (options.call) return await options.call(method, payload)
    return {}
  }
  currentProps = { t: translator(zh), sessionId: 's1', call, ...options.props }

  function render() {
    if (rendering) {
      scheduled = true
      return
    }
    rendering = true
    cursor = 0
    try {
      tree = AgentPane(currentProps)
    } finally {
      rendering = false
      cursor = 0
    }
    if (scheduled) {
      scheduled = false
      render()
    }
  }
  render()

  async function settle(rounds = 30) {
    for (let i = 0; i < rounds; i += 1) {
      while (pendingEffects.length > 0) {
        const entry = pendingEffects.shift()
        const cell = cells[entry.index]
        if (cell && typeof cell.cleanup === 'function') {
          try { cell.cleanup() } catch { /* ignore cleanup failures */ }
        }
        let cleanup
        try { cleanup = entry.effect() } catch { cleanup = undefined }
        if (cell) cell.cleanup = cleanup
      }
      if (scheduled) {
        scheduled = false
        render()
      }
      await Promise.resolve()
    }
  }

  return {
    tree: () => tree,
    settle,
    calls,
    setProps(next) {
      currentProps = { ...currentProps, ...next }
      render()
    },
  }
}

function makePresetWorkspace(overrides = {}) {
  return {
    available: true,
    canInstall: true,
    sessionAvailable: true,
    currentPresetId: 'standard',
    suggestedPresetId: 'deck-new',
    presets: [
      { id: 'standard', name: 'Standard' },
      { id: 'worker', name: 'Worker' },
      { id: 'reviewer', name: 'Reviewer' },
      { id: 'broken-one', name: 'Broken', broken: 'activation failed' },
    ],
    catalog: {
      version: 1,
      categories: [
        { id: 'tools', titleKey: 'agentCategoryTools' },
        { id: 'delegation', titleKey: 'agentCategoryDelegation' },
      ],
      groups: {
        delegation: { id: 'delegation', name: 'cordis:group', group: true, isolate: { workflowEngine: true } },
      },
      features: [
        {
          id: 'tool-bash', category: 'tools', match: { name: '@deepseek-ai/dsh-tool-bash' },
          template: { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' },
          titleKey: 'agentFeatureBashTitle', descriptionKey: 'agentFeatureBashDesc', tools: ['bash'],
          fields: [{ key: 'enableRunInBackground', type: 'boolean' }],
        },
        {
          id: 'tool-fs', category: 'tools', match: { name: '@deepseek-ai/dsh-tool-fs' },
          template: { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
          titleKey: 'agentFeatureFsTitle', descriptionKey: 'agentFeatureFsDesc',
          tools: ['read', 'write', 'edit', 'apply_patch', 'read_image'],
          fields: [
            { key: 'read', type: 'boolean' }, { key: 'readImage', type: 'boolean' },
            { key: 'write', type: 'boolean' }, { key: 'edit', type: 'boolean' },
            { key: 'applyPatch', type: 'boolean' },
          ],
        },
        {
          id: 'tool-subagent', category: 'delegation', group: 'delegation', multiple: true,
          match: { name: '@deepseek-ai/dsh-tool-subagent', excludeIds: ['tool-subagent-fork'] },
          template: {
            id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent',
            config: { provider: 'spawn', toolName: 'subagent', modelSelection: true, modelDiscovery: true },
          },
          titleKey: 'agentFeatureSubagentTitle', descriptionKey: 'agentFeatureSubagentDesc', tools: ['subagent'],
          fields: [
            { key: 'provider', type: 'text' }, { key: 'toolName', type: 'text' },
            { key: 'agentPreset', type: 'preset' }, { key: 'allowedAgentPresets', type: 'preset-list' },
            { key: 'modelSelection', type: 'boolean' }, { key: 'modelDiscovery', type: 'boolean' },
            { key: 'maxDepth', type: 'text' },
          ],
        },
        {
          id: 'tool-subagent-fork', category: 'delegation', group: 'delegation', multiple: true,
          match: { name: '@deepseek-ai/dsh-tool-subagent', ids: ['tool-subagent-fork'] },
          template: {
            id: 'tool-subagent-fork', name: '@deepseek-ai/dsh-tool-subagent',
            config: { provider: 'fork', toolName: 'subagent_fork' },
          },
          titleKey: 'agentFeatureSubagentForkTitle', descriptionKey: 'agentFeatureSubagentForkDesc',
          tools: ['subagent_fork'],
          fields: [
            { key: 'provider', type: 'text' }, { key: 'toolName', type: 'text' },
            { key: 'modelSelection', type: 'boolean' }, { key: 'modelDiscovery', type: 'boolean' },
            { key: 'maxDepth', type: 'text' },
          ],
        },
      ],
    },
    tools: ['bash', 'read', 'write', 'subagent', 'run_code', 'custom-tool'],
    skills: ['filesystem', 'review'],
    assets: {
      toolPresets: [{ id: 'tool-preset-1', name: 'Baseline tools', members: ['read', 'bash'] }],
      skillPresets: [{ id: 'skill-preset-1', name: 'Core skills', members: ['filesystem'] }],
    },
    scenarios: [
      {
        id: 'scene-full', name: '写代码', kind: 'full',
        config: { disabledTools: ['write'], disabledSkills: [], prompt: { overrides: {}, disabled: [], custom: [], order: null } },
      },
      {
        id: 'scene-prompt', name: '提示预设', kind: 'prompt',
        config: { disabledTools: [], disabledSkills: [], prompt: { overrides: { a: 'b' }, disabled: [], custom: [], order: null } },
      },
    ],
    currentPrompt: { overrides: {}, disabled: ['x'], custom: [], order: null },
    ...overrides,
  }
}

function makeBlankSource(overrides = {}) {
  return {
    suggestedPresetId: 'deck-new',
    promptSource: 'empty',
    warnings: [],
    availableTools: ['bash', 'read', 'custom-tool'],
    availableSkills: ['filesystem'],
    draft: {
      format: 2,
      presetId: 'deck-new',
      name: '',
      description: '',
      plugins: [],
      allowedTools: [],
      allowedSkills: [],
      prompt: { overrides: {}, disabled: [], custom: [], order: null },
      source: { kind: 'blank' },
    },
    ...overrides,
  }
}

function makeTemplateWorkspace(scenarios) {
  const base = makePresetWorkspace()
  return makePresetWorkspace({
    catalog: {
      ...base.catalog,
      categories: [
        ...base.catalog.categories,
        { id: 'identity', titleKey: 'agentCategoryIdentity' },
        { id: 'skills', titleKey: 'agentCategorySkills' },
      ],
      features: [
        ...base.catalog.features,
        {
          id: 'persona', category: 'identity', match: { name: '@deepseek-ai/dsh-persona' },
          template: { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Template persona.' } },
          titleKey: 'agentFeaturePersonaTitle', descriptionKey: 'agentFeaturePersonaDesc',
          fields: [{ key: 'prefix', type: 'textarea' }],
        },
        {
          id: 'tool-fs-search', category: 'tools', match: { name: '@deepseek-ai/dsh-tool-fs-search' },
          template: { id: 'tool-fs-search', name: '@deepseek-ai/dsh-tool-fs-search' },
          titleKey: 'agentFeatureFsSearchTitle', descriptionKey: 'agentFeatureFsSearchDesc',
          tools: ['glob', 'grep'], fields: [],
        },
        {
          id: 'skill-filesystem', category: 'skills', match: { name: '@deepseek-ai/dsh-skill-filesystem' },
          template: { id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem' },
          titleKey: 'agentFeatureSkillFilesystemTitle', descriptionKey: 'agentFeatureSkillFilesystemDesc',
          tools: [], fields: [],
        },
      ],
    },
    scenarios,
  })
}

test('scenario pane no longer embeds the legacy Agent Preset creator card', () => {
  const { ScenariosPane } = loadClient()
  const tree = renderScenarios(ScenariosPane)
  assert.equal(findButton(tree, '创建 Agent Preset…'), undefined)
  assert.doesNotMatch(textOf(tree), /Agent Preset/)
})

test('bound prompt scenarios show an Agent prompt badge and a disabled delete action', async () => {
  const scenario = {
    id: 'scene-bound', name: '审查提示', kind: 'prompt', boundPresetId: 'review-deck',
    counts: {
      disabledTools: 0, disabledSkills: 0, promptOverrides: 2,
      promptDisabled: 0, customSections: 0, customOrder: false,
    },
  }
  const mounted = mountScenarios({ props: { snap: scenarioSnap([scenario]) } })
  const tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /Agent 提示策略 \/ 绑定 review-deck/)
  assert.match(text, /不能单独删除/)
  const remove = findButton(tree, '删除')
  assert.equal(remove.props.disabled, true)
  assert.equal(findButton(tree, '加载').props.disabled, false)
  assert.equal(findButton(tree, '更新为当前').props.disabled, false)
  assert.equal(findButton(tree, '重命名').props.disabled, false)

  await findButton(tree, '加载').props.onClick()
  const confirmText = textOf(mounted.tree())
  assert.match(confirmText, /只替换系统提示设置/)
})

test('agent pane reports unavailable workspaces and disabled installs without blocking editing', async () => {
  const unavailable = mountAgentPane({
    call: async method => method === 'agentPresetWorkspace'
      ? { available: false, reason: 'agent-preset-service-unavailable', canInstall: false, sessionAvailable: true, presets: [], catalog: {}, tools: [], skills: [], assets: {}, scenarios: [] }
      : {},
  })
  await unavailable.settle()
  let text = textOf(unavailable.tree())
  assert.match(text, /暂时无法使用 Agent 预设创建器/)
  assert.match(text, /当前运行环境没有可用的 Agent Preset 服务/)

  const noInstall = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace({ canInstall: false })
      if (method === 'agentPresetSource') return makeBlankSource()
      throw new Error('unexpected call: ' + method)
    },
  })
  await noInstall.settle()
  await findButton(noInstall.tree(), '空白创建').props.onClick()
  await noInstall.settle()
  const tree = noInstall.tree()
  text = textOf(tree)
  assert.match(text, /无法直接安装/)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-save').props.disabled, true)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-v2-name').props.disabled, false)
})

test('agent pane builds a preset from blank with a subagent feature and saves through createAgentPresetV2', async () => {
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') return makeBlankSource()
      if (method === 'createAgentPresetV2') {
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  let tree = mounted.tree()
  assert.deepEqual(plain(mounted.calls[0]), {
    method: 'agentPresetWorkspace', payload: { sessionId: 's1' },
  })
  await findButton(tree, '空白创建').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.deepEqual(plain(mounted.calls[1]), {
    method: 'agentPresetSource', payload: { sessionId: 's1', source: { kind: 'blank' } },
  })
  assert.equal(nodeById(tree, 'cdeck-agentpreset-v2-id').props.value, 'deck-new')
  assert.doesNotMatch(textOf(tree), /run_code/)
  assert.ok(findToolCheckbox(tree, 'custom-tool'))

  assert.equal(mounted.calls.filter(call => call.method === 'createAgentPresetV2').length, 0)
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.match(textOf(tree), /请填写 Agent Preset 名称/)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-save-error').props.role, 'alert')
  assert.equal((textOf(tree).match(/请填写 Agent Preset 名称/g) || []).length, 1)
  assert.equal(mounted.calls.filter(call => call.method === 'createAgentPresetV2').length, 0)

  nodeById(tree, 'cdeck-agentpreset-v2-id').props.onChange({ target: { value: 'Bad_ID' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '  代码审查  ' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.match(textOf(tree), /预设 ID 只能包含小写字母、数字和连字符/)
  assert.ok(nodeById(tree, 'cdeck-agentpreset-save-error'))
  assert.equal(mounted.calls.filter(call => call.method === 'createAgentPresetV2').length, 0)

  nodeById(tree, 'cdeck-agentpreset-v2-id').props.onChange({ target: { value: 'code-review' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-v2-description').props.onChange({ target: { value: ' 审查改动 ' } })
  tree = mounted.tree()

  findToolCheckbox(tree, 'bash').props.onChange({ target: { checked: true } })
  tree = mounted.tree()
  assert.equal(findToolCheckbox(tree, 'bash').props.checked, true)
  findSkillCheckbox(tree, 'filesystem').props.onChange({ target: { checked: true } })
  tree = mounted.tree()
  assert.equal(findSkillCheckbox(tree, 'filesystem').props.checked, true)

  nodeById(tree, 'cdeck-add-feature-delegation').props.onChange({ target: { value: 'tool-subagent' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-add-feature-apply-delegation').props.onClick()
  tree = mounted.tree()
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-subagent').length, 1)
  assert.ok(nodesWithProp(tree, 'data-add-instance', 'tool-subagent').length > 0)
  assert.equal(findToolCheckbox(tree, 'subagent').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'list_subagent_models').props.checked, true)

  const presetSelect = findFieldControl(tree, 'tool-subagent', 'agentPreset')
  assert.equal(presetSelect.type, 'select')
  assert.equal(presetSelect.props.value, '')
  presetSelect.props.onChange({ target: { value: 'worker' } })
  tree = mounted.tree()
  assert.equal(findFieldControl(tree, 'tool-subagent', 'agentPreset').props.value, 'worker')

  const allowedBox = findFieldControl(tree, 'tool-subagent', 'allowedAgentPresets', { 'data-preset-id': 'reviewer' })
  assert.equal(allowedBox.props.checked, false)
  allowedBox.props.onChange({ target: { checked: true } })
  tree = mounted.tree()
  assert.equal(findFieldControl(tree, 'tool-subagent', 'allowedAgentPresets', { 'data-preset-id': 'reviewer' }).props.checked, true)

  const provider = findFieldControl(tree, 'tool-subagent', 'provider')
  assert.equal(provider.props.value, 'spawn')
  provider.props.onChange({ target: { value: 'spawn-worker' } })
  tree = mounted.tree()
  assert.equal(findFieldControl(tree, 'tool-subagent', 'provider').props.value, 'spawn-worker')

  const discovery = findFieldControl(tree, 'tool-subagent', 'modelDiscovery')
  assert.equal(discovery.props.checked, true)
  discovery.props.onChange({ target: { checked: false } })
  tree = mounted.tree()
  assert.equal(findToolCheckbox(tree, 'list_subagent_models'), undefined)
  findFieldControl(tree, 'tool-subagent', 'modelDiscovery').props.onChange({ target: { checked: true } })
  tree = mounted.tree()
  assert.equal(findToolCheckbox(tree, 'list_subagent_models').props.checked, true)

  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  const createCalls = mounted.calls.filter(call => call.method === 'createAgentPresetV2')
  assert.equal(createCalls.length, 1)
  const sent = createCalls[0].payload.draft
  assert.equal(sent.presetId, 'code-review')
  assert.equal(sent.name, '代码审查')
  assert.equal(sent.description, '审查改动')
  assert.deepEqual(sent.allowedTools, ['bash', 'list_subagent_models', 'subagent'])
  assert.deepEqual(sent.allowedSkills, ['filesystem'])
  assert.deepEqual(sent.source, { kind: 'blank' })
  assert.deepEqual(sent.prompt, { overrides: {}, disabled: [], custom: [], order: null })
  const group = sent.plugins.find(entry => entry.id === 'delegation')
  assert.ok(group)
  assert.equal(group.name, 'cordis:group')
  assert.equal(group.group, true)
  assert.deepEqual(group.isolate, { workflowEngine: true })
  const subagent = group.config.find(entry => entry.id === 'tool-subagent')
  assert.ok(subagent)
  assert.equal(subagent.name, '@deepseek-ai/dsh-tool-subagent')
  assert.equal(subagent.config.agentPreset, 'worker')
  assert.deepEqual(subagent.config.allowedAgentPresets, ['reviewer'])
  assert.equal(subagent.config.provider, 'spawn-worker')
  assert.equal(subagent.config.toolName, 'subagent')
  assert.equal(subagent.config.modelDiscovery, true)

  tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /Agent 预设已创建/)
  assert.match(text, /代码审查/)
  assert.match(text, /dsh-context-deck-preset-code-review/)
  assert.match(text, /可用工具：3 个、可用技能：1 个及默认提示已随预设保存/)
  assert.doesNotMatch(text, /提示场景/)
  assert.match(text, /当前会话未切换/)
  assert.match(text, /请在新会话的模式选择器中选择该预设/)
  assert.ok(findButton(tree, '新建另一个'))
})

test('agent pane imports a scenario into configured tools, feature fields, prompt, and synced YAML', async () => {
  const prompt = {
    overrides: { core: { text: 'Scene prompt.', interpolate: false } },
    disabled: [], custom: [], order: null,
  }
  const workspace = makePresetWorkspace({
    scenarios: [{
      id: 'scene-full', name: '写代码', kind: 'full',
      config: { disabledTools: ['write'], disabledSkills: ['review'], prompt },
    }],
  })
  let submitted = null
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return workspace
      if (method === 'agentPresetSource') return makeBlankSource()
      if (method === 'agentPresetConfigYaml') {
        const lines = payload.draft.allowedTools.map(name => `  - ${name}`).join('\n')
        return { yaml: `allowedTools:\n${lines}\n` }
      }
      if (method === 'createAgentPresetV2') {
        submitted = payload.draft
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  let text = textOf(tree)
  assert.ok(text.indexOf('从场景导入配置') < text.indexOf('功能与插件组合'))
  assert.ok(text.indexOf('从场景导入配置') < text.indexOf('预设可用的工具与技能'))

  nodeById(tree, 'cdeck-agentpreset-scenario').props.onChange({ target: { value: 'scene-full' } })
  tree = mounted.tree()
  assert.ok(nodeById(tree, 'cdeck-agentpreset-scenario-legacy-hint'))
  assert.match(textOf(tree), /该场景由旧版本保存/)
  await nodeById(tree, 'cdeck-agentpreset-scenario-all').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  text = textOf(tree)
  assert.match(text, /已从场景「写代码」导入工具、技能和提示配置/)
  assert.equal(findToolCheckbox(tree, 'write').props.checked, false)
  assert.equal(findToolCheckbox(tree, 'read').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'bash').props.checked, true)
  assert.equal(findSkillCheckbox(tree, 'review').props.checked, false)
  assert.equal(findSkillCheckbox(tree, 'filesystem').props.checked, true)
  // Blank source auto-builds known feature cards from the imported tools.
  assert.ok(nodesWithProp(tree, 'data-feature-id', 'tool-fs').length > 0)
  assert.ok(nodesWithProp(tree, 'data-feature-id', 'tool-bash').length > 0)
  assert.equal(findFieldControl(tree, 'tool-fs', 'read').props.checked, true)
  assert.equal(findFieldControl(tree, 'tool-fs', 'readImage').props.checked, true)
  assert.equal(findFieldControl(tree, 'tool-fs', 'write').props.checked, false)
  assert.match(text, /提示来源：已加载场景/)
  // Field descriptions are visible beside their controls.
  assert.ok(nodesWithProp(tree, 'data-field-desc', 'write').length > 0)
  assert.match(text, /启用文件写入工具 write。/)

  // Manual tool toggles keep mapped feature fields consistent.
  findToolCheckbox(tree, 'read').props.onChange({ target: { checked: false } })
  tree = mounted.tree()
  assert.equal(findFieldControl(tree, 'tool-fs', 'read').props.checked, false)

  // Opening YAML renders the current capability and composition.
  await nodeById(tree, 'cdeck-agentpreset-yaml-toggle').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  const yaml = nodeById(tree, 'cdeck-agentpreset-yaml-text').props.value
  assert.match(yaml, /^allowedTools:$/m)
  assert.match(yaml, /^  - bash$/m)
  assert.doesNotMatch(yaml, /^  - write$/m)
  assert.doesNotMatch(yaml, /^  - read$/m)

  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '场景配置' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  assert.ok(submitted)
  assert.equal(submitted.allowedTools.includes('write'), false)
  assert.equal(submitted.allowedTools.includes('read'), false)
  assert.equal(submitted.allowedTools.includes('bash'), true)
  assert.deepEqual([...submitted.allowedSkills], ['filesystem'])
  assert.equal(submitted.prompt.overrides.core.text, 'Scene prompt.')
  assert.ok(submitted.plugins.some(entry => entry.id === 'tool-fs' && entry.config.write === false))
  assert.ok(submitted.plugins.some(entry => entry.id === 'tool-fs' && entry.config.read === false))
})

test('agent pane rebuilds feature composition and exact tool switches from a scenario template', async () => {
  const prompt = {
    overrides: { core: { text: 'Template prompt.', interpolate: false } },
    disabled: [], custom: [], order: null,
  }
  const template = {
    version: 1,
    plugins: [
      { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Template persona.' } },
      { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' },
      { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
      { id: 'tool-fs-search', name: '@deepseek-ai/dsh-tool-fs-search' },
      { id: 'custom-plugin', name: '@example/custom-plugin', config: { flag: true } },
    ],
    allowedTools: ['glob', 'read', 'write', 'run_code'],
    allowedSkills: ['filesystem'],
  }
  const workspace = makeTemplateWorkspace([{
    id: 'scene-template', name: '完整模板', kind: 'full',
    config: { disabledTools: ['bash', 'edit'], disabledSkills: ['review'], prompt },
    template,
  }])
  let submitted = null
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return workspace
      if (method === 'agentPresetSource') return makeBlankSource()
      if (method === 'createAgentPresetV2') {
        submitted = payload.draft
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-scenario').props.onChange({ target: { value: 'scene-template' } })
  tree = mounted.tree()
  assert.equal(nodeById(tree, 'cdeck-agentpreset-scenario-legacy-hint'), undefined)
  await nodeById(tree, 'cdeck-agentpreset-scenario-all').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /已从场景「完整模板」导入工具、技能和提示配置/)
  assert.equal(findToolCheckbox(tree, 'read').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'write').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'glob').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'grep').props.checked, false)
  assert.equal(findToolCheckbox(tree, 'bash').props.checked, false)
  assert.equal(findToolCheckbox(tree, 'edit').props.checked, false)
  assert.equal(findSkillCheckbox(tree, 'filesystem').props.checked, true)
  assert.equal(findSkillCheckbox(tree, 'review').props.checked, false)
  // Non-tool features and disabled tool features come from the template.
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'persona').length, 1)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-fs-search').length, 1)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-bash').length, 1)
  assert.equal(findFieldControl(tree, 'persona', 'prefix').props.value, 'Template persona.')
  assert.equal(findFieldControl(tree, 'tool-fs', 'read').props.checked, true)
  assert.equal(findFieldControl(tree, 'tool-fs', 'write').props.checked, true)
  assert.equal(findFieldControl(tree, 'tool-fs', 'readImage').props.checked, false)
  assert.equal(findFieldControl(tree, 'tool-fs', 'edit').props.checked, false)
  assert.equal(findFieldControl(tree, 'tool-fs', 'applyPatch').props.checked, false)
  assert.match(text, /已启用工具：read, write/)
  assert.match(text, /提供的工具均未启用：bash/)
  assert.match(text, /已启用工具：glob · 未启用：grep/)
  assert.match(text, /提示来源：已加载场景/)

  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '模板预设' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  assert.ok(submitted)
  assert.deepEqual([...submitted.allowedTools], ['glob', 'read', 'write'])
  assert.deepEqual([...submitted.allowedSkills], ['filesystem'])
  assert.equal(submitted.prompt.overrides.core.text, 'Template prompt.')
  assert.ok(submitted.plugins.some(entry => entry.id === 'custom-plugin'))
  assert.ok(submitted.plugins.some(entry => entry.id === 'persona'))
  assert.ok(submitted.plugins.some(entry => entry.id === 'tool-bash'))
})

test('agent pane merges template tool features and adds skill discovery for partial imports', async () => {
  const prompt = {
    overrides: { core: { text: 'Template prompt.', interpolate: false } },
    disabled: [], custom: [], order: null,
  }
  const template = {
    version: 1,
    plugins: [
      { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Template persona.' } },
      { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
      { id: 'tool-fs-search', name: '@deepseek-ai/dsh-tool-fs-search' },
      { id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem' },
      { id: 'template-only-plugin', name: '@example/template-only' },
    ],
    allowedTools: ['glob', 'read'],
    allowedSkills: ['filesystem'],
  }
  const workspace = makeTemplateWorkspace([{
    id: 'scene-template', name: '模板', kind: 'full',
    config: { disabledTools: [], disabledSkills: [], prompt },
    template,
  }])
  const sourceDraft = {
    format: 2,
    presetId: 'deck-copy',
    name: 'Copied',
    description: '',
    plugins: [
      { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Old persona.' } },
      { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' },
      { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
      { id: 'custom-current', name: '@example/current' },
    ],
    allowedTools: ['bash', 'read', 'write'],
    allowedSkills: [],
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
    source: { kind: 'preset', presetId: 'standard' },
  }
  let submitted = null
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return workspace
      if (method === 'agentPresetSource') {
        return {
          suggestedPresetId: 'deck-copy', promptSource: 'empty', warnings: [],
          availableTools: ['bash', 'read', 'write'], availableSkills: [],
          draft: sourceDraft,
        }
      }
      if (method === 'createAgentPresetV2') {
        submitted = payload.draft
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '从当前会话复制').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-scenario').props.onChange({ target: { value: 'scene-template' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-scenario-tools').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-bash').length, 0)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-fs-search').length, 1)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-fs').length, 1)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'persona').length, 1)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'skill-filesystem').length, 0)
  assert.equal(findFieldControl(tree, 'persona', 'prefix').props.value, 'Old persona.')
  assert.equal(findToolCheckbox(tree, 'glob').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'read').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'write').props.checked, false)
  assert.equal(findToolCheckbox(tree, 'bash').props.checked, false)
  assert.equal(findFieldControl(tree, 'tool-fs', 'write').props.checked, false)
  assert.match(textOf(tree), /已启用工具：glob · 未启用：grep/)

  await nodeById(tree, 'cdeck-agentpreset-scenario-skills').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'skill-filesystem').length, 1)
  assert.equal(findSkillCheckbox(tree, 'filesystem').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'bash').props.checked, false)

  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '局部导入' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  assert.ok(submitted)
  assert.deepEqual([...submitted.allowedTools], ['glob', 'read'])
  assert.deepEqual([...submitted.allowedSkills], ['filesystem'])
  assert.ok(submitted.plugins.some(entry => entry.id === 'custom-current'))
  assert.ok(submitted.plugins.some(entry => entry.id === 'persona' && entry.config.prefix === 'Old persona.'))
  assert.equal(submitted.plugins.some(entry => entry.id === 'tool-bash'), false)
  assert.ok(submitted.plugins.some(entry => entry.id === 'tool-fs-search'))
  assert.ok(submitted.plugins.some(entry => entry.id === 'skill-filesystem'))
  assert.equal(submitted.plugins.some(entry => entry.id === 'template-only-plugin'), false)
})

test('agent pane shows create failures next to the save button and clears them on edit', async () => {
  const mounted = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') return makeBlankSource()
      if (method === 'createAgentPresetV2') throw new Error('install exploded')
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '失败测试' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  const alert = nodeById(tree, 'cdeck-agentpreset-save-error')
  assert.ok(alert)
  assert.equal(alert.props.role, 'alert')
  assert.equal(alert.props.tabIndex, -1)
  assert.match(textOf(alert), /install exploded/)
  assert.equal((textOf(tree).match(/install exploded/g) || []).length, 1)
  // Editing the draft clears the stale submit error.
  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '再试一次' } })
  tree = mounted.tree()
  assert.equal(nodeById(tree, 'cdeck-agentpreset-save-error'), undefined)
})

test('agent pane reports a restart-required install and warns when an existing ID is taken', async () => {
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') return makeBlankSource()
      if (method === 'createAgentPresetV2') {
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'restart-required',
          warnings: ['restart pending'],
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-v2-id').props.onChange({ target: { value: 'standard' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: 'Restart Review' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.match(textOf(tree), /已有使用该 ID 的 Agent Preset/)
  assert.equal(mounted.calls.filter(call => call.method === 'createAgentPresetV2').length, 0)

  nodeById(tree, 'cdeck-agentpreset-v2-id').props.onChange({ target: { value: 'restart-review' } })
  tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /需要重启 DSH/)
  assert.match(text, /当前会话未切换/)
  assert.match(text, /restart pending/)
  assert.doesNotMatch(text, /请在新会话的模式选择器中选择该预设/)
  assert.ok(findButton(tree, '新建另一个'))
})

test('agent pane copies preset sources with warnings and keeps unknown rows untouched', async () => {
  const unknown = { id: 'custom-row', name: '@deepseek-ai/dsh-unknown', config: { nested: true } }
  const draft = {
    format: 2,
    presetId: 'deck-copy',
    name: 'Copied',
    description: '',
    plugins: [{ id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' }, unknown],
    allowedTools: ['bash'],
    allowedSkills: [],
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
    source: { kind: 'preset', presetId: 'standard' },
  }
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') {
        return {
          suggestedPresetId: 'deck-copy',
          promptSource: 'linked-scenario-missing',
          warnings: ['Prompt scenario for preset "standard" is missing'],
          availableTools: ['bash'],
          availableSkills: [],
          draft,
        }
      }
      if (method === 'createAgentPresetV2') {
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  let tree = mounted.tree()
  const sourceSelect = nodeById(tree, 'cdeck-agentpreset-source-preset')
  assert.ok(sourceSelect)
  const brokenOption = collectOptions(sourceSelect).find(node => node.props.value === 'broken-one')
  assert.equal(brokenOption.props.disabled, true)
  sourceSelect.props.onChange({ target: { value: 'standard' } })
  tree = mounted.tree()
  assert.equal(nodeById(tree, 'cdeck-agentpreset-source-preset-copy').props.disabled, false)
  await nodeById(tree, 'cdeck-agentpreset-source-preset-copy').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.deepEqual(plain(mounted.calls[1]), {
    method: 'agentPresetSource', payload: { sessionId: 's1', source: { kind: 'preset', presetId: 'standard' } },
  })
  let text = textOf(tree)
  assert.match(text, /Prompt scenario for preset "standard" is missing/)
  assert.match(text, /提示来源：已绑定的提示场景缺失/)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-v2-name').props.value, 'Copied')
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-bash').length, 1)
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'custom-row').length, 0)

  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  const sent = mounted.calls.find(call => call.method === 'createAgentPresetV2').payload.draft
  assert.deepEqual(sent.plugins[0], { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' })
  assert.deepEqual(sent.plugins[1], unknown)
  text = textOf(mounted.tree())
  assert.match(text, /Agent 预设已创建/)
})

function collectOptions(tree) {
  const nodes = []
  collectNodes(tree, nodes)
  return nodes.filter(node => node.type === 'option')
}

test('agent pane live-syncs full configuration YAML, applies edits, and keeps the editor open on failure', async () => {
  const bashEntry = { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' }
  const fsEntry = { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' }
  const draft = {
    format: 2,
    presetId: 'deck-yaml',
    name: 'YAML Deck',
    description: '',
    plugins: [bashEntry],
    allowedTools: ['bash'],
    allowedSkills: [],
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
    source: { kind: 'blank' },
  }
  let parseAttempts = 0
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') {
        return { suggestedPresetId: 'deck-yaml', promptSource: 'empty', warnings: [], availableTools: ['bash'], availableSkills: [], draft }
      }
      if (method === 'agentPresetConfigYaml') {
        const pluginLines = payload.draft.plugins.map(entry => `  - ${entry.id}`).join('\n')
        const toolLines = payload.draft.allowedTools.map(name => `  - ${name}`).join('\n')
        return {
          yaml: `presetId: "${payload.draft.presetId}"\nname: "${payload.draft.name}"\nallowedTools:\n${toolLines}\nplugins:\n${pluginLines}\n`,
        }
      }
      if (method === 'agentPresetParseConfigYaml') {
        parseAttempts += 1
        if (parseAttempts === 1) {
          return {
            draft: { ...draft, plugins: [bashEntry, fsEntry], allowedTools: ['bash', 'read', 'write'] },
            yaml: 'presetId: "deck-yaml"\n',
          }
        }
        throw new Error('configuration YAML has duplicate id "tool-bash"')
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  await nodeById(tree, 'cdeck-agentpreset-yaml-toggle').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  const composeCall = mounted.calls.find(call => call.method === 'agentPresetConfigYaml')
  assert.deepEqual(plain(composeCall.payload.draft.plugins), [bashEntry])
  assert.deepEqual(plain(composeCall.payload.draft.allowedTools), ['bash'])
  assert.deepEqual(plain(composeCall.payload.draft.prompt), draft.prompt)
  const yamlText = nodeById(tree, 'cdeck-agentpreset-yaml-text')
  assert.match(yamlText.props.value, /presetId: "deck-yaml"/)
  assert.match(yamlText.props.value, /tool-bash/)
  assert.match(yamlText.props.value, /^  - tool-bash$/m)
  assert.match(yamlText.props.value, /^allowedTools:$/m)

  // Structured changes while YAML is clean trigger a live re-sync.
  findToolCheckbox(tree, 'bash').props.onChange({ target: { checked: false } })
  await mounted.settle()
  tree = mounted.tree()
  const syncedCall = mounted.calls.filter(call => call.method === 'agentPresetConfigYaml').at(-1)
  assert.deepEqual(plain(syncedCall.payload.draft.allowedTools), [])
  const syncedYaml = nodeById(tree, 'cdeck-agentpreset-yaml-text').props.value
  assert.match(syncedYaml, /^allowedTools:$/m)
  assert.doesNotMatch(syncedYaml, /^  - bash$/m)
  assert.match(syncedYaml, /^plugins:$/m)

  // User edits mark the editor dirty and are not overwritten by sync.
  nodeById(tree, 'cdeck-agentpreset-yaml-text').props.onChange({ target: { value: 'presetId: "deck-yaml"\nname: "Edited"\n' } })
  await mounted.settle()
  tree = mounted.tree()
  assert.match(textOf(tree), /YAML 有尚未应用的修改/)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-yaml-text').props.value, 'presetId: "deck-yaml"\nname: "Edited"\n')

  await nodeById(tree, 'cdeck-agentpreset-yaml-apply').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.deepEqual(plain(mounted.calls.find(call => call.method === 'agentPresetParseConfigYaml').payload), {
    yaml: 'presetId: "deck-yaml"\nname: "Edited"\n',
  })
  // YAML stays open and re-syncs from the applied structured draft.
  await mounted.settle()
  tree = mounted.tree()
  assert.ok(nodeById(tree, 'cdeck-agentpreset-yaml-text'))
  assert.match(nodeById(tree, 'cdeck-agentpreset-yaml-text').props.value, /tool-fs/)
  assert.equal(findToolCheckbox(tree, 'bash').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'read').props.checked, true)
  assert.equal(findToolCheckbox(tree, 'write').props.checked, true)
  assert.match(textOf(tree), /已应用当前配置 YAML/)

  // Parse/validation failures keep the editor open.
  await nodeById(tree, 'cdeck-agentpreset-yaml-apply').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.match(textOf(tree), /解析 YAML 失败：configuration YAML has duplicate id "tool-bash"/)
  assert.ok(nodeById(tree, 'cdeck-agentpreset-yaml-text'))
})

test('agent pane removes feature instances, drops emptied known groups, and cleans up their tools', async () => {
  const draft = {
    format: 2,
    presetId: 'deck-remove',
    name: 'Remove Deck',
    description: '',
    plugins: [
      {
        id: 'delegation', name: 'cordis:group', group: true, isolate: { workflowEngine: true },
        config: [
          {
            id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent',
            config: { provider: 'spawn', toolName: 'subagent', modelDiscovery: true },
          },
        ],
      },
      { id: 'custom-row', name: '@deepseek-ai/dsh-unknown' },
    ],
    allowedTools: ['bash', 'list_subagent_models', 'subagent'],
    allowedSkills: [],
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
    source: { kind: 'blank' },
  }
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') {
        return { suggestedPresetId: 'deck-remove', promptSource: 'empty', warnings: [], availableTools: ['bash'], availableSkills: [], draft }
      }
      if (method === 'createAgentPresetV2') {
        return {
          presetId: payload.draft.presetId, name: payload.draft.name,
          packageName: 'dsh-context-deck-preset-' + payload.draft.presetId,
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  const remove = nodesWithProp(tree, 'data-remove-feature', 'tool-subagent')
    .find(node => node.type === 'button')
  assert.ok(remove)
  await remove.props.onClick()
  tree = mounted.tree()
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-subagent').length, 0)
  assert.equal(findToolCheckbox(tree, 'subagent').props.checked, false)

  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  const sent = mounted.calls.find(call => call.method === 'createAgentPresetV2').payload.draft
  assert.deepEqual(sent.plugins, [{ id: 'custom-row', name: '@deepseek-ai/dsh-unknown' }])
  assert.deepEqual(sent.allowedTools, ['bash'])
})

test('agent pane adds another multi-instance feature into the existing group with a unique id', async () => {
  const draft = {
    format: 2,
    presetId: 'deck-multi',
    name: 'Multi Deck',
    description: '',
    plugins: [
      {
        id: 'delegation', name: 'cordis:group', group: true, isolate: { workflowEngine: true },
        config: [
          {
            id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent',
            config: { provider: 'spawn', toolName: 'subagent', modelDiscovery: true },
          },
        ],
      },
    ],
    allowedTools: ['list_subagent_models', 'subagent'],
    allowedSkills: [],
    prompt: { overrides: {}, disabled: [], custom: [], order: null },
    source: { kind: 'blank' },
  }
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') {
        return { suggestedPresetId: 'deck-multi', promptSource: 'empty', warnings: [], availableTools: [], availableSkills: [], draft }
      }
      if (method === 'createAgentPresetV2') {
        return {
          presetId: payload.draft.presetId, name: payload.draft.name,
          packageName: 'pkg',
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  const addAnother = nodesWithProp(tree, 'data-add-instance', 'tool-subagent')
    .find(node => node.type === 'button')
  assert.ok(addAnother)
  await addAnother.props.onClick()
  tree = mounted.tree()
  assert.equal(nodesWithProp(tree, 'data-feature-id', 'tool-subagent').length, 2)
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  const sent = mounted.calls.find(call => call.method === 'createAgentPresetV2').payload.draft
  const groups = sent.plugins.filter(entry => entry.id === 'delegation')
  assert.equal(groups.length, 1)
  assert.equal(groups[0].name, 'cordis:group')
  assert.deepEqual(groups[0].config.map(entry => entry.id), ['tool-subagent', 'tool-subagent-2'])
  assert.deepEqual(groups[0].config[1].config, {
    provider: 'spawn', toolName: 'subagent-2', modelSelection: true, modelDiscovery: false,
  })
  assert.deepEqual(sent.allowedTools, ['list_subagent_models', 'subagent', 'subagent-2'])
})

test('agent pane omits the legacy asset library while keeping scenario import and YAML', async () => {
  const mounted = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetSource') return makeBlankSource()
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  const tree = mounted.tree()
  const text = textOf(tree)
  assert.doesNotMatch(text, /素材库|工具预设|技能预设|保存当前名单|保存当前提示|Baseline tools|Core skills/)
  const nodes = []
  collectNodes(tree, nodes)
  assert.equal(nodes.filter(node => node.props && node.props['data-asset'] !== undefined).length, 0)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-tool-preset'), undefined)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-skill-preset'), undefined)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-prompt-preset'), undefined)
  assert.ok(nodeById(tree, 'cdeck-agentpreset-scenario'))
  assert.ok(nodeById(tree, 'cdeck-agentpreset-scenario-all'))
  assert.ok(nodeById(tree, 'cdeck-agentpreset-yaml-toggle'))
  assert.deepEqual(
    mounted.calls.filter(call => ['saveFragmentPreset', 'deleteFragmentPreset', 'savePromptPreset'].includes(call.method)),
    [],
  )
})

test('agent pane captures and clears the session prompt policy', async () => {
  const mounted = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') {
        return makePresetWorkspace({
          currentPrompt: { overrides: { intro: 'Hi' }, disabled: ['persona'], custom: [], order: ['intro'] },
        })
      }
      if (method === 'agentPresetSource') return makeBlankSource()
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await findButton(mounted.tree(), '空白创建').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  let text = textOf(tree)
  assert.match(text, /系统提示：未修改/)
  assert.match(text, /未启用自定义顺序/)
  const useCurrent = nodeById(tree, 'cdeck-agentpreset-use-current-prompt')
  assert.equal(useCurrent.props.disabled, false)
  await useCurrent.props.onClick()
  tree = mounted.tree()
  text = textOf(tree)
  assert.match(text, /系统提示：改写 1 处 · 禁用 1 个区段 · 自定义顺序/)
  assert.match(text, /已启用自定义顺序/)
  await nodeById(tree, 'cdeck-agentpreset-clear-prompt').props.onClick()
  tree = mounted.tree()
  text = textOf(tree)
  assert.match(text, /系统提示：未修改/)
  assert.match(text, /未启用自定义顺序/)

  const withoutPrompt = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace({ currentPrompt: undefined })
      if (method === 'agentPresetSource') return makeBlankSource()
      throw new Error('unexpected call: ' + method)
    },
  })
  await withoutPrompt.settle()
  await findButton(withoutPrompt.tree(), '空白创建').props.onClick()
  await withoutPrompt.settle()
  assert.equal(nodeById(withoutPrompt.tree(), 'cdeck-agentpreset-use-current-prompt').props.disabled, true)
})

function makeManagedItem(overrides = {}) {
  return {
    presetId: 'review-v2',
    name: 'Review V2',
    description: 'Allowlist preset',
    format: 2,
    legacy: false,
    packageName: 'dsh-context-deck-preset-review-v2',
    defaultToolCount: 2,
    defaultSkillCount: 1,
    health: 'ok',
    isDefault: false,
    liveSessions: 0,
    installed: true,
    enabled: true,
    canEdit: true,
    canDelete: true,
    pending: null,
    ...overrides,
  }
}

function makeManagementResponse(managed, overrides = {}) {
  return {
    managed,
    warnings: [],
    hasHmr: true,
    ...overrides,
  }
}

function makeEditableDraft(overrides = {}) {
  return {
    format: 2,
    presetId: 'review-v2',
    name: 'Review V2',
    description: 'Allowlist preset',
    plugins: [
      { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' },
      {
        id: 'delegation', name: 'cordis:group', group: true,
        isolate: { workflowEngine: true },
        config: [
          {
            id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent',
            config: { provider: 'spawn', toolName: 'subagent', modelDiscovery: true },
          },
        ],
      },
    ],
    allowedTools: ['read', 'subagent'],
    allowedSkills: ['filesystem'],
    prompt: {
      overrides: { core: { text: 'Review prompt.', interpolate: false } },
      disabled: [],
      custom: [],
      order: null,
    },
    source: { kind: 'blank' },
    ...overrides,
  }
}

function makeEditSource(overrides = {}) {
  return {
    presetId: 'review-v2',
    format: 2,
    name: 'Review V2',
    description: 'Allowlist preset',
    packageName: 'dsh-context-deck-preset-review-v2',
    revision: 'rev-1',
    liveSessions: 0,
    draft: makeEditableDraft(),
    availableTools: ['bash', 'read', 'subagent'],
    availableSkills: ['filesystem'],
    warnings: [],
    ...overrides,
  }
}

async function openAgentManagement(mounted) {
  const button = nodeById(mounted.tree(), 'cdeck-agentpreset-view-manage')
  assert.ok(button)
  await button.props.onClick()
  await mounted.settle()
}

function managedCard(tree, presetId) {
  return nodesWithProp(tree, 'data-managed-preset', presetId)
    .find(node => node.type === 'article')
}

test('agent management lists only generated presets with status, default, legacy, and default-setting markers', async () => {
  const items = [
    makeManagedItem({ presetId: 'review-v2', name: 'Review V2', liveSessions: 2 }),
    makeManagedItem({
      presetId: 'default-gen', name: 'Default Generated', isDefault: true,
      canDelete: false, deleteBlockedReason: 'default-preset',
    }),
    makeManagedItem({
      presetId: 'legacy-gen', name: 'Legacy Generated', format: 1, legacy: true,
      canEdit: false, canDelete: true, packageName: 'dsh-context-deck-preset-legacy-gen',
    }),
    makeManagedItem({
      presetId: 'pending-gen', name: 'Pending Update', health: 'pending-update',
      pending: 'update', pendingError: 'previous maintenance failed',
      packageName: 'dsh-context-deck-preset-pending-gen',
    }),
    makeManagedItem({
      presetId: 'broken-gen', name: 'Broken Generated', health: 'broken',
      broken: 'activation failed', canEdit: false,
      packageName: 'dsh-context-deck-preset-broken-gen',
    }),
    makeManagedItem({
      presetId: 'unavailable-gen', name: 'Unavailable Generated', health: 'unavailable',
      canEdit: false, canDelete: false, deleteBlockedReason: 'plugin-manager-unavailable',
      packageName: 'dsh-context-deck-preset-unavailable-gen',
    }),
  ]
  const mounted = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') {
        return makeManagementResponse(items, { warnings: ['inventory warning'], defaultPresetId: 'default-gen' })
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  assert.equal(mounted.calls.some(call => call.method === 'agentPresetManagement'), false)
  let tree = mounted.tree()
  assert.ok(nodeById(tree, 'cdeck-agentpreset-view-create'))
  assert.ok(nodeById(tree, 'cdeck-agentpreset-view-manage'))
  assert.ok(nodeById(tree, 'cdeck-agentpreset-source-blank'))

  await openAgentManagement(mounted)
  assert.deepEqual(plain(mounted.calls.find(call => call.method === 'agentPresetManagement').payload), {})
  tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /只列出由 Context Deck 生成的 Agent 预设/)
  assert.match(text, /内置和第三方预设不会出现/)
  assert.match(text, /inventory warning/)
  assert.equal(managedCard(tree, 'standard'), undefined)
  assert.doesNotMatch(text, /Standard/)
  assert.equal(nodesWithProp(tree, 'data-managed-preset', 'review-v2').length, 1)

  const reviewText = textOf(managedCard(tree, 'review-v2'))
  assert.match(reviewText, /Review V2/)
  assert.match(reviewText, /ID：review-v2/)
  assert.match(reviewText, /活动会话 2 个/)
  assert.match(reviewText, /已配置：2 个可用工具 · 1 个可用技能 · 提示随预设保存/)
  assert.match(reviewText, /健康/)

  const defaultText = textOf(managedCard(tree, 'default-gen'))
  assert.match(defaultText, /默认预设/)
  assert.match(defaultText, /请先在 DSH 的 Agent Preset 设置中更换默认预设/)
  const defaultDelete = nodesWithProp(tree, 'data-manage-delete', 'default-gen')
    .find(node => node.type === 'button')
  assert.equal(defaultDelete.props.disabled, true)
  assert.equal(defaultDelete.props.title, '这是当前默认预设，不能删除；请先在 DSH 的 Agent Preset 设置中更换默认预设。')

  const legacyText = textOf(managedCard(tree, 'legacy-gen'))
  assert.match(legacyText, /旧版（只读）/)
  assert.match(legacyText, /旧版生成预设为只读/)
  assert.equal(nodesWithProp(tree, 'data-manage-edit', 'legacy-gen')
    .find(node => node.type === 'button').props.disabled, true)
  assert.equal(nodesWithProp(tree, 'data-manage-delete', 'legacy-gen')
    .find(node => node.type === 'button').props.disabled, false)

  const pendingText = textOf(managedCard(tree, 'pending-gen'))
  assert.match(pendingText, /待重启更新/)
  assert.match(pendingText, /上次处理失败：previous maintenance failed/)
  assert.equal(nodesWithProp(tree, 'data-manage-edit', 'pending-gen')
    .find(node => node.type === 'button').props.disabled, false)

  const brokenText = textOf(managedCard(tree, 'broken-gen'))
  assert.match(brokenText, /损坏/)
  assert.match(brokenText, /损坏原因：activation failed/)
  assert.match(brokenText, /该预设当前不可编辑/)
  assert.equal(nodesWithProp(tree, 'data-manage-edit', 'broken-gen')
    .find(node => node.type === 'button').props.disabled, true)

  const unavailableText = textOf(managedCard(tree, 'unavailable-gen'))
  assert.match(unavailableText, /不可用/)
  assert.match(unavailableText, /当前环境没有可用的插件管理器，无法删除生成的预设/)
  assert.equal(nodesWithProp(tree, 'data-manage-delete', 'unavailable-gen')
    .find(node => node.type === 'button').props.disabled, true)

})

test('agent management edits a generated preset with revision and refreshes the list after saving', async () => {
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') {
        return makeManagementResponse([makeManagedItem({ liveSessions: 1 })])
      }
      if (method === 'agentPresetEditSource') {
        return makeEditSource({
          liveSessions: 1,
          warnings: ['edit source warning'],
          availableTools: ['bash', 'read', 'subagent'],
        })
      }
      if (method === 'updateAgentPresetV2') {
        return {
          presetId: payload.draft.presetId,
          name: payload.draft.name,
          description: payload.draft.description,
          packageName: 'dsh-context-deck-preset-review-v2',
          defaultToolCount: payload.draft.allowedTools.length,
          defaultSkillCount: payload.draft.allowedSkills.length,
          application: 'applied',
          revision: 'rev-2',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await openAgentManagement(mounted)
  let tree = mounted.tree()
  const editButton = nodesWithProp(tree, 'data-manage-edit', 'review-v2')
    .find(node => node.type === 'button')
  assert.equal(editButton.props.disabled, false)
  await editButton.props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.deepEqual(plain(mounted.calls.find(call => call.method === 'agentPresetEditSource').payload), {
    presetId: 'review-v2',
  })
  assert.equal(mounted.calls.some(call => call.method === 'agentPresetSource'), false)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-view-manage'), undefined)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-source-blank'), undefined)
  let text = textOf(tree)
  assert.match(text, /编辑预设/)
  assert.match(text, /编辑：review-v2/)
  assert.match(text, /edit source warning/)
  assert.match(text, /当前有 1 个活动会话正在使用该预设；保存后需重启生效，活动会话保持旧配置。/)
  assert.match(text, /默认提示随预设保存，不再创建或绑定提示场景；新会话使用默认提示，会话内仍可修改。/)
  assert.equal(textOf(nodeById(tree, 'cdeck-agentpreset-edit-package')), 'dsh-context-deck-preset-review-v2')
  assert.equal(nodeById(tree, 'cdeck-agentpreset-v2-id').props.value, 'review-v2')
  assert.equal(nodeById(tree, 'cdeck-agentpreset-v2-id').props.disabled, true)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-v2-name').props.disabled, false)
  assert.ok(findButton(tree, '取消编辑并返回管理'))
  assert.ok(findButton(tree, '保存预设修改'))

  nodeById(tree, 'cdeck-agentpreset-v2-name').props.onChange({ target: { value: '  Review V2 Updated  ' } })
  tree = mounted.tree()
  nodeById(tree, 'cdeck-agentpreset-v2-description').props.onChange({ target: { value: ' Updated description ' } })
  tree = mounted.tree()
  findToolCheckbox(tree, 'bash').props.onChange({ target: { checked: true } })
  tree = mounted.tree()
  assert.equal(mounted.calls.filter(call => call.method === 'updateAgentPresetV2').length, 0)

  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  const updateCall = mounted.calls.find(call => call.method === 'updateAgentPresetV2')
  assert.equal(updateCall.payload.revision, 'rev-1')
  assert.equal(updateCall.payload.draft.presetId, 'review-v2')
  assert.equal(updateCall.payload.draft.name, 'Review V2 Updated')
  assert.equal(updateCall.payload.draft.description, 'Updated description')
  assert.deepEqual(updateCall.payload.draft.allowedTools, ['bash', 'read', 'subagent'])
  assert.deepEqual(updateCall.payload.draft.source, { kind: 'blank' })
  assert.equal(mounted.calls.filter(call => call.method === 'agentPresetManagement').length, 2)
  tree = mounted.tree()
  text = textOf(tree)
  assert.match(text, /预设修改已保存/)
  assert.match(text, /已更新「Review V2 Updated」（review-v2）。安装包：dsh-context-deck-preset-review-v2；可用工具：3 个、可用技能：1 个及默认提示已随预设保存。/)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-save'), undefined)
  assert.ok(findButton(tree, '返回管理列表'))

  await findButton(tree, '返回管理列表').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  assert.ok(nodeById(tree, 'cdeck-agentpreset-view-manage'))
  assert.ok(managedCard(tree, 'review-v2'))
  assert.equal(mounted.calls.filter(call => call.method === 'agentPresetManagement').length, 3)
})

test('agent management save reports both restart-required reasons distinctly', async () => {
  for (const restartReason of ['preset-in-use', 'no-hmr']) {
    const mounted = mountAgentPane({
      call: async (method, payload) => {
        if (method === 'agentPresetWorkspace') return makePresetWorkspace()
        if (method === 'agentPresetManagement') return makeManagementResponse([makeManagedItem()])
        if (method === 'agentPresetEditSource') return makeEditSource()
        if (method === 'updateAgentPresetV2') {
          return {
            presetId: payload.draft.presetId,
            name: payload.draft.name,
            description: payload.draft.description,
            packageName: 'dsh-context-deck-preset-review-v2',
            defaultToolCount: payload.draft.allowedTools.length,
            defaultSkillCount: payload.draft.allowedSkills.length,
            application: 'restart-required',
            restartReason,
            revision: 'rev-2',
          }
        }
        throw new Error('unexpected call: ' + method)
      },
    })
    await mounted.settle()
    await openAgentManagement(mounted)
    await nodesWithProp(mounted.tree(), 'data-manage-edit', 'review-v2')
      .find(node => node.type === 'button').props.onClick()
    await mounted.settle()
    await nodeById(mounted.tree(), 'cdeck-agentpreset-save').props.onClick()
    await mounted.settle()
    const text = textOf(mounted.tree())
    assert.match(text, /已保存，重启后生效/)
    assert.match(text, /已保存对「Review V2」（review-v2）的修改，需要重启 DSH 后生效/)
    if (restartReason === 'preset-in-use') {
      assert.match(text, /当前使用该预设的活动会话保持旧配置；新会话或重启后使用新配置/)
    } else {
      assert.doesNotMatch(text, /当前使用该预设的活动会话保持旧配置/)
    }
    assert.equal(mounted.calls.find(call => call.method === 'updateAgentPresetV2').payload.revision, 'rev-1')
  }
})

test('agent management surfaces PRESET_CHANGED conflicts and shows the default-prompt note', async () => {
  const conflict = new Error('This preset changed since it was opened; reload it before saving')
  conflict.code = 'PRESET_CHANGED'
  const mounted = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') return makeManagementResponse([makeManagedItem()])
      if (method === 'agentPresetEditSource') {
        return makeEditSource()
      }
      if (method === 'updateAgentPresetV2') throw conflict
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await openAgentManagement(mounted)
  await nodesWithProp(mounted.tree(), 'data-manage-edit', 'review-v2')
    .find(node => node.type === 'button').props.onClick()
  await mounted.settle()
  let tree = mounted.tree()
  assert.match(textOf(tree), /默认提示随预设保存，不再创建或绑定提示场景；新会话使用默认提示，会话内仍可修改。/)
  await nodeById(tree, 'cdeck-agentpreset-save').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /保存失败：该预设已被修改/)
  assert.match(text, /请返回管理列表并重新打开编辑/)
  assert.match(text, /This preset changed since it was opened; reload it before saving/)
  assert.ok(nodeById(tree, 'cdeck-agentpreset-save'))
  assert.equal(mounted.calls.some(call => call.method === 'updateAgentPresetV2'), true)
})

test('agent management delete preflight shows references and warnings, then refreshes to an empty list', async () => {
  let items = [makeManagedItem({ liveSessions: 1 })]
  const mounted = mountAgentPane({
    call: async (method, payload) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') return makeManagementResponse(items)
      if (method === 'agentPresetDeletePreflight') {
        return {
          ...items[0],
          referencedBy: ['other-preset'],
          warnings: [
            'This preset is currently used by 1 live session; those sessions keep the old composition until closed.',
            'Other presets reference this preset: other-preset.',
          ],
          canDelete: true,
        }
      }
      if (method === 'deleteAgentPresetV2') {
        items = []
        return {
          presetId: payload.presetId,
          packageName: 'dsh-context-deck-preset-review-v2',
          application: 'applied',
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await openAgentManagement(mounted)
  await nodesWithProp(mounted.tree(), 'data-manage-delete', 'review-v2')
    .find(node => node.type === 'button').props.onClick()
  await mounted.settle()
  assert.deepEqual(plain(mounted.calls.find(call => call.method === 'agentPresetDeletePreflight').payload), {
    presetId: 'review-v2',
  })
  let tree = mounted.tree()
  const panel = nodeById(tree, 'cdeck-agentpreset-delete-confirm-panel')
  assert.ok(panel)
  let panelText = textOf(panel)
  assert.match(panelText, /删除生成预设「Review V2」？/)
  assert.match(panelText, /名称：Review V2 · ID：review-v2/)
  assert.match(panelText, /活动会话数：1/)
  assert.match(panelText, /其他预设引用：other-preset/)
  assert.match(panelText, /This preset is currently used by 1 live session/)
  assert.match(panelText, /Other presets reference this preset: other-preset./)
  const confirmButton = nodesWithProp(panel, 'type', 'button')
    .find(node => node.props.id === 'cdeck-agentpreset-delete-confirm')
  assert.ok(confirmButton)
  assert.equal(confirmButton.props.disabled, false)
  assert.equal(mounted.calls.some(call => call.method === 'deleteAgentPresetV2'), false)

  await confirmButton.props.onClick()
  await mounted.settle()
  assert.deepEqual(plain(mounted.calls.find(call => call.method === 'deleteAgentPresetV2').payload), {
    presetId: 'review-v2',
  })
  tree = mounted.tree()
  const text = textOf(tree)
  assert.match(text, /已删除生成预设/)
  assert.match(text, /已删除「review-v2」。/)
  assert.match(text, /还没有由 Context Deck 生成的 Agent 预设/)
  assert.equal(managedCard(tree, 'review-v2'), undefined)
  assert.equal(nodeById(tree, 'cdeck-agentpreset-delete-confirm-panel'), undefined)
  assert.equal(mounted.calls.filter(call => call.method === 'agentPresetManagement').length, 2)
})

test('agent management delete blocks when preflight cannot delete and reports restart-required cleanup', async () => {
  const blocked = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') {
        return makeManagementResponse([makeManagedItem({
          presetId: 'default-gen', name: 'Default Generated',
          packageName: 'dsh-context-deck-preset-default-gen',
        })])
      }
      if (method === 'agentPresetDeletePreflight') {
        return {
          ...makeManagedItem({
            presetId: 'default-gen', name: 'Default Generated',
            packageName: 'dsh-context-deck-preset-default-gen',
          }),
          isDefault: true, canDelete: false, blockedReason: 'default-preset',
          referencedBy: [], warnings: [],
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await blocked.settle()
  await openAgentManagement(blocked)
  await nodesWithProp(blocked.tree(), 'data-manage-delete', 'default-gen')
    .find(node => node.type === 'button').props.onClick()
  await blocked.settle()
  let tree = blocked.tree()
  const blockedPanel = nodeById(tree, 'cdeck-agentpreset-delete-confirm-panel')
  assert.ok(blockedPanel)
  const blockedText = textOf(blockedPanel)
  assert.match(blockedText, /请先在 DSH 的 Agent Preset 设置中更换默认预设/)
  assert.match(blockedText, /没有其他预设引用它/)
  assert.equal(nodesWithProp(blockedPanel, 'id', 'cdeck-agentpreset-delete-confirm').length, 0)
  assert.equal(nodesWithProp(blockedPanel, 'id', 'cdeck-agentpreset-delete-cancel').length, 1)
  assert.equal(blocked.calls.some(call => call.method === 'deleteAgentPresetV2'), false)
  await nodeById(blocked.tree(), 'cdeck-agentpreset-delete-cancel').props.onClick()
  assert.equal(nodeById(blocked.tree(), 'cdeck-agentpreset-delete-confirm-panel'), undefined)

  const restart = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') {
        return makeManagementResponse([makeManagedItem({
          presetId: 'restart-gen', name: 'Restart Generated',
          packageName: 'dsh-context-deck-preset-restart-gen',
        })])
      }
      if (method === 'agentPresetDeletePreflight') {
        return {
          ...makeManagedItem({
            presetId: 'restart-gen', name: 'Restart Generated',
            packageName: 'dsh-context-deck-preset-restart-gen',
          }),
          referencedBy: [], warnings: [], canDelete: true,
        }
      }
      if (method === 'deleteAgentPresetV2') {
        return {
          presetId: 'restart-gen',
          packageName: 'dsh-context-deck-preset-restart-gen',
          application: 'restart-required',
          restartReason: 'no-hmr',
          warnings: ['cleanup warning'],
        }
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await restart.settle()
  await openAgentManagement(restart)
  await nodesWithProp(restart.tree(), 'data-manage-delete', 'restart-gen')
    .find(node => node.type === 'button').props.onClick()
  await restart.settle()
  tree = restart.tree()
  await nodeById(tree, 'cdeck-agentpreset-delete-confirm').props.onClick()
  await restart.settle()
  tree = restart.tree()
  const restartText = textOf(tree)
  assert.match(restartText, /已标记删除，重启后完成清理。/)
  assert.match(restartText, /预设：restart-gen（dsh-context-deck-preset-restart-gen）/)
  assert.match(restartText, /cleanup warning/)
  assert.equal(restart.calls.filter(call => call.method === 'agentPresetManagement').length, 2)
})

test('agent management reports load errors, retries to an empty state, and exposes busy edit state', async () => {
  let failLoad = true
  const mounted = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') {
        if (failLoad) throw new Error('inventory offline')
        return makeManagementResponse([], { warnings: ['no generated presets'] })
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await mounted.settle()
  await openAgentManagement(mounted)
  let tree = mounted.tree()
  let text = textOf(tree)
  assert.match(text, /加载生成预设列表失败：inventory offline/)
  assert.doesNotMatch(text, /还没有由 Context Deck 生成的 Agent 预设/)
  failLoad = false
  await nodeById(tree, 'cdeck-agentpreset-manage-refresh').props.onClick()
  await mounted.settle()
  tree = mounted.tree()
  text = textOf(tree)
  assert.match(text, /no generated presets/)
  assert.match(text, /还没有由 Context Deck 生成的 Agent 预设/)
  assert.match(text, /内置和第三方预设不在此管理/)

  let releaseEdit
  const busy = mountAgentPane({
    call: async (method) => {
      if (method === 'agentPresetWorkspace') return makePresetWorkspace()
      if (method === 'agentPresetManagement') return makeManagementResponse([makeManagedItem()])
      if (method === 'agentPresetEditSource') {
        await new Promise(resolve => { releaseEdit = resolve })
        return makeEditSource()
      }
      throw new Error('unexpected call: ' + method)
    },
  })
  await busy.settle()
  await openAgentManagement(busy)
  const editButton = nodesWithProp(busy.tree(), 'data-manage-edit', 'review-v2')
    .find(node => node.type === 'button')
  const pending = editButton.props.onClick()
  tree = busy.tree()
  assert.match(textOf(tree), /正在处理…/)
  assert.equal(nodesWithProp(tree, 'data-manage-edit', 'review-v2')
    .find(node => node.type === 'button').props.disabled, true)
  assert.equal(nodesWithProp(tree, 'data-manage-delete', 'review-v2')
    .find(node => node.type === 'button').props.disabled, true)
  assert.ok(releaseEdit)
  releaseEdit()
  await pending
  await busy.settle()
  assert.ok(nodeById(busy.tree(), 'cdeck-agentpreset-v2-name'))
})
