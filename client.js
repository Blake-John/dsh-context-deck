/**
 * dsh-context-deck — the browser half.
 *
 * A right-sidebar tab that controls the tools, skills and system prompt
 * injected into one session, and previews what is currently in effect.
 *
 * Hand-written against the browser module-loader contract (React comes from
 * the host), so the plugin needs no bundler and imports no DSH client package.
 * Every Host call goes through `connection.rpc` on `/context-deck`; the Host
 * owns all state and answers mutations with a fresh snapshot.
 */
window.__ModuleLoader__.load({
  id: 'dsh-context-deck',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React
    const NS = 'contextDeck'
    const CHANNEL = '/context-deck'
    const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

    // ------------------------------------------------------------------ copy

    const zh = {
      title: '上下文控制台',
      guideDescription: '按会话控制工具、技能与系统提示，并预览当前生效的注入内容',
      openDeck: '打开上下文控制台',
      refresh: '刷新',
      loading: '加载中…',
      noSession: '未找到当前会话，无法加载上下文控制台。',
      loadFailedTitle: '加载失败',
      actionFailedTitle: '操作失败',
      syncFailed: '自动刷新失败：{message}',
      retry: '重试',
      dismiss: '关闭提示',
      updated: '已更新',
      working: '处理中…',
      timing: '生效时机',
      timingNextStep: '下一步生效',
      timingNextTurn: '下个用户回合生效',
      timingHint: '修改按所选时机进入模型请求',
      timingSaved: '生效时机已更新',
      pendingGeneric: '有待生效的修改',
      pendingCount: '有 {count} 项待生效修改',
      pendingAppliesNextStep: '这些修改将在下一步生效。',
      pendingAppliesNextTurn: '这些修改将在下个用户回合生效。',
      discardPending: '放弃待生效修改',
      discarding: '正在放弃…',
      pendingDiscarded: '已放弃待生效修改',
      tabTools: '工具',
      tabSkills: '技能',
      tabPrompt: '系统提示',
      tabPreview: '注入预览',
      searchTools: '搜索工具…',
      searchSkills: '搜索技能…',
      groupFilter: '筛选分组',
      allGroups: '全部分组',
      ungrouped: '未分组',
      groups: '分组',
      toolsList: '工具列表',
      skillsList: '技能列表',
      toolsNote: '开关修改属于当前会话，按生效时机进入模型请求。',
      skillsNote: '关闭技能会同时将其从技能目录、skill 工具与 /技能名 调用中移除。',
      manageGroups: '管理分组',
      newGroup: '新建分组',
      editGroup: '编辑分组',
      noGroups: '还没有分组。',
      noMembers: '没有成员',
      enableAll: '全部开启',
      disableAll: '全部关闭',
      stateOn: '全开',
      stateOff: '全关',
      stateMixed: '混合',
      stateEmpty: '空',
      groupCounts: '可用 {present} · 生效 {effective}',
      groupNoMembers: '没有定义成员',
      toolsEmpty: '没有匹配的工具。',
      skillsEmpty: '没有匹配的技能。',
      switchItem: '切换 {name}',
      badgeActive: '生效中',
      badgeDisabled: '已关闭',
      badgePending: '待生效',
      badgePendingOn: '待生效开启',
      badgePendingOff: '待生效关闭',
      badgeUnavailable: '当前不可用',
      groupsIn: '分组：{names}',
      source: '来源',
      provider: '提供方',
      whenToUse: '使用时机',
      modelInvocable: '模型可发现',
      userInvocable: '用户可调用',
      userOnly: '仅用户调用',
      viewBody: '查看正文',
      hideBody: '收起正文',
      bodyLoading: '加载正文…',
      bodyFailed: '正文加载失败：{message}',
      warningsTitle: '提示',
      fullTextError: '完整系统提示渲染失败：{message}',
      promptLocked: '完整系统提示区段已锁定，无法进行区段编辑。',
      sectionsTitle: '系统提示区段',
      sectionsEmpty: '没有系统提示区段。',
      originTool: '工具',
      originSystem: '系统',
      originCustom: '自定义',
      statusOriginal: '原文',
      statusOverridden: '已改写',
      statusDisabled: '已禁用',
      statusCustom: '自定义',
      statusCustomDisabled: '已禁用',
      statusRemoving: '待移除',
      activeStatusOriginal: '原文生效',
      activeStatusOverridden: '改写生效',
      activeStatusDisabled: '已禁用',
      activeStatusCustom: '自定义生效',
      activeStatusCustomDisabled: '已禁用',
      activeStatusAbsent: '未生效',
      activeLabel: '当前生效',
      orderLabel: '顺序',
      titleLabel: '标题',
      textLabel: '正文',
      interpolate: '解析 {{变量}}',
      interpolateHint: '按原文规则解析正文中的 {{变量}}。',
      viewOriginal: '查看原文',
      savedOverride: '当前已保存的改写',
      saveOverride: '保存改写',
      saveSection: '保存',
      noChanges: '没有可保存的修改',
      textRequired: '正文不能为空',
      disableSection: '禁用区段',
      enableSection: '启用区段',
      resetToOriginal: '恢复原文',
      draftDirty: '有未保存的修改',
      sectionSaved: '区段已保存',
      sectionEnabled: '区段已启用',
      sectionDisabled: '区段已禁用',
      sectionReset: '区段已恢复',
      sectionRemoved: '已标记为待移除',
      sectionAdded: '已新增自定义区段',
      customRemovingHint: '该自定义区段将在生效后从系统提示中移除。',
      deleteSection: '删除',
      confirmDelete: '确认删除',
      confirmDeleteSection: '确定删除这个自定义区段？',
      cancel: '取消',
      dormantNotice: '当前区段来源不可用：该区段在当前系统提示中不存在。',
      dormantReset: '恢复',
      customTitlePlaceholder: '区段标题',
      customTextPlaceholder: '区段正文（可使用 {{变量}}）',
      addSectionTitle: '新增自定义区段',
      addSectionSubmit: '新增区段',
      adding: '正在新增…',
      orderInvalid: '顺序必须是有效数字',
      previewNote: '这是当前生效配置计算出的注入快照，不代表整段系统提示会被重新发送；待生效修改在生效前不计入。',
      previewActiveTools: '当前注入工具',
      previewNoTools: '当前没有注入工具。',
      viewSchema: '查看参数 Schema',
      noSchema: '无参数 Schema',
      previewActiveSkills: '当前注入技能',
      previewNoSkills: '当前没有注入技能。',
      previewUserOnlySkills: '仅用户调用技能（不进入自动注入目录，仍可用 /技能名 调用）：',
      previewSystemPrompt: '当前系统提示',
      previewEmptyPrompt: '（当前系统提示为空）',
      previewSectionStates: '区段生效状态',
      previewContexts: '其他自动上下文',
      previewNoContexts: '没有其他自动上下文。',
      previewNotInjected: '未注入项及原因',
      previewNoExcluded: '没有被排除的工具或技能。',
      reasonDisabled: '已关闭',
      reasonPendingEnable: '待生效开启',
      reasonUnavailable: '当前不可用',
      previewPending: '待生效差异（尚未进入当前生效预览）',
      previewPendingNote: '以下修改尚未进入当前生效预览。',
      previewPendingTools: '工具待生效变化',
      previewPendingSkills: '技能待生效变化',
      previewPendingSections: '提示词区段待生效变化',
      previewNoPendingDetail: '待生效配置没有列出具体差异。',
      manageGroupsTitle: '管理分组',
      manageToolGroups: '管理工具分组',
      manageSkillGroups: '管理技能分组',
      groupGlobalNote: '分组定义是全局的，会影响所有会话的分组按钮，但不会改变已有开关状态。',
      close: '关闭',
      membersCount: '{count} 个成员',
      edit: '编辑',
      delete: '删除',
      confirmDeleteGroup: '确认删除分组“{name}”？',
      confirmDeleteGroupHint: '不会改变已有工具或技能的开关状态。',
      groupDeleted: '分组已删除',
      groupSaved: '分组已保存',
      groupName: '分组名称',
      groupNamePlaceholder: '输入分组名称',
      groupNameRequired: '请填写分组名称',
      saveGroup: '保存分组',
      saving: '正在保存…',
      groupMembers: '成员',
      selectedMembersCount: '已选 {count} 个',
      removeMember: '移除 {name}',
      addMemberPlaceholder: '手动添加成员名称',
      addMember: '添加',
      candidates: '候选成员',
      noCandidates: '没有候选成员，可手动输入名称添加。',
      backToList: '返回分组列表',
      groupNotFound: '分组已不存在，可能已被删除。',
      groupsCount: '{count} 个分组',
      toolGroupsEmptyTitle: '还没有工具分组',
      toolGroupsEmptyHint: '把经常一起开关的工具编成一组，之后在工具页一键切换整组。',
      skillGroupsEmptyTitle: '还没有技能分组',
      skillGroupsEmptyHint: '把经常一起使用的技能编成一组，之后在技能页一键切换整组。',
      groupEditorNote: '设置分组名称和成员。分组定义是全局的，但不会改变已有开关状态。',
      groupMembersEmpty: '尚未添加成员。可从下方候选中勾选，或直接输入成员名称。',
      searchCandidates: '搜索候选成员…',
      noMatchingCandidates: '没有匹配的候选成员。',
      groupSchemeTitle: '分组方案',
      groupSchemeHint: '当前分组修改会自动保存。这里可另存一份完整分组定义作为方案，之后可恢复该方案，或将分组重置为内置默认分组；这些操作不会改变会话里的开关状态。',
      saveGroupSettings: '保存分组设置',
      restoreSavedGroupSettings: '恢复已保存方案',
      restoreDefaultGroups: '恢复默认分组',
      savedGroupSettingsSummary: '已保存方案：{tools} 个工具分组 · {skills} 个技能分组',
      savedGroupSettingsNone: '尚未保存自定义方案',
      saveGroupSettingsOverwriteTitle: '覆盖已保存的分组方案？',
      saveGroupSettingsOverwriteHint: '当前 {count} 个分组将替换之前保存的 {savedCount} 个分组；当前分组列表不会改变。',
      restoreSavedGroupSettingsTitle: '恢复已保存的分组设置？',
      restoreSavedGroupSettingsHint: '将用已保存的 {savedCount} 个分组替换当前 {count} 个分组；会话里的开关状态不会改变。',
      restoreDefaultGroupsTitle: '恢复默认分组？',
      restoreDefaultGroupsHint: '将用内置默认分组替换当前 {count} 个分组；会话里的开关状态不会改变。',
      confirmOverwriteGroupSettings: '覆盖保存',
      confirmRestoreGroupSettings: '确认恢复',
      confirmRestoreDefaultGroups: '确认恢复默认',
      groupSettingsSaved: '分组设置已保存',
      savedGroupSettingsRestored: '已恢复保存的分组方案',
      defaultGroupsRestored: '已恢复默认分组',
      tabScenarios: '场景',
      scenariosTitle: '场景配置',
      scenariosIntro: '场景在 profile 内全局保存，可在任意会话加载。保存工具、技能与系统提示的当前控制配置，加载时会替换当前会话的对应配置并遵循当前生效时机；场景不包含分组定义。',
      saveScenario: '保存当前为场景',
      scenarioName: '场景名称',
      scenarioNamePlaceholder: '例如：写代码、调研、演示',
      scenarioNameRequired: '请填写场景名称',
      scenarioNameTaken: '已存在同名场景',
      scenarioSavePendingHint: '当前有尚未生效的修改，保存时会一并记录到场景。',
      saveScenarioSubmit: '保存场景',
      saveScenarioName: '保存名称',
      scenarioRename: '重命名',
      scenarioRenameTitle: '重命名场景',
      scenariosEmptyTitle: '还没有保存的场景',
      scenariosEmptyHint: '点击“保存当前为场景”，把当前工具、技能和系统提示的控制状态存下来，之后可在任意会话中加载。',
      scenarioToolsOff: '关闭 {count} 个工具',
      scenarioToolsAllOn: '工具全开',
      scenarioSkillsOff: '关闭 {count} 个技能',
      scenarioSkillsAllOn: '技能全开',
      scenarioPromptSummary: '系统提示：{summary}',
      scenarioPromptNone: '未修改',
      scenarioPromptOverrides: '改写 {count} 处',
      scenarioPromptDisabled: '禁用 {count} 个区段',
      scenarioPromptCustom: '自定义 {count} 个区段',
      scenarioPromptOrder: '自定义顺序',
      scenarioLoad: '加载',
      scenarioUpdateCurrent: '更新为当前',
      scenarioLoadNamed: '加载场景「{name}」',
      scenarioUpdateCurrentNamed: '用当前配置更新场景「{name}」',
      scenarioRenameNamed: '重命名场景「{name}」',
      scenarioDeleteNamed: '删除场景「{name}」',
      scenarioLoadTitle: '加载场景「{name}」？',
      scenarioLoadHint: '会替换当前会话的工具、技能和系统提示配置；场景未关闭的工具和技能（包括当前已关闭的）加载后会开启，且不会改动分组定义。',
      scenarioLoadReplacePendingHint: '当前待生效修改也会被场景配置替换。',
      scenarioLoadPendingHint: '当前生效时机为“下个用户回合”，加载后会先进入待生效状态。',
      scenarioUpdateTitle: '用当前配置更新场景「{name}」？',
      scenarioUpdateHint: '该场景保存的控制状态将被当前会话的期望配置覆盖；不会改变当前会话和其他场景。',
      scenarioUpdatePendingHint: '当前会话的待生效修改也会一并用于更新该场景。',
      scenarioDeleteTitle: '删除场景「{name}」？',
      scenarioDeleteHint: '只删除这份场景，不会改变当前会话配置或其他场景。',
      confirmLoadScenario: '确认加载',
      confirmUpdateScenario: '确认更新',
      scenarioSaved: '场景「{name}」已保存',
      scenarioLoaded: '已加载场景「{name}」',
      scenarioUpdated: '场景「{name}」已更新为当前配置',
      scenarioRenamed: '场景已重命名为「{name}」',
      scenarioDeleted: '场景「{name}」已删除',
      scenarioBoundPromptBadge: 'Agent 提示策略 / 绑定 {id}',
      scenarioBoundCannotDelete: '该提示场景由 Agent 预设绑定，不能单独删除；可在 Agent 预设页或「场景」页更新它的提示内容。',
      scenarioLoadPromptOnlyHint: '该场景仅包含系统提示策略，加载时只替换系统提示设置，不会改变工具和技能开关。',
      agentPresetTitle: 'Agent Preset',
      agentPresetHint: '把当前会话的工具、技能与系统提示设置固化为 DSH 原生 Agent Preset。它会复制来源预设的完整插件组合并安装为新的 profile bundle，不切换当前会话或默认预设。',
      agentPresetCreate: '创建 Agent Preset…',
      agentPresetFormTitle: '创建 Agent Preset',
      agentPresetSource: '来源预设：{name}（{id}）',
      agentPresetLoading: '正在检查来源预设和当前设置…',
      agentPresetUnavailableTitle: '暂时无法创建 Agent Preset',
      agentPresetPreviewFailed: '检查创建条件失败：{message}',
      agentPresetReasonAgentPresets: '当前运行环境没有可用的 Agent Preset 服务。',
      agentPresetReasonManager: '当前 profile 没有可用的插件管理器，无法安装生成的 bundle。',
      agentPresetReasonStore: '无法确定当前 profile 的预设 bundle 存储目录。',
      agentPresetReasonSessionInactive: '当前会话未激活，请打开会话后重试。',
      agentPresetReasonNoPreset: '当前会话没有绑定 Agent Preset，无法复制其插件组合。',
      agentPresetReasonPresetBroken: '当前来源预设激活失败，不能作为快照来源。',
      agentPresetReasonUnreadable: '无法读取来源预设的插件声明。',
      agentPresetReasonGeneratedUnreadable: '该来源预设由本功能生成，但它的原始声明文件无法读取。',
      agentPresetReasonUnsupported: '来源预设已经包含 Context Deck 控制层，无法安全复制。',
      agentPresetReasonUnknown: '未知原因：{detail}',
      agentPresetSkillsSkipped: '源会话关闭 {count} 个技能（不固化）',
      agentPresetPendingHint: '当前有尚未生效的修改，将一并固化。',
      agentPresetName: '预设名称',
      agentPresetNamePlaceholder: '例如：代码审查',
      agentPresetNameRequired: '请填写 Agent Preset 名称',
      agentPresetDescription: '说明（可选）',
      agentPresetDescriptionPlaceholder: '描述这个模式适合什么工作',
      agentPresetDescriptionTooLong: '说明不能超过 400 个字符',
      agentPresetId: '预设 ID',
      agentPresetIdPlaceholder: '小写字母、数字和连字符，例如 code-review',
      agentPresetIdInvalid: '预设 ID 只能包含小写字母、数字和连字符，且以字母或数字开头（最长 48 个字符）',
      agentPresetIdTaken: '已有使用该 ID 的 Agent Preset',
      agentPresetIncludeSkills: '同时固化技能开关',
      agentPresetIncludeSkillsHint: '默认不固化。勾选后，当前会话关闭的技能也会在新预设中保持关闭。',
      agentPresetWarningInstall: '确认后会生成并安装一个新的 profile bundle，可能运行包管理器并修改 profile 依赖；它会对整个 profile 生效。',
      agentPresetWarningComposition: '会原样复制来源预设的完整插件声明（包括配置和条件表达式）。这不是脱敏导出，未来对来源预设的修改也不会同步到新预设。',
      agentPresetWarningUse: '当前会话不会自动切换。已开始的预设会话不能改选；请在新会话的模式选择器中使用新预设。',
      agentPresetWarningTitle: '请注意',
      agentPresetSubmit: '生成并安装',
      agentPresetCreated: 'Agent Preset 已创建',
      agentPresetInstalled: '已安装「{name}」（{id}）。请在新会话的模式选择器中选择它；当前会话和默认预设均未改变。',
      agentPresetRestart: '已安装「{name}」（{id}），但需要重启 DSH 后才会出现在模式选择器中。',
      agentPresetRefreshHint: '如果模式选择器中暂时没有出现，请刷新页面。',
      agentPresetWarnings: '安装器提示：{warnings}',
      agentPresetClose: '完成',
      tabAgent: 'Agent 预设',
      agentPaneTitle: 'Agent 预设创建器',
      agentPaneHint: '从空白、当前会话或现有预设创建完整的 Agent 预设：配置功能组合、可用工具与技能、默认提示，并安装为 profile bundle。',
      agentPaneLoading: '正在加载 Agent 预设工作区…',
      agentPaneLoadFailed: '加载 Agent 预设工作区失败：{message}',
      agentPaneUnavailable: '暂时无法使用 Agent 预设创建器',
      agentInstallUnavailable: '当前环境没有可用的插件管理器，无法直接安装 bundle；你仍可编辑草稿，但安装按钮已禁用。',
      agentSourceSectionTitle: '选择来源',
      agentSourceSectionHint: '空白创建，或从当前会话 / 现有预设复制一份完整的插件组合。',
      agentSourceBlank: '空白创建',
      agentSourceSession: '从当前会话复制',
      agentSourcePresetSelect: '从现有预设复制',
      agentSourcePresetPlaceholder: '选择要复制的预设…',
      agentSourcePresetCopy: '复制所选预设',
      agentSourcePresetBroken: '（损坏，无法复制）',
      agentSourceSessionUnavailable: '当前会话不可用，无法复制：{message}',
      agentSourceBusy: '正在准备草稿…',
      agentSourceChosen: '已加载来源草稿',
      agentSourceCurrent: '当前来源：{source}',
      agentSourceKindBlank: '空白',
      agentSourceKindSession: '当前会话',
      agentSourceKindPreset: '预设 {id}',
      agentSourceDiscard: '放弃并重新选择来源',
      agentSourceWarnings: '来源提示',
      agentPromptSourceLabel: '提示来源：{source}',
      agentPromptSourceEmpty: '空白',
      agentPromptSourceLinked: '已绑定的提示场景',
      agentPromptSourceMissing: '已绑定的提示场景缺失',
      agentPromptSourceLegacy: '旧版快照',
      agentPromptSourceSession: '当前会话',
      agentPromptSourceScenario: '已加载场景',
      agentPromptSourcePresetDefault: '已保存为预设默认提示',
      agentPromptSourceYaml: '来自 YAML 配置',
      agentPromptSourceUnknown: '未知',
      agentPromptOrderOn: '已启用自定义顺序',
      agentPromptOrderOff: '未启用自定义顺序',
      agentBasicSectionTitle: '基本信息',
      agentPresetIdHint: '唯一标识，创建后不可修改；只能用小写字母、数字和连字符，最长 48 个字符。',
      agentPresetNameHint: '显示在模式选择器中的名称，最长 80 个字符。',
      agentPresetDescriptionHint: '一句话说明这个预设适合什么工作，会显示在模式选择器里。',
      agentPresetNameTooLong: '预设名称不能超过 80 个字符',
      agentFeaturesSectionTitle: '功能与插件组合',
      agentFeaturesSectionHint: '按功能卡片编辑已知的插件配置；未识别的插件行会原样保留，可在当前配置 YAML 中编辑。',
      agentCategoryAddFeature: '添加功能',
      agentCategoryAddPlaceholder: '选择要添加的功能…',
      agentCategoryAddButton: '添加',
      agentFeatureAddOne: '添加一个',
      agentFeatureAdded: '已添加功能：{name}',
      agentFeatureRemoved: '已移除功能：{name}',
      agentFeatureRemove: '移除',
      agentFeatureRemoveNamed: '移除 {name}',
      agentFeatureProvidedTools: '已启用工具：{tools}',
      agentFeatureNoEnabledTools: '提供的工具均未启用：{tools}',
      agentFeatureExcludedTools: '未启用：{tools}',
      agentFeatureNoFields: '该功能没有可编辑字段。',
      agentFeatureExprReadonly: '由表达式提供，请用当前配置 YAML 编辑',
      agentFeaturePresetInherit: '继承父级（未指定）',
      agentFeaturePresetUnknown: '当前值不在列表',
      agentFeaturePresetThisDraft: '当前草稿',
      agentFeaturePresetChecklistEmpty: '没有可选的预设。',
      agentWhitelistSectionTitle: '预设可用的工具与技能',
      agentWhitelistHint: '这里的勾选项就是这个 Agent 实际配置的工具与技能。场景导入只加入场景中启用的项；会话中的 Context Deck 和场景只能在这个范围内关闭或重新开启，不能增加未配置的能力；如需增加，请在这里勾选、调整功能组合，或重新导入场景。',
      agentToolsAllowlist: '可用工具',
      agentSkillsAllowlist: '可用技能',
      agentAllowedCount: '已配置 {count} 个',
      agentToolSearchPlaceholder: '搜索工具…',
      agentSkillSearchPlaceholder: '搜索技能…',
      agentAddToolPlaceholder: '输入工具名并添加',
      agentAddSkillPlaceholder: '输入技能名并添加',
      agentAddTool: '添加工具',
      agentAddSkill: '添加技能',
      agentAllowEmpty: '没有匹配的选项。',
      agentScenarioSectionTitle: '从场景导入配置',
      agentScenarioSectionHint: '选择已保存场景并导入：有模板快照的场景会把来源预设的插件/功能组合、实际启用的工具/技能和提示策略直接写入预设；未启用的工具不会加入可用集合，也不会绑定场景。旧版场景没有功能组合快照，只能按当前会话的可用能力近似推导。',
      agentScenarioSelectPlaceholder: '选择场景…',
      agentScenarioBound: '绑定预设 {id}',
      agentScenarioKindPrompt: '仅提示',
      agentScenarioApplyTools: '导入工具',
      agentScenarioApplySkills: '导入技能',
      agentScenarioApplyPrompt: '导入提示',
      agentScenarioApplyAll: '导入全部配置',
      agentScenarioApplied: '已从场景「{name}」导入工具、技能和提示配置',
      agentScenarioAppliedPrompt: '已从场景「{name}」导入提示配置',
      agentScenarioLegacyHint: '该场景由旧版本保存，未包含功能组合快照；导入时只能按当前会话的已知工具近似补齐工具类功能，非工具功能和第三方插件无法还原。建议到来源会话重新保存，或在场景页点击「更新为当前」。',
      agentPromptSectionTitle: '系统提示策略',
      agentPromptPolicyHint: '逐区段编辑请到现有「系统提示」页调整当前会话，再回来点击“使用当前会话提示”捕获。默认提示保存在预设自身，新会话使用，会话内仍可修改；不创建绑定场景。',
      agentUseCurrentPrompt: '使用当前会话提示',
      agentClearPrompt: '清空提示策略',
      agentPromptCaptured: '已捕获当前会话提示',
      agentPromptCleared: '已清空提示策略',
      agentLoadScenarioPrompt: '载入所选场景的提示',
      agentPromptScenarioPlaceholder: '选择场景以载入提示…',
      agentYamlSectionTitle: '当前配置 YAML',
      agentYamlHint: '以下内容包含基本信息、插件组合、可用工具/技能和默认提示；上方配置或场景导入变化时会自动同步。可直接编辑后应用。',
      agentYamlOpen: '展开当前配置 YAML',
      agentYamlHide: '收起当前配置 YAML',
      agentYamlLoading: '正在同步 YAML…',
      agentYamlApply: '应用',
      agentYamlApplied: '已应用当前配置 YAML',
      agentYamlInvalid: 'YAML 解析返回了无效配置',
      agentYamlParseFailed: '解析 YAML 失败：{message}',
      agentYamlSerializeFailed: '生成 YAML 失败：{message}',
      agentYamlDirtyHint: 'YAML 有尚未应用的修改；应用或取消后才会重新同步当前配置。',
      agentYamlReset: '重置为当前配置',
      agentSaveSectionTitle: '创建并安装',
      agentSaveHint: '会生成并安装一个新的 profile bundle，可能运行包管理器并修改 profile 依赖；它对整个 profile 生效。',
      agentSaveSubmit: '创建并安装 Agent 预设',
      agentSaveSuccess: 'Agent 预设已创建',
      agentSaveApplied: '已创建「{name}」（{id}）。安装包：{packageName}；可用工具：{defaultToolCount} 个、可用技能：{defaultSkillCount} 个及默认提示已随预设保存。当前会话未切换，请在新会话的模式选择器中选择该预设。',
      agentSaveRestart: '已创建「{name}」（{id}）。安装包：{packageName}；可用工具：{defaultToolCount} 个、可用技能：{defaultSkillCount} 个及默认提示已随预设保存。需要重启 DSH 后才会出现在模式选择器中；当前会话未切换。',
      agentSaveAgain: '新建另一个',
      agentViewCreate: '新建预设',
      agentViewManage: '管理预设',
      agentManageHint: '这里只列出由 Context Deck 生成的 Agent 预设；内置和第三方预设不会出现在这里，仍可在“新建预设”中复制它们。',
      agentManageLoading: '正在加载生成的预设…',
      agentManageLoadFailed: '加载生成预设列表失败：{message}',
      agentManageWarnings: '管理提示',
      agentManageEmptyTitle: '还没有由 Context Deck 生成的 Agent 预设',
      agentManageEmptyHint: '在“新建预设”中创建一个，或从现有预设复制。内置和第三方预设不在此管理。',
      agentManageBusy: '正在处理…',
      agentManageEditLoadFailed: '加载编辑草稿失败：{message}',
      agentManageIdLine: 'ID：{id}',
      agentManageDefaultBadge: '默认预设',
      agentManageLegacyBadge: '旧版（只读）',
      agentManageHealthOk: '健康',
      agentManageHealthBroken: '损坏',
      agentManageHealthUnavailable: '不可用',
      agentManageHealthPendingUpdate: '待重启更新',
      agentManageHealthPendingDelete: '待删除',
      agentManageHealthUnknown: '状态未知',
      agentManageLiveSessions: '活动会话 {count} 个',
      agentManageDefaults: '已配置：{tools} 个可用工具 · {skills} 个可用技能 · 提示随预设保存',
      agentManageBrokenReason: '损坏原因：{message}',
      agentManagePendingError: '上次处理失败：{message}',
      agentManageEdit: '编辑',
      agentManageDelete: '删除',
      agentManageReadonlyLegacy: '旧版生成预设为只读，不能编辑；可以复制为新的 V2 预设，或直接删除。',
      agentManageEditPendingDelete: '该预设正在等待重启完成删除，不能编辑。',
      agentManageEditUnavailable: '该预设当前不在可用预设列表中，无法编辑。',
      agentManageEditNoManager: '当前环境的插件管理器不可用，无法编辑生成的预设。',
      agentManageEditBlocked: '该预设当前不可编辑。',
      agentManageDeleteDefault: '这是当前默认预设，不能删除；请先在 DSH 的 Agent Preset 设置中更换默认预设。',
      agentManageDeletePending: '该预设已在待删除队列中，将在重启后完成清理。',
      agentManageDeleteNoManager: '当前环境没有可用的插件管理器，无法删除生成的预设。',
      agentManageDeleteBlocked: '该预设当前不可删除。',
      agentManageEditTitle: '编辑预设',
      agentManageEditHint: '正在编辑由 Context Deck 生成的预设「{name}」（{id}）。',
      agentManageEditChip: '编辑：{id}',
      agentManagePackageName: '安装包名',
      agentManageCancelEdit: '取消编辑并返回管理',
      agentManageSaveSectionTitle: '保存修改',
      agentManageSaveHint: '保存会就地更新该生成预设的可用工具、可用技能和默认提示；已有活动会话保持旧配置，直到重启或新会话。',
      agentManageSaveSubmit: '保存预设修改',
      agentManageSavedTitle: '预设修改已保存',
      agentManageSavedRestartTitle: '已保存，重启后生效',
      agentManageSavedApplied: '已更新「{name}」（{id}）。安装包：{packageName}；可用工具：{defaultToolCount} 个、可用技能：{defaultSkillCount} 个及默认提示已随预设保存。',
      agentManageSavedRestart: '已保存对「{name}」（{id}）的修改，需要重启 DSH 后生效。',
      agentManageSavedInUse: '已保存对「{name}」（{id}）的修改，需要重启 DSH 后生效。当前使用该预设的活动会话保持旧配置；新会话或重启后使用新配置。',
      agentManageConflict: '保存失败：该预设已被修改（{message}）。请返回管理列表并重新打开编辑。',
      agentManageBack: '返回管理列表',
      agentManageEditPromptDefault: '默认提示随预设保存，不再创建或绑定提示场景；新会话使用默认提示，会话内仍可修改。',
      agentManageEditLiveHint: '当前有 {count} 个活动会话正在使用该预设；保存后需重启生效，活动会话保持旧配置。',
      agentManageDeleteConfirmTitle: '删除生成预设「{name}」？',
      agentManageDeleteConfirmName: '名称：{name} · ID：{id}',
      agentManageDeleteConfirmSessions: '活动会话数：{count}',
      agentManageReferencedBy: '其他预设引用：{ids}',
      agentManageNoReferences: '没有其他预设引用它。',
      agentManageDeleteConfirm: '确认删除',
      agentManageDeleteConfirmWarn: '删除会移除该生成预设及其可用工具、可用技能和默认提示；正在使用它的会话保持旧配置直到关闭。',
      agentManageDeleteAppliedTitle: '已删除生成预设',
      agentManageDeleteApplied: '已删除「{id}」。',
      agentManageDeleteRestartTitle: '已标记删除',
      agentManageDeleteRestart: '已标记删除，重启后完成清理。',
      agentManageDeleteRestartDetail: '预设：{id}（{packageName}）',
      agentCategoryIdentity: '身份与提示',
      agentCategoryTools: '工具',
      agentCategorySkills: '技能',
      agentCategoryContext: '上下文',
      agentCategoryPlanning: '规划与压缩',
      agentCategoryDelegation: '委派与工作流',
      agentCategoryInteraction: '交互',
      agentFeaturePersonaTitle: '角色设定',
      agentFeaturePersonaDesc: '设置系统提示的角色前缀与后缀，并可选择其他提示选项。',
      agentFeatureProgressTitle: '进度更新',
      agentFeatureProgressDesc: '在长任务执行过程中向模型提供进度提示。',
      agentFeatureInstructionsTitle: 'Agent 指令文件',
      agentFeatureInstructionsDesc: '读取工作区中的指令文件并注入上下文。',
      agentFeatureTimeTitle: '时间上下文',
      agentFeatureTimeDesc: '向模型提供当前时间与时区信息。',
      agentFeatureWorkingDirTitle: '工作目录上下文',
      agentFeatureWorkingDirDesc: '向模型提供当前工作目录信息。',
      agentFeatureLatestReminderTitle: '最新提醒',
      agentFeatureLatestReminderDesc: '在上下文中注入最近的提醒信息。',
      agentFeatureNativeRegistryTitle: '原生工具注册表',
      agentFeatureNativeRegistryDesc: '内置工具注册表，负责暴露原生注册的工具。',
      agentFeaturePtcRegistryTitle: 'PTC 工具注册表',
      agentFeaturePtcRegistryDesc: '以程序化工具调用（PTC）方式暴露工具。',
      agentFeatureBashTitle: 'Bash 工具',
      agentFeatureBashDesc: '在 shell 中执行命令的 bash 工具。',
      agentFeaturePwshTitle: 'PowerShell 工具',
      agentFeaturePwshDesc: '通过 PowerShell 执行命令的工具。',
      agentFeatureFsTitle: '文件系统工具',
      agentFeatureFsDesc: '读取、写入、编辑文件与应用补丁的工具。',
      agentFeatureFsSearchTitle: '文件搜索工具',
      agentFeatureFsSearchDesc: '在项目中搜索文件名与内容（glob / grep）。',
      agentFeatureJobsTitle: '后台任务工具',
      agentFeatureJobsDesc: '查看、等待与取消后台任务。',
      agentFeatureScheduleTitle: '定时任务工具',
      agentFeatureScheduleDesc: '创建与管理定时任务。',
      agentFeatureGoalTitle: '目标工具',
      agentFeatureGoalDesc: '读取、创建与更新会话目标。',
      agentFeatureCommandGoalTitle: '目标命令',
      agentFeatureCommandGoalDesc: '通过斜杠命令管理会话目标。',
      agentFeatureTodoTitle: '待办工具',
      agentFeatureTodoDesc: '维护任务清单的工具。',
      agentFeatureWebTitle: '网络工具',
      agentFeatureWebDesc: '搜索与抓取网页内容。',
      agentFeatureAskUserTitle: '向用户提问',
      agentFeatureAskUserDesc: '让模型向用户提出澄清问题。',
      agentFeatureCordisTitle: 'Cordis 检查工具',
      agentFeatureCordisDesc: '检查运行时的 Cordis 服务与方法。',
      agentFeaturePresentTitle: '文件展示工具',
      agentFeaturePresentDesc: '向用户展示生成的交付文件。',
      agentFeatureDocumentTitle: '文档工具',
      agentFeatureDocumentDesc: '读取与处理文档内容。',
      agentFeaturePluginManagerTitle: '插件管理工具',
      agentFeaturePluginManagerDesc: '在会话中列出、启停与安装插件。',
      agentFeaturePluginMarketTitle: '插件市场工具',
      agentFeaturePluginMarketDesc: '浏览与安装插件市场中的插件。',
      agentFeatureSkillFilesystemTitle: '文件系统技能',
      agentFeatureSkillFilesystemDesc: '从文件系统目录发现技能。',
      agentFeatureSkillToolTitle: '技能工具',
      agentFeatureSkillToolDesc: '允许模型加载并调用技能。',
      agentFeaturePlanModeTitle: '计划模式',
      agentFeaturePlanModeDesc: '让模型先制定计划再执行。',
      agentFeatureCompactionTitle: '上下文压缩',
      agentFeatureCompactionDesc: '在上下文过长时压缩历史。',
      agentFeatureCompactCommandTitle: '压缩命令',
      agentFeatureCompactCommandDesc: '通过斜杠命令手动触发上下文压缩。',
      agentFeaturePrunerTitle: '工具结果裁剪',
      agentFeaturePrunerDesc: '裁剪过长的工具输出以节省上下文。',
      agentFeatureSubagentControlTitle: '子代理控制',
      agentFeatureSubagentControlDesc: '向子代理发送消息、等待结果并查看代理树。',
      agentFeatureSubagentTitle: '子代理',
      agentFeatureSubagentDesc: '把任务委派给独立的子代理；可配置子代理使用的预设。',
      agentFeatureSubagentForkTitle: '分叉子代理',
      agentFeatureSubagentForkDesc: '从当前对话上下文分叉出一个子代理。',
      agentFeatureWorkflowPtcTitle: 'PTC 工作流引擎',
      agentFeatureWorkflowPtcDesc: '运行由脚本编排的多代理工作流。',
      agentFeatureWorkflowToolTitle: '工作流工具',
      agentFeatureWorkflowToolDesc: '让模型启动脚本化工作流。',
      agentField_prefix: '前缀',
      agentField_suffix: '后缀',
      agentField_complete: '完整提示',
      agentField_includeRuntimeContext: '运行时上下文',
      agentField_maxBytes: '最大字节数',
      agentField_timeZone: '时区',
      agentField_refreshIntervalMs: '刷新间隔（毫秒）',
      agentField_enableRunInBackground: '允许后台运行',
      agentField_promoteOnTimeout: '超时后转后台',
      agentField_read: '读取',
      agentField_readImage: '读取图片',
      agentField_write: '写入',
      agentField_edit: '编辑',
      agentField_applyPatch: '应用补丁',
      agentField_sampleOverCapGlobResults: '超限采样 glob 结果',
      agentField_globMaxResults: 'glob 最大结果数',
      agentField_grepMaxMatches: 'grep 最大匹配数',
      agentField_timeoutMs: '超时（毫秒）',
      agentField_waitTimeoutMs: '等待超时（毫秒）',
      agentField_maxWaitTimeoutMs: '最长等待超时（毫秒）',
      agentField_maxConsecutiveWakes: '最大连续唤醒',
      agentField_allowParallelInProgress: '允许多个进行中任务',
      agentField_search: '搜索',
      agentField_fetch: '抓取',
      agentField_searchMaxResults: '搜索最大结果数',
      agentField_searchTimeoutMs: '搜索超时（毫秒）',
      agentField_fetchTimeoutMs: '抓取超时（毫秒）',
      agentField_fetchMaxOutputChars: '抓取最大输出字符数',
      agentField_mode: '模式',
      agentField_timeout: '超时',
      agentField_includeDefaultRoots: '包含默认根目录',
      agentField_customSkillDirs: '自定义技能目录',
      agentField_section: '区段',
      agentField_thresholdChars: '阈值字符数',
      agentField_headChars: '头部字符数',
      agentField_tailChars: '尾部字符数',
      agentField_interrupt: '允许中断',
      agentField_provider: '提供方',
      agentField_toolName: '工具名',
      agentField_agentPreset: '子代理预设',
      agentField_allowedAgentPresets: '允许的子代理预设',
      agentField_modelSelection: '模型选择',
      agentField_modelDiscovery: '模型发现',
      agentField_maxDepth: '最大深度',
      agentFieldDesc_agentPreset: '子代理默认使用的 Agent Preset；留空继承当前预设或宿主默认。',
      agentFieldDesc_allowParallelInProgress: '允许待办清单中同时存在多个进行中的任务。',
      agentFieldDesc_allowedAgentPresets: '允许子代理切换的预设白名单。',
      agentFieldDesc_applyPatch: '启用补丁应用工具 apply_patch。',
      agentFieldDesc_complete: '将前缀作为完整系统提示，抑制后缀及其他所有区段。',
      agentFieldDesc_customSkillDirs: '额外扫描的技能目录（每行一个路径）。',
      agentFieldDesc_edit: '启用文件编辑工具 edit。',
      agentFieldDesc_enableRunInBackground: '允许命令在后台继续运行。',
      agentFieldDesc_fetch: '启用网页抓取工具 web_fetch。',
      agentFieldDesc_fetchMaxOutputChars: 'fetch 返回内容的最大字符数。',
      agentFieldDesc_fetchTimeoutMs: '网页抓取超时时间（毫秒）。',
      agentFieldDesc_globMaxResults: 'glob 返回结果的最大数量。',
      agentFieldDesc_grepMaxMatches: 'grep 返回匹配项的最大数量。',
      agentFieldDesc_headChars: '工具结果裁剪时保留的头部字符数。',
      agentFieldDesc_includeDefaultRoots: '扫描默认技能根目录（包括项目与内置目录）。',
      agentFieldDesc_includeRuntimeContext: '在系统提示中包含运行时上下文区段。',
      agentFieldDesc_interrupt: '允许中断正在运行的子代理。',
      agentFieldDesc_maxBytes: '读取指令文件的最大字节数。',
      agentFieldDesc_maxConsecutiveWakes: '单个任务连续唤醒的最大次数。',
      agentFieldDesc_maxDepth: '子代理最大递归委派深度。',
      agentFieldDesc_maxWaitTimeoutMs: '等待任务的超时上限（毫秒）。',
      agentFieldDesc_mode: '提问工具的交互模式（legacy 为阻塞式，timed 为限时模式）。',
      agentFieldDesc_modelDiscovery: '暴露 list_subagent_models，让模型发现可选模型。',
      agentFieldDesc_modelSelection: '允许调用方为子代理选择模型。',
      agentFieldDesc_prefix: '系统提示开头的角色前缀文本。',
      agentFieldDesc_promoteOnTimeout: '命令超时后提升为后台任务继续处理。',
      agentFieldDesc_provider: '选择该功能使用的执行提供方；保持默认通常即可。',
      agentFieldDesc_read: '启用文件读取工具 read。',
      agentFieldDesc_readImage: '启用图片读取工具 read_image。',
      agentFieldDesc_refreshIntervalMs: '时间上下文的刷新间隔（毫秒）。',
      agentFieldDesc_sampleOverCapGlobResults: 'glob 超过结果上限时进行采样，而不是只保留前 N 项。',
      agentFieldDesc_search: '启用网页搜索工具 web_search。',
      agentFieldDesc_searchMaxResults: '网页搜索结果的最大数量。',
      agentFieldDesc_searchTimeoutMs: '网页搜索的超时时间（毫秒）。',
      agentFieldDesc_section: '计划模式启用时注入的策略说明文本。',
      agentFieldDesc_suffix: '系统提示结尾的角色后缀文本。',
      agentFieldDesc_tailChars: '工具结果裁剪时保留的尾部字符数。',
      agentFieldDesc_thresholdChars: '触发工具结果裁剪的字符阈值。',
      agentFieldDesc_timeZone: '时间上下文使用的时区（IANA 名称，如 Asia/Shanghai）。',
      agentFieldDesc_timeout: '限时提问模式的等待秒数，-1 表示不自动继续。',
      agentFieldDesc_timeoutMs: '文件搜索操作超时时间（毫秒）。',
      agentFieldDesc_toolName: '暴露给模型的工具名；修改后需同步工具清单和子代理引用。',
      agentFieldDesc_waitTimeoutMs: '等待后台任务的默认超时时间（毫秒）。',
      agentFieldDesc_write: '启用文件写入工具 write。',
      orderTitle: '注入顺序',
      orderModeNative: 'DSH 原生顺序',
      orderModeCustom: '自定义顺序',
      orderEnable: '启用自定义顺序',
      orderReset: '恢复原生顺序',
      orderNativeHint: '当前为 DSH 原生顺序，下方按类别归类显示（不代表实际注入顺序的连续排列）。启用自定义顺序时会把当前顺序按类别块归并，可能改变注入顺序；启用后可拖动或用上移/下移调整。',
      orderCustomHint: '自定义顺序：在各自容器内拖动类别块、工具说明分组块或区段（也可用上移/下移）；松手落点为目标项位置（向下拖排在目标之后，向上拖排在目标之前）。每次调整立即保存，并按生效时机进入模型请求。',
      orderNativePendingHint: '已选择 DSH 原生顺序（待生效）；当前生效仍为{active}。下方按类别归类显示待生效视图。',
      orderCustomPendingHint: '已选择自定义顺序（待生效）；当前生效仍为{active}。启用时会把当前顺序按类别块归并，可能改变注入顺序；拖动调整的是待生效顺序。',
      orderPendingNextStep: '顺序修改待生效：新顺序将在下一步生效（当前生效仍为{mode}）。',
      orderPendingNextTurn: '顺序修改待生效：新顺序将在下个用户回合生效（当前生效仍为{mode}）。',
      orderSaved: '注入顺序已保存',
      orderEnabled: '已启用自定义顺序',
      orderResetDone: '已恢复 DSH 原生顺序',
      categoryBase: '基础系统提示',
      categoryGuidance: '工具说明',
      categoryCustom: '自定义区段',
      categoryEmpty: '此类别没有区段。',
      categoryCount: '{count} 个区段',
      categoryJump: '快速定位类别',
      collapse: '折叠',
      expand: '展开',
      dragHandle: '拖动排序：{name}',
      moveItemUp: '上移 {name}',
      moveItemDown: '下移 {name}',
      guidanceSharedGroup: '共享工具说明',
      guidanceUngroupedGroup: '未分组工具说明',
      guidanceSharedHint: '同时影响 {count} 条共享工具说明：{names}',
      guidanceCategoryHint: '工具与 MCP 相关提示的分组开关只影响提示文本，不改变工具是否可调用；逐区段的改写、禁用与恢复仍按原方式生效。',
      guidanceCounts: '主区段 {primary} · 受影响 {present} · 生效 {effective}',
      guidanceSharedOnlyCounts: '影响 {present} 条共享工具说明 · 生效 {effective}',
      guidanceEnableAll: '开启本组说明',
      guidanceDisableAll: '关闭本组说明',
      guidanceSharedOnlyHint: '影响 {count} 条共享工具说明：{names}',
      guidanceNonOrderable: '仅影响共享工具说明，不参与排序',
      guidanceSharedOnlyTitle: '仅影响共享工具说明的分组',
      guidanceOrphansTitle: '其他工具说明',
      dormantSectionsTitle: '当前不可用的区段',
      previewPendingOrder: '系统提示区段顺序待生效',
      addOrderNativeOnlyHint: '自定义顺序模式下，新自定义区段会追加到「自定义区段」块末尾；上面的顺序值仅在恢复原生顺序后生效。',
    }

    const en = {
      title: 'Context Deck',
      guideDescription: 'Control the tools, skills and system prompt per session, and preview what is actually injected',
      openDeck: 'Open Context Deck',
      refresh: 'Refresh',
      loading: 'Loading…',
      noSession: 'No current session is available, so the context deck cannot load.',
      loadFailedTitle: 'Failed to load',
      actionFailedTitle: 'Action failed',
      syncFailed: 'Auto refresh failed: {message}',
      retry: 'Retry',
      dismiss: 'Dismiss',
      updated: 'Updated',
      working: 'Working…',
      timing: 'Apply timing',
      timingNextStep: 'Next step',
      timingNextTurn: 'Next user turn',
      timingHint: 'Edits enter the model request at the selected timing',
      timingSaved: 'Timing updated',
      pendingGeneric: 'There are pending changes',
      pendingCount: 'Pending changes: {count}',
      pendingAppliesNextStep: 'They will take effect on the next step.',
      pendingAppliesNextTurn: 'They will take effect on the next user turn.',
      discardPending: 'Discard pending changes',
      discarding: 'Discarding…',
      pendingDiscarded: 'Pending changes discarded',
      tabTools: 'Tools',
      tabSkills: 'Skills',
      tabPrompt: 'System prompt',
      tabPreview: 'Injection preview',
      searchTools: 'Search tools…',
      searchSkills: 'Search skills…',
      groupFilter: 'Filter by group',
      allGroups: 'All groups',
      ungrouped: 'Ungrouped',
      groups: 'Groups',
      toolsList: 'Tools',
      skillsList: 'Skills',
      toolsNote: 'Toggles belong to this session and enter the model request at the selected timing.',
      skillsNote: 'Disabling a skill removes it from the skill catalog, the skill tool, and /name invocation.',
      manageGroups: 'Manage groups',
      newGroup: 'New group',
      editGroup: 'Edit group',
      noGroups: 'No groups yet.',
      noMembers: 'No members',
      enableAll: 'Enable all',
      disableAll: 'Disable all',
      stateOn: 'All on',
      stateOff: 'All off',
      stateMixed: 'Mixed',
      stateEmpty: 'Empty',
      groupCounts: '{present} available · {effective} active',
      groupNoMembers: 'No members defined',
      toolsEmpty: 'No matching tools.',
      skillsEmpty: 'No matching skills.',
      switchItem: 'Toggle {name}',
      badgeActive: 'Active',
      badgeDisabled: 'Off',
      badgePending: 'Pending',
      badgePendingOn: 'Pending enable',
      badgePendingOff: 'Pending disable',
      badgeUnavailable: 'Unavailable',
      groupsIn: 'Groups: {names}',
      source: 'Source',
      provider: 'Provider',
      whenToUse: 'When to use',
      modelInvocable: 'Model-discoverable',
      userInvocable: 'User-invocable',
      userOnly: 'User only',
      viewBody: 'View body',
      hideBody: 'Hide body',
      bodyLoading: 'Loading body…',
      bodyFailed: 'Failed to load body: {message}',
      warningsTitle: 'Notices',
      fullTextError: 'Failed to render the full system prompt: {message}',
      promptLocked: 'The complete system prompt is locked; sections cannot be edited.',
      sectionsTitle: 'System prompt sections',
      sectionsEmpty: 'No system prompt sections.',
      originTool: 'Tool',
      originSystem: 'System',
      originCustom: 'Custom',
      statusOriginal: 'Original',
      statusOverridden: 'Overridden',
      statusDisabled: 'Disabled',
      statusCustom: 'Custom',
      statusCustomDisabled: 'Disabled',
      statusRemoving: 'Removing',
      activeStatusOriginal: 'Active (original)',
      activeStatusOverridden: 'Active (override)',
      activeStatusDisabled: 'Disabled',
      activeStatusCustom: 'Active (custom)',
      activeStatusCustomDisabled: 'Disabled',
      activeStatusAbsent: 'Not active',
      activeLabel: 'Active',
      orderLabel: 'Order',
      titleLabel: 'Title',
      textLabel: 'Text',
      interpolate: 'Resolve {{variables}}',
      interpolateHint: 'Resolve {{variables}} in the text using the base rules.',
      viewOriginal: 'View original',
      savedOverride: 'Saved override',
      saveOverride: 'Save override',
      saveSection: 'Save',
      noChanges: 'No changes to save',
      textRequired: 'Text must not be empty',
      disableSection: 'Disable section',
      enableSection: 'Enable section',
      resetToOriginal: 'Reset to original',
      draftDirty: 'Unsaved changes',
      sectionSaved: 'Section saved',
      sectionEnabled: 'Section enabled',
      sectionDisabled: 'Section disabled',
      sectionReset: 'Section reset',
      sectionRemoved: 'Marked for removal',
      sectionAdded: 'Custom section added',
      customRemovingHint: 'This custom section will be removed from the prompt when the pending change takes effect.',
      deleteSection: 'Delete',
      confirmDelete: 'Confirm delete',
      confirmDeleteSection: 'Delete this custom section?',
      cancel: 'Cancel',
      dormantNotice: 'This section is currently unavailable: it does not exist in the current system prompt.',
      dormantReset: 'Reset',
      customTitlePlaceholder: 'Section title',
      customTextPlaceholder: 'Section text ({{variables}} allowed)',
      addSectionTitle: 'Add custom section',
      addSectionSubmit: 'Add section',
      adding: 'Adding…',
      orderInvalid: 'Order must be a valid number',
      previewNote: 'This is the injection snapshot computed from the currently effective configuration. It does not mean the full system prompt is resent, and pending edits are not included until they take effect.',
      previewActiveTools: 'Currently injected tools',
      previewNoTools: 'No tools are injected.',
      viewSchema: 'View parameter schema',
      noSchema: 'No parameter schema',
      previewActiveSkills: 'Currently injected skills',
      previewNoSkills: 'No skills are injected.',
      previewUserOnlySkills: 'User-only skills (not auto-injected into the catalog; still invocable via /name):',
      previewSystemPrompt: 'Current system prompt',
      previewEmptyPrompt: '(The current prompt is empty)',
      previewSectionStates: 'Section active status',
      previewContexts: 'Other automatic context',
      previewNoContexts: 'No other context.',
      previewNotInjected: 'Not injected, with reasons',
      previewNoExcluded: 'Nothing is excluded.',
      reasonDisabled: 'Disabled',
      reasonPendingEnable: 'Pending enable',
      reasonUnavailable: 'Currently unavailable',
      previewPending: 'Pending differences (not yet in the effective preview)',
      previewPendingNote: 'The following edits are not yet in the effective preview.',
      previewPendingTools: 'Pending tool changes',
      previewPendingSkills: 'Pending skill changes',
      previewPendingSections: 'Pending prompt section changes',
      previewNoPendingDetail: 'The pending configuration lists no specific differences.',
      manageGroupsTitle: 'Manage groups',
      manageToolGroups: 'Manage tool groups',
      manageSkillGroups: 'Manage skill groups',
      groupGlobalNote: 'Group definitions are global. They affect group buttons in every session, but never change existing toggle states.',
      close: 'Close',
      membersCount: '{count} members',
      edit: 'Edit',
      delete: 'Delete',
      confirmDeleteGroup: 'Delete group "{name}"?',
      confirmDeleteGroupHint: 'Existing tool or skill toggles are unaffected.',
      groupDeleted: 'Group deleted',
      groupSaved: 'Group saved',
      groupName: 'Group name',
      groupNamePlaceholder: 'Enter a group name',
      groupNameRequired: 'Group name is required',
      saveGroup: 'Save group',
      saving: 'Saving…',
      groupMembers: 'Members',
      selectedMembersCount: '{count} selected',
      removeMember: 'Remove {name}',
      addMemberPlaceholder: 'Add a member name manually',
      addMember: 'Add',
      candidates: 'Candidates',
      noCandidates: 'No candidates; type a name to add one.',
      backToList: 'Back to groups',
      groupNotFound: 'This group no longer exists; it may have been deleted.',
      groupsCount: 'Groups: {count}',
      toolGroupsEmptyTitle: 'No tool groups yet',
      toolGroupsEmptyHint: 'Bundle tools you often toggle together, then switch the whole group from the Tools tab.',
      skillGroupsEmptyTitle: 'No skill groups yet',
      skillGroupsEmptyHint: 'Bundle skills you often use together, then switch the whole group from the Skills tab.',
      groupEditorNote: 'Set a group name and members. Definitions are global but never change existing toggle states.',
      groupMembersEmpty: 'No members yet. Select candidates below or type a member name.',
      searchCandidates: 'Search candidate members…',
      noMatchingCandidates: 'No matching candidates.',
      groupSchemeTitle: 'Group schemes',
      groupSchemeHint: 'Group edits are saved automatically. You can also snapshot the full group scheme for later, or reset it to the built-in default groups. These actions never change session toggle states.',
      saveGroupSettings: 'Save group settings',
      restoreSavedGroupSettings: 'Restore saved scheme',
      restoreDefaultGroups: 'Restore default groups',
      savedGroupSettingsSummary: 'Saved scheme: {tools} tool groups · {skills} skill groups',
      savedGroupSettingsNone: 'No custom settings saved yet',
      saveGroupSettingsOverwriteTitle: 'Overwrite the saved group scheme?',
      saveGroupSettingsOverwriteHint: 'The current {count} groups will replace the saved {savedCount} groups. The current group list stays unchanged.',
      restoreSavedGroupSettingsTitle: 'Restore the saved group scheme?',
      restoreSavedGroupSettingsHint: 'The saved {savedCount} groups will replace the current {count} groups. Session toggle states stay unchanged.',
      restoreDefaultGroupsTitle: 'Restore default groups?',
      restoreDefaultGroupsHint: 'The built-in default groups will replace the current {count} groups. Session toggle states stay unchanged.',
      confirmOverwriteGroupSettings: 'Overwrite',
      confirmRestoreGroupSettings: 'Restore',
      confirmRestoreDefaultGroups: 'Restore defaults',
      groupSettingsSaved: 'Group settings saved',
      savedGroupSettingsRestored: 'Saved group scheme restored',
      defaultGroupsRestored: 'Default groups restored',
      tabScenarios: 'Scenarios',
      scenariosTitle: 'Scenario presets',
      scenariosIntro: 'Scenarios are stored globally in the current profile and can be loaded in any session. Save the current tool, skill, and system-prompt control settings; loading replaces those settings in the current session and follows its apply timing. Scenarios do not include group definitions.',
      saveScenario: 'Save current as scenario',
      scenarioName: 'Scenario name',
      scenarioNamePlaceholder: 'e.g. Coding, Research, Presentation',
      scenarioNameRequired: 'Scenario name is required',
      scenarioNameTaken: 'A scenario with this name already exists',
      scenarioSavePendingHint: 'There are pending changes; they will be included in the saved scenario.',
      saveScenarioSubmit: 'Save scenario',
      saveScenarioName: 'Save name',
      scenarioRename: 'Rename',
      scenarioRenameTitle: 'Rename scenario',
      scenariosEmptyTitle: 'No saved scenarios yet',
      scenariosEmptyHint: 'Use “Save current as scenario” to store the current tool, skill, and system-prompt control settings, then load them in any session.',
      scenarioToolsOff: 'Tools off: {count}',
      scenarioToolsAllOn: 'All tools on',
      scenarioSkillsOff: 'Skills off: {count}',
      scenarioSkillsAllOn: 'All skills on',
      scenarioPromptSummary: 'System prompt — {summary}',
      scenarioPromptNone: 'unchanged',
      scenarioPromptOverrides: 'overrides: {count}',
      scenarioPromptDisabled: 'disabled sections: {count}',
      scenarioPromptCustom: 'custom sections: {count}',
      scenarioPromptOrder: 'custom order',
      scenarioLoad: 'Load',
      scenarioUpdateCurrent: 'Update from current',
      scenarioLoadNamed: 'Load scenario "{name}"',
      scenarioUpdateCurrentNamed: 'Update scenario "{name}" from the current session',
      scenarioRenameNamed: 'Rename scenario "{name}"',
      scenarioDeleteNamed: 'Delete scenario "{name}"',
      scenarioLoadTitle: 'Load scenario "{name}"?',
      scenarioLoadHint: 'This replaces the tool, skill, and system-prompt settings in the current session. Tools and skills that the scenario does not disable will be on after loading, including ones currently off. Group definitions are unchanged.',
      scenarioLoadReplacePendingHint: 'Existing pending changes will also be replaced by the scenario settings.',
      scenarioLoadPendingHint: 'The apply timing is “Next user turn”, so the loaded settings will enter the pending state first.',
      scenarioUpdateTitle: 'Update scenario "{name}" from the current session?',
      scenarioUpdateHint: 'The saved control settings will be overwritten with the current desired settings from this session. The session and other scenarios are unchanged.',
      scenarioUpdatePendingHint: 'Pending changes in the current session will also be included when updating the scenario.',
      scenarioDeleteTitle: 'Delete scenario "{name}"?',
      scenarioDeleteHint: 'Only this scenario is deleted. The current session and other scenarios are unchanged.',
      confirmLoadScenario: 'Load scenario',
      confirmUpdateScenario: 'Update scenario',
      scenarioSaved: 'Scenario "{name}" saved',
      scenarioLoaded: 'Scenario "{name}" loaded',
      scenarioUpdated: 'Scenario "{name}" updated from the current settings',
      scenarioRenamed: 'Scenario renamed to "{name}"',
      scenarioDeleted: 'Scenario "{name}" deleted',
      scenarioBoundPromptBadge: 'Agent prompt policy / bound to {id}',
      scenarioBoundCannotDelete: 'This prompt scenario is bound to an Agent Preset and cannot be deleted independently. Update its prompt from the Agent Presets tab or the Scenarios tab.',
      scenarioLoadPromptOnlyHint: 'This scenario only contains a system prompt policy; loading it replaces the system prompt settings without changing tool or skill switches.',
      agentPresetTitle: 'Agent Preset',
      agentPresetHint: 'Turn the current session’s tool, skill, and system-prompt controls into a native DSH Agent Preset. It copies the source preset’s complete plugin composition and installs a new profile bundle without switching the current session or default preset.',
      agentPresetCreate: 'Create Agent Preset…',
      agentPresetFormTitle: 'Create Agent Preset',
      agentPresetSource: 'Source preset: {name} ({id})',
      agentPresetLoading: 'Checking the source preset and current settings…',
      agentPresetUnavailableTitle: 'Agent Preset creation is unavailable',
      agentPresetPreviewFailed: 'Could not check creation prerequisites: {message}',
      agentPresetReasonAgentPresets: 'The Agent Preset service is unavailable in this runtime.',
      agentPresetReasonManager: 'No profile plugin manager is available to install the generated bundle.',
      agentPresetReasonStore: 'The preset bundle storage directory for this profile could not be determined.',
      agentPresetReasonSessionInactive: 'This session is not active. Open it and try again.',
      agentPresetReasonNoPreset: 'This session is not composed under an Agent Preset, so its plugin composition cannot be copied.',
      agentPresetReasonPresetBroken: 'The source preset failed activation and cannot be snapshotted.',
      agentPresetReasonUnreadable: 'The source preset’s plugin declaration could not be read.',
      agentPresetReasonGeneratedUnreadable: 'This source preset was generated by this feature, but its saved base declaration cannot be read.',
      agentPresetReasonUnsupported: 'The source preset already contains a Context Deck control layer and cannot be copied safely.',
      agentPresetReasonUnknown: 'Unknown reason: {detail}',
      agentPresetSkillsSkipped: 'Source skills off: {count} (not saved)',
      agentPresetPendingHint: 'Pending changes will be included in the snapshot.',
      agentPresetName: 'Preset name',
      agentPresetNamePlaceholder: 'e.g. Code review',
      agentPresetNameRequired: 'Enter an Agent Preset name',
      agentPresetDescription: 'Description (optional)',
      agentPresetDescriptionPlaceholder: 'Describe what this mode is for',
      agentPresetDescriptionTooLong: 'Description must be at most 400 characters',
      agentPresetId: 'Preset ID',
      agentPresetIdPlaceholder: 'lowercase letters, digits, and hyphens, e.g. code-review',
      agentPresetIdInvalid: 'Preset ID must contain only lowercase letters, digits, and hyphens, start with a letter or digit, and be at most 48 characters',
      agentPresetIdTaken: 'An Agent Preset with this ID already exists',
      agentPresetIdTaken: 'An Agent Preset with this ID already exists',
      agentPresetIncludeSkills: 'Also fix skill switches',
      agentPresetIncludeSkillsHint: 'Off by default. When checked, skills disabled in this session stay disabled in the new preset.',
      agentPresetWarningInstall: 'Confirming generates and installs a new profile bundle. It may run the package manager and modify profile dependencies, and it affects the entire profile.',
      agentPresetWarningComposition: 'The source preset’s complete plugin declaration is copied verbatim, including config values and conditional expressions. This is not a redacted export, and future changes to the source preset will not be synced.',
      agentPresetWarningUse: 'The current session will not switch automatically. A started preset session cannot change presets; select the new preset in a new session’s mode selector.',
      agentPresetWarningTitle: 'Before you continue',
      agentPresetSubmit: 'Generate and install',
      agentPresetCreated: 'Agent Preset created',
      agentPresetInstalled: 'Installed “{name}” ({id}). Select it in a new session’s mode selector; the current session and default preset are unchanged.',
      agentPresetRestart: 'Installed “{name}” ({id}). Restart DSH before it appears in the mode selector.',
      agentPresetRefreshHint: 'If it does not appear in the mode selector yet, refresh the page.',
      agentPresetWarnings: 'Installer notice: {warnings}',
      agentPresetClose: 'Done',
      tabAgent: 'Agent Presets',
      agentPaneTitle: 'Agent Preset builder',
      agentPaneHint: 'Create a complete Agent Preset from a blank draft, the current session, or an existing preset: configure the feature composition, available tools and skills, and the default prompt, then install it as a profile bundle.',
      agentPaneLoading: 'Loading the Agent Preset workspace…',
      agentPaneLoadFailed: 'Could not load the Agent Preset workspace: {message}',
      agentPaneUnavailable: 'The Agent Preset builder is unavailable',
      agentInstallUnavailable: 'No profile plugin manager is available, so generated bundles cannot be installed here. You can still edit the draft, but the install action is disabled.',
      agentSourceSectionTitle: 'Choose a source',
      agentSourceSectionHint: 'Start from a blank draft, or copy the complete plugin composition from the current session or an existing preset.',
      agentSourceBlank: 'Start blank',
      agentSourceSession: 'Copy current session',
      agentSourcePresetSelect: 'Copy an existing preset',
      agentSourcePresetPlaceholder: 'Choose a preset to copy…',
      agentSourcePresetCopy: 'Copy selected preset',
      agentSourcePresetBroken: '(broken, cannot copy)',
      agentSourceSessionUnavailable: 'The current session is unavailable, so it cannot be copied: {message}',
      agentSourceBusy: 'Preparing the draft…',
      agentSourceChosen: 'Source draft loaded',
      agentSourceCurrent: 'Source: {source}',
      agentSourceKindBlank: 'Blank',
      agentSourceKindSession: 'Current session',
      agentSourceKindPreset: 'Preset {id}',
      agentSourceDiscard: 'Discard and choose another source',
      agentSourceWarnings: 'Source notices',
      agentPromptSourceLabel: 'Prompt source: {source}',
      agentPromptSourceEmpty: 'Empty',
      agentPromptSourceLinked: 'Linked prompt scenario',
      agentPromptSourceMissing: 'Linked prompt scenario missing',
      agentPromptSourceLegacy: 'Legacy snapshot',
      agentPromptSourceSession: 'Current session',
      agentPromptSourceScenario: 'Loaded scenario',
      agentPromptSourcePresetDefault: 'Saved as preset default prompt',
      agentPromptSourceYaml: 'From YAML configuration',
      agentPromptSourceUnknown: 'Unknown',
      agentPromptOrderOn: 'Custom order enabled',
      agentPromptOrderOff: 'Custom order off',
      agentBasicSectionTitle: 'Basic information',
      agentPresetIdHint: 'Unique identifier that cannot be changed after creation; lowercase letters, digits, and hyphens only, up to 48 characters.',
      agentPresetNameHint: 'Name shown in the mode selector, up to 80 characters.',
      agentPresetDescriptionHint: 'One sentence describing what this preset is for; shown in the mode selector.',
      agentPresetNameTooLong: 'Preset name must be at most 80 characters',
      agentFeaturesSectionTitle: 'Features and plugin composition',
      agentFeaturesSectionHint: 'Edit known plugin configuration through feature cards. Unrecognized rows are kept untouched and can be edited in the current configuration YAML.',
      agentCategoryAddFeature: 'Add feature',
      agentCategoryAddPlaceholder: 'Choose a feature to add…',
      agentCategoryAddButton: 'Add',
      agentFeatureAddOne: 'Add another',
      agentFeatureAdded: 'Added feature: {name}',
      agentFeatureRemoved: 'Removed feature: {name}',
      agentFeatureRemove: 'Remove',
      agentFeatureRemoveNamed: 'Remove {name}',
      agentFeatureProvidedTools: 'Enabled tools: {tools}',
      agentFeatureNoEnabledTools: 'Provided tools not enabled: {tools}',
      agentFeatureExcludedTools: 'Not enabled: {tools}',
      agentFeatureNoFields: 'This feature has no editable fields.',
      agentFeatureExprReadonly: 'Provided by an expression; edit it in the current configuration YAML',
      agentFeaturePresetInherit: 'Inherit from parent (unspecified)',
      agentFeaturePresetUnknown: 'current value not in list',
      agentFeaturePresetThisDraft: 'current draft',
      agentFeaturePresetChecklistEmpty: 'No presets available.',
      agentWhitelistSectionTitle: 'Tool and skills available to this preset',
      agentWhitelistHint: 'The checked items here are the tools and skills this Agent is actually configured with. A scenario import only adds the items enabled in that scenario; the session Context Deck and scenarios can only turn items off or back on within this range and cannot add unconfigured capabilities. To add more, check them here, adjust the feature composition, or import another scenario.',
      agentToolsAllowlist: 'Available tools',
      agentSkillsAllowlist: 'Available skills',
      agentAllowedCount: '{count} configured',
      agentToolSearchPlaceholder: 'Search tools…',
      agentSkillSearchPlaceholder: 'Search skills…',
      agentAddToolPlaceholder: 'Type a tool name to add',
      agentAddSkillPlaceholder: 'Type a skill name to add',
      agentAddTool: 'Add tool',
      agentAddSkill: 'Add skill',
      agentAllowEmpty: 'No matching options.',
      agentScenarioSectionTitle: 'Import configuration from a scenario',
      agentScenarioSectionHint: 'Choose a saved scenario to import: scenarios with a template snapshot copy the source preset’s plugin/feature composition, actually enabled tools/skills, and prompt policy into this preset; disabled tools are not added to the available set and no scenario binding is created. Older scenarios have no composition snapshot and fall back to approximate known tools from the current session.',
      agentScenarioSelectPlaceholder: 'Choose a scenario…',
      agentScenarioBound: 'bound preset {id}',
      agentScenarioKindPrompt: 'prompt only',
      agentScenarioApplyTools: 'Import tools',
      agentScenarioApplySkills: 'Import skills',
      agentScenarioApplyPrompt: 'Import prompt',
      agentScenarioApplyAll: 'Import all configuration',
      agentScenarioApplied: 'Imported tools, skills, and prompt configuration from scenario "{name}"',
      agentScenarioAppliedPrompt: 'Imported the prompt configuration from scenario "{name}"',
      agentScenarioLegacyHint: 'This scenario was saved by an older version and has no feature-composition snapshot. Import can only approximate tool features from the current session; non-tool features and third-party plugins cannot be restored. Re-save the scenario from its source session or use "Update from current" in the Scenarios tab.',
      agentPromptSectionTitle: 'System prompt policy',
      agentPromptPolicyHint: 'Edit sections in the existing System Prompt tab for the current session, then come back and capture them with "Use current session prompt". The default prompt is stored in the preset itself, used by new sessions, and can still be modified within a session; no bound scenario is created.',
      agentUseCurrentPrompt: 'Use current session prompt',
      agentClearPrompt: 'Clear prompt policy',
      agentPromptCaptured: 'Captured the current session prompt',
      agentPromptCleared: 'Prompt policy cleared',
      agentLoadScenarioPrompt: 'Load the selected scenario prompt',
      agentPromptScenarioPlaceholder: 'Choose a scenario to load prompt…',
      agentYamlSectionTitle: 'Current configuration YAML',
      agentYamlHint: 'This document contains basic information, the plugin composition, available tools/skills, and the default prompt; it syncs automatically when the configuration above or a scenario import changes. Edit it directly and apply.',
      agentYamlOpen: 'Expand current configuration YAML',
      agentYamlHide: 'Collapse current configuration YAML',
      agentYamlLoading: 'Syncing YAML…',
      agentYamlApply: 'Apply',
      agentYamlApplied: 'Applied the current configuration YAML',
      agentYamlInvalid: 'YAML parsing returned an invalid configuration',
      agentYamlParseFailed: 'Could not parse YAML: {message}',
      agentYamlSerializeFailed: 'Could not generate YAML: {message}',
      agentYamlDirtyHint: 'The YAML has unapplied changes; it will resync with the current configuration after you apply or cancel.',
      agentYamlReset: 'Reset to current configuration',
      agentSaveSectionTitle: 'Create and install',
      agentSaveHint: 'Generates and installs a new profile bundle. It may run the package manager and modify profile dependencies, and it affects the entire profile.',
      agentSaveSubmit: 'Create and install Agent Preset',
      agentSaveSuccess: 'Agent Preset created',
      agentSaveApplied: 'Created "{name}" ({id}). Package: {packageName}; available tools: {defaultToolCount}, available skills: {defaultSkillCount}, and the default prompt are saved with the preset. The current session was not switched; select the preset in a new session’s mode selector.',
      agentSaveRestart: 'Created "{name}" ({id}). Package: {packageName}; available tools: {defaultToolCount}, available skills: {defaultSkillCount}, and the default prompt are saved with the preset. Restart DSH before it appears in the mode selector; the current session was not switched.',
      agentSaveAgain: 'Create another',
      agentViewCreate: 'New preset',
      agentViewManage: 'Manage presets',
      agentManageHint: 'Only Agent Presets generated by Context Deck are listed here. Built-in and third-party presets are not managed here and can still be copied from New preset.',
      agentManageLoading: 'Loading generated presets…',
      agentManageLoadFailed: 'Could not load generated presets: {message}',
      agentManageWarnings: 'Management notices',
      agentManageEmptyTitle: 'No Context Deck generated Agent Presets yet',
      agentManageEmptyHint: 'Create one from New preset, or copy an existing preset. Built-in and third-party presets are not managed here.',
      agentManageBusy: 'Working…',
      agentManageEditLoadFailed: 'Could not load the edit draft: {message}',
      agentManageIdLine: 'ID: {id}',
      agentManageDefaultBadge: 'Default preset',
      agentManageLegacyBadge: 'Legacy (read-only)',
      agentManageHealthOk: 'Healthy',
      agentManageHealthBroken: 'Broken',
      agentManageHealthUnavailable: 'Unavailable',
      agentManageHealthPendingUpdate: 'Restart pending update',
      agentManageHealthPendingDelete: 'Pending deletion',
      agentManageHealthUnknown: 'Unknown state',
      agentManageLiveSessions: 'Active sessions: {count}',
      agentManageDefaults: 'Configured: {tools} available tools · {skills} available skills · prompt saved with preset',
      agentManageBrokenReason: 'Broken: {message}',
      agentManagePendingError: 'Last maintenance error: {message}',
      agentManageEdit: 'Edit',
      agentManageDelete: 'Delete',
      agentManageReadonlyLegacy: 'Legacy generated presets are read-only and cannot be edited; copy it into a new V2 preset or delete it.',
      agentManageEditPendingDelete: 'This preset is waiting for a restart to finish deletion and cannot be edited.',
      agentManageEditUnavailable: 'This preset is not currently available in the preset list and cannot be edited.',
      agentManageEditNoManager: 'The profile plugin manager is unavailable, so generated presets cannot be edited.',
      agentManageEditBlocked: 'This preset cannot be edited right now.',
      agentManageDeleteDefault: 'This is the current default preset and cannot be deleted; choose another default preset in the DSH Agent Preset settings first.',
      agentManageDeletePending: 'This preset is already pending deletion and will be cleaned up after a restart.',
      agentManageDeleteNoManager: 'No profile plugin manager is available, so generated presets cannot be deleted.',
      agentManageDeleteBlocked: 'This preset cannot be deleted right now.',
      agentManageEditTitle: 'Edit preset',
      agentManageEditHint: 'Editing the Context Deck generated preset "{name}" ({id}).',
      agentManageEditChip: 'Editing: {id}',
      agentManagePackageName: 'Package name',
      agentManageCancelEdit: 'Cancel editing and return to management',
      agentManageSaveSectionTitle: 'Save changes',
      agentManageSaveHint: 'Saving updates this generated preset’s available tools, available skills, and default prompt in place; active sessions keep the old configuration until a restart or a new session.',
      agentManageSaveSubmit: 'Save preset changes',
      agentManageSavedTitle: 'Preset changes saved',
      agentManageSavedRestartTitle: 'Saved; takes effect after restart',
      agentManageSavedApplied: 'Updated "{name}" ({id}). Package: {packageName}; available tools: {defaultToolCount}, available skills: {defaultSkillCount}, and the default prompt are saved with the preset.',
      agentManageSavedRestart: 'Saved changes to "{name}" ({id}); restart DSH for them to take effect.',
      agentManageSavedInUse: 'Saved changes to "{name}" ({id}); restart DSH for them to take effect. Active sessions using this preset keep the old configuration; new sessions or a restart use the new configuration.',
      agentManageConflict: 'Save failed: this preset changed since it was opened ({message}). Return to the management list and reopen it for editing.',
      agentManageBack: 'Back to management',
      agentManageEditPromptDefault: 'The default prompt is saved with the preset; no prompt-only scenario is created or bound, new sessions use the default prompt, and sessions can still modify it.',
      agentManageEditLiveHint: '{count} active session(s) are currently using this preset; saving requires a restart to take effect, and active sessions keep the old configuration.',
      agentManageDeleteConfirmTitle: 'Delete generated preset "{name}"?',
      agentManageDeleteConfirmName: 'Name: {name} · ID: {id}',
      agentManageDeleteConfirmSessions: 'Active sessions: {count}',
      agentManageReferencedBy: 'Referenced by other presets: {ids}',
      agentManageNoReferences: 'No other presets reference it.',
      agentManageDeleteConfirm: 'Confirm delete',
      agentManageDeleteConfirmWarn: 'Deleting removes this generated preset, its available tools, available skills, and default prompt; sessions using it keep the old configuration until they close.',
      agentManageDeleteAppliedTitle: 'Generated preset deleted',
      agentManageDeleteApplied: 'Deleted "{id}".',
      agentManageDeleteRestartTitle: 'Marked for deletion',
      agentManageDeleteRestart: 'Marked for deletion; cleanup completes after a restart.',
      agentManageDeleteRestartDetail: 'Preset: {id} ({packageName})',
      agentCategoryIdentity: 'Identity and prompt',
      agentCategoryTools: 'Tools',
      agentCategorySkills: 'Skills',
      agentCategoryContext: 'Context',
      agentCategoryPlanning: 'Planning and compaction',
      agentCategoryDelegation: 'Delegation and workflows',
      agentCategoryInteraction: 'Interaction',
      agentFeaturePersonaTitle: 'Persona',
      agentFeaturePersonaDesc: 'Set the persona prefix and suffix for the system prompt, plus optional prompt switches.',
      agentFeatureProgressTitle: 'Progress updates',
      agentFeatureProgressDesc: 'Give the model progress hints while long-running work is in flight.',
      agentFeatureInstructionsTitle: 'Agent instructions',
      agentFeatureInstructionsDesc: 'Read instruction files from the workspace into context.',
      agentFeatureTimeTitle: 'Time context',
      agentFeatureTimeDesc: 'Provide the current time and time zone to the model.',
      agentFeatureWorkingDirTitle: 'Working directory context',
      agentFeatureWorkingDirDesc: 'Tell the model the current working directory.',
      agentFeatureLatestReminderTitle: 'Latest reminder',
      agentFeatureLatestReminderDesc: 'Inject the latest reminder into context.',
      agentFeatureNativeRegistryTitle: 'Native tool registry',
      agentFeatureNativeRegistryDesc: 'Built-in registry that exposes natively registered tools.',
      agentFeaturePtcRegistryTitle: 'PTC tool registry',
      agentFeaturePtcRegistryDesc: 'Expose tools through programmatic tool calling (PTC).',
      agentFeatureBashTitle: 'Bash tool',
      agentFeatureBashDesc: 'The bash tool for running shell commands.',
      agentFeaturePwshTitle: 'PowerShell tool',
      agentFeaturePwshDesc: 'Tool for running commands through PowerShell.',
      agentFeatureFsTitle: 'File system tools',
      agentFeatureFsDesc: 'Tools for reading, writing, and editing files and applying patches.',
      agentFeatureFsSearchTitle: 'File search tools',
      agentFeatureFsSearchDesc: 'Search file names and contents in the project (glob / grep).',
      agentFeatureJobsTitle: 'Background job tools',
      agentFeatureJobsDesc: 'Inspect, wait for, and cancel background jobs.',
      agentFeatureScheduleTitle: 'Scheduling tool',
      agentFeatureScheduleDesc: 'Create and manage scheduled tasks.',
      agentFeatureGoalTitle: 'Goal tools',
      agentFeatureGoalDesc: 'Read, create, and update session goals.',
      agentFeatureCommandGoalTitle: 'Goal command',
      agentFeatureCommandGoalDesc: 'Manage session goals through a slash command.',
      agentFeatureTodoTitle: 'Todo tool',
      agentFeatureTodoDesc: 'Tool for maintaining a task list.',
      agentFeatureWebTitle: 'Web tools',
      agentFeatureWebDesc: 'Search the web and fetch page content.',
      agentFeatureAskUserTitle: 'Ask user',
      agentFeatureAskUserDesc: 'Let the model ask the user clarifying questions.',
      agentFeatureCordisTitle: 'Cordis inspect',
      agentFeatureCordisDesc: 'Inspect runtime Cordis services and methods.',
      agentFeaturePresentTitle: 'Present tool',
      agentFeaturePresentDesc: 'Show generated deliverable files to the user.',
      agentFeatureDocumentTitle: 'Document tool',
      agentFeatureDocumentDesc: 'Read and work with document content.',
      agentFeaturePluginManagerTitle: 'Plugin manager tools',
      agentFeaturePluginManagerDesc: 'List, toggle, and install plugins from a session.',
      agentFeaturePluginMarketTitle: 'Plugin market tools',
      agentFeaturePluginMarketDesc: 'Browse and install plugins from the plugin market.',
      agentFeatureSkillFilesystemTitle: 'Filesystem skills',
      agentFeatureSkillFilesystemDesc: 'Discover skills from filesystem directories.',
      agentFeatureSkillToolTitle: 'Skill tool',
      agentFeatureSkillToolDesc: 'Let the model load and invoke skills.',
      agentFeaturePlanModeTitle: 'Plan mode',
      agentFeaturePlanModeDesc: 'Have the model plan before acting.',
      agentFeatureCompactionTitle: 'Context compaction',
      agentFeatureCompactionDesc: 'Compact history when the context grows too long.',
      agentFeatureCompactCommandTitle: 'Compact command',
      agentFeatureCompactCommandDesc: 'Trigger context compaction manually via a slash command.',
      agentFeaturePrunerTitle: 'Tool result pruning',
      agentFeaturePrunerDesc: 'Prune oversized tool output to save context.',
      agentFeatureSubagentControlTitle: 'Sub-agent control',
      agentFeatureSubagentControlDesc: 'Message sub-agents, wait for results, and inspect the agent tree.',
      agentFeatureSubagentTitle: 'Sub-agents',
      agentFeatureSubagentDesc: 'Delegate work to separate sub-agents; configure which presets they may use.',
      agentFeatureSubagentForkTitle: 'Sub-agent fork',
      agentFeatureSubagentForkDesc: 'Fork a sub-agent from the current conversation context.',
      agentFeatureWorkflowPtcTitle: 'PTC workflow engine',
      agentFeatureWorkflowPtcDesc: 'Run scripted multi-agent workflows.',
      agentFeatureWorkflowToolTitle: 'Workflow tool',
      agentFeatureWorkflowToolDesc: 'Let the model launch scripted workflows.',
      agentField_prefix: 'Prefix',
      agentField_suffix: 'Suffix',
      agentField_complete: 'Complete prompt',
      agentField_includeRuntimeContext: 'Include runtime context',
      agentField_maxBytes: 'Max bytes',
      agentField_timeZone: 'Time zone',
      agentField_refreshIntervalMs: 'Refresh interval (ms)',
      agentField_enableRunInBackground: 'Allow background runs',
      agentField_promoteOnTimeout: 'Promote on timeout',
      agentField_read: 'Read',
      agentField_readImage: 'Read image',
      agentField_write: 'Write',
      agentField_edit: 'Edit',
      agentField_applyPatch: 'Apply patch',
      agentField_sampleOverCapGlobResults: 'Sample glob results over cap',
      agentField_globMaxResults: 'Glob max results',
      agentField_grepMaxMatches: 'Grep max matches',
      agentField_timeoutMs: 'Timeout (ms)',
      agentField_waitTimeoutMs: 'Wait timeout (ms)',
      agentField_maxWaitTimeoutMs: 'Max wait timeout (ms)',
      agentField_maxConsecutiveWakes: 'Max consecutive wakes',
      agentField_allowParallelInProgress: 'Allow parallel in-progress',
      agentField_search: 'Search',
      agentField_fetch: 'Fetch',
      agentField_searchMaxResults: 'Search max results',
      agentField_searchTimeoutMs: 'Search timeout (ms)',
      agentField_fetchTimeoutMs: 'Fetch timeout (ms)',
      agentField_fetchMaxOutputChars: 'Fetch max output chars',
      agentField_mode: 'Mode',
      agentField_timeout: 'Timeout',
      agentField_includeDefaultRoots: 'Include default roots',
      agentField_customSkillDirs: 'Custom skill directories',
      agentField_section: 'Section',
      agentField_thresholdChars: 'Threshold chars',
      agentField_headChars: 'Head chars',
      agentField_tailChars: 'Tail chars',
      agentField_interrupt: 'Allow interrupt',
      agentField_provider: 'Provider',
      agentField_toolName: 'Tool name',
      agentField_agentPreset: 'Sub-agent preset',
      agentField_allowedAgentPresets: 'Allowed sub-agent presets',
      agentField_modelSelection: 'Model selection',
      agentField_modelDiscovery: 'Model discovery',
      agentField_maxDepth: 'Max depth',
      agentFieldDesc_agentPreset: 'Agent Preset used by sub-agents by default; leave empty to inherit the current preset or host default.',
      agentFieldDesc_allowParallelInProgress: 'Allow multiple todos to be in progress at the same time.',
      agentFieldDesc_allowedAgentPresets: 'Presets sub-agents are allowed to switch to.',
      agentFieldDesc_applyPatch: 'Enable the apply_patch tool.',
      agentFieldDesc_complete: 'Use the prefix as the complete system prompt, suppressing the suffix and every other section.',
      agentFieldDesc_customSkillDirs: 'Additional skill directories to scan (one path per line).',
      agentFieldDesc_edit: 'Enable the edit tool.',
      agentFieldDesc_enableRunInBackground: 'Allow commands to keep running in the background.',
      agentFieldDesc_fetch: 'Enable the web_fetch tool.',
      agentFieldDesc_fetchMaxOutputChars: 'Maximum characters returned by web fetch.',
      agentFieldDesc_fetchTimeoutMs: 'Web fetch timeout in milliseconds.',
      agentFieldDesc_globMaxResults: 'Maximum number of results returned by glob.',
      agentFieldDesc_grepMaxMatches: 'Maximum number of matches returned by grep.',
      agentFieldDesc_headChars: 'Number of leading characters kept when pruning tool results.',
      agentFieldDesc_includeDefaultRoots: 'Scan the default skill roots, including project and bundled directories.',
      agentFieldDesc_includeRuntimeContext: 'Include the runtime context section in the system prompt.',
      agentFieldDesc_interrupt: 'Allow running sub-agents to be interrupted.',
      agentFieldDesc_maxBytes: 'Maximum bytes read from instruction files.',
      agentFieldDesc_maxConsecutiveWakes: 'Maximum consecutive wake-ups for a single job.',
      agentFieldDesc_maxDepth: 'Maximum recursive delegation depth for sub-agents.',
      agentFieldDesc_maxWaitTimeoutMs: 'Upper bound for task wait timeouts in milliseconds.',
      agentFieldDesc_mode: 'Question tool mode (legacy blocks until answered; timed uses a time limit).',
      agentFieldDesc_modelDiscovery: 'Expose list_subagent_models so the model can discover available models.',
      agentFieldDesc_modelSelection: 'Allow callers to choose a model for sub-agents.',
      agentFieldDesc_prefix: 'Persona prefix text placed at the start of the system prompt.',
      agentFieldDesc_promoteOnTimeout: 'Promote a timed-out command to a background job.',
      agentFieldDesc_provider: 'Execution provider for this feature; the default is usually fine.',
      agentFieldDesc_read: 'Enable the read tool.',
      agentFieldDesc_readImage: 'Enable the read_image tool.',
      agentFieldDesc_refreshIntervalMs: 'Refresh interval for the time context in milliseconds.',
      agentFieldDesc_sampleOverCapGlobResults: 'Sample glob results when over the cap instead of keeping only the first N.',
      agentFieldDesc_search: 'Enable the web_search tool.',
      agentFieldDesc_searchMaxResults: 'Maximum number of web search results.',
      agentFieldDesc_searchTimeoutMs: 'Web search timeout in milliseconds.',
      agentFieldDesc_section: 'Guidance text injected while plan mode is active.',
      agentFieldDesc_suffix: 'Persona suffix text placed at the end of the system prompt.',
      agentFieldDesc_tailChars: 'Number of trailing characters kept when pruning tool results.',
      agentFieldDesc_thresholdChars: 'Character threshold that triggers tool result pruning.',
      agentFieldDesc_timeZone: 'Time zone for the time context (IANA name, e.g. Asia/Shanghai).',
      agentFieldDesc_timeout: 'Wait seconds for timed ask-user mode; -1 disables automatic continuation.',
      agentFieldDesc_timeoutMs: 'Timeout for file search operations in milliseconds.',
      agentFieldDesc_toolName: 'Tool name exposed to the model; changing it requires syncing the tool list and sub-agent references.',
      agentFieldDesc_waitTimeoutMs: 'Default wait timeout for background jobs in milliseconds.',
      agentFieldDesc_write: 'Enable the write tool.',
      orderTitle: 'Injection order',
      orderModeNative: 'DSH native order',
      orderModeCustom: 'Custom order',
      orderEnable: 'Enable custom order',
      orderReset: 'Restore native order',
      orderNativeHint: 'Currently the DSH native order. Sections below are grouped by category for display and do not represent the contiguous injection order. Enabling custom order merges the current order into category blocks, which can change the injection order; after enabling, drag or use move up/down to adjust it.',
      orderCustomHint: 'Custom order: drag category blocks, guidance groups, or sections within their own containers (or use move up/down). Dropping on a target places the item at that position (dragging down goes after it, dragging up goes before it). Each change is saved immediately and enters the model request at the selected timing.',
      orderNativePendingHint: 'DSH native order selected (pending); the active order is still {active}. The grouped view below shows the pending native mode.',
      orderCustomPendingHint: 'Custom order selected (pending); the active order is still {active}. Enabling merges the current order into category blocks, which can change the injection order; dragging adjusts the pending order.',
      orderPendingNextStep: 'Order change pending: the new order takes effect on the next step (currently active: {mode}).',
      orderPendingNextTurn: 'Order change pending: the new order takes effect on the next user turn (currently active: {mode}).',
      orderSaved: 'Injection order saved',
      orderEnabled: 'Custom order enabled',
      orderResetDone: 'DSH native order restored',
      categoryBase: 'Base system prompt',
      categoryGuidance: 'Tool guidance',
      categoryCustom: 'Custom sections',
      categoryEmpty: 'No sections in this category.',
      categoryCount: '{count} sections',
      categoryJump: 'Jump to category',
      collapse: 'Collapse',
      expand: 'Expand',
      dragHandle: 'Drag to reorder: {name}',
      moveItemUp: 'Move {name} up',
      moveItemDown: 'Move {name} down',
      guidanceSharedGroup: 'Shared guidance',
      guidanceUngroupedGroup: 'Ungrouped guidance',
      guidanceSharedHint: 'Also toggles {count} shared guidance: {names}',
      guidanceCategoryHint: 'Group switches for tool and MCP prompts only affect prompt text, not whether tools are callable; per-section override, disable, and reset still work as before.',
      guidanceCounts: 'Primary {primary} · affected {present} · active {effective}',
      guidanceSharedOnlyCounts: 'Affects {present} shared guidance · active {effective}',
      guidanceEnableAll: 'Enable group guidance',
      guidanceDisableAll: 'Disable group guidance',
      guidanceSharedOnlyHint: 'Affects {count} shared guidance: {names}',
      guidanceNonOrderable: 'Affects shared guidance only; not sortable',
      guidanceSharedOnlyTitle: 'Groups affecting shared guidance only',
      guidanceOrphansTitle: 'Other tool guidance',
      dormantSectionsTitle: 'Currently unavailable sections',
      previewPendingOrder: 'Prompt section order pending',
      addOrderNativeOnlyHint: 'In custom order mode, a new custom section is appended to the end of the Custom sections block; the order value above only takes effect after restoring native order.',
    }

    // ---------------------------------------------------------------- tokens

    const TONES = {
      neutral: 'var(--dsw-alias-label-secondary)',
      accent: 'var(--dsw-alias-brand-primary)',
      success: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      error: 'var(--dsw-alias-state-error-primary)',
      idle: 'var(--dsw-alias-state-idle-primary)',
    }

    const CSS = `
.cdeck-root, .cdeck-root * { box-sizing: border-box; }
.cdeck-root { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.5; }
.cdeck-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; padding: 4px 9px; font: inherit; font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px; cursor: pointer; white-space: nowrap; transition: background .12s ease, border-color .12s ease, opacity .12s ease; }
.cdeck-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-brand-primary); }
.cdeck-btn:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-btn--sm { padding: 2px 7px; font-size: 11px; border-radius: 6px; }
.cdeck-btn--primary { color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); font-weight: 600; }
.cdeck-btn--primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); opacity: .88; }
.cdeck-btn--danger { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); background: transparent; }
.cdeck-btn--danger:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-state-error-primary); }
.cdeck-btn--ghost { background: transparent; border-color: transparent; }
.cdeck-btn--ghost:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.cdeck-btn:focus-visible, .cdeck-iconbtn:focus-visible, .cdeck-switch:focus-visible, .cdeck-tab:focus-visible, .cdeck-hdr-btn:focus-visible, .cdeck-input:focus-visible, .cdeck-check input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cdeck-iconbtn { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 26px; height: 26px; padding: 0; color: var(--dsw-alias-label-secondary); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
.cdeck-iconbtn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.cdeck-iconbtn:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-hdr-btn { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; color: var(--dsw-alias-label-secondary); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
.cdeck-hdr-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.cdeck-input { width: 100%; min-width: 0; padding: 5px 8px; font: inherit; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; }
.cdeck-input:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); }
.cdeck-input:focus { border-color: var(--dsw-alias-brand-primary); outline: none; }
.cdeck-input:disabled { opacity: .55; cursor: not-allowed; }
.cdeck-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .75; }
select.cdeck-input { cursor: pointer; }
.cdeck-textarea { min-height: 120px; resize: vertical; font-family: inherit; line-height: 1.55; white-space: pre-wrap; }
.cdeck-pre { margin: 0; padding: 8px; overflow-x: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; }
.cdeck-details > summary { cursor: pointer; user-select: none; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.cdeck-details > summary:hover { color: var(--dsw-alias-label-primary); }
.cdeck-details[open] > summary { margin-bottom: 4px; }
.cdeck-tab { display: inline-flex; align-items: center; gap: 5px; padding: 6px 9px; font: inherit; font-size: 12px; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-bottom: 2px solid transparent; border-radius: 6px 6px 0 0; cursor: pointer; white-space: nowrap; }
.cdeck-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); }
.cdeck-tab[aria-selected="true"] { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); font-weight: 600; }
.cdeck-switch { position: relative; flex: 0 0 auto; width: 32px; height: 18px; padding: 0; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; cursor: pointer; transition: background .15s ease, border-color .15s ease; }
.cdeck-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.cdeck-switch:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-switch__knob { position: absolute; top: 50%; left: 2px; width: 12px; height: 12px; margin-top: -6px; border-radius: 50%; background: var(--dsw-alias-label-secondary); transition: left .15s ease, background .15s ease; }
.cdeck-switch[aria-checked="true"] .cdeck-switch__knob { left: 16px; background: var(--dsw-alias-bg-base); }
.cdeck-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; }
.cdeck-check input { margin: 0; accent-color: var(--dsw-alias-brand-primary); }
.cdeck-check input:disabled { cursor: not-allowed; }
.cdeck-spin { animation: cdeck-spin .8s linear infinite; }
@keyframes cdeck-spin { to { transform: rotate(360deg); } }
.cdeck-scroll { scrollbar-width: thin; scrollbar-color: var(--dsw-alias-border-l2) transparent; }
.cdeck-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.cdeck-scroll::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 4px; }
.cdeck-scroll::-webkit-scrollbar-track { background: transparent; }
.cdeck-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 1px 6px; font-size: 10.5px; line-height: 17px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; }
.cdeck-overlay { position: absolute; inset: 0; z-index: 20; display: flex; flex-direction: column; overflow: hidden; background: var(--dsw-alias-bg-base); }
.cdeck-group-overlay { background: var(--dsw-alias-bg-base); }
.cdeck-group-header { flex: 0 0 auto; display: flex; align-items: flex-start; gap: 12px; padding: 17px 18px 15px; background: var(--dsw-alias-bg-base); border-bottom: 1px solid var(--dsw-alias-border-l1); }
.cdeck-group-icon { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; }
.cdeck-group-heading { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.cdeck-group-title { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.35; letter-spacing: -0.005em; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-group-subtitle { margin: 0; max-width: 680px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-group-iconbtn { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; color: var(--dsw-alias-label-secondary); background: transparent; border: 1px solid transparent; border-radius: 9px; cursor: pointer; transition: background .12s ease, border-color .12s ease, color .12s ease; }
.cdeck-group-iconbtn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); border-color: var(--dsw-alias-border-l1); }
.cdeck-group-iconbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cdeck-group-iconbtn:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-group-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
.cdeck-group-container { flex: 1 0 auto; width: 100%; max-width: 860px; margin: 0 auto; padding: 16px 18px 32px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cdeck-group-notice { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; font-size: 11.5px; line-height: 1.5; border: 1px solid; border-radius: 10px; overflow-wrap: anywhere; }
.cdeck-group-notice--ok { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 32%, transparent); }
.cdeck-group-notice--error { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 32%, transparent); }
.cdeck-group-notice-icon { flex: 0 0 auto; display: inline-flex; margin-top: 2px; }
.cdeck-group-empty-wrap { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; min-height: 320px; padding: 12px 0 36px; }
.cdeck-group-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; max-width: 480px; padding: 30px 24px 26px; text-align: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.4%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; }
.cdeck-group-empty-icon { display: inline-flex; align-items: center; justify-content: center; width: 56px; height: 56px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; }
.cdeck-group-empty-title { margin: 0; font-size: 15px; font-weight: 650; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.cdeck-group-empty-hint { margin: 0; max-width: 360px; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.cdeck-group-empty-actions { display: flex; justify-content: center; margin-top: 4px; }
.cdeck-group-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-group-count { display: inline-flex; align-items: center; height: 28px; padding: 0 10px; font-size: 11.5px; font-weight: 550; line-height: 1; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.8%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; white-space: nowrap; }
.cdeck-group-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 0 11px; font: inherit; font-size: 12px; line-height: 1; font-weight: 550; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; cursor: pointer; white-space: nowrap; transition: background .12s ease, border-color .12s ease, color .12s ease, opacity .12s ease; }
.cdeck-group-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, var(--dsw-alias-bg-base)); }
.cdeck-group-btn:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-group-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cdeck-group-btn--primary { color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); font-weight: 600; }
.cdeck-group-btn--primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); opacity: .88; }
.cdeck-group-btn--lg { min-height: 36px; padding: 0 14px; font-size: 12px; border-radius: 10px; }
.cdeck-group-btn--delete { color: var(--dsw-alias-label-secondary); background: transparent; border-color: transparent; }
.cdeck-group-btn--delete:hover:not(:disabled) { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); border-color: transparent; }
.cdeck-group-btn--danger { color: var(--dsw-alias-state-error-primary); background: transparent; border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent); }
.cdeck-group-btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); border-color: var(--dsw-alias-state-error-primary); }
.cdeck-group-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 12px; align-items: stretch; min-width: 0; }
.cdeck-group-card { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 13px 14px 11px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-group-card-head { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.cdeck-group-avatar { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; font-size: 13px; font-weight: 650; line-height: 1; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; user-select: none; }
.cdeck-group-card-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cdeck-group-card-name { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-group-card-meta { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-group-state { flex: 0 0 auto; display: inline-flex; align-items: center; padding: 2px 8px; font-size: 10.5px; line-height: 16px; font-weight: 550; border: 1px solid; border-radius: 999px; white-space: nowrap; }
.cdeck-group-card-members { display: flex; flex-wrap: wrap; gap: 5px; min-width: 0; }
.cdeck-group-chip { display: inline-flex; align-items: center; max-width: 100%; padding: 1px 7px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; line-height: 18px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; overflow-wrap: anywhere; }
.cdeck-group-card-members-empty { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.cdeck-group-card-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 9px; border-top: 1px solid var(--dsw-alias-border-l1); }
.cdeck-group-confirm { display: flex; flex-direction: column; gap: 9px; margin-top: auto; padding: 11px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, var(--dsw-alias-bg-base)); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent); border-radius: 11px; }
.cdeck-group-confirm-main { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.cdeck-group-confirm-icon { flex: 0 0 auto; display: inline-flex; margin-top: 1px; color: var(--dsw-alias-state-error-primary); }
.cdeck-group-confirm-title { font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-group-confirm-hint { margin-top: 2px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.cdeck-group-confirm-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; }
.cdeck-group-editor { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cdeck-group-panel { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 14px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-group-panel-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-group-panel-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.cdeck-group-panel-title { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 13px; font-weight: 600; line-height: 1.45; }
.cdeck-group-count-pill { display: inline-flex; align-items: center; padding: 1px 7px; font-size: 10px; line-height: 17px; font-weight: 550; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; white-space: nowrap; }
.cdeck-group-label { font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.cdeck-group-input { width: 100%; min-width: 0; height: 36px; padding: 0 11px; font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; transition: border-color .15s ease, box-shadow .15s ease; }
.cdeck-group-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .7; }
.cdeck-group-input:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, var(--dsw-alias-border-l2)); }
.cdeck-group-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.cdeck-group-input:disabled { opacity: .55; cursor: not-allowed; }
.cdeck-group-input--compact { height: 34px; font-size: 12.5px; border-radius: 9px; }
.cdeck-group-members { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.cdeck-group-member { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; padding: 2px 3px 2px 9px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; }
.cdeck-group-member-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 20px; overflow-wrap: anywhere; }
.cdeck-group-member-remove { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 19px; height: 19px; padding: 0; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-radius: 50%; cursor: pointer; transition: background .12s ease, color .12s ease; }
.cdeck-group-member-remove:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.cdeck-group-member-remove:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cdeck-group-member-remove:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-group-inline-empty { padding: 9px 10px; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 2.5%, transparent); border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px; }
.cdeck-group-add-row { display: flex; align-items: center; gap: 7px; min-width: 0; }
.cdeck-group-search { position: relative; display: flex; align-items: center; min-width: 0; }
.cdeck-group-search-icon { position: absolute; left: 10px; display: inline-flex; color: var(--dsw-alias-label-secondary); pointer-events: none; }
.cdeck-group-search .cdeck-group-input { padding-left: 30px; }
.cdeck-group-candidate-list { display: flex; flex-direction: column; gap: 2px; max-height: 270px; overflow-y: auto; padding: 4px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; }
.cdeck-group-option { display: flex; align-items: flex-start; gap: 8px; min-width: 0; padding: 7px 8px; border-radius: 8px; cursor: pointer; user-select: none; transition: background .12s ease; }
.cdeck-group-option:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.cdeck-group-option[data-selected="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent); }
.cdeck-group-option input { flex: 0 0 auto; width: 14px; height: 14px; margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.cdeck-group-option input:disabled { cursor: not-allowed; }
.cdeck-group-option-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.cdeck-group-option-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; font-weight: 550; line-height: 1.45; overflow-wrap: anywhere; }
.cdeck-group-option-desc { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-group-form-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding-top: 2px; }
.cdeck-group-scheme-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-group-scheme-meta { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-group-scheme .cdeck-group-confirm { margin-top: 0; }
.cdeck-scenario-pane { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cdeck-scenario-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 10px; min-width: 0; padding: 13px 14px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-scenario-head > .cdeck-scenario-btn { margin-left: auto; }
.cdeck-scenario-head-main { flex: 1 1 260px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cdeck-scenario-title { font-size: 15px; font-weight: 650; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.cdeck-scenario-hint { max-width: 680px; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-scenario-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 0 11px; font: inherit; font-size: 12px; line-height: 1; font-weight: 550; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; cursor: pointer; white-space: nowrap; transition: background .12s ease, border-color .12s ease, color .12s ease, opacity .12s ease; }
.cdeck-scenario-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, var(--dsw-alias-bg-base)); }
.cdeck-scenario-btn:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-scenario-btn--primary { color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); font-weight: 600; }
.cdeck-scenario-btn--primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); opacity: .88; }
.cdeck-scenario-btn--delete { color: var(--dsw-alias-label-secondary); background: transparent; border-color: transparent; }
.cdeck-scenario-btn--delete:hover:not(:disabled) { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); border-color: transparent; }
.cdeck-scenario-btn--danger { color: var(--dsw-alias-state-error-primary); background: transparent; border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent); }
.cdeck-scenario-btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); border-color: var(--dsw-alias-state-error-primary); }
.cdeck-scenario-btn:focus-visible, .cdeck-scenario-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cdeck-scenario-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 30px 22px 28px; text-align: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.4%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; }
.cdeck-scenario-empty-icon { display: inline-flex; align-items: center; justify-content: center; width: 56px; height: 56px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; }
.cdeck-scenario-empty-title { font-size: 14px; font-weight: 650; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.cdeck-scenario-empty-hint { max-width: 400px; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-scenario-form { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 14px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-scenario-form-title { font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.cdeck-scenario-form-hint { font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-scenario-label { font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.cdeck-scenario-input { width: 100%; min-width: 0; height: 36px; padding: 0 11px; font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; transition: border-color .15s ease, box-shadow .15s ease; }
.cdeck-scenario-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .7; }
.cdeck-scenario-input:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, var(--dsw-alias-border-l2)); }
.cdeck-scenario-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.cdeck-scenario-input:disabled { opacity: .55; cursor: not-allowed; }
.cdeck-scenario-error { display: flex; align-items: flex-start; gap: 7px; padding: 9px 11px; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent); border-radius: 10px; overflow-wrap: anywhere; }
.cdeck-scenario-error-icon { flex: 0 0 auto; display: inline-flex; margin-top: 1px; }
.cdeck-scenario-form-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.cdeck-scenario-list { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.cdeck-scenario-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px 11px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-scenario-card-main { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.cdeck-scenario-name { font-size: 13.5px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-scenario-chips { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.cdeck-scenario-chip { display: inline-flex; align-items: center; max-width: 100%; padding: 1px 8px; font-size: 10.5px; line-height: 18px; font-weight: 550; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; white-space: nowrap; }
.cdeck-scenario-chip--warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent); }
.cdeck-scenario-prompt { font-size: 11px; line-height: 1.55; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-scenario-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; padding-top: 9px; border-top: 1px solid var(--dsw-alias-border-l1); }
.cdeck-scenario-confirm { display: flex; flex-direction: column; gap: 9px; padding: 11px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, var(--dsw-alias-bg-base)); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent); border-radius: 11px; }
.cdeck-scenario-confirm-main { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.cdeck-scenario-confirm-icon { flex: 0 0 auto; display: inline-flex; margin-top: 1px; color: var(--dsw-alias-state-error-primary); }
.cdeck-scenario-confirm-title { font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-scenario-confirm-hint { margin-top: 2px; font-size: 11px; line-height: 1.55; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-scenario-confirm-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; }
.cdeck-agentpreset-card { display: flex; flex-direction: column; gap: 11px; min-width: 0; padding: 13px 14px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-agentpreset-head { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
.cdeck-agentpreset-head-main { flex: 1 1 auto; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cdeck-agentpreset-icon { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; }
.cdeck-agentpreset-head > .cdeck-scenario-btn { flex: 0 0 auto; margin-left: auto; }
.cdeck-agentpreset-title { font-size: 13px; font-weight: 650; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.cdeck-agentpreset-hint { max-width: 680px; font-size: 11.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-body { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.cdeck-agentpreset-loading { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cdeck-agentpreset-section-title { font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.cdeck-agentpreset-source { font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.cdeck-agentpreset-field-desc { font-size: 10.5px; line-height: 1.5; }
.cdeck-agentpreset-check { display: flex; align-items: flex-start; gap: 8px; min-width: 0; font-size: 12px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); cursor: pointer; }
.cdeck-agentpreset-check input { flex: 0 0 auto; width: 14px; height: 14px; margin: 3px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.cdeck-agentpreset-check-hint { margin: -5px 0 0 22px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-warning { display: flex; flex-direction: column; gap: 4px; padding: 10px 11px; font-size: 11px; line-height: 1.55; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 6%, var(--dsw-alias-bg-base)); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); border-radius: 10px; overflow-wrap: anywhere; }
.cdeck-agentpreset-warning-title { display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-state-warn-primary); }
.cdeck-agentpreset-warning ul { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 2px; }
.cdeck-agentpreset-warning li { margin: 0; }
.cdeck-agentpreset-result { display: flex; flex-direction: column; gap: 8px; padding: 12px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 3%, var(--dsw-alias-bg-base)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsw-alias-border-l1)); border-radius: 11px; }
.cdeck-agentpreset-result-title { display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 650; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.cdeck-agentpreset-result-text { font-size: 11.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-result-actions { display: flex; justify-content: flex-end; }
.cdeck-agentpreset-save-error { margin-top: 2px; }
.cdeck-agentpreset-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.cdeck-agentpreset-pane { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cdeck-agentpreset-pane-head { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 13px 14px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-agentpreset-pane-title { font-size: 15px; font-weight: 650; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.cdeck-agentpreset-pane-hint { max-width: 720px; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-notice { display: flex; align-items: flex-start; gap: 7px; padding: 9px 11px; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-base)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, var(--dsw-alias-border-l1)); border-radius: 10px; overflow-wrap: anywhere; }
.cdeck-agentpreset-section { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 13px 14px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.cdeck-agentpreset-subtitle { font-size: 12px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-agentpreset-source-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.cdeck-agentpreset-source-preset { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.cdeck-agentpreset-source-preset-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-agentpreset-editor-head { flex-direction: row; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 10px 14px; }
.cdeck-agentpreset-editor-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.cdeck-agentpreset-feature-group { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cdeck-agentpreset-feature { display: flex; flex-direction: column; gap: 9px; min-width: 0; padding: 11px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; }
.cdeck-agentpreset-feature-head { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.cdeck-agentpreset-feature-main { flex: 1 1 auto; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.cdeck-agentpreset-feature-title { font-size: 12.5px; font-weight: 650; line-height: 1.45; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-agentpreset-feature-desc { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-feature-tools { font-size: 10.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.cdeck-agentpreset-feature-tools-excluded { color: var(--dsw-alias-state-warn-primary); }
.cdeck-agentpreset-feature-head > .cdeck-scenario-btn { flex: 0 0 auto; }
.cdeck-agentpreset-feature-add { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-agentpreset-feature-add > .cdeck-scenario-btn { margin-left: auto; }
.cdeck-agentpreset-fields { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cdeck-agentpreset-readonly { padding: 7px 9px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base)); border: 1px dashed var(--dsw-alias-border-l2); border-radius: 8px; overflow-wrap: anywhere; }
.cdeck-agentpreset-inline { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-agentpreset-inline > .cdeck-scenario-input,
.cdeck-agentpreset-inline > select.cdeck-scenario-input { flex: 1 1 220px; min-width: 160px; width: auto; }
.cdeck-agentpreset-inline > input.cdeck-scenario-input[type="search"] { flex: 1 1 180px; }
.cdeck-agentpreset-inline-check { align-items: center; gap: 6px; font-weight: 500; }
.cdeck-agentpreset-inline-check input { margin-top: 0; }
.cdeck-agentpreset-add-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.cdeck-agentpreset-add-row > .cdeck-scenario-input { flex: 1 1 200px; min-width: 140px; width: auto; }
.cdeck-agentpreset-category { display: flex; flex-direction: column; gap: 9px; min-width: 0; }
.cdeck-agentpreset-category-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; padding-top: 3px; }
.cdeck-agentpreset-category-title { font-size: 12px; font-weight: 650; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.cdeck-agentpreset-category-head .cdeck-agentpreset-add-row { flex: 1 1 auto; justify-content: flex-end; }
.cdeck-agentpreset-whitelist { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cdeck-agentpreset-whitelist-col { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.cdeck-agentpreset-option-list { display: flex; flex-direction: column; gap: 2px; max-height: 220px; overflow: auto; padding: 4px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; }
.cdeck-agentpreset-option { display: flex; align-items: flex-start; gap: 7px; min-width: 0; padding: 4px 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 1.45; color: var(--dsw-alias-label-primary); border-radius: 6px; cursor: pointer; overflow-wrap: anywhere; }
.cdeck-agentpreset-option:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.cdeck-agentpreset-option input { flex: 0 0 auto; width: 13px; height: 13px; margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.cdeck-agentpreset-textarea { height: auto; min-height: 84px; padding: 9px 11px; resize: vertical; line-height: 1.55; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.cdeck-agentpreset-yaml { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cdeck-agentpreset-yaml-text { min-height: 200px; white-space: pre; overflow: auto; }
.cdeck-agentpreset-view-switch { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.cdeck-agentpreset-management { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.cdeck-agentpreset-managed-list { display: flex; flex-direction: column; gap: 9px; min-width: 0; }
.cdeck-agentpreset-managed-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 13px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 2.2%, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 13px; }
.cdeck-agentpreset-managed-head { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 9px; min-width: 0; }
.cdeck-agentpreset-managed-main { flex: 1 1 240px; display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.cdeck-agentpreset-managed-name-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.cdeck-agentpreset-managed-name { font-size: 13px; font-weight: 650; line-height: 1.45; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.cdeck-agentpreset-managed-id { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.cdeck-agentpreset-managed-meta { font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.cdeck-agentpreset-managed-actions { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.cdeck-agentpreset-delete-confirm { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cdeck-agentpreset-delete-confirm-meta { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cdeck-handle { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 22px; height: 22px; padding: 0; font: inherit; font-size: 13px; line-height: 1; color: var(--dsw-alias-label-secondary); background: transparent; border: 1px solid transparent; border-radius: 5px; cursor: grab; user-select: none; box-sizing: border-box; }
.cdeck-handle:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.cdeck-handle:active { cursor: grabbing; }
.cdeck-handle:disabled { opacity: .45; cursor: not-allowed; }
.cdeck-handle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cdeck-dragsource { opacity: .55; }
@media (prefers-reduced-motion: reduce) { .cdeck-spin { animation: none; } .cdeck-btn, .cdeck-switch, .cdeck-switch__knob, .cdeck-tab, .cdeck-group-btn, .cdeck-group-iconbtn, .cdeck-group-input, .cdeck-group-option, .cdeck-group-member-remove, .cdeck-scenario-btn, .cdeck-scenario-input { transition: none; } }
`

    const S = {
      root: { position: 'relative', display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'hidden', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', fontSize: 12, lineHeight: 1.5 },
      header: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px 8px', borderBottom: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-base)' },
      headerTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 },
      title: { fontSize: 13, fontWeight: 650, letterSpacing: '0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      timingRow: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, rowGap: 4, minWidth: 0 },
      timingLabel: { flex: '0 0 auto', fontSize: 11, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' },
      segmented: { display: 'inline-flex', flex: '0 0 auto', gap: 2, padding: 2, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8 },
      timingHint: { flex: '1 1 100%', fontSize: 10.5, lineHeight: 1.45, color: 'var(--dsw-alias-label-secondary)' },
      banner: { flex: '0 0 auto', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, margin: '8px 12px 0', padding: '7px 9px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-state-warn-primary)', borderRadius: 8 },
      bannerText: { flex: '1 1 140px', minWidth: 0, fontSize: 11.5, lineHeight: 1.5 },
      bannerTitle: { fontWeight: 600, color: 'var(--dsw-alias-state-warn-primary)', overflowWrap: 'anywhere' },
      bannerSub: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' },
      notice: { flex: '0 0 auto', display: 'flex', alignItems: 'flex-start', gap: 6, margin: '8px 12px 0', padding: '5px 8px', fontSize: 11.5, lineHeight: 1.45, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 7, overflowWrap: 'anywhere', wordBreak: 'break-word' },
      tabs: { flex: '0 0 auto', display: 'flex', gap: 2, padding: '8px 12px 0', overflowX: 'auto', borderBottom: '1px solid var(--dsw-alias-border-l1)' },
      body: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '10px 12px 28px', display: 'flex', flexDirection: 'column', gap: 10 },
      panel: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 },
      card: { display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0, padding: '9px 10px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 9 },
      cardHeader: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', minWidth: 0 },
      cardTitle: { fontSize: 12, fontWeight: 600, lineHeight: 1.45, overflowWrap: 'anywhere' },
      meta: { fontSize: 10.5, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' },
      badges: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, minWidth: 0 },
      desc: { fontSize: 11.5, lineHeight: 1.55, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, minWidth: 0 },
      sectionHeading: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', minWidth: 0 },
      sectionTitle: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 650, minWidth: 0, overflowWrap: 'anywhere' },
      toolbar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, minWidth: 0 },
      field: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 },
      fieldLabel: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' },
      row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0 },
      itemRow: { display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, padding: '7px 9px', background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8 },
      itemMain: { flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 },
      itemName: { fontFamily: MONO, fontSize: 11.5, fontWeight: 600, lineHeight: 1.4, overflowWrap: 'anywhere' },
      chipRow: { display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 },
      empty: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', padding: '4px 2px' },
      pendingRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '3px 0', minWidth: 0 },
      infoBox: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, padding: '8px 10px', fontSize: 11.5, lineHeight: 1.55, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, overflowWrap: 'anywhere' },
      subCard: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, padding: '6px 8px', background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 7 },
      categoryBlock: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, padding: '8px 9px', background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10 },
      groupCard: { display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0, padding: '8px 9px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 9 },
      sectionWrap: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
    }

    // --------------------------------------------------------------- helpers

    function errorMessage(error) {
      if (error === null || error === undefined) return 'Unknown error'
      if (typeof error === 'string') return error
      if (typeof error === 'object' && typeof error.message === 'string' && error.message.length > 0) return error.message
      try { return JSON.stringify(error) } catch { return String(error) }
    }

    function isSnapshot(value) {
      return !!value && typeof value === 'object' && !!value.tools && typeof value.tools === 'object'
        && !!value.skills && typeof value.skills === 'object' && !!value.prompt && typeof value.prompt === 'object'
    }

    function safeStringify(value) {
      try { return JSON.stringify(value, null, 2) } catch { return String(value) }
    }

    function computeDefaultOrder(sections) {
      let max = null
      for (const section of sections || []) {
        if (!section || section.dormant === true) continue
        // Custom-order ranks are small dense numbers; use the underlying DSH
        // order so a section added while custom order is active still lands
        // sensibly when the user later restores native order.
        const value = typeof section.nativeOrder === 'number' && Number.isFinite(section.nativeOrder)
          ? section.nativeOrder
          : section.order
        if (typeof value === 'number' && Number.isFinite(value)) {
          if (max === null || value > max) max = value
        }
      }
      return max === null ? 9000 : max + 10
    }

    const PROMPT_CATEGORIES = ['base', 'guidance', 'custom']

    function completeCategoryOrder(order) {
      const result = []
      for (const category of order || []) {
        if (PROMPT_CATEGORIES.includes(category) && !result.includes(category)) result.push(category)
      }
      for (const category of PROMPT_CATEGORIES) if (!result.includes(category)) result.push(category)
      return result
    }

    /** Build the client-side editable order layout from one snapshot. */
    function layoutFromSnapshot(snap) {
      const prompt = snap && snap.prompt ? snap.prompt : {}
      const sections = Array.isArray(prompt.sections) ? prompt.sections : []
      const order = prompt.order || {}
      const groups = prompt.guidance && Array.isArray(prompt.guidance.groups) ? prompt.guidance.groups : []
      const baseSections = []
      const customSections = []
      const guidance = new Map()
      for (const section of sections) {
        if (!section || section.dormant === true) continue
        if (section.category === 'custom') customSections.push(section.name)
        else if (section.category === 'guidance') guidance.set(section.name, section)
        else baseSections.push(section.name)
      }
      const groupOrder = []
      const groupSections = {}
      const covered = new Set()
      for (const group of groups) {
        if (!group || group.orderable !== true || typeof group.id !== 'string') continue
        if (groupOrder.includes(group.id)) continue
        groupOrder.push(group.id)
        const names = []
        for (const name of Array.isArray(group.sections) ? group.sections : []) {
          if (!guidance.has(name) || names.includes(name)) continue
          names.push(name)
          covered.add(name)
        }
        groupSections[group.id] = names
      }
      // Keep any guidance section the snapshot did not attribute to an orderable
      // group visible (and in the flattened order) instead of dropping it.
      const orphanGuidance = []
      for (const section of sections) {
        if (!section || section.dormant === true || section.category !== 'guidance') continue
        if (!covered.has(section.name)) orphanGuidance.push(section.name)
      }
      return { categoryOrder: completeCategoryOrder(order.categoryOrder), baseSections, customSections, groupOrder, groupSections, orphanGuidance }
    }

    function reconcileNameList(localList, snapshotList, allowed) {
      const result = []
      for (const name of localList || []) if (allowed.has(name) && !result.includes(name)) result.push(name)
      for (const name of snapshotList || []) if (allowed.has(name) && !result.includes(name)) result.push(name)
      return result
    }

    /** Keep a local drag/save layout, appending groups/sections that appear in a newer snapshot. */
    function reconcileLayout(local, snap) {
      const base = layoutFromSnapshot(snap)
      if (!local || typeof local !== 'object') return base
      const baseSections = reconcileNameList(local.baseSections, base.baseSections, new Set(base.baseSections))
      const customSections = reconcileNameList(local.customSections, base.customSections, new Set(base.customSections))
      const groupOrder = reconcileNameList(local.groupOrder, base.groupOrder, new Set(base.groupOrder))
      const groupSections = {}
      for (const groupId of groupOrder) {
        const allowed = new Set(base.groupSections[groupId] || [])
        groupSections[groupId] = reconcileNameList(local.groupSections && local.groupSections[groupId], base.groupSections[groupId] || [], allowed)
      }
      const orphanGuidance = reconcileNameList(local.orphanGuidance, base.orphanGuidance, new Set(base.orphanGuidance))
      return { categoryOrder: completeCategoryOrder(local.categoryOrder), baseSections, customSections, groupOrder, groupSections, orphanGuidance }
    }

    function categoryHasContent(layout, category) {
      if (category === 'base') return layout.baseSections.length > 0
      if (category === 'custom') return layout.customSections.length > 0
      if (category === 'guidance') {
        return layout.groupOrder.some(groupId => (layout.groupSections[groupId] || []).length > 0) || layout.orphanGuidance.length > 0
      }
      return false
    }

    function movableCategories(layout) {
      return layout.categoryOrder.filter(category => categoryHasContent(layout, category))
    }

    // Empty categories cannot persist an order (the Host normalizes them to the
    // end), so they stay pinned after the movable categories.
    function displayCategoryOrder(layout) {
      const movable = movableCategories(layout)
      return movable.concat(layout.categoryOrder.filter(category => !movable.includes(category)))
    }

    function flattenPromptLayout(layout) {
      const result = []
      for (const category of displayCategoryOrder(layout)) {
        if (category === 'base') {
          for (const name of layout.baseSections) result.push(name)
        } else if (category === 'custom') {
          for (const name of layout.customSections) result.push(name)
        } else if (category === 'guidance') {
          for (const groupId of layout.groupOrder) {
            for (const name of layout.groupSections[groupId] || []) result.push(name)
          }
          for (const name of layout.orphanGuidance) result.push(name)
        }
      }
      return result
    }

    function sectionContainerList(layout, container) {
      if (container === 'base') return layout.baseSections
      if (container === 'custom') return layout.customSections
      if (container === 'orphan-guidance') return layout.orphanGuidance
      if (typeof container === 'string' && container.startsWith('group:')) return layout.groupSections[container.slice(6)] || []
      return []
    }

    function withSectionContainerList(layout, container, list) {
      if (container === 'base') return { ...layout, baseSections: list }
      if (container === 'custom') return { ...layout, customSections: list }
      if (container === 'orphan-guidance') return { ...layout, orphanGuidance: list }
      if (typeof container === 'string' && container.startsWith('group:')) {
        return { ...layout, groupSections: { ...layout.groupSections, [container.slice(6)]: list } }
      }
      return layout
    }

    function moveArrayItem(list, fromIndex, toIndex) {
      if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return list
      const next = [...list]
      const moved = next.splice(fromIndex, 1)[0]
      next.splice(toIndex, 0, moved)
      return next
    }

    // Dragging down drops after the target; dragging up drops before it.
    function dropArrayItem(list, fromIndex, targetIndex) {
      if (fromIndex < 0 || fromIndex >= list.length || targetIndex < 0 || targetIndex >= list.length || fromIndex === targetIndex) return list
      const next = [...list]
      const moved = next.splice(fromIndex, 1)[0]
      next.splice(targetIndex, 0, moved)
      return next
    }

    function guidanceGroupTitle(t, group) {
      if (group && group.kind === 'shared') return t('guidanceSharedGroup')
      if (group && group.kind === 'ungrouped') return t('guidanceUngroupedGroup')
      return (group && (group.name || group.id)) || ''
    }

    function statusLabel(t, status, active) {
      const keys = active === true
        ? {
            original: 'activeStatusOriginal', overridden: 'activeStatusOverridden', disabled: 'activeStatusDisabled',
            custom: 'activeStatusCustom', 'custom-disabled': 'activeStatusCustomDisabled', absent: 'activeStatusAbsent',
          }
        : {
            original: 'statusOriginal', overridden: 'statusOverridden', disabled: 'statusDisabled',
            custom: 'statusCustom', 'custom-disabled': 'statusCustomDisabled', removing: 'statusRemoving',
          }
      const key = keys[status]
      return key === undefined ? String(status === undefined || status === null ? '' : status) : t(key)
    }

    function statusTone(status) {
      switch (status) {
        case 'overridden':
        case 'custom': return 'accent'
        case 'disabled':
        case 'custom-disabled': return 'warn'
        case 'removing': return 'error'
        default: return 'neutral'
      }
    }

    function activeTone(status) {
      switch (status) {
        case 'original':
        case 'custom': return 'success'
        case 'overridden': return 'accent'
        case 'disabled':
        case 'custom-disabled': return 'warn'
        default: return 'idle'
      }
    }

    function originLabel(t, origin) {
      switch (origin) {
        case 'tool': return t('originTool')
        case 'system': return t('originSystem')
        case 'custom': return t('originCustom')
        default: return String(origin === undefined || origin === null ? '' : origin)
      }
    }

    function stateLabel(t, state) {
      switch (state) {
        case 'on': return t('stateOn')
        case 'off': return t('stateOff')
        case 'mixed': return t('stateMixed')
        default: return t('stateEmpty')
      }
    }

    function stateTone(state) {
      switch (state) {
        case 'on': return 'success'
        case 'off': return 'neutral'
        case 'mixed': return 'warn'
        default: return 'idle'
      }
    }

    function statePillStyle(state) {
      const color = TONES[stateTone(state)] || TONES.neutral
      return {
        color,
        borderColor: 'color-mix(in srgb, ' + color + ' 32%, transparent)',
        background: 'color-mix(in srgb, ' + color + ' 8%, transparent)',
      }
    }

    function groupInitial(name) {
      const characters = Array.from(String(name || '').trim())
      return (characters[0] || '·').toUpperCase()
    }

    function itemBadges(t, item) {
      const badges = []
      if (item.effective) badges.push({ label: t('badgeActive'), tone: 'success' })
      if (!item.enabled) badges.push({ label: t('badgeDisabled'), tone: 'neutral' })
      if (item.pending) badges.push({ label: item.enabled ? t('badgePendingOn') : t('badgePendingOff'), tone: 'warn' })
      if (!item.effective && item.enabled && !item.pending) badges.push({ label: t('badgeUnavailable'), tone: 'idle' })
      return badges
    }

    function skillMarkers(t, item) {
      const markers = []
      if (item.modelInvocable) markers.push({ label: t('modelInvocable'), tone: 'accent' })
      if (item.userInvocable) markers.push({ label: item.modelInvocable ? t('userInvocable') : t('userOnly'), tone: 'accent' })
      return markers
    }

    function skillMeta(t, item) {
      const parts = []
      if (item.source) parts.push(t('source') + ': ' + item.source)
      if (item.provider) parts.push(t('provider') + ': ' + item.provider)
      return parts.join(' · ')
    }

    function exclusionReason(t, item) {
      if (!item.enabled) return { label: t('reasonDisabled'), tone: 'neutral' }
      if (item.pending && item.enabled) return { label: t('reasonPendingEnable'), tone: 'warn' }
      return { label: t('reasonUnavailable'), tone: 'idle' }
    }

    function filterItems(items, search, groupFilter, groups) {
      const query = (search || '').trim().toLowerCase()
      const group = groupFilter !== 'all' && groupFilter !== 'none'
        ? groups.find(candidate => candidate.id === groupFilter)
        : null
      const inGroup = (name) => {
        if (groupFilter === 'all') return true
        if (groupFilter === 'none') return !groups.some(candidate => (candidate.members || []).some(member => member.name === name))
        return !!group && (group.members || []).some(member => member.name === name)
      }
      return items.filter((item) => {
        if (!inGroup(item.name)) return false
        if (query.length === 0) return true
        return String(item.name || '').toLowerCase().includes(query)
          || String(item.description || '').toLowerCase().includes(query)
          || String(item.whenToUse || '').toLowerCase().includes(query)
      })
    }

    function buildMemberCandidates(snap, kind, selectedMembers) {
      const data = kind === 'tool' ? snap.tools : snap.skills
      const map = new Map()
      const add = (name, description) => {
        if (typeof name !== 'string' || name.length === 0) return
        const existing = map.get(name)
        if (existing === undefined) map.set(name, { name, description: description || '' })
        else if (!existing.description && description) existing.description = description
      }
      for (const entry of (data && data.catalog) || []) add(entry.name, entry.description)
      for (const entry of (data && data.items) || []) add(entry.name, entry.description)
      for (const name of selectedMembers || []) add(name, '')
      return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
    }

    // ------------------------------------------------------------- primitives

    function Spinner({ size = 12 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', className: 'cdeck-spin', 'aria-hidden': 'true', focusable: 'false', style: { flex: '0 0 auto' } },
        h('circle', { cx: 12, cy: 12, r: 9, fill: 'none', stroke: 'var(--dsw-alias-border-l2)', strokeWidth: 3 }),
        h('path', { d: 'M21 12a9 9 0 0 0-9-9', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' }))
    }

    function XIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M6 6l12 12M18 6L6 18' }))
    }

    function RefreshIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M20 11a8 8 0 0 0-14.3-4.3L4 8' }),
        h('path', { d: 'M4 3v5h5' }),
        h('path', { d: 'M4 13a8 8 0 0 0 14.3 4.3L20 16' }),
        h('path', { d: 'M20 21v-5h-5' }))
    }

    function PlusIcon({ size = 13 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M12 5v14M5 12h14' }))
    }

    function UsersIcon({ size = 18 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }),
        h('circle', { cx: 9, cy: 7, r: 4 }),
        h('path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }),
        h('path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }))
    }

    function ArrowLeftIcon({ size = 14 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M19 12H5' }),
        h('path', { d: 'm12 19-7-7 7-7' }))
    }

    function PencilIcon({ size = 12 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M12 20h9' }),
        h('path', { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' }))
    }

    function TrashIcon({ size = 12 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M3 6h18' }),
        h('path', { d: 'M8 6V4h8v2' }),
        h('path', { d: 'M19 6l-1 14H6L5 6' }),
        h('path', { d: 'M10 11v6M14 11v6' }))
    }

    function SearchIcon({ size = 13 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('circle', { cx: 11, cy: 11, r: 7 }),
        h('path', { d: 'm20 20-4-4' }))
    }

    function CheckIcon({ size = 13 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M20 6 9 17l-5-5' }))
    }

    function AlertIcon({ size = 14 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z' }),
        h('path', { d: 'M12 9v4' }),
        h('path', { d: 'M12 17h.01' }))
    }

    function SaveIcon({ size = 13 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z' }),
        h('path', { d: 'M17 21v-8H7v8' }),
        h('path', { d: 'M7 3v5h8' }))
    }

    function RotateCcwIcon({ size = 13 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }),
        h('path', { d: 'M3 3v5h5' }))
    }

    function LayersIcon({ size = 18 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }),
        h('path', { d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }),
        h('path', { d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' }))
    }

    function SlidersIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M4 7h2.8M11.2 7H20' }),
        h('circle', { cx: 9, cy: 7, r: 2.2 }),
        h('path', { d: 'M4 12h8.8M17.2 12H20' }),
        h('circle', { cx: 15, cy: 12, r: 2.2 }),
        h('path', { d: 'M4 17h1.8M10.2 17H20' }),
        h('circle', { cx: 8, cy: 17, r: 2.2 }))
    }

    function Badge({ tone, children, title }) {
      const color = TONES[tone] || TONES.neutral
      return h('span', {
        className: 'cdeck-badge',
        title,
        style: {
          display: 'inline-flex', alignItems: 'center', maxWidth: '100%', padding: '0 6px', borderRadius: 999,
          border: '1px solid ' + color, color, fontSize: 10.5, lineHeight: '17px', fontWeight: 500,
          whiteSpace: 'nowrap', background: 'transparent',
        },
      }, children)
    }

    function Switch({ checked, disabled, label, onChange }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked === true ? 'true' : 'false',
        'aria-label': label,
        title: label,
        className: 'cdeck-switch',
        disabled: !!disabled,
        onClick: onChange,
      }, h('span', { className: 'cdeck-switch__knob', 'aria-hidden': 'true' }))
    }

    // The session header renders this button even while the right-sidebar tab
    // body is not mounted, so the button carries its own style element.
    const HEADER_BUTTON_CSS = `
.cdeck-hdr-btn { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 26px; height: 26px; padding: 0; vertical-align: middle; line-height: 1; color: var(--dsw-alias-label-secondary); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; box-sizing: border-box; }
.cdeck-hdr-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.cdeck-hdr-btn:active { background: var(--dsw-alias-bg-layer-1); }
.cdeck-hdr-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
`

    function HeaderButton({ openDeck, t }) {
      const label = typeof t === 'function' ? t('openDeck') : 'Open Context Deck'
      return h(React.Fragment, null,
        h('style', null, HEADER_BUTTON_CSS),
        h('button', {
          type: 'button',
          className: 'cdeck-hdr-btn',
          title: label,
          'aria-label': label,
          onClick: openDeck,
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto',
            width: 26, height: 26, padding: 0, lineHeight: 1, verticalAlign: 'middle', borderRadius: 6, cursor: 'pointer',
          },
        }, h(SlidersIcon)))
    }

    function NoticeBar({ t, notice, onDismiss }) {
      const color = notice.kind === 'error'
        ? 'var(--dsw-alias-state-error-primary)'
        : 'var(--dsw-alias-state-success-primary)'
      const text = notice.kind === 'error'
        ? t('actionFailedTitle') + ': ' + notice.text
        : notice.text
      return h('div', { role: notice.kind === 'error' ? 'alert' : 'status', style: { ...S.notice, borderColor: color } },
        h('span', { 'aria-hidden': 'true', style: { flex: '0 0 auto', width: 7, height: 7, marginTop: 5, borderRadius: '50%', background: color } }),
        h('span', { style: { flex: '1 1 auto', minWidth: 0 } }, text),
        h('button', {
          type: 'button', className: 'cdeck-iconbtn', title: t('dismiss'), 'aria-label': t('dismiss'), onClick: onDismiss,
          style: { width: 20, height: 20, marginTop: -2, marginRight: -3 },
        }, h(XIcon)))
    }

    function PendingBanner({ t, snap, busy, onDiscard }) {
      const summary = snap.pendingSummary || {}
      const count = ((summary.tools || []).length) + ((summary.skills || []).length) + ((summary.sections || []).length) + (summary.order === true ? 1 : 0)
      const title = count > 0 ? t('pendingCount', { count }) : t('pendingGeneric')
      const timingText = snap.timing === 'next-turn' ? t('pendingAppliesNextTurn') : t('pendingAppliesNextStep')
      const discarding = busy.discard === true
      return h('div', { role: 'status', style: S.banner },
        h('div', { style: S.bannerText },
          h('div', { style: S.bannerTitle }, title),
          h('div', { style: S.bannerSub }, timingText)),
        h('button', {
          type: 'button', className: 'cdeck-btn cdeck-btn--danger cdeck-btn--sm', onClick: onDiscard, disabled: discarding,
        }, discarding ? h(Spinner, { size: 11 }) : null, h('span', null, discarding ? t('discarding') : t('discardPending'))))
    }

    function TimingSelector({ t, timing, disabled, onChange }) {
      const options = [
        { value: 'next-step', label: t('timingNextStep') },
        { value: 'next-turn', label: t('timingNextTurn') },
      ]
      const active = timing === 'next-turn' ? 'next-turn' : 'next-step'
      return h('div', { style: S.segmented, role: 'group', 'aria-label': t('timing') },
        options.map((option) => {
          const selected = active === option.value
          return h('button', {
            key: option.value,
            type: 'button',
            className: 'cdeck-btn cdeck-btn--sm',
            'aria-pressed': selected ? 'true' : 'false',
            disabled: !!disabled,
            onClick: () => onChange(option.value),
            style: selected
              ? { background: 'var(--dsw-alias-brand-primary)', borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-bg-base)', fontWeight: 600 }
              : { background: 'transparent', borderColor: 'transparent' },
          }, option.label)
        }))
    }

    function SectionHeader({ t, section }) {
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 } },
        h('div', { style: S.cardTitle }, section.title || section.name || ''),
        h('div', { style: S.badges },
          h(Badge, { tone: 'neutral' }, originLabel(t, section.origin)),
          h(Badge, { tone: statusTone(section.status) }, statusLabel(t, section.status, false)),
          section.pending ? h(Badge, { tone: 'warn' }, t('badgePending')) : null,
          h(Badge, { tone: activeTone(section.activeStatus) }, t('activeLabel') + ': ' + statusLabel(t, section.activeStatus, true))),
        h('div', { style: S.meta }, t('orderLabel') + ': ' + (section.order === null || section.order === undefined ? '—' : section.order)))
    }

    function MemberChip({ t, member }) {
      let info
      if (!member.present) info = { label: t('badgeUnavailable'), tone: 'idle' }
      else if (member.effective) info = { label: t('badgeActive'), tone: 'success' }
      else if (!member.enabled) info = { label: t('badgeDisabled'), tone: 'neutral' }
      else info = { label: t('badgePending'), tone: 'warn' }
      const color = TONES[info.tone]
      return h('span', { className: 'cdeck-chip', title: member.name + ' · ' + info.label },
        h('span', { 'aria-hidden': 'true', style: { flex: '0 0 auto', width: 6, height: 6, borderRadius: '50%', background: color } }),
        h('span', { style: { fontFamily: MONO, overflowWrap: 'anywhere' } }, member.name),
        h('span', { style: { color, fontSize: 10 } }, info.label))
    }

    // ------------------------------------------------------- groups on the pane

    function GroupCard({ t, group, busy, onToggleAll, onManage }) {
      const groupBusy = busy['group:' + group.id] === true
      const members = group.members || []
      const empty = group.presentCount === 0
      const state = group.state || 'empty'
      return h('div', { style: S.card },
        h('div', { style: S.cardHeader },
          h('div', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { style: S.cardTitle }, group.name),
            h('div', { style: S.meta }, t('groupCounts', { present: group.presentCount || 0, effective: group.effectiveCount || 0 }))),
          h(Badge, { tone: stateTone(state) }, stateLabel(t, state))),
        members.length === 0
          ? h('div', { style: S.meta }, t('groupNoMembers'))
          : h('div', { style: S.chipRow }, members.map(member => h(MemberChip, { key: member.name, t, member }))),
        h('div', { style: S.actions },
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: empty || groupBusy, onClick: () => onToggleAll(true),
          }, t('enableAll')),
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: empty || groupBusy, onClick: () => onToggleAll(false),
          }, t('disableAll')),
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--sm cdeck-btn--ghost', disabled: groupBusy, onClick: onManage,
          }, t('editGroup')),
          groupBusy ? h(Spinner, { size: 11 }) : null))
    }

    function GroupSection({ t, groups, busy, onToggleGroup, onManageGroups, onEditGroup }) {
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 } },
        h('div', { style: S.sectionHeading },
          h('div', { style: S.sectionTitle },
            h('span', null, t('groups')),
            h('span', { style: S.meta }, String(groups.length))),
          h('button', { type: 'button', className: 'cdeck-btn cdeck-btn--sm', onClick: onManageGroups }, t('manageGroups'))),
        groups.length === 0
          ? h('div', { style: S.empty }, t('noGroups'))
          : groups.map(group => h(GroupCard, {
              key: group.id,
              t,
              group,
              busy,
              onToggleAll: (enabled) => onToggleGroup(group, enabled),
              onManage: () => onEditGroup(group.id),
            })))
    }

    // ------------------------------------------------------------- tools pane

    function ToolRow({ t, item, busy, groupNames, onToggle }) {
      const rowBusy = busy['tool:' + item.name] === true
      return h('div', { style: S.itemRow },
        h('div', { style: { paddingTop: 2 } },
          h(Switch, { checked: !!item.enabled, disabled: rowBusy, label: t('switchItem', { name: item.name }), onChange: () => onToggle(item) })),
        h('div', { style: S.itemMain },
          h('div', { style: S.badges },
            h('span', { style: S.itemName }, item.name),
            itemBadges(t, item).map((badge, index) => h(Badge, { key: index, tone: badge.tone }, badge.label))),
          item.description ? h('div', { style: S.desc }, item.description) : null,
          groupNames && groupNames.length > 0 ? h('div', { style: S.meta }, t('groupsIn', { names: groupNames.join(' · ') })) : null))
    }

    function ToolsPane({ t, snap, busy, search, setSearch, groupFilter, setGroupFilter, onToggleTool, onToggleGroup, onOpenGroups }) {
      const data = snap.tools || {}
      const groups = data.groups || []
      const items = data.items || []
      const validFilter = groupFilter === 'all' || groupFilter === 'none' || groups.some(group => group.id === groupFilter) ? groupFilter : 'all'
      const visible = filterItems(items, search, validFilter, groups)
      const groupNamesByItem = new Map()
      for (const group of groups) {
        for (const member of (group.members || [])) {
          if (!groupNamesByItem.has(member.name)) groupNamesByItem.set(member.name, [])
          groupNamesByItem.get(member.name).push(group.name)
        }
      }
      return h('div', { style: S.panel },
        h('div', { style: S.toolbar },
          h('input', {
            className: 'cdeck-input', style: { flex: '1 1 130px', minWidth: 0 }, type: 'search',
            value: search, placeholder: t('searchTools'), 'aria-label': t('searchTools'),
            onChange: (event) => setSearch(event.target.value),
          }),
          h('select', {
            className: 'cdeck-input', style: { flex: '0 1 140px', width: 'auto', minWidth: 96 },
            value: validFilter, 'aria-label': t('groupFilter'),
            onChange: (event) => setGroupFilter(event.target.value),
          },
            h('option', { value: 'all' }, t('allGroups')),
            h('option', { value: 'none' }, t('ungrouped')),
            groups.map(group => h('option', { key: group.id, value: group.id }, group.name)))),
        h('div', { style: S.meta }, t('toolsNote')),
        h(GroupSection, {
          t, groups, busy, onToggleGroup,
          onManageGroups: () => onOpenGroups('tool', 'list', null),
          onEditGroup: (groupId) => onOpenGroups('tool', 'edit', groupId),
        }),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } },
          h('div', { style: S.sectionHeading },
            h('div', { style: S.sectionTitle },
              h('span', null, t('toolsList')),
              h('span', { style: S.meta }, visible.length + '/' + items.length))),
          visible.length === 0
            ? h('div', { style: S.empty }, t('toolsEmpty'))
            : visible.map(item => h(ToolRow, {
                key: item.name, t, item, busy, groupNames: groupNamesByItem.get(item.name), onToggle: onToggleTool,
              }))))
    }

    // ------------------------------------------------------------ skills pane

    function SkillRow({ t, item, busy, groupNames, sessionId, call, onToggle }) {
      const [bodyState, setBodyState] = useState({ open: false, loading: false, body: null, error: null })
      const aliveRef = useRef(true)
      useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])
      const rowBusy = busy['skill:' + item.name] === true
      const toggleBody = async () => {
        if (bodyState.loading) return
        if (bodyState.open) {
          setBodyState(prev => ({ ...prev, open: false }))
          return
        }
        if (bodyState.body || bodyState.error) {
          setBodyState(prev => ({ ...prev, open: true }))
          return
        }
        setBodyState(prev => ({ ...prev, open: true, loading: true, error: null }))
        try {
          const result = await call('skillBody', { sessionId, name: item.name })
          if (!aliveRef.current) return
          setBodyState({ open: true, loading: false, body: result || {}, error: null })
        } catch (error) {
          if (!aliveRef.current) return
          setBodyState({ open: true, loading: false, body: null, error: errorMessage(error) })
        }
      }
      const meta = skillMeta(t, item)
      return h('div', { style: S.itemRow },
        h('div', { style: { paddingTop: 2 } },
          h(Switch, { checked: !!item.enabled, disabled: rowBusy, label: t('switchItem', { name: item.name }), onChange: () => onToggle(item) })),
        h('div', { style: S.itemMain },
          h('div', { style: S.badges },
            h('span', { style: S.itemName }, item.name),
            itemBadges(t, item).map((badge, index) => h(Badge, { key: 's' + index, tone: badge.tone }, badge.label)),
            skillMarkers(t, item).map((marker, index) => h(Badge, { key: 'm' + index, tone: marker.tone }, marker.label))),
          item.description ? h('div', { style: S.desc }, item.description) : null,
          item.whenToUse ? h('div', { style: S.meta }, t('whenToUse') + ': ' + item.whenToUse) : null,
          meta ? h('div', { style: S.meta }, meta) : null,
          groupNames && groupNames.length > 0 ? h('div', { style: S.meta }, t('groupsIn', { names: groupNames.join(' · ') })) : null,
          h('div', { style: S.actions },
            h('button', {
              type: 'button', className: 'cdeck-btn cdeck-btn--sm cdeck-btn--ghost',
              disabled: bodyState.loading, 'aria-expanded': bodyState.open ? 'true' : 'false', onClick: toggleBody,
            }, bodyState.loading ? h(Spinner, { size: 11 }) : null,
              h('span', null, bodyState.loading ? t('bodyLoading') : bodyState.open ? t('hideBody') : t('viewBody')))),
          bodyState.open
            ? (bodyState.loading
                ? h('div', { style: S.meta }, t('bodyLoading'))
                : bodyState.error
                  ? h('div', { role: 'alert', style: { fontSize: 11.5, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' } }, t('bodyFailed', { message: bodyState.error }))
                  : h('pre', { className: 'cdeck-pre' }, (bodyState.body && bodyState.body.content) || ''))
            : null))
    }

    function SkillsPane({ t, snap, busy, sessionId, call, search, setSearch, groupFilter, setGroupFilter, onToggleSkill, onToggleGroup, onOpenGroups }) {
      const data = snap.skills || {}
      const groups = data.groups || []
      const items = data.items || []
      const validFilter = groupFilter === 'all' || groupFilter === 'none' || groups.some(group => group.id === groupFilter) ? groupFilter : 'all'
      const visible = filterItems(items, search, validFilter, groups)
      const groupNamesByItem = new Map()
      for (const group of groups) {
        for (const member of (group.members || [])) {
          if (!groupNamesByItem.has(member.name)) groupNamesByItem.set(member.name, [])
          groupNamesByItem.get(member.name).push(group.name)
        }
      }
      return h('div', { style: S.panel },
        h('div', { style: S.toolbar },
          h('input', {
            className: 'cdeck-input', style: { flex: '1 1 130px', minWidth: 0 }, type: 'search',
            value: search, placeholder: t('searchSkills'), 'aria-label': t('searchSkills'),
            onChange: (event) => setSearch(event.target.value),
          }),
          h('select', {
            className: 'cdeck-input', style: { flex: '0 1 140px', width: 'auto', minWidth: 96 },
            value: validFilter, 'aria-label': t('groupFilter'),
            onChange: (event) => setGroupFilter(event.target.value),
          },
            h('option', { value: 'all' }, t('allGroups')),
            h('option', { value: 'none' }, t('ungrouped')),
            groups.map(group => h('option', { key: group.id, value: group.id }, group.name)))),
        h('div', { style: S.meta }, t('skillsNote')),
        h(GroupSection, {
          t, groups, busy, onToggleGroup,
          onManageGroups: () => onOpenGroups('skill', 'list', null),
          onEditGroup: (groupId) => onOpenGroups('skill', 'edit', groupId),
        }),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } },
          h('div', { style: S.sectionHeading },
            h('div', { style: S.sectionTitle },
              h('span', null, t('skillsList')),
              h('span', { style: S.meta }, visible.length + '/' + items.length))),
          visible.length === 0
            ? h('div', { style: S.empty }, t('skillsEmpty'))
            : visible.map(item => h(SkillRow, {
                key: sessionId + ':' + item.name, t, item, busy, sessionId, call,
                groupNames: groupNamesByItem.get(item.name), onToggle: onToggleSkill,
              }))))
    }

    // ------------------------------------------------------------ prompt pane

    function SortableControls({ t, name, dragging, dragDisabled, moveDisabled, canUp, canDown, onDragStart, onDragEnd, onMoveUp, onMoveDown }) {
      const dragLabel = t('dragHandle', { name })
      const upLabel = t('moveItemUp', { name })
      const downLabel = t('moveItemDown', { name })
      return h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 2, flex: '0 0 auto' } },
        h('button', {
          type: 'button', className: 'cdeck-handle', draggable: !dragDisabled, disabled: !!dragDisabled,
          title: dragLabel, tabIndex: -1, 'aria-hidden': 'true', onDragStart, onDragEnd,
        }, dragging ? '◌' : '≡'),
        h('button', {
          type: 'button', className: 'cdeck-iconbtn', style: { width: 20, height: 20, fontSize: 12, lineHeight: 1 },
          title: upLabel, 'aria-label': upLabel, disabled: !!moveDisabled || !canUp, onClick: onMoveUp,
        }, '↑'),
        h('button', {
          type: 'button', className: 'cdeck-iconbtn', style: { width: 20, height: 20, fontSize: 12, lineHeight: 1 },
          title: downLabel, 'aria-label': downLabel, disabled: !!moveDisabled || !canDown, onClick: onMoveDown,
        }, '↓'))
    }

    function PromptOrderControl({ t, mode, activeMode, orderPending, timing, locked, busyEnable, busyReset, busySet, onEnable, onReset }) {
      const modeLabel = mode === 'custom' ? t('orderModeCustom') : t('orderModeNative')
      const activeLabel = activeMode === 'custom' ? t('orderModeCustom') : t('orderModeNative')
      const blocked = locked === true || busyEnable === true || busyReset === true || busySet === true
      const pendingText = timing === 'next-turn'
        ? t('orderPendingNextTurn', { mode: activeLabel })
        : t('orderPendingNextStep', { mode: activeLabel })
      return h('div', { style: { ...S.card, gap: 8 } },
        h('div', { style: S.sectionHeading },
          h('div', { style: { ...S.sectionTitle, flexWrap: 'wrap' } },
            h('span', null, t('orderTitle')),
            h(Badge, { tone: mode === 'custom' ? 'accent' : 'neutral' }, modeLabel)),
          h('div', { style: S.actions },
            mode === 'native'
              ? h('button', {
                  type: 'button', className: 'cdeck-btn cdeck-btn--primary cdeck-btn--sm',
                  disabled: blocked, onClick: onEnable,
                }, busyEnable === true ? h(Spinner, { size: 11 }) : null, t('orderEnable'))
              : h('button', {
                  type: 'button', className: 'cdeck-btn cdeck-btn--sm',
                  disabled: blocked, onClick: onReset,
                }, busyReset === true ? h(Spinner, { size: 11 }) : null, t('orderReset')))),
        orderPending
          ? h('div', { role: 'status', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--dsw-alias-state-warn-primary)', overflowWrap: 'anywhere' } },
              h(Badge, { tone: 'warn' }, t('badgePending')),
              h('span', null, pendingText))
          : null,
        h('div', { style: S.meta }, orderPending
          ? t(mode === 'custom' ? 'orderCustomPendingHint' : 'orderNativePendingHint', { active: activeLabel })
          : t(mode === 'custom' ? 'orderCustomHint' : 'orderNativeHint')))
    }

    function BaseSectionCard({ t, section, sessionId, call, run, busy, locked }) {
      const name = section.name
      const savedText = section.text === undefined || section.text === null ? '' : section.text
      const savedInterpolate = section.interpolate === true
      const baseText = section.baseText === undefined || section.baseText === null ? '' : section.baseText
      const canEdit = !locked && section.editable !== false
      const busyKey = 'section:' + name
      const working = busy[busyKey] === true
      const [draft, setDraft] = useState({ text: savedText, interpolate: savedInterpolate })
      const dirtyRef = useRef(false)
      const changed = draft.text !== savedText || draft.interpolate !== savedInterpolate

      useEffect(() => {
        if (dirtyRef.current) return
        setDraft({ text: section.text === undefined || section.text === null ? '' : section.text, interpolate: section.interpolate === true })
      }, [section.text, section.interpolate])

      const syncFrom = (nextSnap) => {
        const sections = nextSnap && nextSnap.prompt && Array.isArray(nextSnap.prompt.sections) ? nextSnap.prompt.sections : null
        const next = sections === null ? undefined : sections.find(item => item && item.custom !== true && item.dormant !== true && item.name === name)
        dirtyRef.current = false
        if (next !== undefined) {
          setDraft({ text: next.text === undefined || next.text === null ? '' : next.text, interpolate: next.interpolate === true })
        }
      }

      const edit = (patch) => {
        dirtyRef.current = true
        setDraft(prev => ({ ...prev, ...patch }))
      }

      const save = async () => {
        if (!canEdit || working || draft.text.trim().length === 0 || !changed) return
        const result = await run(busyKey, () => call('overrideSection', {
          sessionId, name, text: draft.text, interpolate: !!draft.interpolate,
        }), t('sectionSaved'))
        if (result.ok) syncFrom(result.value)
      }

      const toggleDisabled = async () => {
        if (!canEdit || working) return
        const successText = section.desiredDisabled ? t('sectionEnabled') : t('sectionDisabled')
        await run(busyKey, () => call('setSectionDisabled', { sessionId, name, disabled: !section.desiredDisabled }), successText)
      }

      const reset = async () => {
        if (!canEdit || working) return
        const result = await run(busyKey, () => call('resetSection', { sessionId, name }), t('sectionReset'))
        if (result.ok) syncFrom(result.value)
      }

      const hasOverride = section.status === 'overridden'
        || (section.status === 'disabled' && (savedText !== baseText || savedInterpolate !== (section.baseInterpolate === true)))
      const saveDisabled = !canEdit || working || !changed || draft.text.trim().length === 0
      const saveTitle = draft.text.trim().length === 0 ? t('textRequired') : !changed ? t('noChanges') : undefined
      const resetDisabled = !canEdit || working || !(section.status === 'overridden' || section.status === 'disabled')

      return h('div', { style: S.card },
        h(SectionHeader, { t, section }),
        h('details', { className: 'cdeck-details' },
          h('summary', null, t('viewOriginal')),
          h('pre', { className: 'cdeck-pre', style: { marginTop: 4 } }, baseText)),
        hasOverride
          ? h('div', { style: S.subCard },
              h('div', { style: S.fieldLabel }, t('savedOverride')),
              h('pre', { className: 'cdeck-pre' }, savedText),
              savedInterpolate ? h('div', { style: S.meta }, t('interpolate')) : null)
          : null,
        h('div', { style: S.field },
          h('label', { style: S.fieldLabel }, t('textLabel')),
          h('textarea', {
            className: 'cdeck-input cdeck-textarea',
            value: draft.text,
            disabled: !canEdit || working,
            spellCheck: false,
            'aria-label': t('textLabel') + ' · ' + name,
            placeholder: t('customTextPlaceholder'),
            onChange: (event) => edit({ text: event.target.value }),
          })),
        h('label', { className: 'cdeck-check', title: t('interpolateHint') },
          h('input', {
            type: 'checkbox', checked: draft.interpolate, disabled: !canEdit || working,
            onChange: (event) => edit({ interpolate: event.target.checked }),
          }),
          h('span', null, t('interpolate')),
          h('span', { style: S.meta }, t('interpolateHint'))),
        h('div', { style: S.actions },
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--primary cdeck-btn--sm', disabled: saveDisabled, title: saveTitle, onClick: save,
          }, working ? h(Spinner, { size: 11 }) : null, t('saveOverride')),
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: !canEdit || working, onClick: toggleDisabled,
          }, section.desiredDisabled ? t('enableSection') : t('disableSection')),
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: resetDisabled, onClick: reset,
          }, t('resetToOriginal')),
          changed ? h(Badge, { tone: 'warn' }, t('draftDirty')) : null))
    }

    function CustomSectionCard({ t, section, sessionId, call, run, busy, locked }) {
      const id = section.customId
      const busyKey = 'section:' + section.name
      const working = busy[busyKey] === true
      const readOnly = section.status === 'removing' || section.editable === false
      const canEdit = !locked && !readOnly && typeof id === 'string' && id.length > 0
      const initialOrder = section.order === null || section.order === undefined ? '' : String(section.order)
      const [draft, setDraft] = useState({
        title: section.title || '', text: section.text || '', order: initialOrder, interpolate: section.interpolate === true,
      })
      const dirtyRef = useRef(false)
      const [confirming, setConfirming] = useState(false)
      const savedTitle = section.title || ''
      const savedText = section.text || ''
      const savedOrder = section.order === null || section.order === undefined ? '' : String(section.order)
      const savedInterpolate = section.interpolate === true
      const changed = draft.title !== savedTitle || draft.text !== savedText || draft.order !== savedOrder || draft.interpolate !== savedInterpolate

      useEffect(() => {
        if (dirtyRef.current) return
        setDraft({
          title: section.title || '',
          text: section.text || '',
          order: section.order === null || section.order === undefined ? '' : String(section.order),
          interpolate: section.interpolate === true,
        })
      }, [section.title, section.text, section.order, section.interpolate])

      const findCustom = (nextSnap) => {
        const sections = nextSnap && nextSnap.prompt && Array.isArray(nextSnap.prompt.sections) ? nextSnap.prompt.sections : []
        return sections.find(item => item && item.custom === true && item.customId === id)
      }

      const syncFrom = (nextSnap) => {
        dirtyRef.current = false
        const next = findCustom(nextSnap)
        if (next !== undefined) {
          setDraft({
            title: next.title || '',
            text: next.text || '',
            order: next.order === null || next.order === undefined ? '' : String(next.order),
            interpolate: next.interpolate === true,
          })
        }
      }

      const edit = (patch) => {
        dirtyRef.current = true
        setDraft(prev => ({ ...prev, ...patch }))
      }

      const orderValue = Number(draft.order)
      const orderValid = String(draft.order).trim() !== '' && Number.isFinite(orderValue)
      const inputsDisabled = !canEdit || working
      const saveDisabled = !canEdit || working || !changed || draft.title.trim().length === 0 || draft.text.trim().length === 0 || !orderValid

      const save = async () => {
        if (saveDisabled) return
        const result = await run(busyKey, () => call('updateCustomSection', {
          sessionId, id, title: draft.title.trim(), text: draft.text, order: orderValue, interpolate: !!draft.interpolate,
        }), t('sectionSaved'))
        if (result.ok) syncFrom(result.value)
      }

      const toggleDisabled = async () => {
        if (!canEdit || working) return
        const successText = section.disabled ? t('sectionEnabled') : t('sectionDisabled')
        await run(busyKey, () => call('updateCustomSection', { sessionId, id, disabled: !section.disabled }), successText)
      }

      const confirmRemove = async () => {
        if (!canEdit || working) return
        const result = await run(busyKey, () => call('removeCustomSection', { sessionId, id }), t('sectionRemoved'))
        setConfirming(false)
        if (result.ok) syncFrom(result.value)
      }

      if (readOnly) {
        return h('div', { style: S.card },
          h(SectionHeader, { t, section }),
          h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-state-warn-primary)', overflowWrap: 'anywhere' } }, t('customRemovingHint')),
          section.text ? h('pre', { className: 'cdeck-pre' }, section.text) : null)
      }

      return h('div', { style: S.card },
        h(SectionHeader, { t, section }),
        h('div', { style: S.field },
          h('label', { style: S.fieldLabel }, t('titleLabel')),
          h('input', {
            className: 'cdeck-input', type: 'text', value: draft.title, disabled: inputsDisabled,
            placeholder: t('customTitlePlaceholder'), 'aria-label': t('titleLabel'),
            onChange: (event) => edit({ title: event.target.value }),
          })),
        h('div', { style: S.field },
          h('label', { style: S.fieldLabel }, t('textLabel')),
          h('textarea', {
            className: 'cdeck-input cdeck-textarea', value: draft.text, disabled: inputsDisabled, spellCheck: false,
            placeholder: t('customTextPlaceholder'), 'aria-label': t('textLabel') + ' · ' + (section.title || 'custom'),
            onChange: (event) => edit({ text: event.target.value }),
          })),
        h('div', { style: S.row },
          h('div', { style: { ...S.field, width: 108, flex: '0 0 auto' } },
            h('label', { style: S.fieldLabel }, t('orderLabel')),
            h('input', {
              className: 'cdeck-input', type: 'number', step: 'any', value: draft.order, disabled: inputsDisabled,
              'aria-label': t('orderLabel'), onChange: (event) => edit({ order: event.target.value }),
            })),
          h('label', { className: 'cdeck-check', style: { paddingBottom: 3 }, title: t('interpolateHint') },
            h('input', {
              type: 'checkbox', checked: draft.interpolate, disabled: inputsDisabled,
              onChange: (event) => edit({ interpolate: event.target.checked }),
            }),
            h('span', null, t('interpolate')))),
        !orderValid
          ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-state-error-primary)' } }, t('orderInvalid'))
          : null,
        confirming
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, padding: '6px 8px', border: '1px solid var(--dsw-alias-state-error-primary)', borderRadius: 7 } },
              h('div', { style: { fontSize: 11.5 } }, t('confirmDeleteSection')),
              h('div', { style: S.actions },
                h('button', {
                  type: 'button', className: 'cdeck-btn cdeck-btn--danger cdeck-btn--sm', disabled: !canEdit || working, onClick: confirmRemove,
                }, working ? h(Spinner, { size: 11 }) : null, t('confirmDelete')),
                h('button', {
                  type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: working, onClick: () => setConfirming(false),
                }, t('cancel'))))
          : h('div', { style: S.actions },
              h('button', {
                type: 'button', className: 'cdeck-btn cdeck-btn--primary cdeck-btn--sm', disabled: saveDisabled, onClick: save,
              }, working ? h(Spinner, { size: 11 }) : null, t('saveSection')),
              h('button', {
                type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: !canEdit || working, onClick: toggleDisabled,
              }, section.disabled ? t('enableSection') : t('disableSection')),
              h('button', {
                type: 'button', className: 'cdeck-btn cdeck-btn--danger cdeck-btn--sm', disabled: !canEdit || working,
                onClick: () => setConfirming(true),
              }, t('deleteSection')),
              changed ? h(Badge, { tone: 'warn' }, t('draftDirty')) : null))
    }

    function DormantSectionCard({ t, section, sessionId, call, run, busy, locked }) {
      const busyKey = 'section:' + section.name
      const working = busy[busyKey] === true
      const canReset = !locked
      const reset = async () => {
        if (!canReset || working) return
        await run(busyKey, () => call('resetSection', { sessionId, name: section.name }), t('sectionReset'))
      }
      return h('div', { style: S.card },
        h(SectionHeader, { t, section }),
        h('div', { style: S.meta }, t('dormantNotice')),
        section.text ? h('pre', { className: 'cdeck-pre' }, section.text) : null,
        h('div', { style: S.actions },
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: !canReset || working, onClick: reset,
          }, working ? h(Spinner, { size: 11 }) : null, working ? t('working') : t('dormantReset'))))
    }

    function AddSectionForm({ t, sessionId, call, run, busy, locked, defaultOrder, customOrder }) {
      const working = busy['add-section'] === true
      const [draft, setDraft] = useState({ title: '', text: '', order: String(defaultOrder), interpolate: false })
      const dirtyRef = useRef(false)

      useEffect(() => {
        if (dirtyRef.current) return
        setDraft(prev => ({ ...prev, order: String(defaultOrder) }))
      }, [defaultOrder])

      const edit = (patch) => {
        dirtyRef.current = true
        setDraft(prev => ({ ...prev, ...patch }))
      }

      const orderValue = Number(draft.order)
      const orderValid = String(draft.order).trim() !== '' && Number.isFinite(orderValue)
      const canSubmit = !locked && !working && orderValid && draft.title.trim().length > 0 && draft.text.trim().length > 0
      const inputsDisabled = locked || working

      const submit = async () => {
        if (!canSubmit) return
        const result = await run('add-section', () => call('addCustomSection', {
          sessionId, title: draft.title.trim(), text: draft.text, order: orderValue, interpolate: !!draft.interpolate,
        }), t('sectionAdded'))
        if (result.ok) {
          dirtyRef.current = false
          const sections = result.value && result.value.prompt && Array.isArray(result.value.prompt.sections) ? result.value.prompt.sections : []
          setDraft({ title: '', text: '', order: String(computeDefaultOrder(sections)), interpolate: false })
        }
      }

      return h('div', { style: S.card },
        h('div', { style: S.sectionTitle }, t('addSectionTitle')),
        h('div', { style: S.field },
          h('label', { style: S.fieldLabel }, t('titleLabel')),
          h('input', {
            className: 'cdeck-input', type: 'text', value: draft.title, disabled: inputsDisabled,
            placeholder: t('customTitlePlaceholder'), 'aria-label': t('titleLabel'),
            onChange: (event) => edit({ title: event.target.value }),
          })),
        h('div', { style: S.field },
          h('label', { style: S.fieldLabel }, t('textLabel')),
          h('textarea', {
            className: 'cdeck-input cdeck-textarea', value: draft.text, disabled: inputsDisabled, spellCheck: false,
            placeholder: t('customTextPlaceholder'), 'aria-label': t('textLabel'),
            onChange: (event) => edit({ text: event.target.value }),
          })),
        h('div', { style: S.row },
          h('div', { style: { ...S.field, width: 108, flex: '0 0 auto' } },
            h('label', { style: S.fieldLabel }, t('orderLabel')),
            h('input', {
              className: 'cdeck-input', type: 'number', step: 'any', value: draft.order, disabled: inputsDisabled,
              'aria-label': t('orderLabel'), onChange: (event) => edit({ order: event.target.value }),
            })),
          h('label', { className: 'cdeck-check', style: { paddingBottom: 3 }, title: t('interpolateHint') },
            h('input', {
              type: 'checkbox', checked: draft.interpolate, disabled: inputsDisabled,
              onChange: (event) => edit({ interpolate: event.target.checked }),
            }),
            h('span', null, t('interpolate')))),
        !orderValid
          ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-state-error-primary)' } }, t('orderInvalid'))
          : null,
        customOrder === true
          ? h('div', { style: S.meta }, t('addOrderNativeOnlyHint'))
          : null,
        h('div', { style: S.actions },
          h('button', {
            type: 'button', className: 'cdeck-btn cdeck-btn--primary cdeck-btn--sm', disabled: !canSubmit, onClick: submit,
          }, working ? h(Spinner, { size: 11 }) : null, working ? t('adding') : t('addSectionSubmit')),
          locked ? h('span', { style: S.meta }, t('promptLocked')) : null))
    }

    function PromptPane({ t, snap, busy, locked, sessionId, call, run, holdPolling }) {
      const prompt = snap.prompt || {}
      const sections = Array.isArray(prompt.sections) ? prompt.sections : []
      const warnings = prompt.warnings || []
      const order = prompt.order || {}
      const mode = order.mode === 'custom' ? 'custom' : 'native'
      const activeMode = order.activeMode === 'custom' ? 'custom' : 'native'
      const orderPending = order.pending === true || mode !== activeMode
      const groups = prompt.guidance && Array.isArray(prompt.guidance.groups) ? prompt.guidance.groups : []
      const groupById = new Map(groups.filter(group => group && typeof group.id === 'string').map(group => [group.id, group]))
      const sectionsByName = new Map(sections.filter(section => section && typeof section.name === 'string').map(section => [section.name, section]))
      const dormantSections = sections.filter(section => section && section.dormant === true)
      const nonDormant = sections.filter(section => section && section.dormant !== true)
      const guidanceSectionCount = nonDormant.filter(section => section.category === 'guidance').length
      const sharedOnlyGroups = groups.filter(group => group && group.orderable !== true)

      const [localOrder, setLocalOrder] = useState(null)
      const [drag, setDrag] = useState(null)
      const [collapsed, setCollapsed] = useState({})
      const dragRef = useRef(null)
      const holdRef = useRef(holdPolling)
      holdRef.current = holdPolling

      const setHold = (held) => {
        if (typeof holdRef.current === 'function') holdRef.current(held)
      }

      const baseLayout = layoutFromSnapshot(snap)
      const layout = mode === 'custom' && localOrder !== null ? reconcileLayout(localOrder, snap) : baseLayout
      const orderBusy = busy['order:set'] === true || busy['order:enable'] === true || busy['order:reset'] === true
      const reorderAllowed = mode === 'custom' && locked !== true && !orderBusy
      const showSort = mode === 'custom' && locked !== true
      const defaultOrder = computeDefaultOrder(sections)
      const cardProps = { t, sessionId, call, run, busy, locked }

      useEffect(() => {
        return () => {
          dragRef.current = null
          if (typeof holdRef.current === 'function') holdRef.current(false)
        }
      }, [])

      useEffect(() => {
        if (mode === 'custom') return
        if (localOrder !== null) setLocalOrder(null)
        if (dragRef.current !== null) {
          dragRef.current = null
          setDrag(null)
          setHold(false)
        }
      }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

      const endDrag = () => {
        dragRef.current = null
        setDrag(null)
        setHold(false)
      }

      const startDrag = (info) => (event) => {
        if (!reorderAllowed) {
          if (event && typeof event.preventDefault === 'function') event.preventDefault()
          return
        }
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
        dragRef.current = info
        setDrag(info)
        setHold(true)
        if (event && event.dataTransfer) {
          try {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', info.name)
          } catch { /* some drag implementations expose a read-only dataTransfer */ }
        }
      }

      const commitLayout = (nextLayout) => {
        if (!sessionId || !reorderAllowed) return
        const normalized = { ...nextLayout, categoryOrder: displayCategoryOrder(nextLayout) }
        setLocalOrder(normalized)
        const names = flattenPromptLayout(normalized)
        run('order:set', () => call('setPromptOrder', { sessionId, order: names }), t('orderSaved')).then(() => {
          // Success applies the returned snapshot; failure leaves the snapshot
          // untouched. Either way the local preview yields to the server state.
          setLocalOrder(null)
          dragRef.current = null
          setDrag(null)
          setHold(false)
        })
      }

      const reorderCategories = (fromCategory, targetCategory) => {
        const movable = movableCategories(layout)
        const fromIndex = movable.indexOf(fromCategory)
        const targetIndex = movable.indexOf(targetCategory)
        if (fromIndex === -1 || targetIndex === -1 || fromIndex === targetIndex) return
        const empty = layout.categoryOrder.filter(category => !movable.includes(category))
        commitLayout({ ...layout, categoryOrder: dropArrayItem(movable, fromIndex, targetIndex).concat(empty) })
      }

      const moveCategoryBy = (category, delta) => {
        const movable = movableCategories(layout)
        const fromIndex = movable.indexOf(category)
        const targetIndex = fromIndex + delta
        if (fromIndex === -1 || targetIndex < 0 || targetIndex >= movable.length) return
        const empty = layout.categoryOrder.filter(item => !movable.includes(item))
        commitLayout({ ...layout, categoryOrder: moveArrayItem(movable, fromIndex, targetIndex).concat(empty) })
      }

      const reorderGroups = (fromId, targetId) => {
        const list = layout.groupOrder
        const fromIndex = list.indexOf(fromId)
        const targetIndex = list.indexOf(targetId)
        if (fromIndex === -1 || targetIndex === -1 || fromIndex === targetIndex) return
        commitLayout({ ...layout, groupOrder: dropArrayItem(list, fromIndex, targetIndex) })
      }

      const moveGroupBy = (groupId, delta) => {
        const list = layout.groupOrder
        const fromIndex = list.indexOf(groupId)
        const targetIndex = fromIndex + delta
        if (fromIndex === -1 || targetIndex < 0 || targetIndex >= list.length) return
        commitLayout({ ...layout, groupOrder: moveArrayItem(list, fromIndex, targetIndex) })
      }

      const reorderSections = (container, fromName, targetName) => {
        const list = sectionContainerList(layout, container)
        const fromIndex = list.indexOf(fromName)
        const targetIndex = list.indexOf(targetName)
        if (fromIndex === -1 || targetIndex === -1 || fromIndex === targetIndex) return
        commitLayout(withSectionContainerList(layout, container, dropArrayItem(list, fromIndex, targetIndex)))
      }

      const moveSectionBy = (container, name, delta) => {
        const list = sectionContainerList(layout, container)
        const fromIndex = list.indexOf(name)
        const targetIndex = fromIndex + delta
        if (fromIndex === -1 || targetIndex < 0 || targetIndex >= list.length) return
        commitLayout(withSectionContainerList(layout, container, moveArrayItem(list, fromIndex, targetIndex)))
      }

      const handleCategoryDragOver = (event, targetCategory) => {
        const info = dragRef.current
        if (!reorderAllowed || !info || info.scope !== 'category' || info.name === targetCategory) return
        if (!movableCategories(layout).includes(targetCategory)) return
        event.preventDefault()
        if (event.dataTransfer) { try { event.dataTransfer.dropEffect = 'move' } catch { /* ignore */ } }
      }

      const handleCategoryDrop = (event, targetCategory) => {
        const info = dragRef.current
        if (!reorderAllowed || !info || info.scope !== 'category' || info.name === targetCategory) return
        const movable = movableCategories(layout)
        if (!movable.includes(targetCategory) || !movable.includes(info.name)) return
        event.preventDefault()
        event.stopPropagation()
        endDrag()
        reorderCategories(info.name, targetCategory)
      }

      const handleGroupDragOver = (event, targetId) => {
        const info = dragRef.current
        if (!reorderAllowed || !info || info.scope !== 'guidance-group' || info.name === targetId) return
        if (!layout.groupOrder.includes(targetId)) return
        event.preventDefault()
        if (event.dataTransfer) { try { event.dataTransfer.dropEffect = 'move' } catch { /* ignore */ } }
      }

      const handleGroupDrop = (event, targetId) => {
        const info = dragRef.current
        if (!reorderAllowed || !info || info.scope !== 'guidance-group' || info.name === targetId) return
        if (!layout.groupOrder.includes(targetId) || !layout.groupOrder.includes(info.name)) return
        event.preventDefault()
        event.stopPropagation()
        endDrag()
        reorderGroups(info.name, targetId)
      }

      const handleSectionDragOver = (event, container, targetName) => {
        const info = dragRef.current
        if (!reorderAllowed || !info || info.scope !== 'section' || info.container !== container || info.name === targetName) return
        event.preventDefault()
        if (event.dataTransfer) { try { event.dataTransfer.dropEffect = 'move' } catch { /* ignore */ } }
      }

      const handleSectionDrop = (event, container, targetName) => {
        const info = dragRef.current
        if (!reorderAllowed || !info || info.scope !== 'section' || info.container !== container || info.name === targetName) return
        event.preventDefault()
        event.stopPropagation()
        endDrag()
        reorderSections(container, info.name, targetName)
      }

      const enableCustomOrder = () => {
        if (!sessionId || locked === true || orderBusy) return
        setLocalOrder(null)
        run('order:enable', () => call('enablePromptOrder', { sessionId }), t('orderEnabled'))
      }

      const resetToNativeOrder = () => {
        if (!sessionId || locked === true || orderBusy) return
        setLocalOrder(null)
        run('order:reset', () => call('resetPromptOrder', { sessionId }), t('orderResetDone'))
      }

      const toggleGuidanceGroup = (group, enabled) => {
        if (!sessionId || locked === true || orderBusy) return
        if (!group || !(group.presentCount > 0)) return
        run('guidance:' + group.id, () => call('setGuidanceGroup', { sessionId, groupId: group.id, enabled }), t('updated'))
      }

      const renderSectionNode = (section, container, names) => {
        if (!section) return null
        const index = names.indexOf(section.name)
        const count = names.length
        const dragging = !!drag && drag.scope === 'section' && drag.container === container && drag.name === section.name
        const card = section.custom === true
          ? h(CustomSectionCard, { ...cardProps, section })
          : h(BaseSectionCard, { ...cardProps, section })
        return h('div', {
          key: 'section-' + section.name,
          className: dragging ? 'cdeck-dragsource' : undefined,
          'data-cdeck-section': section.name,
          'data-cdeck-container': container,
          style: S.sectionWrap,
          onDragOver: (event) => handleSectionDragOver(event, container, section.name),
          onDrop: (event) => handleSectionDrop(event, container, section.name),
        },
          showSort
            ? h('div', { style: { display: 'flex', justifyContent: 'flex-end', minWidth: 0 } },
                h(SortableControls, {
                  t, name: section.title || section.name, dragging,
                  dragDisabled: !reorderAllowed, moveDisabled: !reorderAllowed || drag !== null,
                  canUp: index > 0, canDown: index >= 0 && index < count - 1,
                  onDragStart: startDrag({ scope: 'section', container, name: section.name }),
                  onDragEnd: endDrag,
                  onMoveUp: () => moveSectionBy(container, section.name, -1),
                  onMoveDown: () => moveSectionBy(container, section.name, 1),
                }))
            : null,
          card)
      }

      const renderGuidanceGroup = (group, orderable) => {
        const groupId = group.id
        const names = orderable ? (layout.groupSections[groupId] || []) : []
        const sectionNodes = names.map(name => renderSectionNode(sectionsByName.get(name), 'group:' + groupId, names))
        const primaryNames = new Set(Array.isArray(group.sections) ? group.sections : [])
        const extraNames = (Array.isArray(group.toggleSections) ? group.toggleSections : []).filter(name => !primaryNames.has(name))
        const groupBusy = busy['guidance:' + groupId] === true
        const togglesDisabled = locked === true || orderBusy || groupBusy || !(group.presentCount > 0)
        const title = guidanceGroupTitle(t, group)
        const state = group.state || 'empty'
        const sharedOnlyGroup = (group.primaryCount || 0) === 0
        const groupIndex = orderable ? layout.groupOrder.indexOf(groupId) : -1
        const dragging = !!drag && drag.scope === 'guidance-group' && drag.name === groupId
        const sortable = showSort && orderable
        return h('div', {
          key: 'guidance-group-' + groupId,
          className: dragging ? 'cdeck-dragsource' : undefined,
          'data-cdeck-group': groupId,
          style: S.groupCard,
          onDragOver: orderable ? (event) => handleGroupDragOver(event, groupId) : undefined,
          onDrop: orderable ? (event) => handleGroupDrop(event, groupId) : undefined,
        },
          h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 6, minWidth: 0 } },
            h('div', { style: { flex: '1 1 130px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
              h('div', { style: S.cardTitle }, title),
              h('div', { style: S.meta }, sharedOnlyGroup
                ? t('guidanceSharedOnlyCounts', { present: group.presentCount || 0, effective: group.effectiveCount || 0 })
                : t('guidanceCounts', {
                    primary: group.primaryCount || 0, present: group.presentCount || 0, effective: group.effectiveCount || 0,
                  }))),
            h('div', { style: S.badges },
              h(Badge, { tone: stateTone(state) }, stateLabel(t, state)),
              group.pending === true ? h(Badge, { tone: 'warn' }, t('badgePending')) : null)),
          h('div', { style: S.actions },
            h('button', {
              type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: togglesDisabled,
              title: t('guidanceEnableAll') + ' · ' + title, 'aria-label': t('guidanceEnableAll') + ' · ' + title,
              onClick: () => toggleGuidanceGroup(group, true),
            }, t('guidanceEnableAll')),
            h('button', {
              type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: togglesDisabled,
              title: t('guidanceDisableAll') + ' · ' + title, 'aria-label': t('guidanceDisableAll') + ' · ' + title,
              onClick: () => toggleGuidanceGroup(group, false),
            }, t('guidanceDisableAll')),
            groupBusy ? h(Spinner, { size: 11 }) : null,
            sortable
              ? h(SortableControls, {
                  t, name: title, dragging,
                  dragDisabled: !reorderAllowed, moveDisabled: !reorderAllowed || drag !== null,
                  canUp: groupIndex > 0, canDown: groupIndex >= 0 && groupIndex < layout.groupOrder.length - 1,
                  onDragStart: startDrag({ scope: 'guidance-group', container: 'guidance', name: groupId }),
                  onDragEnd: endDrag,
                  onMoveUp: () => moveGroupBy(groupId, -1),
                  onMoveDown: () => moveGroupBy(groupId, 1),
                })
              : null),
          orderable !== true && mode === 'custom'
            ? h('div', { style: S.meta }, t('guidanceNonOrderable'))
            : null,
          extraNames.length > 0
            ? h('div', { style: { fontSize: 11, lineHeight: 1.45, color: 'var(--dsw-alias-state-warn-primary)', overflowWrap: 'anywhere' } },
                t(sharedOnlyGroup ? 'guidanceSharedOnlyHint' : 'guidanceSharedHint', { count: extraNames.length, names: extraNames.join(' · ') }))
            : null,
          sectionNodes.length > 0
            ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } }, sectionNodes)
            : null)
      }

      const categoryLabel = (category) => category === 'base' ? t('categoryBase') : category === 'guidance' ? t('categoryGuidance') : t('categoryCustom')
      const categoryCounts = { base: layout.baseSections.length, guidance: guidanceSectionCount, custom: layout.customSections.length }
      const displayOrder = mode === 'custom' ? displayCategoryOrder(layout) : completeCategoryOrder(order.categoryOrder)
      const movable = movableCategories(layout)

      const jumpToCategory = (category) => {
        setCollapsed((prev) => ({ ...prev, [category]: false }))
        setTimeout(() => {
          const node = document.querySelector('[data-cdeck-category="' + category + '"]')
          if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }, 0)
      }
      const categoryNav = h('div', { style: { ...S.chipRow, alignItems: 'center' } },
        h('span', { style: S.meta }, t('categoryJump')),
        displayOrder.map((category) => h('button', {
          key: 'jump-' + category, type: 'button', className: 'cdeck-btn cdeck-btn--ghost cdeck-btn--sm',
          onClick: () => jumpToCategory(category),
        }, categoryLabel(category) + ' · ' + t('categoryCount', { count: categoryCounts[category] }))))

      const categoryNodes = displayOrder.map((category) => {
        const label = categoryLabel(category)
        const count = categoryCounts[category]
        const hasContent = categoryHasContent(layout, category)
        const catIndex = movable.indexOf(category)
        const dragging = !!drag && drag.scope === 'category' && drag.name === category
        const isCollapsed = collapsed[category] === true
        const collapseLabel = (isCollapsed ? t('expand') : t('collapse')) + ' ' + label
        let content = null
        if (category === 'base') {
            content = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 } },
              layout.baseSections.length === 0
                ? h('div', { style: S.empty }, t('categoryEmpty'))
                : layout.baseSections.map(name => renderSectionNode(sectionsByName.get(name), 'base', layout.baseSections)))
          } else if (category === 'custom') {
            content = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 } },
              layout.customSections.length === 0
                ? h('div', { style: S.empty }, t('categoryEmpty'))
                : layout.customSections.map(name => renderSectionNode(sectionsByName.get(name), 'custom', layout.customSections)),
              h(AddSectionForm, {
                t, sessionId, call, run, busy, locked, defaultOrder, customOrder: mode === 'custom',
              }))
          } else {
            const orderableGroupNodes = layout.groupOrder.map(groupId => {
              const group = groupById.get(groupId)
              return group ? renderGuidanceGroup(group, true) : null
            })
            const orphanNames = layout.orphanGuidance
            const orphanNodes = orphanNames.map(name => renderSectionNode(sectionsByName.get(name), 'orphan-guidance', orphanNames))
            const sharedOnlyNodes = sharedOnlyGroups.map(group => renderGuidanceGroup(group, false))
            const orphanBlock = orphanNames.length > 0
              ? h('div', { key: 'guidance-orphans', style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } },
                  h('div', { style: S.fieldLabel }, t('guidanceOrphansTitle')),
                  orphanNodes)
              : null
            const sharedOnlyBlock = sharedOnlyNodes.length > 0
              ? h('div', { key: 'guidance-shared-only', style: { display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0 } },
                  h('div', { style: S.fieldLabel }, t('guidanceSharedOnlyTitle')),
                  sharedOnlyNodes)
              : null
            const empty = orderableGroupNodes.length === 0 && orphanNames.length === 0 && sharedOnlyNodes.length === 0
            content = empty
              ? h('div', { style: S.empty }, t('categoryEmpty'))
              : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 } },
                  h('div', { style: S.meta }, t('guidanceCategoryHint')),
                  orderableGroupNodes,
                  orphanBlock,
                  sharedOnlyBlock)
          }
        return h('div', {
          key: 'category-' + category,
          className: dragging ? 'cdeck-dragsource' : undefined,
          'data-cdeck-category': category,
          style: S.categoryBlock,
          onDragOver: (event) => handleCategoryDragOver(event, category),
          onDrop: (event) => handleCategoryDrop(event, category),
        },
          h('div', { style: S.sectionHeading },
            h('div', { style: { ...S.sectionTitle, flex: '1 1 auto' } },
              h('span', null, label),
              h('span', { style: S.meta }, t('categoryCount', { count }))),
            h('div', { style: S.actions },
              showSort && hasContent
                ? h(SortableControls, {
                    t, name: label, dragging,
                    dragDisabled: !reorderAllowed, moveDisabled: !reorderAllowed || drag !== null,
                    canUp: catIndex > 0, canDown: catIndex >= 0 && catIndex < movable.length - 1,
                    onDragStart: startDrag({ scope: 'category', container: null, name: category }),
                    onDragEnd: endDrag,
                    onMoveUp: () => moveCategoryBy(category, -1),
                    onMoveDown: () => moveCategoryBy(category, 1),
                  })
                : null,
              h('button', {
                type: 'button', className: 'cdeck-iconbtn', style: { width: 22, height: 22, fontSize: 11, lineHeight: 1 },
                title: collapseLabel,
                'aria-label': collapseLabel,
                'aria-expanded': isCollapsed ? 'false' : 'true',
                onClick: () => setCollapsed(prev => ({ ...prev, [category]: !prev[category] })),
              }, isCollapsed ? '▸' : '▾'))),
          h('div', { style: isCollapsed ? { display: 'none' } : undefined }, content))
      })

      return h('div', { style: S.panel },
        warnings.length > 0
          ? h('div', { style: { ...S.card, borderColor: 'var(--dsw-alias-state-warn-primary)' } },
              h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-state-warn-primary)' } }, t('warningsTitle')),
              h('ul', { style: { margin: '2px 0 0', paddingLeft: 18, fontSize: 11.5, lineHeight: 1.55, overflowWrap: 'anywhere' } },
                warnings.map((warning, index) => h('li', { key: index }, warning))))
          : null,
        prompt.fullTextError
          ? h('div', { role: 'alert', style: { ...S.card, borderColor: 'var(--dsw-alias-state-error-primary)' } },
              h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' } },
                t('fullTextError', { message: prompt.fullTextError })))
          : null,
        locked
          ? h('div', { role: 'status', style: { ...S.card, borderColor: 'var(--dsw-alias-state-warn-primary)' } },
              h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-state-warn-primary)' } }, t('promptLocked')))
          : null,
        h(PromptOrderControl, {
          t, mode, activeMode, orderPending, timing: snap.timing,
          locked: locked === true,
          busyEnable: busy['order:enable'] === true,
          busyReset: busy['order:reset'] === true,
          busySet: busy['order:set'] === true,
          onEnable: enableCustomOrder,
          onReset: resetToNativeOrder,
        }),
        categoryNav,
        h('div', { style: S.sectionHeading },
          h('div', { style: S.sectionTitle }, t('sectionsTitle')),
          h('span', { style: S.meta }, String(nonDormant.length))),
        categoryNodes,
        dormantSections.length > 0
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 } },
              h('div', { style: S.sectionHeading },
                h('div', { style: S.sectionTitle }, t('dormantSectionsTitle')),
                h('span', { style: S.meta }, String(dormantSections.length))),
              dormantSections.map(section => h(DormantSectionCard, { key: 'dormant-' + section.name, ...cardProps, section })))
          : null)
    }

    // ----------------------------------------------------------- preview pane

    function PreviewPane({ t, snap }) {
      const prompt = snap.prompt || {}
      const sections = prompt.sections || []
      const toolItems = snap.tools && snap.tools.items ? snap.tools.items : []
      const skillItems = snap.skills && snap.skills.items ? snap.skills.items : []
      const activeTools = toolItems.filter(item => item.effective)
      // Only model-invocable skills enter the injected skill catalog automatically.
      const activeSkills = skillItems.filter(item => item.effective && item.modelInvocable)
      const userOnlySkills = skillItems.filter(item => item.effective && !item.modelInvocable && item.userInvocable)
      const excluded = []
      for (const item of toolItems) if (!item.effective) excluded.push({ kind: 'tool', item })
      for (const item of skillItems) if (!item.effective) excluded.push({ kind: 'skill', item })
      const contexts = prompt.contexts || []
      const summary = snap.pendingSummary || {}
      const pendingTools = summary.tools || []
      const pendingSkills = summary.skills || []
      const pendingSections = summary.sections || []
      const pendingOrder = summary.order === true
      const hasPendingDetails = pendingTools.length + pendingSkills.length + pendingSections.length + (pendingOrder ? 1 : 0) > 0
      // The active status table follows the actually injected order (activeOrder);
      // entries without an active position sort last.
      const orderedSections = sections
        .map((section, index) => ({ section, index }))
        .sort((a, b) => {
          const ao = typeof a.section.activeOrder === 'number' && Number.isFinite(a.section.activeOrder) ? a.section.activeOrder : Number.POSITIVE_INFINITY
          const bo = typeof b.section.activeOrder === 'number' && Number.isFinite(b.section.activeOrder) ? b.section.activeOrder : Number.POSITIVE_INFINITY
          return ao === bo ? a.index - b.index : ao - bo
        })
        .map(pair => pair.section)
      const rowStyle = (index) => ({
        paddingTop: index === 0 ? 0 : 7,
        borderTop: index === 0 ? 'none' : '1px solid var(--dsw-alias-border-l1)',
        minWidth: 0,
      })

      const note = h('div', { style: S.infoBox }, t('previewNote'))

      const toolRows = activeTools.map((item, index) => {
        const parameters = item.parameters === null || item.parameters === undefined
          ? h('div', { style: S.meta }, t('noSchema'))
          : h('details', { className: 'cdeck-details', style: { marginTop: 2 } },
              h('summary', null, t('viewSchema')),
              h('pre', { className: 'cdeck-pre', style: { marginTop: 4 } }, safeStringify(item.parameters)))
        return h('div', { key: item.name, style: rowStyle(index) },
          h('div', { style: S.itemName }, item.name),
          item.description ? h('div', { style: S.desc }, item.description) : null,
          parameters)
      })
      const toolsCard = h('div', { style: S.card },
        h('div', { style: S.sectionHeading },
          h('div', { style: S.sectionTitle }, t('previewActiveTools')),
          h('span', { style: S.meta }, String(activeTools.length))),
        activeTools.length === 0 ? h('div', { style: S.empty }, t('previewNoTools')) : toolRows)

      const skillRows = activeSkills.map((item, index) => {
        const meta = skillMeta(t, item)
        return h('div', { key: item.name, style: rowStyle(index) },
          h('div', { style: S.badges },
            h('span', { style: S.itemName }, item.name),
            skillMarkers(t, item).map((marker, markerIndex) => h(Badge, { key: markerIndex, tone: marker.tone }, marker.label))),
          item.description ? h('div', { style: S.desc }, item.description) : null,
          item.whenToUse ? h('div', { style: S.meta }, t('whenToUse') + ': ' + item.whenToUse) : null,
          meta ? h('div', { style: S.meta }, meta) : null)
      })
      const userOnlyNote = userOnlySkills.length > 0
        ? h('div', { style: { ...S.subCard, marginTop: 2 } },
            h('div', { style: S.fieldLabel }, t('previewUserOnlySkills')),
            h('div', { style: { fontSize: 11.5, overflowWrap: 'anywhere' } }, userOnlySkills.map(item => item.name).join(' · ')))
        : null
      const skillsCard = h('div', { style: S.card },
        h('div', { style: S.sectionHeading },
          h('div', { style: S.sectionTitle }, t('previewActiveSkills')),
          h('span', { style: S.meta }, String(activeSkills.length))),
        activeSkills.length === 0 ? h('div', { style: S.empty }, t('previewNoSkills')) : skillRows,
        userOnlyNote)

      const sectionRows = orderedSections.map(section => h('div', {
        key: (section.custom ? 'c:' : 'b:') + (section.customId || section.name),
        style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '2px 0', minWidth: 0 },
      },
        h('span', { style: { fontSize: 11.5, fontWeight: 550, overflowWrap: 'anywhere' } }, section.title || section.name || ''),
        h(Badge, { tone: activeTone(section.activeStatus) }, statusLabel(t, section.activeStatus, true)),
        section.pending ? h(Badge, { tone: 'warn' }, t('badgePending')) : null,
        h('span', { style: S.meta }, t('orderLabel') + ': ' + (section.order === null || section.order === undefined ? '—' : section.order))))
      const promptBody = prompt.fullTextError
        ? h('div', { role: 'alert', style: { fontSize: 11.5, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' } },
            t('fullTextError', { message: prompt.fullTextError }))
        : h('pre', { className: 'cdeck-pre' }, prompt.fullText ? prompt.fullText : t('previewEmptyPrompt'))
      const promptCard = h('div', { style: S.card },
        h('div', { style: S.sectionTitle }, t('previewSystemPrompt')),
        promptBody,
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 } },
          h('div', { style: { ...S.fieldLabel, marginTop: 2 } }, t('previewSectionStates')),
          sections.length === 0 ? h('div', { style: S.empty }, t('sectionsEmpty')) : sectionRows))

      const contextRows = contexts.map((context, index) => {
        const body = context.error
          ? h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' } }, context.error)
          : h('pre', { className: 'cdeck-pre', style: { marginTop: 3 } }, context.text || '')
        return h('div', { key: (context.name || 'context') + ':' + index, style: rowStyle(index) },
          h('div', { style: S.itemName }, context.name || ''),
          body)
      })
      const contextsCard = h('div', { style: S.card },
        h('div', { style: S.sectionHeading },
          h('div', { style: S.sectionTitle }, t('previewContexts')),
          h('span', { style: S.meta }, String(contexts.length))),
        contexts.length === 0 ? h('div', { style: S.empty }, t('previewNoContexts')) : contextRows)

      const excludedRows = excluded.map(({ kind, item }) => {
        const reason = exclusionReason(t, item)
        return h('div', { key: kind + ':' + item.name, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '3px 0', minWidth: 0 } },
          h('span', { style: { ...S.itemName, fontSize: 11 } }, item.name),
          h(Badge, { tone: 'neutral' }, kind === 'tool' ? t('tabTools') : t('tabSkills')),
          h(Badge, { tone: reason.tone }, reason.label))
      })
      const excludedCard = h('div', { style: S.card },
        h('div', { style: S.sectionHeading },
          h('div', { style: S.sectionTitle }, t('previewNotInjected')),
          h('span', { style: S.meta }, String(excluded.length))),
        excluded.length === 0 ? h('div', { style: S.empty }, t('previewNoExcluded')) : excludedRows)

      const pendingToolRows = pendingTools.map(tool => h('div', { key: 'pt:' + tool.name, style: S.pendingRow },
        h('span', { style: S.itemName }, tool.name),
        h(Badge, { tone: 'warn' }, tool.enabled ? t('badgePendingOn') : t('badgePendingOff'))))
      const pendingToolsBlock = pendingToolRows.length > 0
        ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
            h('div', { style: S.fieldLabel }, t('previewPendingTools')),
            pendingToolRows)
        : null
      const pendingSkillRows = pendingSkills.map(skill => h('div', { key: 'ps:' + skill.name, style: S.pendingRow },
        h('span', { style: S.itemName }, skill.name),
        h(Badge, { tone: 'warn' }, skill.enabled ? t('badgePendingOn') : t('badgePendingOff'))))
      const pendingSkillsBlock = pendingSkillRows.length > 0
        ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
            h('div', { style: S.fieldLabel }, t('previewPendingSkills')),
            pendingSkillRows)
        : null
      const pendingSectionRows = pendingSections.map((section, index) => h('div', { key: 'psec:' + (section.name || index), style: S.pendingRow },
        h('span', { style: { fontSize: 11.5, fontWeight: 550, overflowWrap: 'anywhere' } },
          (section.custom ? '[' + t('originCustom') + '] ' : '') + (section.title || section.name || '')),
        h(Badge, { tone: statusTone(section.status) }, statusLabel(t, section.status, false))))
      const pendingSectionsBlock = pendingSectionRows.length > 0
        ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
            h('div', { style: S.fieldLabel }, t('previewPendingSections')),
            pendingSectionRows)
        : null
      const pendingOrderBlock = pendingOrder
        ? h('div', { style: S.pendingRow },
            h(Badge, { tone: 'warn' }, t('badgePending')),
            h('span', { style: { fontSize: 11.5, fontWeight: 550, overflowWrap: 'anywhere' } }, t('previewPendingOrder')))
        : null
      const pendingCard = snap.hasPending
        ? h('div', { style: { ...S.card, borderColor: 'var(--dsw-alias-state-warn-primary)' } },
            h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-state-warn-primary)' } }, t('previewPending')),
            h('div', { style: S.meta }, t('previewPendingNote')),
            hasPendingDetails ? null : h('div', { style: S.meta }, t('previewNoPendingDetail')),
            pendingToolsBlock,
            pendingSkillsBlock,
            pendingOrderBlock,
            pendingSectionsBlock)
        : null

      return h('div', { style: S.panel }, note, toolsCard, skillsCard, promptCard, contextsCard, excludedCard, pendingCard)
    }

    // ------------------------------------------------------------ group overlay

    function GroupEditor({ t, snap, kind, group, editingId, sessionId, call, run, busy, onDone, onCancel }) {
      const [name, setName] = useState(group ? group.name : '')
      const [members, setMembers] = useState(group ? [...(group.members || [])] : [])
      const [manual, setManual] = useState('')
      const [candidateSearch, setCandidateSearch] = useState('')
      const [formError, setFormError] = useState(null)
      const working = busy['group-save'] === true
      const candidates = buildMemberCandidates(snap, kind, members)
      const normalizedSearch = candidateSearch.trim().toLowerCase()
      const visibleCandidates = normalizedSearch.length === 0
        ? candidates
        : candidates.filter(candidate => candidate.name.toLowerCase().includes(normalizedSearch)
            || String(candidate.description || '').toLowerCase().includes(normalizedSearch))
      const nameInputId = 'cdeck-group-name-' + kind

      const toggleMember = (memberName, checked) => {
        setMembers((prev) => {
          if (checked) return prev.includes(memberName) ? prev : [...prev, memberName]
          return prev.filter(value => value !== memberName)
        })
      }

      const addManual = () => {
        const value = manual.trim()
        if (value.length === 0) return
        setMembers(prev => (prev.includes(value) ? prev : [...prev, value]))
        setManual('')
      }

      const save = async () => {
        if (working) return
        const trimmed = name.trim()
        if (trimmed.length === 0) {
          setFormError(t('groupNameRequired'))
          return
        }
        const deduped = []
        for (const member of members) {
          if (typeof member === 'string' && member.length > 0 && !deduped.includes(member)) deduped.push(member)
        }
        const body = { ...(editingId ? { id: editingId } : {}), kind, name: trimmed, members: deduped }
        setFormError(null)
        const result = await run('group-save', () => call('saveGroup', { sessionId, group: body }), t('groupSaved'))
        if (result.ok) onDone(t('groupSaved'))
        else if (!result.skipped) setFormError(result.error)
      }

      if (editingId && !group) {
        return h('div', { className: 'cdeck-group-empty-wrap' },
          h('div', { className: 'cdeck-group-empty' },
            h('span', { className: 'cdeck-group-empty-icon' }, h(UsersIcon, { size: 24 })),
            h('div', { className: 'cdeck-group-empty-title' }, t('groupNotFound')),
            h('div', { className: 'cdeck-group-empty-actions' },
              h('button', {
                type: 'button', className: 'cdeck-group-btn cdeck-group-btn--primary', onClick: onCancel,
              }, h(ArrowLeftIcon, { size: 13 }), t('backToList')))))
      }

      return h('div', { className: 'cdeck-group-editor', 'aria-busy': working },
        formError
          ? h('div', { role: 'alert', className: 'cdeck-group-notice cdeck-group-notice--error' },
              h('span', { className: 'cdeck-group-notice-icon' }, h(AlertIcon, { size: 14 })),
              h('span', null, t('actionFailedTitle') + ': ' + formError))
          : null,
        h('div', { className: 'cdeck-group-panel' },
          h('label', { className: 'cdeck-group-label', htmlFor: nameInputId }, t('groupName')),
          h('input', {
            id: nameInputId, className: 'cdeck-group-input', type: 'text', value: name, disabled: working,
            autoFocus: true, placeholder: t('groupNamePlaceholder'), 'aria-label': t('groupName'),
            onChange: (event) => setName(event.target.value),
          })),
        h('div', { className: 'cdeck-group-panel' },
          h('div', { className: 'cdeck-group-panel-head' },
            h('div', { className: 'cdeck-group-panel-title' },
              t('groupMembers'),
              h('span', { className: 'cdeck-group-count-pill' }, t('selectedMembersCount', { count: members.length })))),
          members.length === 0
            ? h('div', { className: 'cdeck-group-inline-empty' }, t('groupMembersEmpty'))
            : h('div', { className: 'cdeck-group-members' },
                members.map(member => h('span', { key: member, className: 'cdeck-group-member' },
                  h('span', { className: 'cdeck-group-member-name' }, member),
                  h('button', {
                    type: 'button', className: 'cdeck-group-member-remove', title: t('removeMember', { name: member }),
                    'aria-label': t('removeMember', { name: member }), disabled: working,
                    onClick: () => toggleMember(member, false),
                  }, h(XIcon))))),
          h('div', { className: 'cdeck-group-add-row' },
            h('input', {
              className: 'cdeck-group-input cdeck-group-input--compact', type: 'text',
              value: manual, disabled: working, placeholder: t('addMemberPlaceholder'), 'aria-label': t('addMemberPlaceholder'),
              onChange: (event) => setManual(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addManual()
                }
              },
            }),
            h('button', {
              type: 'button', className: 'cdeck-group-btn', disabled: working || manual.trim().length === 0, onClick: addManual,
            }, h(PlusIcon, { size: 12 }), t('addMember')))),
        h('div', { className: 'cdeck-group-panel' },
          h('div', { className: 'cdeck-group-panel-head' },
            h('div', { className: 'cdeck-group-panel-title' },
              t('candidates'),
              h('span', { className: 'cdeck-group-count-pill' }, String(candidates.length)))),
          candidates.length > 8
            ? h('div', { className: 'cdeck-group-search' },
                h('span', { className: 'cdeck-group-search-icon', 'aria-hidden': 'true' }, h(SearchIcon, { size: 14 })),
                h('input', {
                  className: 'cdeck-group-input cdeck-group-input--compact', type: 'search',
                  value: candidateSearch, disabled: working, placeholder: t('searchCandidates'),
                  'aria-label': t('searchCandidates'),
                  onChange: (event) => setCandidateSearch(event.target.value),
                }))
            : null,
          visibleCandidates.length === 0
            ? h('div', { className: 'cdeck-group-inline-empty' },
                t(candidates.length === 0 ? 'noCandidates' : 'noMatchingCandidates'))
            : h('div', { className: 'cdeck-group-candidate-list cdeck-scroll' },
                visibleCandidates.map((candidate) => {
                  const checked = members.includes(candidate.name)
                  return h('label', {
                    key: candidate.name, className: 'cdeck-group-option',
                    'data-selected': checked ? 'true' : 'false',
                  },
                    h('input', {
                      type: 'checkbox', checked, disabled: working,
                      onChange: (event) => toggleMember(candidate.name, event.target.checked),
                    }),
                    h('span', { className: 'cdeck-group-option-text' },
                      h('span', { className: 'cdeck-group-option-name' }, candidate.name),
                      candidate.description ? h('span', { className: 'cdeck-group-option-desc' }, candidate.description) : null))
                }))),
        h('div', { className: 'cdeck-group-form-actions' },
          h('button', {
            type: 'button', className: 'cdeck-group-btn', disabled: working, onClick: onCancel,
          }, t('cancel')),
          h('button', {
            type: 'button', className: 'cdeck-group-btn cdeck-group-btn--primary', disabled: working, onClick: save,
          }, working ? h(Spinner, { size: 12 }) : h(CheckIcon, { size: 13 }), working ? t('saving') : t('saveGroup'))))
    }

    function GroupManager({ t, snap, kind, initialMode, initialGroupId, sessionId, call, run, busy, onClose }) {
      const [view, setView] = useState(initialMode === 'edit' ? 'edit' : 'list')
      const [editingId, setEditingId] = useState(initialGroupId || null)
      const [localNotice, setLocalNotice] = useState(null)
      const [confirmDeleteId, setConfirmDeleteId] = useState(null)
      const [schemeConfirm, setSchemeConfirm] = useState(null)
      const rawGroups = (snap.groups || []).filter(group => group.kind === kind)
      const allGroups = Array.isArray(snap.groups) ? snap.groups : []
      const enriched = kind === 'tool' ? (snap.tools && snap.tools.groups) || [] : (snap.skills && snap.skills.groups) || []
      const enrichedById = new Map(enriched.map(group => [group.id, group]))
      const editingGroup = editingId ? rawGroups.find(group => group.id === editingId) : null
      const titleId = 'cdeck-group-title-' + kind
      const isTool = kind === 'tool'
      const savedSettings = snap.savedGroupSettings || null
      const currentGroupCount = allGroups.length
      const savedGroupCount = savedSettings ? savedSettings.count : 0
      const schemeBusy = busy['group-settings-save'] === true
        || busy['group-settings-restore'] === true
        || busy['group-settings-default'] === true

      useEffect(() => {
        if (!localNotice || localNotice.kind !== 'ok') return undefined
        const timer = setTimeout(() => {
          setLocalNotice(prev => (prev === localNotice ? null : prev))
        }, 2800)
        return () => clearTimeout(timer)
      }, [localNotice])

      const openEdit = (groupId) => {
        setLocalNotice(null)
        setConfirmDeleteId(null)
        setSchemeConfirm(null)
        setEditingId(groupId || null)
        setView('edit')
      }

      const backToList = (notice) => {
        setEditingId(null)
        setConfirmDeleteId(null)
        setSchemeConfirm(null)
        setView('list')
        if (notice !== undefined) setLocalNotice({ kind: 'ok', text: notice })
      }

      const cancelEdit = () => {
        setLocalNotice(null)
        backToList()
      }

      const removeGroup = async (groupId) => {
        const result = await run('group-delete:' + groupId, () => call('deleteGroup', { sessionId, groupId }), t('groupDeleted'))
        if (result.ok) {
          setConfirmDeleteId(null)
          setLocalNotice({ kind: 'ok', text: t('groupDeleted') })
        } else if (!result.skipped) {
          setLocalNotice({ kind: 'error', text: result.error })
        }
      }

      const runGroupSettingsAction = async (key, method, successKey) => {
        if (schemeBusy) return
        const result = await run(key, () => call(method, { sessionId }), t(successKey))
        if (result.ok) {
          setSchemeConfirm(null)
          setLocalNotice({ kind: 'ok', text: t(successKey) })
        } else if (!result.skipped) {
          setSchemeConfirm(null)
          setLocalNotice({ kind: 'error', text: result.error })
        }
      }

      const saveCurrentGroupSettings = () => runGroupSettingsAction(
        'group-settings-save', 'saveGroupSettings', 'groupSettingsSaved',
      )
      const restoreSavedGroupSettings = () => runGroupSettingsAction(
        'group-settings-restore', 'restoreSavedGroupSettings', 'savedGroupSettingsRestored',
      )
      const restoreDefaultGroups = () => runGroupSettingsAction(
        'group-settings-default', 'restoreDefaultGroups', 'defaultGroupsRestored',
      )

      const requestSaveGroupSettings = () => {
        if (schemeBusy) return
        setLocalNotice(null)
        setConfirmDeleteId(null)
        if (savedSettings) setSchemeConfirm('save')
        else saveCurrentGroupSettings()
      }

      const requestRestoreSavedGroupSettings = () => {
        if (schemeBusy || !savedSettings) return
        setLocalNotice(null)
        setConfirmDeleteId(null)
        setSchemeConfirm('restore-saved')
      }

      const requestRestoreDefaultGroups = () => {
        if (schemeBusy) return
        setLocalNotice(null)
        setConfirmDeleteId(null)
        setSchemeConfirm('defaults')
      }

      const heading = view === 'edit'
        ? (editingId ? t('editGroup') : t('newGroup'))
        : (isTool ? t('manageToolGroups') : t('manageSkillGroups'))
      const subtitle = view === 'edit' ? t('groupEditorNote') : t('groupGlobalNote')
      const noticeNode = localNotice
        ? h('div', {
            role: localNotice.kind === 'error' ? 'alert' : 'status',
            className: 'cdeck-group-notice ' + (localNotice.kind === 'error' ? 'cdeck-group-notice--error' : 'cdeck-group-notice--ok'),
          },
            h('span', { className: 'cdeck-group-notice-icon' },
              localNotice.kind === 'error' ? h(AlertIcon, { size: 14 }) : h(CheckIcon, { size: 14 })),
            h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
              (localNotice.kind === 'error' ? t('actionFailedTitle') + ': ' : '') + localNotice.text))
        : null
      const emptyTitle = isTool ? t('toolGroupsEmptyTitle') : t('skillGroupsEmptyTitle')
      const emptyHint = isTool ? t('toolGroupsEmptyHint') : t('skillGroupsEmptyHint')
      const listContent = rawGroups.length === 0
        ? h('div', { className: 'cdeck-group-empty-wrap' },
            h('div', { className: 'cdeck-group-empty' },
              h('span', { className: 'cdeck-group-empty-icon' }, h(UsersIcon, { size: 25 })),
              h('div', { className: 'cdeck-group-empty-title' }, emptyTitle),
              h('div', { className: 'cdeck-group-empty-hint' }, emptyHint),
              h('div', { className: 'cdeck-group-empty-actions' },
                h('button', {
                  type: 'button', className: 'cdeck-group-btn cdeck-group-btn--primary cdeck-group-btn--lg',
                  onClick: () => openEdit(null),
                }, h(PlusIcon, { size: 14 }), t('newGroup')))))
        : h(React.Fragment, null,
            h('div', { className: 'cdeck-group-toolbar' },
              h('span', { className: 'cdeck-group-count' }, t('groupsCount', { count: rawGroups.length })),
              h('button', {
                type: 'button', className: 'cdeck-group-btn cdeck-group-btn--primary', onClick: () => openEdit(null),
              }, h(PlusIcon, { size: 13 }), t('newGroup'))),
            h('div', { className: 'cdeck-group-grid' },
              rawGroups.map((raw) => {
                const info = enrichedById.get(raw.id) || {}
                const state = info.state
                const members = raw.members || []
                const deleting = confirmDeleteId === raw.id
                const deletingBusy = busy['group-delete:' + raw.id] === true
                return h('article', { key: raw.id, className: 'cdeck-group-card' },
                  h('div', { className: 'cdeck-group-card-head' },
                    h('span', { className: 'cdeck-group-avatar', 'aria-hidden': 'true' }, groupInitial(raw.name)),
                    h('div', { className: 'cdeck-group-card-main' },
                      h('h3', { className: 'cdeck-group-card-name' }, raw.name),
                      h('div', { className: 'cdeck-group-card-meta' },
                        t('membersCount', { count: members.length }) + (state ? ' · ' + stateLabel(t, state) : ''))),
                    state ? h('span', { className: 'cdeck-group-state', style: statePillStyle(state) }, stateLabel(t, state)) : null),
                  members.length > 0
                    ? h('div', { className: 'cdeck-group-card-members' },
                        members.map(member => h('span', { key: member, className: 'cdeck-group-chip' }, member)))
                    : h('div', { className: 'cdeck-group-card-members-empty' }, t('noMembers')),
                  deleting
                    ? h('div', {
                        className: 'cdeck-group-confirm', role: 'group',
                        'aria-label': t('confirmDeleteGroup', { name: raw.name }),
                      },
                        h('div', { className: 'cdeck-group-confirm-main' },
                          h('span', { className: 'cdeck-group-confirm-icon' }, h(AlertIcon, { size: 15 })),
                          h('div', { style: { minWidth: 0 } },
                            h('div', { className: 'cdeck-group-confirm-title' }, t('confirmDeleteGroup', { name: raw.name })),
                            h('div', { className: 'cdeck-group-confirm-hint' }, t('confirmDeleteGroupHint')))),
                        h('div', { className: 'cdeck-group-confirm-actions' },
                          h('button', {
                            type: 'button', className: 'cdeck-group-btn', disabled: deletingBusy, autoFocus: true,
                            onClick: () => setConfirmDeleteId(null),
                          }, t('cancel')),
                          h('button', {
                            type: 'button', className: 'cdeck-group-btn cdeck-group-btn--danger', disabled: deletingBusy,
                            onClick: () => removeGroup(raw.id),
                          }, deletingBusy ? h(Spinner, { size: 11 }) : h(TrashIcon, { size: 12 }), t('confirmDelete'))))
                    : h('div', { className: 'cdeck-group-card-actions' },
                        h('button', {
                          type: 'button', className: 'cdeck-group-btn', onClick: () => openEdit(raw.id),
                        }, h(PencilIcon, { size: 12 }), t('edit')),
                        h('button', {
                          type: 'button', className: 'cdeck-group-btn cdeck-group-btn--delete',
                          onClick: () => { setLocalNotice(null); setSchemeConfirm(null); setConfirmDeleteId(raw.id) },
                        }, h(TrashIcon, { size: 12 }), t('delete'))))
              })))

      const schemeConfirmInfo = schemeConfirm === 'save'
        ? {
            title: t('saveGroupSettingsOverwriteTitle'),
            hint: t('saveGroupSettingsOverwriteHint', { count: currentGroupCount, savedCount: savedGroupCount }),
            label: t('confirmOverwriteGroupSettings'),
            busyKey: 'group-settings-save',
            action: saveCurrentGroupSettings,
            icon: h(SaveIcon, { size: 12 }),
          }
        : schemeConfirm === 'restore-saved'
          ? {
              title: t('restoreSavedGroupSettingsTitle'),
              hint: t('restoreSavedGroupSettingsHint', { count: currentGroupCount, savedCount: savedGroupCount }),
              label: t('confirmRestoreGroupSettings'),
              busyKey: 'group-settings-restore',
              action: restoreSavedGroupSettings,
              icon: h(RotateCcwIcon, { size: 12 }),
            }
          : schemeConfirm === 'defaults'
            ? {
                title: t('restoreDefaultGroupsTitle'),
                hint: t('restoreDefaultGroupsHint', { count: currentGroupCount }),
                label: t('confirmRestoreDefaultGroups'),
                busyKey: 'group-settings-default',
                action: restoreDefaultGroups,
                icon: h(RotateCcwIcon, { size: 12 }),
              }
            : null
      const schemeConfirmNode = schemeConfirmInfo === null ? null : h('div', {
        className: 'cdeck-group-confirm', role: 'group', 'aria-label': schemeConfirmInfo.title,
      },
        h('div', { className: 'cdeck-group-confirm-main' },
          h('span', { className: 'cdeck-group-confirm-icon' }, h(AlertIcon, { size: 15 })),
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'cdeck-group-confirm-title' }, schemeConfirmInfo.title),
            h('div', { className: 'cdeck-group-confirm-hint' }, schemeConfirmInfo.hint))),
        h('div', { className: 'cdeck-group-confirm-actions' },
          h('button', {
            type: 'button', className: 'cdeck-group-btn', disabled: schemeBusy, autoFocus: true,
            onClick: () => setSchemeConfirm(null),
          }, t('cancel')),
          h('button', {
            type: 'button', className: 'cdeck-group-btn cdeck-group-btn--danger', disabled: schemeBusy,
            onClick: schemeConfirmInfo.action,
          },
            busy[schemeConfirmInfo.busyKey] ? h(Spinner, { size: 11 }) : schemeConfirmInfo.icon,
            schemeConfirmInfo.label)))
      const schemePanel = h('div', { className: 'cdeck-group-panel cdeck-group-scheme' },
        h('div', { className: 'cdeck-group-panel-head' },
          h('div', { className: 'cdeck-group-panel-main' },
            h('div', { className: 'cdeck-group-panel-title' }, t('groupSchemeTitle')),
            h('div', { className: 'cdeck-group-panel-hint' }, t('groupSchemeHint')))),
        h('div', { className: 'cdeck-group-scheme-actions' },
          h('button', {
            type: 'button', className: 'cdeck-group-btn cdeck-group-btn--primary', disabled: schemeBusy,
            onClick: requestSaveGroupSettings,
          }, h(SaveIcon, { size: 13 }), t('saveGroupSettings')),
          h('button', {
            type: 'button', className: 'cdeck-group-btn', disabled: schemeBusy || !savedSettings,
            title: savedSettings ? t('restoreSavedGroupSettings') : t('savedGroupSettingsNone'),
            onClick: requestRestoreSavedGroupSettings,
          }, h(RotateCcwIcon, { size: 13 }), t('restoreSavedGroupSettings')),
          h('button', {
            type: 'button', className: 'cdeck-group-btn cdeck-group-btn--danger', disabled: schemeBusy,
            onClick: requestRestoreDefaultGroups,
          }, h(RotateCcwIcon, { size: 13 }), t('restoreDefaultGroups'))),
        h('div', { className: 'cdeck-group-scheme-meta' },
          savedSettings
            ? t('savedGroupSettingsSummary', {
                tools: savedSettings.toolCount || 0,
                skills: savedSettings.skillCount || 0,
              })
            : t('savedGroupSettingsNone')),
        schemeConfirmNode)

      return h('div', {
        className: 'cdeck-overlay cdeck-group-overlay', role: 'dialog', 'aria-labelledby': titleId,
      },
        h('div', { className: 'cdeck-group-header' },
          view === 'edit'
            ? h('button', {
                type: 'button', className: 'cdeck-group-iconbtn', title: t('backToList'),
                'aria-label': t('backToList'), onClick: cancelEdit,
              }, h(ArrowLeftIcon, { size: 15 }))
            : h('span', { className: 'cdeck-group-icon', 'aria-hidden': 'true' }, h(UsersIcon, { size: 19 })),
          h('div', { className: 'cdeck-group-heading' },
            h('h2', { id: titleId, className: 'cdeck-group-title' }, heading),
            h('p', { className: 'cdeck-group-subtitle' }, subtitle)),
          h('button', {
            type: 'button', className: 'cdeck-group-iconbtn', title: t('close'), 'aria-label': t('close'), onClick: onClose,
          }, h(XIcon))),
        h('div', { className: 'cdeck-group-body cdeck-scroll' },
          h('div', { className: 'cdeck-group-container' },
            noticeNode,
            view === 'edit'
              ? h(GroupEditor, {
                  key: editingId || 'new',
                  t, snap, kind, group: editingId ? editingGroup : null, editingId, sessionId, call, run, busy,
                  onDone: (notice) => backToList(notice),
                  onCancel: cancelEdit,
                })
              : h(React.Fragment, null, listContent, schemePanel))))
    }

    // -------------------------------------------------------------- scenarios

    function scenarioSummaryParts(t, scenario) {
      const counts = scenario.counts || {}
      const disabledTools = Number(counts.disabledTools) || 0
      const disabledSkills = Number(counts.disabledSkills) || 0
      const overrides = Number(counts.promptOverrides) || 0
      const disabledSections = Number(counts.promptDisabled) || 0
      const customSections = Number(counts.customSections) || 0
      const promptParts = []
      if (overrides > 0) promptParts.push(t('scenarioPromptOverrides', { count: overrides }))
      if (disabledSections > 0) promptParts.push(t('scenarioPromptDisabled', { count: disabledSections }))
      if (customSections > 0) promptParts.push(t('scenarioPromptCustom', { count: customSections }))
      if (counts.customOrder === true) promptParts.push(t('scenarioPromptOrder'))
      return {
        toolsOff: disabledTools > 0,
        toolsText: disabledTools > 0
          ? t('scenarioToolsOff', { count: disabledTools })
          : t('scenarioToolsAllOn'),
        skillsOff: disabledSkills > 0,
        skillsText: disabledSkills > 0
          ? t('scenarioSkillsOff', { count: disabledSkills })
          : t('scenarioSkillsAllOn'),
        promptText: t('scenarioPromptSummary', {
          summary: promptParts.length === 0 ? t('scenarioPromptNone') : promptParts.join(' · '),
        }),
      }
    }

    function agentPresetReasonText(t, preview) {
      switch (preview && preview.reason) {
        case 'agent-preset-service-unavailable': return t('agentPresetReasonAgentPresets')
        case 'plugin-manager-unavailable': return t('agentPresetReasonManager')
        case 'preset-store-unavailable': return t('agentPresetReasonStore')
        case 'session-inactive': return t('agentPresetReasonSessionInactive')
        case 'no-agent-preset': return t('agentPresetReasonNoPreset')
        case 'source-preset-broken': return t('agentPresetReasonPresetBroken')
        case 'source-preset-unreadable': return t('agentPresetReasonUnreadable')
        case 'generated-source-unreadable': return t('agentPresetReasonGeneratedUnreadable')
        case 'source-preset-unsupported': return t('agentPresetReasonUnsupported')
        default: return t('agentPresetReasonUnknown', {
          detail: preview && typeof preview.message === 'string' && preview.message.length > 0
            ? preview.message
            : '—',
        })
      }
    }

    function AgentPresetCreator({ t, sessionId, call, run, disabled = false }) {
      const [open, setOpen] = useState(false)
      const [loading, setLoading] = useState(false)
      const [preview, setPreview] = useState(null)
      const [previewError, setPreviewError] = useState(null)
      const [name, setName] = useState('')
      const [description, setDescription] = useState('')
      const [presetId, setPresetId] = useState('')
      const [includeSkills, setIncludeSkills] = useState(false)
      const [formError, setFormError] = useState(null)
      const [submitting, setSubmitting] = useState(false)
      const [result, setResult] = useState(null)
      const requestSeq = useRef(0)

      useEffect(() => {
        requestSeq.current += 1
        setOpen(false)
        setLoading(false)
        setPreview(null)
        setPreviewError(null)
        setName('')
        setDescription('')
        setPresetId('')
        setIncludeSkills(false)
        setFormError(null)
        setSubmitting(false)
        setResult(null)
        return () => { requestSeq.current += 1 }
      }, [sessionId])

      const close = () => {
        requestSeq.current += 1
        setOpen(false)
        setLoading(false)
        setPreview(null)
        setPreviewError(null)
        setName('')
        setDescription('')
        setPresetId('')
        setIncludeSkills(false)
        setFormError(null)
        setSubmitting(false)
        setResult(null)
      }

      const openCreator = async () => {
        if (disabled || !sessionId || !call || loading || submitting) return
        const seq = requestSeq.current += 1
        setOpen(true)
        setLoading(true)
        setPreview(null)
        setPreviewError(null)
        setResult(null)
        setFormError(null)
        setName('')
        setDescription('')
        setPresetId('')
        setIncludeSkills(false)
        try {
          const data = await call('agentPresetPreview', { sessionId })
          if (requestSeq.current !== seq) return
          setPreview(data)
          if (data && data.available === true && typeof data.suggestedId === 'string') {
            setPresetId(data.suggestedId)
          }
        } catch (error) {
          if (requestSeq.current !== seq) return
          setPreviewError(errorMessage(error))
        } finally {
          if (requestSeq.current === seq) setLoading(false)
        }
      }

      const submit = async () => {
        if (submitting || !preview || preview.available !== true) return
        const trimmedName = name.trim()
        if (trimmedName.length === 0) {
          setFormError(t('agentPresetNameRequired'))
          return
        }
        const trimmedId = presetId.trim()
        if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(trimmedId)) {
          setFormError(t('agentPresetIdInvalid'))
          return
        }
        if (Array.isArray(preview.existingIds) && preview.existingIds.includes(trimmedId)) {
          setFormError(t('agentPresetIdTaken'))
          return
        }
        const trimmedDescription = description.trim()
        if (trimmedDescription.length > 400) {
          setFormError(t('agentPresetDescriptionTooLong'))
          return
        }
        setFormError(null)
        setSubmitting(true)
        const outcome = await run('agent-preset:create', () => call('createAgentPreset', {
          sessionId,
          name: trimmedName,
          description: trimmedDescription,
          presetId: trimmedId,
          includeSkills,
        }), null)
        setSubmitting(false)
        if (outcome.ok) {
          setResult(outcome.value)
          setPreview(null)
        } else if (!outcome.skipped) {
          setFormError(outcome.error)
        }
      }

      const onEnter = (event) => {
        if (event.key !== 'Enter') return
        if (event.isComposing === true || event.nativeEvent?.isComposing === true) return
        event.preventDefault()
        submit()
      }

      let body = null
      if (open) {
        if (loading) {
          body = h('div', { className: 'cdeck-agentpreset-body' },
            h('div', { role: 'status', className: 'cdeck-agentpreset-loading' },
              h(Spinner, { size: 12 }), t('agentPresetLoading')),
            h('div', { className: 'cdeck-agentpreset-actions' },
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn', onClick: close,
              }, t('cancel'))))
        } else if (previewError) {
          body = h('div', { className: 'cdeck-agentpreset-body' },
            h('div', { role: 'alert', className: 'cdeck-scenario-error' },
              h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
              h('span', null, t('agentPresetPreviewFailed', { message: previewError }))),
            h('div', { className: 'cdeck-agentpreset-actions' },
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn', onClick: close,
              }, t('close'))))
        } else if (preview && preview.available !== true) {
          body = h('div', { className: 'cdeck-agentpreset-body' },
            h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentPresetUnavailableTitle')),
            h('div', { role: 'alert', className: 'cdeck-scenario-error' },
              h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
              h('span', null, agentPresetReasonText(t, preview))),
            h('div', { className: 'cdeck-agentpreset-actions' },
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn', onClick: close,
              }, t('close'))))
        } else if (result !== null) {
          const restart = result.application === 'restart-required'
          body = h('div', { className: 'cdeck-agentpreset-body' },
            h('div', { role: 'status', className: 'cdeck-agentpreset-result' },
              h('div', { className: 'cdeck-agentpreset-result-title' },
                h(CheckIcon, { size: 14 }), t('agentPresetCreated')),
              h('div', { className: 'cdeck-agentpreset-result-text' },
                restart
                  ? t('agentPresetRestart', { name: result.name, id: result.presetId })
                  : t('agentPresetInstalled', { name: result.name, id: result.presetId })),
              !restart
                ? h('div', { className: 'cdeck-agentpreset-result-text' }, t('agentPresetRefreshHint'))
                : null,
              Array.isArray(result.warnings) && result.warnings.length > 0
                ? h('div', { className: 'cdeck-agentpreset-result-text' },
                    t('agentPresetWarnings', { warnings: result.warnings.join(' · ') }))
                : null,
              h('div', { className: 'cdeck-agentpreset-result-actions' },
                h('button', {
                  type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                  onClick: close,
                }, t('agentPresetClose')))))
        } else if (preview && preview.available === true) {
          const counts = preview.counts || {}
          const summary = scenarioSummaryParts(t, { counts })
          const skillsOff = Number(counts.disabledSkills) > 0
          const skillsText = skillsOff && !includeSkills
            ? t('agentPresetSkillsSkipped', { count: counts.disabledSkills })
            : summary.skillsText
          const source = preview.sourcePreset || {}
          body = h('div', { className: 'cdeck-agentpreset-body' },
            h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentPresetFormTitle')),
            h('div', { className: 'cdeck-agentpreset-source' },
              t('agentPresetSource', { name: source.name || source.id || '', id: source.id || '' })),
            preview.hasPending === true
              ? h('div', { className: 'cdeck-scenario-form-hint' }, t('agentPresetPendingHint'))
              : null,
            h('div', { className: 'cdeck-scenario-chips' },
              h('span', {
                className: 'cdeck-scenario-chip' + (summary.toolsOff ? ' cdeck-scenario-chip--warn' : ''),
              }, summary.toolsText),
              h('span', {
                className: 'cdeck-scenario-chip' + (skillsOff ? ' cdeck-scenario-chip--warn' : ''),
              }, skillsText)),
            h('div', { className: 'cdeck-scenario-prompt' }, summary.promptText),
            h('div', { className: 'cdeck-agentpreset-field' },
              h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-name' },
                t('agentPresetName')),
              h('input', {
                id: 'cdeck-agentpreset-name', className: 'cdeck-scenario-input', type: 'text',
                value: name, maxLength: 80, disabled: submitting, autoFocus: true,
                placeholder: t('agentPresetNamePlaceholder'),
                onChange: (event) => { setName(event.target.value); setFormError(null) },
                onKeyDown: onEnter,
              })),
            h('div', { className: 'cdeck-agentpreset-field' },
              h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-description' },
                t('agentPresetDescription')),
              h('input', {
                id: 'cdeck-agentpreset-description', className: 'cdeck-scenario-input', type: 'text',
                value: description, maxLength: 400, disabled: submitting,
                placeholder: t('agentPresetDescriptionPlaceholder'),
                onChange: (event) => { setDescription(event.target.value); setFormError(null) },
                onKeyDown: onEnter,
              })),
            h('div', { className: 'cdeck-agentpreset-field' },
              h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-id' },
                t('agentPresetId')),
              h('input', {
                id: 'cdeck-agentpreset-id', className: 'cdeck-scenario-input', type: 'text',
                value: presetId, maxLength: 48, disabled: submitting,
                spellCheck: false, autoCapitalize: 'off',
                placeholder: t('agentPresetIdPlaceholder'),
                onChange: (event) => { setPresetId(event.target.value); setFormError(null) },
                onKeyDown: onEnter,
              })),
            h('label', { className: 'cdeck-agentpreset-check', htmlFor: 'cdeck-agentpreset-skills' },
              h('input', {
                id: 'cdeck-agentpreset-skills', type: 'checkbox', checked: includeSkills,
                disabled: submitting,
                onChange: (event) => { setIncludeSkills(event.target.checked); setFormError(null) },
              }),
              h('span', null, t('agentPresetIncludeSkills'))),
            h('div', { className: 'cdeck-agentpreset-check-hint' },
              t('agentPresetIncludeSkillsHint')),
            h('div', { className: 'cdeck-agentpreset-warning' },
              h('div', { className: 'cdeck-agentpreset-warning-title' },
                h(AlertIcon, { size: 13 }), t('agentPresetWarningTitle')),
              h('ul', null,
                h('li', null, t('agentPresetWarningInstall')),
                h('li', null, t('agentPresetWarningComposition')),
                h('li', null, t('agentPresetWarningUse')))),
            formError
              ? h('div', { role: 'alert', className: 'cdeck-scenario-error' },
                  h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
                  h('span', null, formError))
              : null,
            h('div', { className: 'cdeck-agentpreset-actions' },
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn', disabled: submitting,
                onClick: close,
              }, t('cancel')),
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                disabled: submitting, onClick: submit,
              }, submitting ? h(Spinner, { size: 12 }) : h(PlusIcon, { size: 12 }),
                t('agentPresetSubmit'))))
        }
      }

      return h('section', {
        className: 'cdeck-agentpreset-card', 'aria-label': t('agentPresetTitle'),
      },
        h('div', { className: 'cdeck-agentpreset-head' },
          h('span', { className: 'cdeck-agentpreset-icon', 'aria-hidden': 'true' },
            h(LayersIcon, { size: 17 })),
          h('div', { className: 'cdeck-agentpreset-head-main' },
            h('div', { className: 'cdeck-agentpreset-title' }, t('agentPresetTitle')),
            h('div', { className: 'cdeck-agentpreset-hint' }, t('agentPresetHint'))),
          !open
            ? h('button', {
                type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                disabled: disabled === true || !sessionId || !call,
                onClick: openCreator,
              }, h(PlusIcon, { size: 12 }), t('agentPresetCreate'))
            : null),
        body)
    }

    function ScenariosPane({ t, snap, sessionId, call, run, busy }) {
      const scenarios = Array.isArray(snap.scenarios) ? snap.scenarios : []
      const [editor, setEditor] = useState(null)
      const [name, setName] = useState('')
      const [formError, setFormError] = useState(null)
      const [confirm, setConfirm] = useState(null)
      const inputId = 'cdeck-scenario-name'
      const createBusy = busy['scenario-save'] === true
      const renameBusy = editor !== null && editor.mode === 'rename'
        && busy['scenario-rename:' + editor.id] === true
      const formBusy = createBusy || renameBusy
      const editorOpen = editor !== null
      const actionsDisabled = formBusy || editorOpen
      const confirmScenario = confirm === null
        ? null
        : (scenarios.find(item => item.id === confirm.id) || null)
      const confirmKey = confirm === null || confirmScenario === null
        ? null
        : 'scenario-' + confirm.action + ':' + confirm.id
      const confirmBusy = confirmKey !== null && busy[confirmKey] === true

      const closeEditor = () => {
        if (formBusy) return
        setEditor(null)
        setName('')
        setFormError(null)
      }

      const submitEditor = async () => {
        if (editor === null || formBusy) return
        const trimmed = name.trim()
        if (trimmed.length === 0) {
          setFormError(t('scenarioNameRequired'))
          return
        }
        const duplicate = scenarios.some(item => item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase()
          && (editor.mode !== 'rename' || item.id !== editor.id))
        if (duplicate) {
          setFormError(t('scenarioNameTaken'))
          return
        }
        setFormError(null)
        if (editor.mode === 'create') {
          const result = await run('scenario-save', () => call('saveScenario', {
            sessionId, name: trimmed,
          }), t('scenarioSaved', { name: trimmed }))
          if (result.ok) {
            setEditor(null)
            setName('')
          } else if (!result.skipped) {
            setFormError(result.error)
          }
        } else {
          const result = await run('scenario-rename:' + editor.id, () => call('renameScenario', {
            sessionId, scenarioId: editor.id, name: trimmed,
          }), t('scenarioRenamed', { name: trimmed }))
          if (result.ok) {
            setEditor(null)
            setName('')
          } else if (!result.skipped) {
            setFormError(result.error)
          }
        }
      }

      const openCreate = () => {
        if (actionsDisabled) return
        setConfirm(null)
        setFormError(null)
        setName('')
        setEditor({ mode: 'create' })
      }

      const openRename = (scenario) => {
        if (actionsDisabled) return
        setConfirm(null)
        setFormError(null)
        setName(scenario.name)
        setEditor({ mode: 'rename', id: scenario.id })
      }

      const requestConfirm = (action, scenario) => {
        if (actionsDisabled) return
        setEditor(null)
        setFormError(null)
        setName('')
        setConfirm({ action, id: scenario.id })
      }

      const runScenarioConfirm = async (scenario) => {
        if (confirm === null || confirmScenario === null || confirmBusy) return
        const action = confirm.action
        if (action === 'load') {
          const result = await run(confirmKey, () => call('applyScenario', {
            sessionId, scenarioId: scenario.id,
          }), t('scenarioLoaded', { name: scenario.name }))
          if (result.ok) setConfirm(null)
        } else if (action === 'update') {
          const result = await run(confirmKey, () => call('updateScenario', {
            sessionId, scenarioId: scenario.id,
          }), t('scenarioUpdated', { name: scenario.name }))
          if (result.ok) setConfirm(null)
        } else if (action === 'delete') {
          const result = await run(confirmKey, () => call('deleteScenario', {
            sessionId, scenarioId: scenario.id,
          }), t('scenarioDeleted', { name: scenario.name }))
          if (result.ok) setConfirm(null)
        }
      }

      let confirmCopy = null
      if (confirm !== null && confirmScenario !== null) {
        if (confirm.action === 'load') {
          const pendingHint = (snap.hasPending === true ? ' ' + t('scenarioLoadReplacePendingHint') : '')
            + (snap.timing === 'next-turn' ? ' ' + t('scenarioLoadPendingHint') : '')
          const promptOnlyHint = confirmScenario.kind === 'prompt' ? ' ' + t('scenarioLoadPromptOnlyHint') : ''
          confirmCopy = {
            title: t('scenarioLoadTitle', { name: confirmScenario.name }),
            hint: t('scenarioLoadHint') + promptOnlyHint + pendingHint,
            label: t('confirmLoadScenario'),
            icon: h(RotateCcwIcon, { size: 12 }),
          }
        } else if (confirm.action === 'update') {
          confirmCopy = {
            title: t('scenarioUpdateTitle', { name: confirmScenario.name }),
            hint: t('scenarioUpdateHint')
              + (snap.hasPending === true ? ' ' + t('scenarioUpdatePendingHint') : ''),
            label: t('confirmUpdateScenario'),
            icon: h(RefreshIcon),
          }
        } else if (confirm.action === 'delete') {
          confirmCopy = {
            title: t('scenarioDeleteTitle', { name: confirmScenario.name }),
            hint: t('scenarioDeleteHint'),
            label: t('confirmDelete'),
            icon: h(TrashIcon, { size: 12 }),
          }
        }
      }

      const confirmNodeFor = (scenario) => {
        if (confirmCopy === null || confirm === null || scenario.id !== confirm.id) return null
        return h('div', {
          className: 'cdeck-scenario-confirm', role: 'group', 'aria-label': confirmCopy.title,
        },
          h('div', { className: 'cdeck-scenario-confirm-main' },
            h('span', { className: 'cdeck-scenario-confirm-icon' }, h(AlertIcon, { size: 15 })),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'cdeck-scenario-confirm-title' }, confirmCopy.title),
              h('div', { className: 'cdeck-scenario-confirm-hint' }, confirmCopy.hint))),
          h('div', { className: 'cdeck-scenario-confirm-actions' },
            h('button', {
              type: 'button', className: 'cdeck-scenario-btn', disabled: confirmBusy,
              autoFocus: true, onClick: () => setConfirm(null),
            }, t('cancel')),
            h('button', {
              type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--danger', disabled: confirmBusy,
              onClick: () => runScenarioConfirm(scenario),
            }, confirmBusy ? h(Spinner, { size: 11 }) : confirmCopy.icon, confirmCopy.label)))
      }

      const renderScenario = (scenario) => {
        const parts = scenarioSummaryParts(t, scenario)
        const confirming = confirm !== null && confirm.id === scenario.id && confirmCopy !== null
        const boundPrompt = scenario.kind === 'prompt'
          && typeof scenario.boundPresetId === 'string' && scenario.boundPresetId.length > 0
        return h('article', { key: scenario.id, className: 'cdeck-scenario-card' },
          h('div', { className: 'cdeck-scenario-card-main' },
            h('div', { className: 'cdeck-scenario-name' }, scenario.name),
            h('div', { className: 'cdeck-scenario-chips' },
              h('span', {
                className: 'cdeck-scenario-chip' + (parts.toolsOff ? ' cdeck-scenario-chip--warn' : ''),
              }, parts.toolsText),
              h('span', {
                className: 'cdeck-scenario-chip' + (parts.skillsOff ? ' cdeck-scenario-chip--warn' : ''),
              }, parts.skillsText),
              boundPrompt
                ? h('span', { className: 'cdeck-scenario-chip cdeck-scenario-chip--warn' },
                    t('scenarioBoundPromptBadge', { id: scenario.boundPresetId }))
                : null),
            h('div', { className: 'cdeck-scenario-prompt' }, parts.promptText),
            boundPrompt
              ? h('div', { className: 'cdeck-scenario-form-hint' }, t('scenarioBoundCannotDelete'))
              : null),
          confirming
            ? confirmNodeFor(scenario)
            : h('div', { className: 'cdeck-scenario-actions' },
                h('button', {
                  type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                  disabled: actionsDisabled,
                  'aria-label': t('scenarioLoadNamed', { name: scenario.name }),
                  onClick: () => requestConfirm('load', scenario),
                }, h(RotateCcwIcon, { size: 13 }), t('scenarioLoad')),
                h('button', {
                  type: 'button', className: 'cdeck-scenario-btn',
                  disabled: actionsDisabled,
                  'aria-label': t('scenarioUpdateCurrentNamed', { name: scenario.name }),
                  onClick: () => requestConfirm('update', scenario),
                }, h(RefreshIcon), t('scenarioUpdateCurrent')),
                h('button', {
                  type: 'button', className: 'cdeck-scenario-btn',
                  disabled: actionsDisabled,
                  'aria-label': t('scenarioRenameNamed', { name: scenario.name }),
                  onClick: () => openRename(scenario),
                }, h(PencilIcon, { size: 12 }), t('scenarioRename')),
                h('button', {
                  type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--delete',
                  disabled: actionsDisabled || boundPrompt,
                  title: boundPrompt ? t('scenarioBoundCannotDelete') : undefined,
                  'aria-label': t('scenarioDeleteNamed', { name: scenario.name }),
                  onClick: () => requestConfirm('delete', scenario),
                }, h(TrashIcon, { size: 12 }), t('delete'))))
      }

      const introNode = h('div', { className: 'cdeck-scenario-head' },
        h('div', { className: 'cdeck-scenario-head-main' },
          h('div', { className: 'cdeck-scenario-title' }, t('scenariosTitle')),
          h('div', { className: 'cdeck-scenario-hint' }, t('scenariosIntro'))),
        h('button', {
          type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
          disabled: !sessionId || editor !== null, onClick: openCreate,
        }, h(SaveIcon, { size: 13 }), t('saveScenario')))

      const editorNode = editor === null
        ? null
        : h('div', { className: 'cdeck-scenario-form' },
            h('div', { className: 'cdeck-scenario-form-title' },
              editor.mode === 'create' ? t('saveScenario') : t('scenarioRenameTitle')),
            editor.mode === 'create' && snap.hasPending === true
              ? h('div', { className: 'cdeck-scenario-form-hint' }, t('scenarioSavePendingHint'))
              : null,
            h('label', { className: 'cdeck-scenario-label', htmlFor: inputId }, t('scenarioName')),
            h('input', {
              id: inputId, className: 'cdeck-scenario-input', type: 'text', value: name,
              disabled: formBusy, autoFocus: true, maxLength: 80,
              placeholder: t('scenarioNamePlaceholder'), 'aria-label': t('scenarioName'),
              onChange: (event) => {
                setName(event.target.value)
                setFormError(null)
              },
              onKeyDown: (event) => {
                if (event.key !== 'Enter') return
                if (event.isComposing === true || event.nativeEvent?.isComposing === true) return
                event.preventDefault()
                submitEditor()
              },
            }),
            formError
              ? h('div', { role: 'alert', className: 'cdeck-scenario-error' },
                  h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
                  h('span', null, formError))
              : null,
            h('div', { className: 'cdeck-scenario-form-actions' },
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn', disabled: formBusy, onClick: closeEditor,
              }, t('cancel')),
              h('button', {
                type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                disabled: formBusy, onClick: submitEditor,
              }, formBusy ? h(Spinner, { size: 12 }) : h(CheckIcon, { size: 13 }),
                editor.mode === 'create' ? t('saveScenarioSubmit') : t('saveScenarioName'))))

      const emptyNode = scenarios.length === 0 && editor === null
        ? h('div', { className: 'cdeck-scenario-empty' },
            h('span', { className: 'cdeck-scenario-empty-icon' }, h(LayersIcon, { size: 25 })),
            h('div', { className: 'cdeck-scenario-empty-title' }, t('scenariosEmptyTitle')),
            h('div', { className: 'cdeck-scenario-empty-hint' }, t('scenariosEmptyHint')))
        : null

      const listNode = scenarios.length === 0
        ? null
        : h('div', { className: 'cdeck-scenario-list' }, scenarios.map(renderScenario))

      return h('div', { className: 'cdeck-scenario-pane' },
        introNode,
        editorNode,
        emptyNode,
        listNode)
    }

    // ------------------------------------------------------------ agent preset v2

    function cloneJson(value) {
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
    }

    function isPlainRecord(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    function sortedUniqueNames(list, options = {}) {
      const filterRunCode = options.filterRunCode === true
      const seen = new Set()
      const out = []
      for (const name of Array.isArray(list) ? list : []) {
        if (typeof name !== 'string' || name.length === 0) continue
        if (filterRunCode && name === 'run_code') continue
        if (seen.has(name)) continue
        seen.add(name)
        out.push(name)
      }
      out.sort((a, b) => a.localeCompare(b))
      return out
    }

    function pathValue(root, path) {
      let node = root
      for (const segment of path) {
        if (node === undefined || node === null) return undefined
        node = node[segment]
      }
      return node
    }

    function collectEntryIds(entries, out) {
      const ids = out ?? new Set()
      for (const entry of Array.isArray(entries) ? entries : []) {
        if (!isPlainRecord(entry)) continue
        if (typeof entry.id === 'string' && entry.id.length > 0) ids.add(entry.id)
        if ((entry.group === true || entry.name === 'cordis:group') && Array.isArray(entry.config)) {
          collectEntryIds(entry.config, ids)
        }
      }
      return ids
    }

    function matchCatalogFeature(entry, features) {
      if (!isPlainRecord(entry) || typeof entry.name !== 'string') return null
      for (const feature of features) {
        const match = feature && feature.match
        if (!match || match.name !== entry.name) continue
        if (Array.isArray(match.ids) && !match.ids.includes(entry.id)) continue
        if (Array.isArray(match.excludeIds) && match.excludeIds.includes(entry.id)) continue
        return feature
      }
      return null
    }

    function scanFeatureInstances(plugins, catalog) {
      const features = catalog && Array.isArray(catalog.features) ? catalog.features : []
      const found = []
      const walk = (entries, listPath) => {
        if (!Array.isArray(entries)) return
        entries.forEach((entry, index) => {
          if (!isPlainRecord(entry)) return
          const feature = matchCatalogFeature(entry, features)
          if (feature !== null) found.push({ entry, feature, path: [...listPath, index] })
          if ((entry.group === true || entry.name === 'cordis:group') && Array.isArray(entry.config)) {
            walk(entry.config, [...listPath, index, 'config'])
          }
        })
      }
      walk(plugins, [])
      return found
    }

    function featureToolNames(entry, feature) {
      const config = isPlainRecord(entry) && isPlainRecord(entry.config) ? entry.config : {}
      const tools = []
      const add = (name) => {
        if (typeof name === 'string' && name.length > 0 && !tools.includes(name)) tools.push(name)
      }
      const toolNameOr = (fallback) => (typeof config.toolName === 'string' && config.toolName.length > 0
        ? config.toolName
        : fallback)
      if (feature.id === 'tool-fs') {
        if (config.read !== false) add('read')
        if (config.readImage !== false) add('read_image')
        if (config.write !== false) add('write')
        if (config.edit !== false) add('edit')
        if (config.applyPatch !== false) add('apply_patch')
      } else if (feature.id === 'tool-web') {
        if (config.search !== false) add('web_search')
        if (config.fetch !== false) add('web_fetch')
      } else if (feature.id === 'tool-subagent') {
        add(toolNameOr('subagent'))
        if (config.modelDiscovery === true) add('list_subagent_models')
      } else if (feature.id === 'tool-subagent-fork') {
        add(toolNameOr('subagent_fork'))
      } else {
        for (const name of Array.isArray(feature.tools) ? feature.tools : []) add(name)
      }
      return tools
    }

    function providedToolNames(instances) {
      const names = []
      for (const instance of instances) {
        for (const name of featureToolNames(instance.entry, instance.feature)) {
          if (!names.includes(name)) names.push(name)
        }
      }
      return names
    }

    const FEATURE_TOOL_FIELDS = Object.freeze({
      'tool-fs': Object.freeze({
        read: 'read', readImage: 'read_image', write: 'write', edit: 'edit', applyPatch: 'apply_patch',
      }),
      'tool-web': Object.freeze({ search: 'web_search', fetch: 'web_fetch' }),
    })

    function syncFeatureToolFieldToggles(plugins, catalog, allowedTools, knownTools) {
      const allowed = allowedTools instanceof Set ? allowedTools : new Set(allowedTools)
      const known = knownTools instanceof Set ? knownTools : null
      for (const instance of scanFeatureInstances(plugins, catalog)) {
        const mapping = FEATURE_TOOL_FIELDS[instance.feature.id]
        if (mapping === undefined) continue
        const entry = instance.entry
        if (entry.config === undefined) entry.config = {}
        if (!isPlainRecord(entry.config)) continue
        if (typeof entry.config.$dshJs === 'string' && Object.keys(entry.config).length === 1) continue
        for (const fieldKey of Object.keys(mapping)) {
          const toolName = mapping[fieldKey]
          if (known !== null && !known.has(toolName)) continue
          entry.config[fieldKey] = allowed.has(toolName)
        }
      }
    }

    function featureProvidesTools(feature) {
      return feature !== null && feature !== undefined
        && featureToolNames(feature.template, feature).length > 0
    }

    function templateToolEntries(plugins, catalog) {
      const features = catalog && Array.isArray(catalog.features) ? catalog.features : []
      const out = []
      for (const entry of Array.isArray(plugins) ? plugins : []) {
        if (!isPlainRecord(entry)) continue
        if (entry.group === true || entry.name === 'cordis:group') {
          const children = []
          for (const child of Array.isArray(entry.config) ? entry.config : []) {
            if (!isPlainRecord(child)) continue
            const feature = matchCatalogFeature(child, features)
            if (feature !== null && featureProvidesTools(feature)) children.push(cloneJson(child))
          }
          if (children.length > 0) {
            const group = cloneJson(entry)
            group.config = children
            out.push(group)
          }
          continue
        }
        const feature = matchCatalogFeature(entry, features)
        if (feature !== null && featureProvidesTools(feature)) out.push(cloneJson(entry))
      }
      return out
    }

    function stripToolFeatureEntries(entries, catalog) {
      const features = catalog && Array.isArray(catalog.features) ? catalog.features : []
      const out = []
      for (const entry of Array.isArray(entries) ? entries : []) {
        if (!isPlainRecord(entry)) {
          out.push(cloneJson(entry))
          continue
        }
        if (entry.group === true || entry.name === 'cordis:group') {
          if (!Array.isArray(entry.config)) {
            out.push(cloneJson(entry))
            continue
          }
          const children = stripToolFeatureEntries(entry.config, catalog)
          if (entry.config.length > 0 && children.length === 0) continue
          const copy = cloneJson(entry)
          copy.config = children
          out.push(copy)
          continue
        }
        const feature = matchCatalogFeature(entry, features)
        if (feature !== null && featureProvidesTools(feature)) continue
        out.push(cloneJson(entry))
      }
      return out
    }

    function cloneEntryWithUniqueId(entry, usedIds) {
      const copy = cloneJson(entry)
      if (typeof copy.id === 'string' && copy.id.length > 0) copy.id = uniqueEntryId(copy.id, usedIds)
      if ((copy.group === true || copy.name === 'cordis:group') && Array.isArray(copy.config)) {
        copy.config = copy.config.map(child => cloneEntryWithUniqueId(child, usedIds))
      }
      return copy
    }

    function mergeTemplateToolFeatures(plugins, templatePlugins, catalog) {
      const entries = templateToolEntries(templatePlugins, catalog)
      const usedIds = collectEntryIds(plugins)
      for (const entry of entries) {
        if (entry.group === true || entry.name === 'cordis:group') {
          const existing = plugins.find(item => isPlainRecord(item)
            && (item.group === true || item.name === 'cordis:group')
            && item.id === entry.id)
          if (existing !== undefined && Array.isArray(existing.config)) {
            for (const child of Array.isArray(entry.config) ? entry.config : []) {
              existing.config.push(cloneEntryWithUniqueId(child, usedIds))
            }
          } else {
            plugins.push(cloneEntryWithUniqueId(entry, usedIds))
          }
          continue
        }
        plugins.push(cloneEntryWithUniqueId(entry, usedIds))
      }
      return plugins
    }

    function findTemplateFeatureEntry(templatePlugins, feature, features, allowGroup) {
      const walk = (entries, inGroup) => {
        for (const entry of Array.isArray(entries) ? entries : []) {
          if (!isPlainRecord(entry)) continue
          if (entry.group === true || entry.name === 'cordis:group') {
            if (allowGroup !== true) continue
            const found = walk(entry.config, true)
            if (found !== null) return found
            continue
          }
          if (matchCatalogFeature(entry, features) === feature) {
            return { entry, inGroup }
          }
        }
        return null
      }
      return walk(templatePlugins, false)
    }

    function ensureTemplateFeature(plugins, templatePlugins, catalog, featureId) {
      const features = catalog && Array.isArray(catalog.features) ? catalog.features : []
      const feature = features.find(item => item.id === featureId)
      if (feature === undefined) return false
      if (scanFeatureInstances(plugins, catalog).some(instance => instance.feature.id === featureId)) return false
      const found = findTemplateFeatureEntry(templatePlugins, feature, features, false)
      if (found === null) return false
      plugins.push(cloneEntryWithUniqueId(found.entry, collectEntryIds(plugins)))
      return true
    }

    function addMissingToolFeatures(plugins, catalog, enabledSet) {
      const existing = new Set(scanFeatureInstances(plugins, catalog).map(instance => instance.feature.id))
      const usedToolNames = new Set()
      for (const instance of scanFeatureInstances(plugins, catalog)) {
        const config = isPlainRecord(instance.entry.config) ? instance.entry.config : {}
        if (typeof config.toolName === 'string' && config.toolName.length > 0) usedToolNames.add(config.toolName)
        if (instance.feature.id === 'tool-subagent' && (typeof config.toolName !== 'string' || config.toolName.length === 0)) {
          usedToolNames.add('subagent')
        }
        if (instance.feature.id === 'tool-subagent-fork' && (typeof config.toolName !== 'string' || config.toolName.length === 0)) {
          usedToolNames.add('subagent_fork')
        }
      }
      for (const feature of Array.isArray(catalog?.features) ? catalog.features : []) {
        if (!featureProvidesTools(feature) || existing.has(feature.id)) continue
        if (!featureToolNames(feature.template, feature).some(name => enabledSet.has(name))) continue
        addFeatureInstance(plugins, feature, catalog, usedToolNames)
        existing.add(feature.id)
      }
    }

    function uniqueEntryId(base, used) {
      const root = typeof base === 'string' && base.length > 0 ? base : 'feature'
      let id = root
      let suffix = 2
      while (used.has(id)) {
        id = root + '-' + suffix
        suffix += 1
      }
      used.add(id)
      return id
    }

    function addFeatureInstance(plugins, feature, catalog, usedToolNames) {
      const template = cloneJson(feature.template)
      const entry = isPlainRecord(template) ? template : { name: feature.match && feature.match.name }
      if (typeof entry.id !== 'string' || entry.id.length === 0) entry.id = feature.id
      const used = collectEntryIds(plugins)
      entry.id = uniqueEntryId(entry.id, used)
      if (feature.id === 'tool-subagent' || feature.id === 'tool-subagent-fork') {
        if (!isPlainRecord(entry.config)) entry.config = {}
        const fallback = feature.id === 'tool-subagent-fork' ? 'subagent_fork' : 'subagent'
        const baseName = typeof entry.config.toolName === 'string' && entry.config.toolName.length > 0
          ? entry.config.toolName
          : fallback
        const names = usedToolNames instanceof Set ? usedToolNames : new Set()
        const additional = names.size > 0
        let toolName = baseName
        let suffix = 2
        while (names.has(toolName)) {
          toolName = baseName + '-' + suffix
          suffix += 1
        }
        names.add(toolName)
        entry.config.toolName = toolName
        if (additional && feature.id === 'tool-subagent') entry.config.modelDiscovery = false
      }
      const groups = catalog && isPlainRecord(catalog.groups) ? catalog.groups : {}
      const groupSpec = typeof feature.group === 'string' ? groups[feature.group] : undefined
      if (isPlainRecord(groupSpec)) {
        let group = plugins.find(item => isPlainRecord(item) && item.id === groupSpec.id
          && (item.group === true || item.name === 'cordis:group') && Array.isArray(item.config))
        if (group === undefined) {
          group = {
            id: groupSpec.id,
            name: typeof groupSpec.name === 'string' ? groupSpec.name : 'cordis:group',
            group: true,
            ...(groupSpec.isolate === undefined ? {} : { isolate: cloneJson(groupSpec.isolate) }),
            config: [],
          }
          plugins.push(group)
        }
        group.config.push(entry)
        return entry
      }
      plugins.push(entry)
      return entry
    }

    function removeInstanceAt(plugins, path, catalog) {
      if (!Array.isArray(path) || path.length === 0) return false
      const parentPath = path.slice(0, -1)
      const index = path[path.length - 1]
      const parent = pathValue(plugins, parentPath)
      if (!Array.isArray(parent) || typeof index !== 'number' || index < 0 || index >= parent.length) return false
      parent.splice(index, 1)
      if (parentPath.length === 2 && parentPath[1] === 'config' && parent.length === 0) {
        const groupIndex = parentPath[0]
        const group = plugins[groupIndex]
        const groups = catalog && isPlainRecord(catalog.groups) ? catalog.groups : {}
        const knownGroup = isPlainRecord(group)
          && (typeof group.id === 'string' && Object.values(groups).some(spec => isPlainRecord(spec) && spec.id === group.id))
        if (knownGroup && (group.group === true || group.name === 'cordis:group')) {
          plugins.splice(groupIndex, 1)
        }
      }
      return true
    }

    function localizedText(t, key, fallback) {
      if (typeof key !== 'string' || key.length === 0) return fallback
      const value = t(key)
      if (typeof value !== 'string' || value.length === 0 || value === key) return fallback
      return value
    }

    function fieldLabelText(t, key) {
      const dictionaryKey = 'agentField_' + key
      const value = t(dictionaryKey)
      if (typeof value === 'string' && value.length > 0 && value !== dictionaryKey) return value
      return key
    }

    function fieldDescriptionText(t, key) {
      const dictionaryKey = 'agentFieldDesc_' + key
      const value = t(dictionaryKey)
      if (typeof value === 'string' && value.length > 0 && value !== dictionaryKey) return value
      return ''
    }

    function promptSourceLabel(t, source) {
      switch (source) {
        case 'yaml': return t('agentPromptSourceYaml')
        case 'preset-default': return t('agentPromptSourcePresetDefault')
        case 'linked-scenario': return t('agentPromptSourceLinked')
        case 'linked-scenario-missing': return t('agentPromptSourceMissing')
        case 'legacy-snapshot': return t('agentPromptSourceLegacy')
        case 'session': return t('agentPromptSourceSession')
        case 'scenario': return t('agentPromptSourceScenario')
        case 'empty': return t('agentPromptSourceEmpty')
        default: return t('agentPromptSourceUnknown')
      }
    }

    function emptyPromptPolicy() {
      return { overrides: {}, disabled: [], custom: [], order: null }
    }

    function promptPolicySummary(t, prompt) {
      const policy = isPlainRecord(prompt) ? prompt : {}
      const overrides = isPlainRecord(policy.overrides) ? Object.keys(policy.overrides).length : 0
      const disabled = Array.isArray(policy.disabled) ? policy.disabled.length : 0
      const custom = Array.isArray(policy.custom) ? policy.custom.length : 0
      const parts = []
      if (overrides > 0) parts.push(t('scenarioPromptOverrides', { count: overrides }))
      if (disabled > 0) parts.push(t('scenarioPromptDisabled', { count: disabled }))
      if (custom > 0) parts.push(t('scenarioPromptCustom', { count: custom }))
      if (Array.isArray(policy.order)) parts.push(t('scenarioPromptOrder'))
      return t('scenarioPromptSummary', {
        summary: parts.length === 0 ? t('scenarioPromptNone') : parts.join(' · '),
      })
    }

    function scenarioOptionLabel(t, scenario) {
      const parts = [scenario.name || scenario.id]
      if (scenario.kind === 'prompt') parts.push(t('agentScenarioKindPrompt'))
      if (typeof scenario.boundPresetId === 'string' && scenario.boundPresetId.length > 0) {
        parts.push(t('agentScenarioBound', { id: scenario.boundPresetId }))
      }
      return parts.join(' · ')
    }

    function healthLabelText(t, health) {
      switch (health) {
        case 'ok': return t('agentManageHealthOk')
        case 'broken': return t('agentManageHealthBroken')
        case 'unavailable': return t('agentManageHealthUnavailable')
        case 'pending-update': return t('agentManageHealthPendingUpdate')
        case 'pending-delete': return t('agentManageHealthPendingDelete')
        default: return t('agentManageHealthUnknown')
      }
    }

    function editBlockedReasonText(t, item, canInstall) {
      if (!isPlainRecord(item)) return t('agentManageEditBlocked')
      if (item.legacy === true || item.format === 1) return t('agentManageReadonlyLegacy')
      if (item.pending === 'delete' || item.health === 'pending-delete') return t('agentManageEditPendingDelete')
      if (item.health === 'unavailable') return t('agentManageEditUnavailable')
      if (item.deleteBlockedReason === 'plugin-manager-unavailable' || canInstall === false) return t('agentManageEditNoManager')
      return t('agentManageEditBlocked')
    }

    function deleteBlockedReasonText(t, item) {
      if (!isPlainRecord(item)) return t('agentManageDeleteBlocked')
      const reason = item.deleteBlockedReason || item.blockedReason
      if (reason === 'default-preset' || item.isDefault === true) return t('agentManageDeleteDefault')
      if (reason === 'delete-pending' || item.pending === 'delete' || item.health === 'pending-delete') {
        return t('agentManageDeletePending')
      }
      if (reason === 'plugin-manager-unavailable') return t('agentManageDeleteNoManager')
      return t('agentManageDeleteBlocked')
    }

    function AgentPane({ t, sessionId, call }) {
      const [workspace, setWorkspace] = useState(null)
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState(null)
      const [draft, setDraft] = useState(null)
      const [promptSource, setPromptSource] = useState('empty')
      const [sourceWarnings, setSourceWarnings] = useState([])
      const [availableTools, setAvailableTools] = useState([])
      const [availableSkills, setAvailableSkills] = useState([])
      const [sourceBusy, setSourceBusy] = useState(false)
      const [sourcePresetId, setSourcePresetId] = useState('')
      const [error, setError] = useState(null)
      const [saveError, setSaveError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [submitting, setSubmitting] = useState(false)
      const [result, setResult] = useState(null)
      const [toolSearch, setToolSearch] = useState('')
      const [skillSearch, setSkillSearch] = useState('')
      const [newToolName, setNewToolName] = useState('')
      const [newSkillName, setNewSkillName] = useState('')
      const [addSelections, setAddSelections] = useState({})
      const [scenarioId, setScenarioId] = useState('')
      const [promptScenarioId, setPromptScenarioId] = useState('')
      const [yamlOpen, setYamlOpen] = useState(false)
      const [yamlLoading, setYamlLoading] = useState(false)
      const [yamlText, setYamlText] = useState('')
      const [yamlError, setYamlError] = useState(null)
      const [yamlBusy, setYamlBusy] = useState(false)
      const [yamlDirty, setYamlDirty] = useState(false)
      const [agentView, setAgentView] = useState('create')
      const [managed, setManaged] = useState([])
      const [managementWarnings, setManagementWarnings] = useState([])
      const [managementDefaultId, setManagementDefaultId] = useState(undefined)
      const [managementLoaded, setManagementLoaded] = useState(false)
      const [managementLoading, setManagementLoading] = useState(false)
      const [managementError, setManagementError] = useState(null)
      const [managementAction, setManagementAction] = useState(null)
      const [deletePreflight, setDeletePreflight] = useState(null)
      const [deleteResult, setDeleteResult] = useState(null)
      const [editing, setEditing] = useState(null)
      const seqRef = useRef(0)
      const yamlSeqRef = useRef(0)

      useEffect(() => {
        seqRef.current += 1
        const seq = seqRef.current
        setWorkspace(null)
        setLoading(true)
        setLoadError(null)
        setDraft(null)
        setPromptSource('empty')
        setSourceWarnings([])
        setAvailableTools([])
        setAvailableSkills([])
        setSourcePresetId('')
        setError(null)
        setNotice(null)
        setSubmitting(false)
        setResult(null)
        setToolSearch('')
        setSkillSearch('')
        setNewToolName('')
        setNewSkillName('')
        setAddSelections({})
        setScenarioId('')
        setPromptScenarioId('')
        setYamlOpen(false)
        setYamlLoading(false)
        setYamlText('')
        setYamlError(null)
        setYamlBusy(false)
        setYamlDirty(false)
        setSourceBusy(false)
        setAgentView('create')
        setManaged([])
        setManagementWarnings([])
        setManagementDefaultId(undefined)
        setManagementLoaded(false)
        setManagementLoading(false)
        setManagementError(null)
        setManagementAction(null)
        setDeletePreflight(null)
        setDeleteResult(null)
        setEditing(null)
        if (!sessionId || !call) {
          setLoading(false)
          return undefined
        }
        ;(async () => {
          try {
            const data = await call('agentPresetWorkspace', { sessionId })
            if (seqRef.current !== seq) return
            setWorkspace(data)
          } catch (failure) {
            if (seqRef.current !== seq) return
            setLoadError(errorMessage(failure))
          } finally {
            if (seqRef.current === seq) setLoading(false)
          }
        })()
        return () => { seqRef.current += 1 }
      }, [sessionId, call])

      useEffect(() => {
        if (!yamlOpen || draft === null || yamlDirty || yamlBusy || !call) {
          setYamlLoading(false)
          return undefined
        }
        yamlSeqRef.current += 1
        const seq = yamlSeqRef.current
        let cancelled = false
        setYamlLoading(true)
        ;(async () => {
          try {
            const data = await call('agentPresetConfigYaml', { draft: cloneJson(draft) })
            if (cancelled || yamlSeqRef.current !== seq) return
            setYamlText(data && typeof data.yaml === 'string' ? data.yaml : '')
            setYamlError(null)
          } catch (failure) {
            if (cancelled || yamlSeqRef.current !== seq) return
            setYamlError(t('agentYamlSerializeFailed', { message: errorMessage(failure) }))
          } finally {
            if (!cancelled && yamlSeqRef.current === seq) setYamlLoading(false)
          }
        })()
        return () => { cancelled = true; yamlSeqRef.current += 1 }
      }, [yamlOpen, draft, yamlDirty, yamlBusy, call])

      useEffect(() => {
        if (saveError === null || typeof document === 'undefined') return
        const node = document.getElementById('cdeck-agentpreset-save-error')
        if (node === null) return
        if (typeof node.scrollIntoView === 'function') {
          try { node.scrollIntoView({ block: 'nearest' }) } catch { /* best effort */ }
        }
        if (typeof node.focus === 'function') {
          try { node.focus({ preventScroll: true }) } catch { /* best effort */ }
        }
      }, [saveError])

      const catalog = workspace && isPlainRecord(workspace.catalog)
        ? workspace.catalog
        : { version: 1, categories: [], groups: {}, features: [] }
      const catalogFeatures = Array.isArray(catalog.features) ? catalog.features : []
      const catalogCategories = Array.isArray(catalog.categories) ? catalog.categories : []
      const presets = workspace && Array.isArray(workspace.presets) ? workspace.presets : []
      const scenarios = workspace && Array.isArray(workspace.scenarios) ? workspace.scenarios : []
      const workspaceTools = workspace && Array.isArray(workspace.tools) ? workspace.tools : []
      const workspaceSkills = workspace && Array.isArray(workspace.skills) ? workspace.skills : []
      const canInstall = workspace !== null && workspace.canInstall === true
      const instances = draft === null ? [] : scanFeatureInstances(draft.plugins, catalog)
      const instanceProvidedTools = providedToolNames(instances)
      const allowedTools = draft && Array.isArray(draft.allowedTools)
        ? draft.allowedTools.filter(name => typeof name === 'string' && name !== 'run_code')
        : []
      const allowedSkills = draft && Array.isArray(draft.allowedSkills)
        ? draft.allowedSkills.filter(name => typeof name === 'string')
        : []
      const catalogToolNames = []
      for (const feature of catalogFeatures) {
        for (const name of Array.isArray(feature.tools) ? feature.tools : []) {
          if (typeof name === 'string' && name !== 'run_code' && !catalogToolNames.includes(name)) {
            catalogToolNames.push(name)
          }
        }
      }
      const toolOptions = sortedUniqueNames([
        ...workspaceTools, ...availableTools, ...allowedTools, ...catalogToolNames, ...instanceProvidedTools,
      ], { filterRunCode: true })
      const skillOptions = sortedUniqueNames([...workspaceSkills, ...availableSkills, ...allowedSkills])

      const presetLabel = (preset) => {
        if (typeof preset.id !== 'string' || preset.id.length === 0) return ''
        if (typeof preset.name === 'string' && preset.name.length > 0) return preset.name + ' (' + preset.id + ')'
        return preset.id
      }

      const refreshWorkspace = async () => {
        if (!sessionId || !call) return null
        try {
          const data = await call('agentPresetWorkspace', { sessionId })
          setWorkspace(data)
          return data
        } catch (failure) {
          setError(errorMessage(failure))
          return null
        }
      }

      const retryLoad = async () => {
        if (!sessionId || !call) return
        seqRef.current += 1
        const seq = seqRef.current
        setLoading(true)
        setLoadError(null)
        try {
          const data = await call('agentPresetWorkspace', { sessionId })
          if (seqRef.current !== seq) return
          setWorkspace(data)
        } catch (failure) {
          if (seqRef.current !== seq) return
          setLoadError(errorMessage(failure))
        } finally {
          if (seqRef.current === seq) setLoading(false)
        }
      }

      const loadManagement = async () => {
        if (!call) return null
        setManagementLoading(true)
        setManagementError(null)
        try {
          const data = await call('agentPresetManagement', {})
          setManaged(data && Array.isArray(data.managed) ? data.managed : [])
          setManagementWarnings(data && Array.isArray(data.warnings) ? data.warnings : [])
          setManagementDefaultId(data && typeof data.defaultPresetId === 'string' ? data.defaultPresetId : undefined)
          setManagementLoaded(true)
          return data
        } catch (failure) {
          setManagementLoaded(true)
          setManagementError(errorMessage(failure))
          return null
        } finally {
          setManagementLoading(false)
        }
      }

      const switchAgentView = (view) => {
        if (submitting || editing !== null || managementAction !== null) return
        if (view === agentView) {
          if (view === 'manage') {
            setDeletePreflight(null)
            void loadManagement()
          }
          return
        }
        setAgentView(view)
        setError(null)
        setNotice(null)
        setResult(null)
        setDeletePreflight(null)
        if (view === 'manage') {
          void loadManagement()
        } else {
          setDeleteResult(null)
        }
      }

      const returnToManagement = () => {
        if (submitting) return
        setDraft(null)
        setEditing(null)
        setResult(null)
        setPromptSource('empty')
        setSourceWarnings([])
        setAvailableTools([])
        setAvailableSkills([])
        setYamlOpen(false)
        setYamlLoading(false)
        setYamlText('')
        setYamlError(null)
        setYamlDirty(false)
        setError(null)
        setNotice(null)
        setAddSelections({})
        setScenarioId('')
        setPromptScenarioId('')
        setToolSearch('')
        setSkillSearch('')
        setNewToolName('')
        setNewSkillName('')
        setDeletePreflight(null)
        setAgentView('manage')
        void loadManagement()
      }

      const startEdit = async (item) => {
        if (!isPlainRecord(item) || submitting || managementAction !== null) return
        if (item.canEdit !== true || item.legacy === true || item.format === 1) return
        setManagementAction('edit:' + item.presetId)
        setError(null)
        setSaveError(null)
        setNotice(null)
        setResult(null)
        setDeletePreflight(null)
        setDeleteResult(null)
        try {
          const data = await call('agentPresetEditSource', { presetId: item.presetId })
          const nextDraft = data && isPlainRecord(data.draft) ? cloneJson(data.draft) : null
          if (nextDraft === null) throw new Error(t('agentManageEditBlocked'))
          setDraft(nextDraft)
          setEditing({
            presetId: typeof data.presetId === 'string' && data.presetId.length > 0 ? data.presetId : item.presetId,
            packageName: typeof data.packageName === 'string' ? data.packageName : (item.packageName || ''),
            revision: typeof data.revision === 'string' ? data.revision : '',
            liveSessions: typeof data.liveSessions === 'number' && data.liveSessions > 0 ? data.liveSessions : 0,
          })
          setPromptSource(nextDraft && isPlainRecord(nextDraft.prompt) ? 'preset-default' : 'empty')
          setSourceWarnings(Array.isArray(data.warnings) ? data.warnings : [])
          setAvailableTools(sortedUniqueNames(data.availableTools, { filterRunCode: true }))
          setAvailableSkills(sortedUniqueNames(data.availableSkills))
          setAddSelections({})
          setScenarioId('')
          setPromptScenarioId('')
          setToolSearch('')
          setSkillSearch('')
          setYamlOpen(false)
          setYamlLoading(false)
          setYamlText('')
          setYamlError(null)
          setYamlDirty(false)
          setAgentView('manage')
        } catch (failure) {
          setError(t('agentManageEditLoadFailed', { message: errorMessage(failure) }))
        } finally {
          setManagementAction(null)
        }
      }

      const requestDeletePreset = async (item) => {
        if (!isPlainRecord(item) || submitting || managementAction !== null) return
        setError(null)
        setNotice(null)
        setDeleteResult(null)
        setDeletePreflight(null)
        setManagementAction('preflight:' + item.presetId)
        try {
          const data = await call('agentPresetDeletePreflight', { presetId: item.presetId })
          setDeletePreflight(isPlainRecord(data) ? data : {
            ...item, referencedBy: [], warnings: [], canDelete: false,
          })
        } catch (failure) {
          setError(errorMessage(failure))
        } finally {
          setManagementAction(null)
        }
      }

      const confirmDeletePreset = async () => {
        if (!isPlainRecord(deletePreflight) || deletePreflight.canDelete !== true) return
        if (submitting || managementAction !== null) return
        const presetId = typeof deletePreflight.presetId === 'string' ? deletePreflight.presetId : ''
        if (presetId.length === 0) return
        setManagementAction('delete:' + presetId)
        setError(null)
        setNotice(null)
        try {
          const data = await call('deleteAgentPresetV2', { presetId })
          setDeletePreflight(null)
          setDeleteResult({
            ...(isPlainRecord(data) ? data : {}),
            presetId: data && typeof data.presetId === 'string' ? data.presetId : presetId,
            packageName: data && typeof data.packageName === 'string'
              ? data.packageName
              : (typeof deletePreflight.packageName === 'string' ? deletePreflight.packageName : ''),
            application: data && data.application === 'restart-required' ? 'restart-required' : 'applied',
          })
          await loadManagement()
        } catch (failure) {
          setError(errorMessage(failure))
        } finally {
          setManagementAction(null)
        }
      }

      const chooseSource = async (source) => {
        if (sourceBusy || submitting || !call || !sessionId) return
        setSourceBusy(true)
        setError(null)
        setSaveError(null)
        setNotice(null)
        try {
          const data = await call('agentPresetSource', { sessionId, source })
          setDraft(cloneJson(data && data.draft) ?? null)
          setPromptSource(data && typeof data.promptSource === 'string' ? data.promptSource : 'empty')
          setSourceWarnings(data && Array.isArray(data.warnings) ? data.warnings : [])
          setAvailableTools(sortedUniqueNames(data && data.availableTools, { filterRunCode: true }))
          setAvailableSkills(sortedUniqueNames(data && data.availableSkills))
          setResult(null)
          setYamlOpen(false)
          setYamlError(null)
          setYamlText('')
          setYamlDirty(false)
          setAddSelections({})
          setScenarioId('')
          setPromptScenarioId('')
          setNotice(t('agentSourceChosen'))
        } catch (failure) {
          setError(errorMessage(failure))
          setNotice(null)
        } finally {
          setSourceBusy(false)
        }
      }

      const discardDraft = () => {
        if (submitting) return
        setDraft(null)
        setPromptSource('empty')
        setSourceWarnings([])
        setAvailableTools([])
        setAvailableSkills([])
        setResult(null)
        setYamlOpen(false)
        setYamlLoading(false)
        setYamlText('')
        setYamlError(null)
        setYamlDirty(false)
        setError(null)
        setSaveError(null)
        setNotice(null)
        setAddSelections({})
        setScenarioId('')
        setPromptScenarioId('')
        setToolSearch('')
        setSkillSearch('')
        setNewToolName('')
        setNewSkillName('')
      }

      const commitPlugins = (next, options = {}) => {
        const keepOldTools = options.keepOldTools === true
        if (draft !== null) {
          const beforeTools = providedToolNames(scanFeatureInstances(draft.plugins, catalog))
          const afterTools = providedToolNames(scanFeatureInstances(next.plugins, catalog))
          const afterSet = new Set(afterTools)
          const selected = new Set(sortedUniqueNames(next.allowedTools, { filterRunCode: true }))
          for (const name of afterTools) selected.add(name)
          if (!keepOldTools) {
            for (const name of beforeTools) {
              if (!afterSet.has(name)) selected.delete(name)
            }
          }
          next.allowedTools = sortedUniqueNames([...selected], { filterRunCode: true })
        }
        setSaveError(null)
        setDraft(next)
      }

      const updateFeatureField = (path, field, value) => {
        if (draft === null || submitting) return
        const next = cloneJson(draft)
        const entry = pathValue(next.plugins, path)
        if (!isPlainRecord(entry)) return
        if (!isPlainRecord(entry.config)) entry.config = {}
        if (value === undefined) delete entry.config[field.key]
        else entry.config[field.key] = value
        commitPlugins(next)
      }

      const addFeature = (feature) => {
        if (draft === null || submitting || !feature) return
        if (feature.multiple !== true && instances.some(instance => instance.feature.id === feature.id)) return
        const next = cloneJson(draft)
        const usedToolNames = new Set()
        for (const instance of instances) {
          const config = isPlainRecord(instance.entry.config) ? instance.entry.config : {}
          if (typeof config.toolName === 'string' && config.toolName.length > 0) usedToolNames.add(config.toolName)
          if (instance.feature.id === 'tool-subagent' && (typeof config.toolName !== 'string' || config.toolName.length === 0)) {
            usedToolNames.add('subagent')
          }
          if (instance.feature.id === 'tool-subagent-fork' && (typeof config.toolName !== 'string' || config.toolName.length === 0)) {
            usedToolNames.add('subagent_fork')
          }
        }
        addFeatureInstance(next.plugins, feature, catalog, usedToolNames)
        commitPlugins(next)
        setError(null)
        setNotice(t('agentFeatureAdded', {
          name: localizedText(t, feature.titleKey, feature.title || feature.id),
        }))
      }

      const removeFeature = (instance) => {
        if (draft === null || submitting) return
        const next = cloneJson(draft)
        if (!removeInstanceAt(next.plugins, instance.path, catalog)) return
        commitPlugins(next)
        setError(null)
        setNotice(t('agentFeatureRemoved', {
          name: localizedText(t, instance.feature.titleKey, instance.feature.title || instance.feature.id),
        }))
      }

      const setAllowedTools = (list) => {
        if (draft === null || submitting) return
        const next = cloneJson(draft)
        next.allowedTools = sortedUniqueNames(list, { filterRunCode: true })
        syncFeatureToolFieldToggles(next.plugins, catalog, new Set(next.allowedTools), null)
        setSaveError(null)
        setDraft(next)
      }

      const toggleTool = (name, checked) => {
        if (draft === null || submitting || name === 'run_code') return
        setAllowedTools(checked ? [...allowedTools, name] : allowedTools.filter(item => item !== name))
      }

      const toggleSkill = (name, checked) => {
        if (draft === null || submitting) return
        const next = cloneJson(draft)
        const current = Array.isArray(next.allowedSkills) ? next.allowedSkills : []
        next.allowedSkills = sortedUniqueNames(checked ? [...current, name] : current.filter(item => item !== name))
        setSaveError(null)
        setDraft(next)
      }

      const addNamedTool = () => {
        if (draft === null || submitting) return
        const name = newToolName.trim()
        if (name.length === 0 || name === 'run_code') return
        setAllowedTools([...allowedTools, name])
        setNewToolName('')
      }

      const addNamedSkill = () => {
        if (draft === null || submitting) return
        const name = newSkillName.trim()
        if (name.length === 0) return
        const next = cloneJson(draft)
        next.allowedSkills = sortedUniqueNames([...allowedSkills, name])
        setSaveError(null)
        setDraft(next)
        setNewSkillName('')
      }

      const updateBasic = (field, value) => {
        if (draft === null || submitting) return
        setDraft({ ...draft, [field]: value })
        setSaveError(null)
        setError(null)
      }

      const knownToolPool = () => toolOptions
      const knownSkillPool = () => skillOptions

      const applyScenarioPart = (scenario, part) => {
        if (draft === null || submitting || !scenario) return
        const next = cloneJson(draft)
        if (!Array.isArray(next.plugins)) next.plugins = []
        const config = isPlainRecord(scenario.config) ? scenario.config : {}
        const kind = scenario.kind ?? 'full'
        const template = isPlainRecord(scenario.template) && scenario.template.version === 1
          && Array.isArray(scenario.template.plugins) && Array.isArray(scenario.template.allowedTools)
          && Array.isArray(scenario.template.allowedSkills)
          ? scenario.template
          : null
        if (kind === 'prompt') {
          if (part !== 'prompt' && part !== 'all') return
          next.prompt = isPlainRecord(config.prompt) ? cloneJson(config.prompt) : emptyPromptPolicy()
          setDraft(next)
          setPromptSource('scenario')
          setSaveError(null)
          setError(null)
          setNotice(t('agentScenarioAppliedPrompt', { name: scenario.name || scenario.id }))
          return
        }
        if (part === 'tools' || part === 'all') {
          if (template !== null) {
            if (part === 'all') {
              next.plugins = cloneJson(template.plugins)
            } else {
              next.plugins = mergeTemplateToolFeatures(
                stripToolFeatureEntries(next.plugins, catalog),
                template.plugins,
                catalog,
              )
            }
            next.allowedTools = sortedUniqueNames(template.allowedTools, { filterRunCode: true })
          } else {
            const disabled = new Set(Array.isArray(config.disabledTools) ? config.disabledTools : [])
            next.allowedTools = sortedUniqueNames(knownToolPool().filter(name => !disabled.has(name)), { filterRunCode: true })
            addMissingToolFeatures(next.plugins, catalog, new Set(next.allowedTools))
          }
          syncFeatureToolFieldToggles(next.plugins, catalog, new Set(next.allowedTools), null)
        }
        if (part === 'skills' || part === 'all') {
          if (template !== null) {
            next.allowedSkills = sortedUniqueNames(template.allowedSkills)
            if (part === 'skills' && next.allowedSkills.length > 0) {
              ensureTemplateFeature(next.plugins, template.plugins, catalog, 'skill-filesystem')
            }
          } else {
            const disabled = new Set(Array.isArray(config.disabledSkills) ? config.disabledSkills : [])
            next.allowedSkills = sortedUniqueNames(knownSkillPool().filter(name => !disabled.has(name)))
          }
        }
        if (part === 'prompt' || part === 'all') {
          next.prompt = isPlainRecord(config.prompt) ? cloneJson(config.prompt) : emptyPromptPolicy()
        }
        setDraft(next)
        if (part === 'prompt' || part === 'all') setPromptSource('scenario')
        setSaveError(null)
        setError(null)
        setNotice(t('agentScenarioApplied', { name: scenario.name || scenario.id }))
      }

      const useCurrentPrompt = () => {
        if (draft === null || submitting) return
        const current = workspace && workspace.currentPrompt
        if (!isPlainRecord(current)) return
        setDraft({ ...draft, prompt: cloneJson(current) })
        setPromptSource('session')
        setSaveError(null)
        setError(null)
        setNotice(t('agentPromptCaptured'))
      }

      const clearPrompt = () => {
        if (draft === null || submitting) return
        setDraft({ ...draft, prompt: emptyPromptPolicy() })
        setPromptSource('empty')
        setSaveError(null)
        setError(null)
        setNotice(t('agentPromptCleared'))
      }

      const closeYaml = () => {
        yamlSeqRef.current += 1
        setYamlOpen(false)
        setYamlDirty(false)
        setYamlLoading(false)
        setYamlError(null)
      }

      const openYaml = () => {
        if (draft === null || submitting) return
        if (yamlOpen) {
          closeYaml()
          return
        }
        setYamlOpen(true)
        setYamlDirty(false)
        setYamlError(null)
      }

      const resetYamlToCurrent = () => {
        if (draft === null || yamlBusy) return
        yamlSeqRef.current += 1
        setYamlDirty(false)
        setYamlError(null)
        setYamlLoading(false)
      }

      const applyYaml = async () => {
        if (yamlBusy || submitting || draft === null) return
        setYamlBusy(true)
        setYamlError(null)
        try {
          const data = await call('agentPresetParseConfigYaml', { yaml: yamlText })
          const nextDraft = data && isPlainRecord(data.draft) ? cloneJson(data.draft) : null
          if (nextDraft === null) throw new Error(t('agentYamlInvalid'))
          setDraft(nextDraft)
          setYamlText(data && typeof data.yaml === 'string' ? data.yaml : '')
          setYamlDirty(false)
          setPromptSource('yaml')
          setYamlError(null)
          setSaveError(null)
          setError(null)
          setNotice(t('agentYamlApplied'))
        } catch (failure) {
          setYamlDirty(true)
          setYamlError(t('agentYamlParseFailed', { message: errorMessage(failure) }))
        } finally {
          setYamlBusy(false)
        }
      }

      const savePreset = async () => {
        if (draft === null || submitting) return
        setSaveError(null)
        const trimmedName = String(draft.name || '').trim()
        if (trimmedName.length === 0) {
          setSaveError(t('agentPresetNameRequired'))
          return
        }
        if (trimmedName.length > 80) {
          setSaveError(t('agentPresetNameTooLong'))
          return
        }
        if (String(draft.description || '').trim().length > 400) {
          setSaveError(t('agentPresetDescriptionTooLong'))
          return
        }
        if (editing !== null) {
          if (canInstall !== true) {
            setSaveError(t('agentInstallUnavailable'))
            return
          }
          setNotice(null)
          setSubmitting(true)
          try {
            const next = cloneJson(draft)
            next.presetId = editing.presetId
            next.name = trimmedName
            next.description = String(next.description || '').trim()
            const data = await call('updateAgentPresetV2', { draft: next, revision: editing.revision })
            const base = isPlainRecord(data) ? data : {}
            setResult({
              ...base,
              kind: 'edit',
              presetId: typeof base.presetId === 'string' ? base.presetId : editing.presetId,
              name: typeof base.name === 'string' ? base.name : trimmedName,
            })
            setYamlOpen(false)
            setYamlDirty(false)
            await loadManagement()
          } catch (failure) {
            if (failure && failure.code === 'PRESET_CHANGED') {
              setSaveError(t('agentManageConflict', { message: errorMessage(failure) }))
            } else {
              setSaveError(errorMessage(failure))
            }
          } finally {
            setSubmitting(false)
          }
          return
        }
        const trimmedId = String(draft.presetId || '').trim()
        if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(trimmedId)) {
          setSaveError(t('agentPresetIdInvalid'))
          return
        }
        if (presets.some(preset => preset.id === trimmedId)) {
          setSaveError(t('agentPresetIdTaken'))
          return
        }
        if (canInstall !== true) {
          setSaveError(t('agentInstallUnavailable'))
          return
        }
        setNotice(null)
        setSubmitting(true)
        try {
          const next = cloneJson(draft)
          next.presetId = trimmedId
          next.name = trimmedName
          next.description = String(next.description || '').trim()
          const data = await call('createAgentPresetV2', { draft: next })
          setResult(data)
          setYamlOpen(false)
          setYamlDirty(false)
        } catch (failure) {
          setSaveError(errorMessage(failure))
        } finally {
          setSubmitting(false)
        }
      }

      const resetForAnother = () => {
        setResult(null)
        setDraft(null)
        setPromptSource('empty')
        setSourceWarnings([])
        setAvailableTools([])
        setAvailableSkills([])
        setYamlOpen(false)
        setYamlText('')
        setYamlError(null)
        setYamlDirty(false)
        setError(null)
        setSaveError(null)
        setNotice(null)
        setAddSelections({})
        setScenarioId('')
        setPromptScenarioId('')
        void refreshWorkspace()
      }

      const renderFeatureField = (feature, instance, field) => {
        const config = isPlainRecord(instance.entry.config) ? instance.entry.config : {}
        const raw = Object.prototype.hasOwnProperty.call(config, field.key) ? config[field.key] : undefined
        const fieldId = 'cdeck-agentpreset-field-' + feature.id + '-' + instance.path.join('-') + '-' + field.key
        const labelText = fieldLabelText(t, field.key)
        const description = fieldDescriptionText(t, field.key)
        const readOnlyNode = (message) => h('div', {
          className: 'cdeck-agentpreset-readonly', 'data-feature': feature.id, 'data-field': field.key,
        }, message)
        const wrap = (control) => h('div', { key: field.key, className: 'cdeck-agentpreset-field' },
          h('label', { className: 'cdeck-scenario-label', htmlFor: fieldId }, labelText),
          control,
          description.length > 0
            ? h('div', {
                className: 'cdeck-scenario-form-hint cdeck-agentpreset-field-desc', 'data-field-desc': field.key,
              }, description)
            : null)
        const commit = (value) => updateFeatureField(instance.path, field, value)
        const attrs = {
          'data-feature': feature.id, 'data-field': field.key, id: fieldId, disabled: submitting,
        }

        if (field.type === 'boolean') {
          if (raw !== undefined && typeof raw !== 'boolean') return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          return wrap(h('input', {
            ...attrs, type: 'checkbox', checked: raw === true || (raw === undefined && field.default === true),
            onChange: (event) => commit(event.target.checked),
          }))
        }
        if (field.type === 'number') {
          if (raw !== undefined && typeof raw !== 'number' && typeof raw !== 'string') {
            return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          }
          const value = typeof raw === 'number' ? String(raw) : (typeof raw === 'string' ? raw : '')
          return wrap(h('input', {
            ...attrs, type: 'number', className: 'cdeck-scenario-input', value,
            onChange: (event) => {
              const text = event.target.value
              if (text.trim().length === 0) {
                commit(undefined)
                return
              }
              const number = Number(text)
              if (Number.isFinite(number)) commit(number)
            },
          }))
        }
        if (field.type === 'textarea') {
          if (raw !== undefined && typeof raw !== 'string') return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          return wrap(h('textarea', {
            ...attrs, className: 'cdeck-scenario-input cdeck-agentpreset-textarea', rows: 3,
            value: typeof raw === 'string' ? raw : '',
            onChange: (event) => commit(event.target.value),
          }))
        }
        if (field.type === 'select') {
          if (raw !== undefined && typeof raw !== 'string') return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          const values = (Array.isArray(field.options) ? field.options : []).map(option => String(option))
          const value = typeof raw === 'string' ? raw : ''
          if (value.length > 0 && !values.includes(value)) values.push(value)
          return wrap(h('select', {
            ...attrs, className: 'cdeck-scenario-input', value,
            onChange: (event) => commit(event.target.value),
          }, values.map(option => h('option', { key: option, value: option }, option))))
        }
        if (field.type === 'string-list') {
          if (raw !== undefined && !Array.isArray(raw)) return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          const items = Array.isArray(raw) ? raw : []
          if (items.some(item => typeof item !== 'string')) return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          return wrap(h('textarea', {
            ...attrs, className: 'cdeck-scenario-input cdeck-agentpreset-textarea', rows: 3,
            value: items.join('\n'),
            onChange: (event) => commit(event.target.value.split('\n')
              .map(line => line.trim())
              .filter(line => line.length > 0)),
          }))
        }
        if (field.type === 'preset') {
          if (raw !== undefined && typeof raw !== 'string') return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          const value = typeof raw === 'string' ? raw : ''
          const entries = presets.map(preset => ({ id: preset.id, label: presetLabel(preset) }))
          const draftId = typeof draft.presetId === 'string' ? draft.presetId.trim() : ''
          if (draftId.length > 0 && !entries.some(entry => entry.id === draftId)) {
            entries.push({ id: draftId, label: draftId + ' (' + t('agentFeaturePresetThisDraft') + ')' })
          }
          if (value.length > 0 && !entries.some(entry => entry.id === value)) {
            entries.push({ id: value, label: value + ' (' + t('agentFeaturePresetUnknown') + ')' })
          }
          return wrap(h('select', {
            ...attrs, className: 'cdeck-scenario-input', value,
            onChange: (event) => commit(event.target.value.length === 0 ? undefined : event.target.value),
          },
            h('option', { value: '' }, t('agentFeaturePresetInherit')),
            entries.map(entry => h('option', { key: entry.id, value: entry.id }, entry.label))))
        }
        if (field.type === 'preset-list') {
          if (raw !== undefined && !Array.isArray(raw)) return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          const selected = Array.isArray(raw) ? raw : []
          if (selected.some(item => typeof item !== 'string')) return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          const entries = presets.map(preset => ({ id: preset.id, label: presetLabel(preset) }))
          const draftId = typeof draft.presetId === 'string' ? draft.presetId.trim() : ''
          if (draftId.length > 0 && !entries.some(entry => entry.id === draftId)) {
            entries.push({ id: draftId, label: draftId + ' (' + t('agentFeaturePresetThisDraft') + ')' })
          }
          for (const id of selected) {
            if (!entries.some(entry => entry.id === id)) {
              entries.push({ id, label: id + ' (' + t('agentFeaturePresetUnknown') + ')' })
            }
          }
          if (entries.length === 0) return wrap(readOnlyNode(t('agentFeaturePresetChecklistEmpty')))
          return wrap(h('div', {
            className: 'cdeck-agentpreset-fields', 'data-feature': feature.id, 'data-field': field.key,
          }, entries.map(entry => h('label', {
            key: entry.id, className: 'cdeck-agentpreset-check cdeck-agentpreset-inline-check',
          },
            h('input', {
              type: 'checkbox', 'data-feature': feature.id, 'data-field': field.key, 'data-preset-id': entry.id,
              checked: selected.includes(entry.id), disabled: submitting,
              onChange: (event) => {
                const nextList = event.target.checked
                  ? [...selected.filter(id => id !== entry.id), entry.id]
                  : selected.filter(id => id !== entry.id)
                commit(nextList)
              },
            }),
            h('span', null, entry.label)))))
        }
        if (field.numberOrLiteral === true) {
          if (raw !== undefined && typeof raw !== 'string' && typeof raw !== 'number') {
            return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
          }
          const value = raw === undefined ? '' : String(raw)
          return wrap(h('input', {
            ...attrs, type: 'text', className: 'cdeck-scenario-input', value,
            onChange: (event) => {
              const text = event.target.value.trim()
              if (text.length === 0) commit(undefined)
              else if (/^\d+$/.test(text)) commit(Number(text))
              else commit(text)
            },
          }))
        }
        if (raw !== undefined && typeof raw !== 'string') return wrap(readOnlyNode(t('agentFeatureExprReadonly')))
        return wrap(h('input', {
          ...attrs, type: 'text', className: 'cdeck-scenario-input',
          value: typeof raw === 'string' ? raw : '',
          onChange: (event) => commit(event.target.value),
        }))
      }

      const renderFeatureCard = (instance) => {
        const feature = instance.feature
        const title = localizedText(t, feature.titleKey, feature.title || feature.id)
        const description = localizedText(t, feature.descriptionKey, feature.description || '')
        const fields = Array.isArray(feature.fields) ? feature.fields : []
        const tools = featureToolNames(instance.entry, feature)
        const configuredTools = tools.filter(name => allowedTools.includes(name))
        const excludedTools = tools.filter(name => !allowedTools.includes(name))
        return h('article', {
          key: instance.feature.id + ':' + instance.path.join('.'),
          className: 'cdeck-agentpreset-feature',
          'data-feature-id': instance.feature.id,
          'data-instance': instance.path.join('.'),
        },
          h('div', { className: 'cdeck-agentpreset-feature-head' },
            h('div', { className: 'cdeck-agentpreset-feature-main' },
              h('div', { className: 'cdeck-agentpreset-feature-title' }, title),
              description.length > 0 ? h('div', { className: 'cdeck-agentpreset-feature-desc' }, description) : null,
              tools.length > 0
                ? h('div', { className: 'cdeck-agentpreset-feature-tools', 'data-feature-tools': tools.join(',') },
                    configuredTools.length > 0
                      ? t('agentFeatureProvidedTools', { tools: configuredTools.join(', ') })
                      : t('agentFeatureNoEnabledTools', { tools: excludedTools.join(', ') }),
                    configuredTools.length > 0 && excludedTools.length > 0
                      ? h('span', { className: 'cdeck-agentpreset-feature-tools-excluded' },
                          ' · ' + t('agentFeatureExcludedTools', { tools: excludedTools.join(', ') }))
                      : null)
                : null),
            h('button', {
              type: 'button', className: 'cdeck-scenario-btn cdeck-scenario-btn--delete',
              'data-remove-feature': instance.feature.id,
              'aria-label': t('agentFeatureRemoveNamed', { name: title }),
              disabled: submitting, onClick: () => removeFeature(instance),
            }, h(TrashIcon, { size: 12 }), t('agentFeatureRemove'))),
          fields.length === 0
            ? h('div', { className: 'cdeck-scenario-form-hint' }, t('agentFeatureNoFields'))
            : h('div', { className: 'cdeck-agentpreset-fields' },
                fields.map(field => renderFeatureField(instance.feature, instance, field))))
      }

      const renderCategory = (category) => {
        const categoryFeatures = catalogFeatures.filter(feature => feature.category === category.id)
        if (categoryFeatures.length === 0) return null
        const categoryInstances = instances.filter(instance => instance.feature.category === category.id)
        const groups = []
        for (const feature of categoryFeatures) {
          const featureInstances = categoryInstances.filter(instance => instance.feature.id === feature.id)
          if (featureInstances.length > 0) groups.push({ feature, featureInstances })
        }
        const addable = categoryFeatures.filter(feature => feature.multiple === true
          || !categoryInstances.some(instance => instance.feature.id === feature.id))
        const selection = typeof addSelections[category.id] === 'string' ? addSelections[category.id] : ''
        const selectedFeature = addable.find(feature => feature.id === selection) || null
        const addRow = addable.length === 0 ? null : h('div', { className: 'cdeck-agentpreset-add-row' },
          h('span', { className: 'cdeck-scenario-form-hint' }, t('agentCategoryAddFeature')),
          h('select', {
            id: 'cdeck-add-feature-' + category.id, className: 'cdeck-scenario-input', value: selection,
            'aria-label': t('agentCategoryAddFeature'), disabled: submitting,
            onChange: (event) => {
              const value = event.target.value
              setAddSelections(prev => ({ ...prev, [category.id]: value }))
            },
          },
            h('option', { value: '' }, t('agentCategoryAddPlaceholder')),
            addable.map(feature => h('option', { key: feature.id, value: feature.id },
              localizedText(t, feature.titleKey, feature.title || feature.id)))),
          h('button', {
            type: 'button', id: 'cdeck-add-feature-apply-' + category.id,
            className: 'cdeck-scenario-btn', disabled: submitting || selectedFeature === null,
            onClick: () => {
              if (selectedFeature === null) return
              addFeature(selectedFeature)
              setAddSelections(prev => ({ ...prev, [category.id]: '' }))
            },
          }, h(PlusIcon, { size: 12 }), t('agentCategoryAddButton')))
        return h('div', { key: category.id, className: 'cdeck-agentpreset-category' },
          h('div', { className: 'cdeck-agentpreset-category-head' },
            h('div', { className: 'cdeck-agentpreset-category-title' },
              localizedText(t, category.titleKey, category.id)),
            addRow),
          groups.map(group => h('div', {
            key: group.feature.id, className: 'cdeck-agentpreset-feature-group',
          },
            group.featureInstances.map(renderFeatureCard),
            group.feature.multiple === true
              ? h('div', { className: 'cdeck-agentpreset-feature-add' },
                  h('button', {
                    type: 'button', className: 'cdeck-scenario-btn',
                    'data-add-instance': group.feature.id, disabled: submitting,
                    onClick: () => addFeature(group.feature),
                  }, h(PlusIcon, { size: 12 }), t('agentFeatureAddOne')))
              : null)))
      }

      const renderWhitelistColumn = (kind) => {
        const isTool = kind === 'tool'
        const search = isTool ? toolSearch : skillSearch
        const setSearch = isTool ? setToolSearch : setSkillSearch
        const options = isTool ? toolOptions : skillOptions
        const selected = isTool ? allowedTools : allowedSkills
        const name = isTool ? newToolName : newSkillName
        const setName = isTool ? setNewToolName : setNewSkillName
        const query = search.trim().toLocaleLowerCase()
        const matches = options.filter(option => (isTool ? option !== 'run_code' : true)
          && (query.length === 0 || option.toLocaleLowerCase().includes(query)))
        const add = isTool ? addNamedTool : addNamedSkill
        return h('div', { className: 'cdeck-agentpreset-whitelist-col' },
          h('div', { className: 'cdeck-agentpreset-subtitle' },
            t(isTool ? 'agentToolsAllowlist' : 'agentSkillsAllowlist') + ' · ' + t('agentAllowedCount', { count: selected.length })),
          h('input', {
            id: 'cdeck-agentpreset-' + kind + '-search', className: 'cdeck-scenario-input', type: 'search',
            value: search, disabled: submitting, placeholder: t(isTool ? 'agentToolSearchPlaceholder' : 'agentSkillSearchPlaceholder'),
            onChange: (event) => setSearch(event.target.value),
          }),
          matches.length === 0
            ? h('div', { className: 'cdeck-scenario-form-hint' }, t('agentAllowEmpty'))
            : h('div', { className: 'cdeck-agentpreset-option-list' },
                matches.map(option => h('label', { key: option, className: 'cdeck-agentpreset-option' },
                  h('input', {
                    type: 'checkbox', id: 'cdeck-agentpreset-' + kind + '-' + option,
                    'data-tool': isTool ? option : undefined,
                    'data-skill': isTool ? undefined : option,
                    checked: selected.includes(option), disabled: submitting,
                    onChange: (event) => {
                      if (isTool) toggleTool(option, event.target.checked)
                      else toggleSkill(option, event.target.checked)
                    },
                  }),
                  h('span', null, option)))),
          h('div', { className: 'cdeck-agentpreset-add-row' },
            h('input', {
              id: 'cdeck-agentpreset-new-' + kind, className: 'cdeck-scenario-input', type: 'text',
              value: name, disabled: submitting,
              placeholder: t(isTool ? 'agentAddToolPlaceholder' : 'agentAddSkillPlaceholder'),
              onChange: (event) => setName(event.target.value),
            }),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-add-' + kind, className: 'cdeck-scenario-btn',
              disabled: submitting || name.trim().length === 0 || (isTool && name.trim() === 'run_code'),
              onClick: add,
            }, t(isTool ? 'agentAddTool' : 'agentAddSkill'))))
      }

      const renderScenarioSection = () => {
        const selected = scenarios.find(scenario => scenario.id === scenarioId) || null
        const promptOnly = selected !== null && (selected.kind ?? 'full') === 'prompt'
        const hasTemplate = selected !== null && isPlainRecord(selected.template)
          && selected.template.version === 1 && Array.isArray(selected.template.plugins)
        const legacyScenario = selected !== null && !promptOnly && !hasTemplate
        const apply = (part) => {
          if (selected !== null) applyScenarioPart(selected, part)
        }
        return h('section', { className: 'cdeck-agentpreset-section' },
          h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentScenarioSectionTitle')),
          h('div', { className: 'cdeck-scenario-form-hint' }, t('agentScenarioSectionHint')),
          h('div', { className: 'cdeck-agentpreset-inline' },
            h('select', {
              id: 'cdeck-agentpreset-scenario', className: 'cdeck-scenario-input', value: scenarioId,
              disabled: submitting, onChange: (event) => setScenarioId(event.target.value),
            },
              h('option', { value: '' }, t('agentScenarioSelectPlaceholder')),
              scenarios.map(scenario => h('option', { key: scenario.id, value: scenario.id },
                scenarioOptionLabel(t, scenario))))),
          legacyScenario
            ? h('div', {
                id: 'cdeck-agentpreset-scenario-legacy-hint',
                className: 'cdeck-scenario-form-hint',
                role: 'status',
                'data-scenario-legacy': '1',
              }, t('agentScenarioLegacyHint'))
            : null,
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-scenario-tools', className: 'cdeck-scenario-btn',
              disabled: submitting || selected === null || promptOnly, onClick: () => apply('tools'),
            }, t('agentScenarioApplyTools')),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-scenario-skills', className: 'cdeck-scenario-btn',
              disabled: submitting || selected === null || promptOnly, onClick: () => apply('skills'),
            }, t('agentScenarioApplySkills')),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-scenario-prompt', className: 'cdeck-scenario-btn',
              disabled: submitting || selected === null, onClick: () => apply('prompt'),
            }, t('agentScenarioApplyPrompt')),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-scenario-all',
              className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
              disabled: submitting || selected === null, onClick: () => apply('all'),
            }, t('agentScenarioApplyAll'))))
      }

      const renderPromptSection = () => {
        const selectedPromptScenario = scenarios.find(scenario => scenario.id === promptScenarioId) || null
        const hasCurrentPrompt = workspace !== null && isPlainRecord(workspace.currentPrompt)
        const orderEnabled = isPlainRecord(draft.prompt) && Array.isArray(draft.prompt.order)
        return h('section', { className: 'cdeck-agentpreset-section' },
          h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentPromptSectionTitle')),
          editing !== null
            ? h('div', {
                id: 'cdeck-agentpreset-edit-prompt-note', className: 'cdeck-scenario-form-hint',
              }, t('agentManageEditPromptDefault'))
            : null,
          h('div', { className: 'cdeck-scenario-chips' },
            h('span', { className: 'cdeck-scenario-chip' }, promptPolicySummary(t, draft.prompt)),
            h('span', { className: 'cdeck-scenario-chip' },
              t('agentPromptSourceLabel', { source: promptSourceLabel(t, promptSource) })),
            h('span', { className: 'cdeck-scenario-chip' },
              t(orderEnabled ? 'agentPromptOrderOn' : 'agentPromptOrderOff'))),
          h('div', { className: 'cdeck-scenario-form-hint' }, t('agentPromptPolicyHint')),
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-use-current-prompt', className: 'cdeck-scenario-btn',
              disabled: submitting || !hasCurrentPrompt, onClick: useCurrentPrompt,
            }, t('agentUseCurrentPrompt')),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-clear-prompt', className: 'cdeck-scenario-btn',
              disabled: submitting, onClick: clearPrompt,
            }, t('agentClearPrompt'))),
          h('div', { className: 'cdeck-agentpreset-inline' },
            h('select', {
              id: 'cdeck-agentpreset-prompt-scenario', className: 'cdeck-scenario-input', value: promptScenarioId,
              disabled: submitting, onChange: (event) => setPromptScenarioId(event.target.value),
            },
              h('option', { value: '' }, t('agentPromptScenarioPlaceholder')),
              scenarios.map(scenario => h('option', { key: scenario.id, value: scenario.id },
                scenarioOptionLabel(t, scenario)))),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-load-scenario-prompt', className: 'cdeck-scenario-btn',
              disabled: submitting || selectedPromptScenario === null,
              onClick: () => {
                if (selectedPromptScenario !== null) applyScenarioPart(selectedPromptScenario, 'prompt')
              },
            }, t('agentLoadScenarioPrompt'))))
      }

      const renderYamlSection = () => h('section', { className: 'cdeck-agentpreset-section' },
        h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentYamlSectionTitle')),
        h('div', { className: 'cdeck-scenario-form-hint' }, t('agentYamlHint')),
        h('div', { className: 'cdeck-agentpreset-actions' },
          h('button', {
            type: 'button', id: 'cdeck-agentpreset-yaml-toggle', className: 'cdeck-scenario-btn',
            disabled: submitting || yamlBusy, onClick: openYaml,
          }, yamlOpen ? t('agentYamlHide') : t('agentYamlOpen'))),
        yamlOpen
          ? h('div', { className: 'cdeck-agentpreset-yaml' },
              yamlLoading
                ? h('div', { className: 'cdeck-agentpreset-loading', role: 'status' },
                    h(Spinner, { size: 12 }), t('agentYamlLoading'))
                : null,
              h('textarea', {
                id: 'cdeck-agentpreset-yaml-text',
                className: 'cdeck-scenario-input cdeck-agentpreset-textarea cdeck-agentpreset-yaml-text',
                rows: 14, spellCheck: false, value: yamlText, disabled: yamlBusy,
                onChange: (event) => {
                  setYamlText(event.target.value)
                  setYamlDirty(true)
                  setYamlError(null)
                },
              }),
              yamlDirty
                ? h('div', {
                    id: 'cdeck-agentpreset-yaml-dirty', className: 'cdeck-scenario-form-hint', role: 'status',
                  }, t('agentYamlDirtyHint'))
                : null,
              yamlError
                ? h('div', { role: 'alert', className: 'cdeck-scenario-error' },
                    h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
                    h('span', null, yamlError))
                : null,
              h('div', { className: 'cdeck-agentpreset-actions' },
                h('button', {
                  type: 'button', id: 'cdeck-agentpreset-yaml-reset', className: 'cdeck-scenario-btn',
                  disabled: yamlBusy || submitting, onClick: resetYamlToCurrent,
                }, t('agentYamlReset')),
                h('button', {
                  type: 'button', className: 'cdeck-scenario-btn', disabled: yamlBusy || submitting,
                  onClick: closeYaml,
                }, t('cancel')),
                h('button', {
                  type: 'button', id: 'cdeck-agentpreset-yaml-apply',
                  className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                  disabled: yamlBusy || submitting, onClick: applyYaml,
                }, yamlBusy ? h(Spinner, { size: 12 }) : null, t('agentYamlApply'))))
          : null)

      const renderSaveSection = () => {
        const editMode = editing !== null
        return h('section', { className: 'cdeck-agentpreset-section' },
          h('div', { className: 'cdeck-agentpreset-section-title' },
            t(editMode ? 'agentManageSaveSectionTitle' : 'agentSaveSectionTitle')),
          h('div', { className: 'cdeck-scenario-form-hint' },
            t(editMode ? 'agentManageSaveHint' : 'agentSaveHint')),
          canInstall ? null : h('div', { className: 'cdeck-agentpreset-warning' },
            h('div', { className: 'cdeck-agentpreset-warning-title' },
              h(AlertIcon, { size: 13 }), t('agentInstallUnavailable'))),
          saveError === null
            ? null
            : h('div', {
                id: 'cdeck-agentpreset-save-error',
                role: 'alert',
                tabIndex: -1,
                className: 'cdeck-scenario-error cdeck-agentpreset-save-error',
              },
                h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
                h('span', null, saveError)),
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-save',
              className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
              disabled: submitting || canInstall !== true, onClick: savePreset,
            }, submitting ? h(Spinner, { size: 12 }) : h(CheckIcon, { size: 13 }),
              t(editMode ? 'agentManageSaveSubmit' : 'agentSaveSubmit'))))
      }

      const renderSourceChooser = () => {
        const brokenOf = (preset) => typeof preset.broken === 'string' && preset.broken.length > 0
        return h('section', { className: 'cdeck-agentpreset-section' },
          h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentSourceSectionTitle')),
          h('div', { className: 'cdeck-scenario-form-hint' }, t('agentSourceSectionHint')),
          h('div', { className: 'cdeck-agentpreset-source-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-source-blank',
              className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
              disabled: sourceBusy, onClick: () => chooseSource({ kind: 'blank' }),
            }, sourceBusy ? h(Spinner, { size: 12 }) : h(PlusIcon, { size: 12 }), t('agentSourceBlank')),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-source-session', className: 'cdeck-scenario-btn',
              disabled: sourceBusy || workspace.sessionAvailable !== true,
              onClick: () => chooseSource({ kind: 'session' }),
            }, t('agentSourceSession'))),
          workspace.sessionAvailable !== true
            ? h('div', { className: 'cdeck-scenario-form-hint' },
                t('agentSourceSessionUnavailable', {
                  message: typeof workspace.sessionError === 'string' && workspace.sessionError.length > 0
                    ? workspace.sessionError
                    : '—',
                }))
            : null,
          sourceBusy
            ? h('div', { className: 'cdeck-agentpreset-loading', role: 'status' },
                h(Spinner, { size: 12 }), t('agentSourceBusy'))
            : null,
          h('div', { className: 'cdeck-agentpreset-source-preset' },
            h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-source-preset' },
              t('agentSourcePresetSelect')),
            h('div', { className: 'cdeck-agentpreset-source-preset-row' },
              h('select', {
                id: 'cdeck-agentpreset-source-preset', className: 'cdeck-scenario-input',
                value: sourcePresetId, disabled: sourceBusy,
                onChange: (event) => setSourcePresetId(event.target.value),
              },
                h('option', { value: '' }, t('agentSourcePresetPlaceholder')),
                presets.map(preset => h('option', {
                  key: preset.id, value: preset.id, disabled: brokenOf(preset),
                }, presetLabel(preset) + (brokenOf(preset) ? ' ' + t('agentSourcePresetBroken') : '')))),
              h('button', {
                type: 'button', id: 'cdeck-agentpreset-source-preset-copy', className: 'cdeck-scenario-btn',
                disabled: sourceBusy || sourcePresetId.length === 0,
                onClick: () => chooseSource({ kind: 'preset', presetId: sourcePresetId }),
              }, t('agentSourcePresetCopy')))))
      }

      const renderResult = () => {
        if (result && result.kind === 'edit') {
          const restart = result.application === 'restart-required'
          const inUse = restart && result.restartReason === 'preset-in-use'
          const textKey = restart
            ? (inUse ? 'agentManageSavedInUse' : 'agentManageSavedRestart')
            : 'agentManageSavedApplied'
          return h('div', { className: 'cdeck-agentpreset-body' },
            h('section', {
              className: 'cdeck-agentpreset-result', role: 'status',
              'data-edit-result': restart ? 'restart-required' : 'applied',
            },
              h('div', { className: 'cdeck-agentpreset-result-title' },
                h(CheckIcon, { size: 14 }),
                t(restart ? 'agentManageSavedRestartTitle' : 'agentManageSavedTitle')),
              h('div', { className: 'cdeck-agentpreset-result-text' },
                t(textKey, {
                  name: typeof result.name === 'string' ? result.name : '',
                  id: typeof result.presetId === 'string' ? result.presetId : '',
                  packageName: typeof result.packageName === 'string' ? result.packageName : '—',
                  defaultToolCount: typeof result.defaultToolCount === 'number' ? result.defaultToolCount : 0,
                  defaultSkillCount: typeof result.defaultSkillCount === 'number' ? result.defaultSkillCount : 0,
                })),
              Array.isArray(result.warnings) && result.warnings.length > 0
                ? h('div', { className: 'cdeck-agentpreset-result-text' },
                    t('agentPresetWarnings', { warnings: result.warnings.join(' · ') }))
                : null),
            h('div', { className: 'cdeck-agentpreset-actions' },
              h('button', {
                type: 'button', id: 'cdeck-agentpreset-manage-back',
                className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
                onClick: returnToManagement,
              }, t('agentManageBack'))))
        }
        const restart = result.application === 'restart-required'
        return h('div', { className: 'cdeck-agentpreset-body' },
          h('section', { className: 'cdeck-agentpreset-result', role: 'status' },
            h('div', { className: 'cdeck-agentpreset-result-title' },
              h(CheckIcon, { size: 14 }), t('agentSaveSuccess')),
            h('div', { className: 'cdeck-agentpreset-result-text' },
              t(restart ? 'agentSaveRestart' : 'agentSaveApplied', {
                name: typeof result.name === 'string' ? result.name : '',
                id: typeof result.presetId === 'string' ? result.presetId : '',
                packageName: typeof result.packageName === 'string' ? result.packageName : '—',
                defaultToolCount: typeof result.defaultToolCount === 'number' ? result.defaultToolCount : 0,
                defaultSkillCount: typeof result.defaultSkillCount === 'number' ? result.defaultSkillCount : 0,
              })),
            Array.isArray(result.warnings) && result.warnings.length > 0
              ? h('div', { className: 'cdeck-agentpreset-result-text' },
                  t('agentPresetWarnings', { warnings: result.warnings.join(' · ') }))
              : null),
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-save-another',
              className: 'cdeck-scenario-btn cdeck-scenario-btn--primary',
              onClick: resetForAnother,
            }, t('agentSaveAgain'))))
      }

      const renderEditor = () => {
        const editMode = editing !== null
        const sourceKind = isPlainRecord(draft.source) ? draft.source.kind : 'blank'
        const sourceLabel = sourceKind === 'preset'
          ? t('agentSourceKindPreset', { id: draft.source.presetId || '' })
          : sourceKind === 'session' ? t('agentSourceKindSession') : t('agentSourceKindBlank')
        return h(React.Fragment, null,
          h('section', { className: 'cdeck-agentpreset-section cdeck-agentpreset-editor-head' },
            h('div', { className: 'cdeck-agentpreset-editor-meta' },
              editMode
                ? h('span', { className: 'cdeck-scenario-chip' },
                    t('agentManageEditChip', { id: editing.presetId }))
                : h('span', { className: 'cdeck-scenario-chip' },
                    t('agentSourceCurrent', { source: sourceLabel })),
              h('span', { className: 'cdeck-scenario-chip' },
                t('agentPromptSourceLabel', { source: promptSourceLabel(t, promptSource) }))),
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-discard', className: 'cdeck-scenario-btn',
              disabled: submitting, onClick: editMode ? returnToManagement : discardDraft,
            }, t(editMode ? 'agentManageCancelEdit' : 'agentSourceDiscard'))),
          sourceWarnings.length > 0
            ? h('div', { className: 'cdeck-agentpreset-warning' },
                h('div', { className: 'cdeck-agentpreset-warning-title' },
                  h(AlertIcon, { size: 13 }), t(editMode ? 'agentManageWarnings' : 'agentSourceWarnings')),
                h('ul', null, sourceWarnings.map((warning, index) => h('li', { key: index }, warning))))
            : null,
          editMode && editing.liveSessions > 0
            ? h('div', { id: 'cdeck-agentpreset-edit-live-hint', className: 'cdeck-scenario-form-hint' },
                t('agentManageEditLiveHint', { count: editing.liveSessions }))
            : null,
          canInstall
            ? null
            : h('div', { className: 'cdeck-agentpreset-warning' },
                h('div', { className: 'cdeck-agentpreset-warning-title' },
                  h(AlertIcon, { size: 13 }), t('agentInstallUnavailable'))),
          h('section', { className: 'cdeck-agentpreset-section' },
            h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentBasicSectionTitle')),
            h('div', { className: 'cdeck-agentpreset-field' },
              h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-v2-id' },
                t('agentPresetId')),
              h('input', {
                id: 'cdeck-agentpreset-v2-id', className: 'cdeck-scenario-input', type: 'text',
                value: typeof draft.presetId === 'string' ? draft.presetId : '',
                maxLength: 48, disabled: submitting || editMode, spellCheck: false, autoCapitalize: 'off',
                placeholder: t('agentPresetIdPlaceholder'),
                onChange: (event) => {
                  if (editMode) return
                  updateBasic('presetId', event.target.value)
                },
              }),
              h('div', { className: 'cdeck-scenario-form-hint' }, t('agentPresetIdHint'))),
            editMode
              ? h('div', { className: 'cdeck-agentpreset-field' },
                  h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-edit-package' },
                    t('agentManagePackageName')),
                  h('div', {
                    id: 'cdeck-agentpreset-edit-package', className: 'cdeck-agentpreset-readonly',
                  }, editing.packageName || '—'))
              : null,
            h('div', { className: 'cdeck-agentpreset-field' },
              h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-v2-name' },
                t('agentPresetName')),
              h('input', {
                id: 'cdeck-agentpreset-v2-name', className: 'cdeck-scenario-input', type: 'text',
                value: typeof draft.name === 'string' ? draft.name : '',
                maxLength: 80, disabled: submitting, placeholder: t('agentPresetNamePlaceholder'),
                onChange: (event) => updateBasic('name', event.target.value),
              }),
              h('div', { className: 'cdeck-scenario-form-hint' }, t('agentPresetNameHint'))),
            h('div', { className: 'cdeck-agentpreset-field' },
              h('label', { className: 'cdeck-scenario-label', htmlFor: 'cdeck-agentpreset-v2-description' },
                t('agentPresetDescription')),
              h('input', {
                id: 'cdeck-agentpreset-v2-description', className: 'cdeck-scenario-input', type: 'text',
                value: typeof draft.description === 'string' ? draft.description : '',
                maxLength: 400, disabled: submitting, placeholder: t('agentPresetDescriptionPlaceholder'),
                onChange: (event) => updateBasic('description', event.target.value),
              }),
              h('div', { className: 'cdeck-scenario-form-hint' }, t('agentPresetDescriptionHint')))),
          renderScenarioSection(),
          h('section', { className: 'cdeck-agentpreset-section' },
            h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentFeaturesSectionTitle')),
            h('div', { className: 'cdeck-scenario-form-hint' }, t('agentFeaturesSectionHint')),
            catalogCategories.map(renderCategory)),
          h('section', { className: 'cdeck-agentpreset-section' },
            h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentWhitelistSectionTitle')),
            h('div', { className: 'cdeck-scenario-form-hint' }, t('agentWhitelistHint')),
            h('div', { className: 'cdeck-agentpreset-whitelist' },
              renderWhitelistColumn('tool'),
              renderWhitelistColumn('skill'))),
          renderPromptSection(),
          renderYamlSection(),
          renderSaveSection())
      }

      const renderViewSwitch = () => h('div', {
        className: 'cdeck-agentpreset-view-switch', role: 'tablist', 'aria-label': t('agentPaneTitle'),
      },
        h('button', {
          type: 'button', role: 'tab', id: 'cdeck-agentpreset-view-create',
          'aria-selected': agentView === 'create' ? 'true' : 'false',
          className: 'cdeck-scenario-btn' + (agentView === 'create' ? ' cdeck-scenario-btn--primary' : ''),
          disabled: submitting || managementAction !== null,
          onClick: () => switchAgentView('create'),
        }, t('agentViewCreate')),
        h('button', {
          type: 'button', role: 'tab', id: 'cdeck-agentpreset-view-manage',
          'aria-selected': agentView === 'manage' ? 'true' : 'false',
          className: 'cdeck-scenario-btn' + (agentView === 'manage' ? ' cdeck-scenario-btn--primary' : ''),
          disabled: submitting || managementAction !== null,
          onClick: () => switchAgentView('manage'),
        }, t('agentViewManage')))

      const renderManagedCard = (item) => {
        const presetId = typeof item.presetId === 'string' ? item.presetId : ''
        const legacy = item.legacy === true || item.format === 1
        const isDefault = item.isDefault === true
          || (typeof managementDefaultId === 'string' && managementDefaultId === presetId)
        const cardBusy = submitting || managementAction !== null
        const editBlocked = legacy || item.canEdit !== true
        const deleteBlocked = item.canDelete !== true
        const editReason = editBlocked ? editBlockedReasonText(t, item, canInstall) : null
        const deleteReason = deleteBlocked ? deleteBlockedReasonText(t, item) : null
        const editAction = managementAction === 'edit:' + presetId
        const preflightAction = managementAction === 'preflight:' + presetId
        const health = typeof item.health === 'string' ? item.health : 'unknown'
        const liveSessions = Number(item.liveSessions) > 0 ? Number(item.liveSessions) : 0
        const defaultToolCount = typeof item.defaultToolCount === 'number' ? item.defaultToolCount : 0
        const defaultSkillCount = typeof item.defaultSkillCount === 'number' ? item.defaultSkillCount : 0
        return h('article', {
          key: presetId, className: 'cdeck-agentpreset-managed-card', 'data-managed-preset': presetId,
        },
          h('div', { className: 'cdeck-agentpreset-managed-head' },
            h('div', { className: 'cdeck-agentpreset-managed-main' },
              h('div', { className: 'cdeck-agentpreset-managed-name-row' },
                h('div', { className: 'cdeck-agentpreset-managed-name' },
                  typeof item.name === 'string' && item.name.length > 0 ? item.name : presetId),
                isDefault
                  ? h('span', { className: 'cdeck-scenario-chip' }, t('agentManageDefaultBadge'))
                  : null,
                legacy
                  ? h('span', { className: 'cdeck-scenario-chip cdeck-scenario-chip--warn' },
                      t('agentManageLegacyBadge'))
                  : null),
              h('div', { className: 'cdeck-agentpreset-managed-id' },
                t('agentManageIdLine', { id: presetId })),
              h('div', { className: 'cdeck-scenario-chips' },
                h('span', {
                  className: 'cdeck-scenario-chip' + (health === 'ok' ? '' : ' cdeck-scenario-chip--warn'),
                }, healthLabelText(t, health)),
                liveSessions > 0
                  ? h('span', { className: 'cdeck-scenario-chip' },
                      t('agentManageLiveSessions', { count: liveSessions }))
                  : null),
              h('div', { className: 'cdeck-agentpreset-managed-meta' },
                t('agentManageDefaults', { tools: defaultToolCount, skills: defaultSkillCount })),
              typeof item.broken === 'string' && item.broken.length > 0
                ? h('div', { className: 'cdeck-scenario-form-hint' },
                    t('agentManageBrokenReason', { message: item.broken }))
                : null,
              typeof item.pendingError === 'string' && item.pendingError.length > 0
                ? h('div', { className: 'cdeck-scenario-form-hint' },
                    t('agentManagePendingError', { message: item.pendingError }))
                : null,
              editReason !== null
                ? h('div', {
                    className: 'cdeck-scenario-form-hint', 'data-manage-edit-reason': presetId,
                  }, editReason)
                : null,
              deleteReason !== null
                ? h('div', {
                    className: 'cdeck-scenario-form-hint', 'data-manage-delete-reason': presetId,
                  }, deleteReason)
                : null),
            h('div', { className: 'cdeck-agentpreset-managed-actions' },
              h('button', {
                type: 'button', id: 'cdeck-agentpreset-manage-edit-' + presetId,
                'data-manage-edit': presetId,
                className: 'cdeck-scenario-btn',
                disabled: cardBusy || editBlocked,
                title: editReason || undefined,
                onClick: () => startEdit(item),
              }, editAction ? h(Spinner, { size: 12 }) : h(PencilIcon, { size: 12 }),
                t('agentManageEdit')),
              h('button', {
                type: 'button', id: 'cdeck-agentpreset-manage-delete-' + presetId,
                'data-manage-delete': presetId,
                className: 'cdeck-scenario-btn cdeck-scenario-btn--delete',
                disabled: cardBusy || deleteBlocked,
                title: deleteReason || undefined,
                onClick: () => requestDeletePreset(item),
              }, preflightAction ? h(Spinner, { size: 12 }) : h(TrashIcon, { size: 12 }),
                t('agentManageDelete')))))
      }

      const renderDeleteConfirm = () => {
        if (!isPlainRecord(deletePreflight)) return null
        const preflight = deletePreflight
        const presetId = typeof preflight.presetId === 'string' ? preflight.presetId : ''
        const name = typeof preflight.name === 'string' && preflight.name.length > 0
          ? preflight.name
          : (presetId || '—')
        const canDelete = preflight.canDelete === true
        const liveSessions = Number(preflight.liveSessions) > 0 ? Number(preflight.liveSessions) : 0
        const referencedBy = Array.isArray(preflight.referencedBy)
          ? preflight.referencedBy.filter(id => typeof id === 'string' && id.length > 0)
          : []
        const warnings = Array.isArray(preflight.warnings) ? preflight.warnings : []
        const deleting = managementAction === 'delete:' + presetId
        const reason = canDelete ? null : deleteBlockedReasonText(t, preflight)
        return h('section', {
          className: 'cdeck-agentpreset-section cdeck-agentpreset-delete-confirm',
          id: 'cdeck-agentpreset-delete-confirm-panel',
          role: 'group',
          'aria-label': t('agentManageDeleteConfirmTitle', { name }),
        },
          h('div', { className: 'cdeck-agentpreset-result-title' },
            h(AlertIcon, { size: 14 }), t('agentManageDeleteConfirmTitle', { name })),
          h('div', { className: 'cdeck-agentpreset-delete-confirm-meta' },
            h('div', { className: 'cdeck-agentpreset-managed-meta' },
              t('agentManageDeleteConfirmName', { name, id: presetId || '—' })),
            h('div', { className: 'cdeck-agentpreset-managed-meta' },
              t('agentManageDeleteConfirmSessions', { count: liveSessions })),
            h('div', { className: 'cdeck-agentpreset-managed-meta' },
              referencedBy.length > 0
                ? t('agentManageReferencedBy', { ids: referencedBy.join(', ') })
                : t('agentManageNoReferences'))),
          h('div', { className: 'cdeck-scenario-form-hint' }, t('agentManageDeleteConfirmWarn')),
          warnings.length > 0
            ? h('div', { className: 'cdeck-agentpreset-warning' },
                h('div', { className: 'cdeck-agentpreset-warning-title' },
                  h(AlertIcon, { size: 13 }), t('agentManageWarnings')),
                h('ul', null, warnings.map((warning, index) => h('li', { key: index }, warning))))
            : null,
          canDelete
            ? null
            : h('div', {
                className: 'cdeck-agentpreset-warning', id: 'cdeck-agentpreset-delete-blocked',
              },
                h('div', { className: 'cdeck-agentpreset-warning-title' },
                  h(AlertIcon, { size: 13 }), reason)),
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-delete-cancel',
              className: 'cdeck-scenario-btn', disabled: deleting,
              onClick: () => { if (!deleting) setDeletePreflight(null) },
            }, t('cancel')),
            canDelete
              ? h('button', {
                  type: 'button', id: 'cdeck-agentpreset-delete-confirm',
                  className: 'cdeck-scenario-btn cdeck-scenario-btn--danger',
                  disabled: managementAction !== null || submitting,
                  onClick: confirmDeletePreset,
                }, deleting ? h(Spinner, { size: 12 }) : h(TrashIcon, { size: 12 }),
                  t('agentManageDeleteConfirm'))
              : null))
      }

      const renderDeleteResultPanel = () => {
        if (!isPlainRecord(deleteResult)) return null
        const restart = deleteResult.application === 'restart-required'
        const presetId = typeof deleteResult.presetId === 'string' ? deleteResult.presetId : '—'
        const packageName = typeof deleteResult.packageName === 'string' ? deleteResult.packageName : '—'
        return h('section', {
          className: 'cdeck-agentpreset-result', role: 'status',
          'data-delete-result': restart ? 'restart-required' : 'applied',
        },
          h('div', { className: 'cdeck-agentpreset-result-title' },
            h(CheckIcon, { size: 14 }),
            t(restart ? 'agentManageDeleteRestartTitle' : 'agentManageDeleteAppliedTitle')),
          h('div', { className: 'cdeck-agentpreset-result-text' },
            t(restart ? 'agentManageDeleteRestart' : 'agentManageDeleteApplied', {
              id: presetId, packageName,
            })),
          restart
            ? h('div', { className: 'cdeck-agentpreset-result-text' },
                t('agentManageDeleteRestartDetail', { id: presetId, packageName }))
            : null,
          Array.isArray(deleteResult.warnings) && deleteResult.warnings.length > 0
            ? h('div', { className: 'cdeck-agentpreset-result-text' },
                t('agentPresetWarnings', { warnings: deleteResult.warnings.join(' · ') }))
            : null,
          h('div', { className: 'cdeck-agentpreset-result-actions' },
            h('button', {
              type: 'button', id: 'cdeck-agentpreset-delete-dismiss', className: 'cdeck-scenario-btn',
              onClick: () => setDeleteResult(null),
            }, t('close'))))
      }

      const renderManagement = () => {
        const busy = submitting || managementAction !== null || managementLoading
        const preflightOpen = deletePreflight !== null
        return h('div', { className: 'cdeck-agentpreset-management' },
          h('section', { className: 'cdeck-agentpreset-section' },
            h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentViewManage')),
            h('div', { className: 'cdeck-scenario-form-hint' }, t('agentManageHint')),
            h('div', { className: 'cdeck-agentpreset-actions' },
              h('button', {
                type: 'button', id: 'cdeck-agentpreset-manage-refresh',
                className: 'cdeck-scenario-btn', disabled: busy,
                onClick: () => {
                  setDeletePreflight(null)
                  return loadManagement()
                },
              }, managementLoading ? h(Spinner, { size: 12 }) : h(RefreshIcon), t('refresh')))),
          renderDeleteResultPanel(),
          managementError !== null
            ? h('div', { role: 'alert', className: 'cdeck-scenario-error' },
                h('span', { className: 'cdeck-scenario-error-icon' },
                  h(AlertIcon, { size: 14 })),
                h('span', null, t('agentManageLoadFailed', { message: managementError })))
            : null,
          managementWarnings.length > 0
            ? h('div', { className: 'cdeck-agentpreset-warning' },
                h('div', { className: 'cdeck-agentpreset-warning-title' },
                  h(AlertIcon, { size: 13 }), t('agentManageWarnings')),
                h('ul', null, managementWarnings.map((warning, index) =>
                  h('li', { key: index }, warning))))
            : null,
          managementAction !== null
            ? h('div', { className: 'cdeck-agentpreset-loading', role: 'status' },
                h(Spinner, { size: 12 }), t('agentManageBusy'))
            : null,
          preflightOpen ? renderDeleteConfirm() : null,
          managementLoading
            ? h('div', { className: 'cdeck-agentpreset-loading', role: 'status' },
                h(Spinner, { size: 12 }), t('agentManageLoading'))
            : null,
          !managementLoading && managementLoaded && managed.length === 0 && managementError === null
            ? h('div', { className: 'cdeck-scenario-empty' },
                h('span', { className: 'cdeck-scenario-empty-icon' }, h(LayersIcon, { size: 25 })),
                h('div', { className: 'cdeck-scenario-empty-title' }, t('agentManageEmptyTitle')),
                h('div', { className: 'cdeck-scenario-empty-hint' }, t('agentManageEmptyHint')))
            : null,
          managed.length > 0
            ? h('div', { className: 'cdeck-agentpreset-managed-list' }, managed.map(renderManagedCard))
            : null)
      }

      let content = null
      if (!sessionId) {
        content = h('div', { style: S.empty }, t('noSession'))
      } else if (loading && workspace === null) {
        content = h('div', { className: 'cdeck-agentpreset-loading', role: 'status' },
          h(Spinner, { size: 13 }), t('agentPaneLoading'))
      } else if (loadError !== null && workspace === null) {
        content = h('div', { className: 'cdeck-agentpreset-section' },
          h('div', { role: 'alert', className: 'cdeck-scenario-error' },
            h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
            h('span', null, t('agentPaneLoadFailed', { message: loadError }))),
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', className: 'cdeck-scenario-btn', disabled: loading, onClick: retryLoad,
            }, loading ? h(Spinner, { size: 12 }) : h(RefreshIcon), t('retry'))))
      } else if (workspace === null) {
        content = h('div', { className: 'cdeck-agentpreset-loading', role: 'status' },
          h(Spinner, { size: 13 }), t('agentPaneLoading'))
      } else if (workspace.available === false) {
        content = h('div', { className: 'cdeck-agentpreset-section' },
          h('div', { className: 'cdeck-agentpreset-section-title' }, t('agentPaneUnavailable')),
          h('div', { role: 'alert', className: 'cdeck-scenario-error' },
            h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
            h('span', null, agentPresetReasonText(t, workspace))),
          h('div', { className: 'cdeck-agentpreset-actions' },
            h('button', {
              type: 'button', className: 'cdeck-scenario-btn', disabled: loading, onClick: retryLoad,
            }, h(RefreshIcon), t('retry'))))
      } else if (editing !== null && draft !== null && result !== null) {
        content = renderResult()
      } else if (editing !== null && draft !== null) {
        content = renderEditor()
      } else if (agentView === 'manage') {
        content = renderManagement()
      } else if (result !== null) {
        content = renderResult()
      } else if (draft === null) {
        content = renderSourceChooser()
      } else {
        content = renderEditor()
      }

      const errorBar = error === null
        ? null
        : h('div', { role: 'alert', className: 'cdeck-scenario-error' },
            h('span', { className: 'cdeck-scenario-error-icon' }, h(AlertIcon, { size: 14 })),
            h('span', null, error))
      const noticeBar = notice === null
        ? null
        : h('div', { role: 'status', className: 'cdeck-agentpreset-notice' },
            h(CheckIcon, { size: 13 }), h('span', null, notice))

      const editMode = editing !== null
      const showViewSwitch = workspace !== null && workspace.available !== false
        && editing === null && result === null
      const paneTitle = editMode ? t('agentManageEditTitle') : t('agentPaneTitle')
      const paneHint = editMode
        ? t('agentManageEditHint', {
            name: draft && typeof draft.name === 'string' && draft.name.length > 0
              ? draft.name
              : editing.presetId,
            id: editing.presetId,
          })
        : t('agentPaneHint')

      return h('div', { className: 'cdeck-agentpreset-pane' },
        h('div', { className: 'cdeck-agentpreset-pane-head' },
          h('div', { className: 'cdeck-agentpreset-pane-title' }, paneTitle),
          h('div', { className: 'cdeck-agentpreset-pane-hint' }, paneHint)),
        showViewSwitch ? renderViewSwitch() : null,
        errorBar,
        noticeBar,
        content)
    }

    // ------------------------------------------------------------------ tab body

    function DeckTab(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const call = props.call

      // useTabInfo is a hook; call it unconditionally whenever the slot supplies it.
      let tabInfo = null
      if (typeof props.useTabInfo === 'function') {
        try { tabInfo = props.useTabInfo() } catch { tabInfo = null }
      }
      const sessionId = typeof props.sessionId === 'string' && props.sessionId.length > 0
        ? props.sessionId
        : (tabInfo && tabInfo.tab && typeof tabInfo.tab.sessionId === 'string' && tabInfo.tab.sessionId.length > 0
            ? tabInfo.tab.sessionId
            : undefined)

      const [snap, setSnap] = useState(null)
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState(null)
      const [syncError, setSyncError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState({})
      const [tab, setTab] = useState('tools')
      const [toolSearch, setToolSearch] = useState('')
      const [skillSearch, setSkillSearch] = useState('')
      const [toolGroupFilter, setToolGroupFilter] = useState('all')
      const [skillGroupFilter, setSkillGroupFilter] = useState('all')
      const [overlay, setOverlay] = useState(null)

      const sessionRef = useRef(sessionId)
      sessionRef.current = sessionId
      const seqRef = useRef(0)
      const epochRef = useRef(0)
      const inFlightRef = useRef(new Set())
      const pollHoldRef = useRef(false)

      // Prompt reordering holds polling while a drag is active; bumping the
      // epoch discards a snapshot request that was already in flight.
      const holdPolling = useCallback((held) => {
        pollHoldRef.current = !!held
        if (held) epochRef.current += 1
      }, [])

      const run = useCallback(async (key, task, successText) => {
        if (inFlightRef.current.has(key)) return { ok: false, skipped: true }
        const startedSession = sessionRef.current
        inFlightRef.current.add(key)
        epochRef.current += 1
        setBusy(prev => ({ ...prev, [key]: true }))
        try {
          const value = await task()
          if (sessionRef.current === startedSession) {
            if (isSnapshot(value) && (value.sessionId === undefined || startedSession === undefined || String(value.sessionId) === String(startedSession))) {
              setSnap(value)
              setLoadError(null)
              setSyncError(null)
            }
            setNotice(successText ? { kind: 'ok', text: successText } : null)
          }
          return { ok: true, value }
        } catch (error) {
          const message = errorMessage(error)
          if (sessionRef.current === startedSession) setNotice({ kind: 'error', text: message })
          return { ok: false, error: message }
        } finally {
          inFlightRef.current.delete(key)
          setBusy((prev) => {
            if (prev[key] !== true) return prev
            const next = { ...prev }
            delete next[key]
            return next
          })
        }
      }, [])

      const refresh = useCallback(async () => {
        if (!sessionId || !call) return
        const result = await run('refresh', () => call('snapshot', { sessionId }))
        if (result.ok) {
          setLoadError(null)
          setSyncError(null)
        }
      }, [sessionId, call, run])

      // Reset everything for a new session and load its snapshot once.
      useEffect(() => {
        seqRef.current += 1
        const seq = seqRef.current
        setSnap(null)
        setLoading(true)
        setLoadError(null)
        setSyncError(null)
        setNotice(null)
        setTab('tools')
        setToolSearch('')
        setSkillSearch('')
        setToolGroupFilter('all')
        setSkillGroupFilter('all')
        setOverlay(null)
        pollHoldRef.current = false
        if (!sessionId || !call) {
          setLoading(false)
          return undefined
        }
        let cancelled = false
        ;(async () => {
          try {
            const next = await call('snapshot', { sessionId })
            if (cancelled || seqRef.current !== seq || sessionRef.current !== sessionId) return
            if (isSnapshot(next)) setSnap(next)
            else setLoadError('Unexpected snapshot response')
          } catch (error) {
            if (cancelled || seqRef.current !== seq || sessionRef.current !== sessionId) return
            setLoadError(errorMessage(error))
          } finally {
            if (!cancelled && seqRef.current === seq && sessionRef.current === sessionId) setLoading(false)
          }
        })()
        return () => { cancelled = true }
      }, [sessionId, call])

      // Poll about every 2 seconds; skip while the page is hidden or an action is in flight.
      useEffect(() => {
        if (!sessionId || !call) return undefined
        let cancelled = false
        const poll = async () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          if (inFlightRef.current.size > 0 || pollHoldRef.current) return
          const seq = seqRef.current
          const epoch = epochRef.current
          try {
            const next = await call('snapshot', { sessionId })
            if (cancelled || !isSnapshot(next) || seqRef.current !== seq || epochRef.current !== epoch || sessionRef.current !== sessionId) return
            setSnap(next)
            setSyncError(null)
          } catch (error) {
            if (cancelled || seqRef.current !== seq || sessionRef.current !== sessionId) return
            setSyncError(errorMessage(error))
          }
        }
        const timer = setInterval(poll, 2000)
        return () => { cancelled = true; clearInterval(timer) }
      }, [sessionId, call])

      // Success notices fade out; errors stay until dismissed or replaced.
      useEffect(() => {
        if (!notice || notice.kind !== 'ok') return undefined
        const timer = setTimeout(() => {
          setNotice(prev => (prev === notice ? null : prev))
        }, 2800)
        return () => clearTimeout(timer)
      }, [notice])

      const viewSnap = snap && sessionId && String(snap.sessionId) === String(sessionId) ? snap : null
      const loadingView = loading || (snap !== null && viewSnap === null)
      const isBusy = (key) => busy[key] === true

      const toggleTool = (item) => {
        if (!sessionId) return
        run('tool:' + item.name, () => call('setTool', { sessionId, name: item.name, enabled: !item.enabled }), t('updated'))
      }
      const toggleSkill = (item) => {
        if (!sessionId) return
        run('skill:' + item.name, () => call('setSkill', { sessionId, name: item.name, enabled: !item.enabled }), t('updated'))
      }
      const toggleGroup = (group, enabled) => {
        if (!sessionId) return
        run('group:' + group.id, () => call('setGroup', { sessionId, groupId: group.id, enabled }), t('updated'))
      }
      const openGroups = (kind, mode, groupId) => {
        setOverlay({ kind, mode: mode || 'list', groupId: groupId || null })
      }
      const changeTiming = (timing) => {
        if (!sessionId || !viewSnap || timing === viewSnap.timing || isBusy('timing')) return
        run('timing', () => call('setTiming', { sessionId, timing }), t('timingSaved'))
      }
      const discardPending = () => {
        if (!sessionId || isBusy('discard')) return
        run('discard', () => call('discardPending', { sessionId }), t('pendingDiscarded'))
      }

      const tabsNav = viewSnap
        ? (() => {
            const effectiveTools = (viewSnap.tools.items || []).filter(item => item.effective).length
            const effectiveSkills = (viewSnap.skills.items || []).filter(item => item.effective).length
            const scenarioCount = Array.isArray(viewSnap.scenarios) ? viewSnap.scenarios.length : 0
            const defs = [
              { key: 'tools', label: t('tabTools'), count: effectiveTools + '/' + (viewSnap.tools.items || []).length },
              { key: 'skills', label: t('tabSkills'), count: effectiveSkills + '/' + (viewSnap.skills.items || []).length },
              { key: 'prompt', label: t('tabPrompt'), count: null },
              { key: 'scenarios', label: t('tabScenarios'), count: scenarioCount > 0 ? String(scenarioCount) : null },
              { key: 'agent', label: t('tabAgent'), count: null },
              { key: 'preview', label: t('tabPreview'), count: null },
            ]
            return h('div', { style: S.tabs, role: 'tablist', 'aria-label': t('title') },
              defs.map(def => h('button', {
                key: def.key, type: 'button', role: 'tab', className: 'cdeck-tab',
                'aria-selected': tab === def.key ? 'true' : 'false',
                onClick: () => setTab(def.key),
              },
                h('span', null, def.label),
                def.count !== null ? h('span', { style: { fontSize: 10, opacity: 0.65 } }, def.count) : null,
                def.key === 'preview' && viewSnap.hasPending
                  ? h('span', { 'aria-hidden': 'true', style: { width: 6, height: 6, borderRadius: '50%', background: 'var(--dsw-alias-state-warn-primary)' } })
                  : null)))
          })()
        : null

      let bodyContent
      if (!sessionId) {
        bodyContent = h('div', { style: S.empty }, t('noSession'))
      } else if (!viewSnap) {
        bodyContent = loadingView
          ? h('div', { role: 'status', style: { ...S.empty, display: 'flex', alignItems: 'center', gap: 6 } }, h(Spinner, { size: 13 }), t('loading'))
          : h('div', { style: S.card },
              h('div', { role: 'alert', style: { fontSize: 11.5, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' } },
                t('loadFailedTitle') + (loadError ? ': ' + loadError : '')),
              h('div', { style: S.actions },
                h('button', { type: 'button', className: 'cdeck-btn cdeck-btn--sm', disabled: isBusy('refresh'), onClick: refresh },
                  isBusy('refresh') ? h(Spinner, { size: 11 }) : null, t('retry'))))
      } else if (tab === 'tools') {
        bodyContent = h(ToolsPane, {
          t, snap: viewSnap, busy,
          search: toolSearch, setSearch: setToolSearch,
          groupFilter: toolGroupFilter, setGroupFilter: setToolGroupFilter,
          onToggleTool: toggleTool, onToggleGroup: toggleGroup, onOpenGroups: openGroups,
        })
      } else if (tab === 'skills') {
        bodyContent = h(SkillsPane, {
          t, snap: viewSnap, busy, sessionId, call,
          search: skillSearch, setSearch: setSkillSearch,
          groupFilter: skillGroupFilter, setGroupFilter: setSkillGroupFilter,
          onToggleSkill: toggleSkill, onToggleGroup: toggleGroup, onOpenGroups: openGroups,
        })
      } else if (tab === 'prompt') {
        bodyContent = h(PromptPane, {
          t, snap: viewSnap, busy, locked: viewSnap.prompt.locked === true, sessionId, call, run, holdPolling,
        })
      } else if (tab === 'scenarios') {
        bodyContent = h(ScenariosPane, { t, snap: viewSnap, sessionId, call, run, busy })
      } else if (tab === 'agent') {
        bodyContent = h(AgentPane, { t, sessionId, call })
      } else {
        bodyContent = h(PreviewPane, { t, snap: viewSnap })
      }

      return h('div', { style: S.root, className: 'cdeck-root' },
        h('style', null, CSS),
        h('header', { style: S.header },
          h('div', { style: S.headerTop },
            h('div', { style: S.title }, t('title')),
            h('button', {
              type: 'button', className: 'cdeck-btn cdeck-btn--ghost cdeck-btn--sm',
              onClick: refresh, disabled: !sessionId || isBusy('refresh'),
              title: t('refresh'), 'aria-label': t('refresh'),
            },
              isBusy('refresh') ? h(Spinner, { size: 12 }) : h(RefreshIcon),
              h('span', null, t('refresh')))),
          h('div', { style: S.timingRow },
            h('span', { style: S.timingLabel }, t('timing')),
            h(TimingSelector, {
              t, timing: viewSnap ? viewSnap.timing : 'next-step',
              disabled: !viewSnap || isBusy('timing'), onChange: changeTiming,
            }),
            isBusy('timing') ? h(Spinner, { size: 11 }) : null,
            h('span', { style: S.timingHint },
              viewSnap && viewSnap.hasPending
                ? (viewSnap.timing === 'next-turn' ? t('pendingAppliesNextTurn') : t('pendingAppliesNextStep'))
                : t('timingHint')))),
        viewSnap && viewSnap.hasPending
          ? h(PendingBanner, { t, snap: viewSnap, busy, onDiscard: discardPending })
          : null,
        notice ? h(NoticeBar, { t, notice, onDismiss: () => setNotice(null) }) : null,
        syncError
          ? h('div', { role: 'status', style: { ...S.notice, borderColor: 'var(--dsw-alias-state-warn-primary)' } },
              t('syncFailed', { message: syncError }))
          : null,
        tabsNav,
        h('div', { style: S.body, className: 'cdeck-scroll' }, bodyContent),
        viewSnap && overlay
          ? h(GroupManager, {
              key: overlay.kind + ':' + overlay.mode + ':' + (overlay.groupId || 'new'),
              t, snap: viewSnap, kind: overlay.kind,
              initialMode: overlay.mode, initialGroupId: overlay.groupId,
              sessionId, call, run, busy, onClose: () => setOverlay(null),
            })
          : null)
    }

    // ------------------------------------------------------------------- entry

    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      const call = (method, args) => ctx.connection.rpc
        .call(CHANNEL, method, args === undefined ? null : args)
        .then((result) => {
          if (!result || result.ok !== true) {
            const detail = result && result.error
            const error = new Error((detail && detail.message) || ('context-deck/' + method + ' failed'))
            if (detail && detail.code) error.code = detail.code
            throw error
          }
          return result.value
        })

      const openDeck = () => {
        try {
          ctx.sidebarRight.openTab('context-deck')
        } catch (error) {
          // openTab throws when no Session surface is mounted; a header button
          // must never take the conversation header down with it.
          console.error('dsh-context-deck: failed to open the context deck', error)
        }
      }

      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-context-deck: dictionaries')

      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: 'dsh-context-deck',
        kind: 'context-deck',
        multiple: false,
        keepMounted: true,
        priority: 'extension',
        title: () => t('title'),
        guide: [{
          id: 'context-deck',
          order: 35,
          title: () => t('title'),
          description: () => t('guideDescription'),
        }],
      }), 'dsh-context-deck: tab type')

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: 'dsh-context-deck',
        locale: NS,
        inject: () => ({ call }),
      }, DeckTab)), 'dsh-context-deck: deck tab body')

      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
        name: 'conversation.session.header.actions',
        id: 'dsh-context-deck',
        order: 30,
        locale: NS,
        inject: () => ({ openDeck }),
      }, HeaderButton)), 'dsh-context-deck: header action')
    }

    return {
      name: 'dsh-context-deck',
      inject: ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'],
      apply,
    }
  },
})
