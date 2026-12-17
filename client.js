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
          confirmCopy = {
            title: t('scenarioLoadTitle', { name: confirmScenario.name }),
            hint: t('scenarioLoadHint') + pendingHint,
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
        return h('article', { key: scenario.id, className: 'cdeck-scenario-card' },
          h('div', { className: 'cdeck-scenario-card-main' },
            h('div', { className: 'cdeck-scenario-name' }, scenario.name),
            h('div', { className: 'cdeck-scenario-chips' },
              h('span', {
                className: 'cdeck-scenario-chip' + (parts.toolsOff ? ' cdeck-scenario-chip--warn' : ''),
              }, parts.toolsText),
              h('span', {
                className: 'cdeck-scenario-chip' + (parts.skillsOff ? ' cdeck-scenario-chip--warn' : ''),
              }, parts.skillsText)),
            h('div', { className: 'cdeck-scenario-prompt' }, parts.promptText)),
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
                  disabled: actionsDisabled,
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
