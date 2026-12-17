/**
 * Pure ordering helpers for prompt sections.
 *
 * DSH renders a flat ordered list of prompt sections. Context Deck exposes those
 * sections through three categories and, for tool guidance, through tool groups.
 * A custom layout is the flat list of section names the user sees in that
 * category/group view. These helpers reconcile that list with the sections that
 * are actually present and normalize it back into contiguous category/group
 * blocks.
 */

export const ORDER_CATEGORIES = Object.freeze(['base', 'guidance', 'custom'])
const CATEGORY_SET = new Set(ORDER_CATEGORIES)

function normalizeEntries(entries) {
  const list = []
  const seen = new Set()
  for (const entry of entries ?? []) {
    if (entry === null || typeof entry !== 'object') continue
    if (typeof entry.name !== 'string' || entry.name.length === 0 || seen.has(entry.name)) continue
    seen.add(entry.name)
    const category = CATEGORY_SET.has(entry.category) ? entry.category : 'base'
    const guidanceGroupId = category === 'guidance'
      ? (typeof entry.guidanceGroupId === 'string' && entry.guidanceGroupId.length > 0 ? entry.guidanceGroupId : 'ungrouped')
      : null
    list.push({
      name: entry.name,
      category,
      guidanceGroupId,
      nativeOrder: Number.isFinite(entry.nativeOrder) ? entry.nativeOrder : Number.POSITIVE_INFINITY,
    })
  }
  return list
}

function nativeCompare(a, b) {
  return a.nativeOrder - b.nativeOrder || a.name.localeCompare(b.name)
}

function completeCategoryOrder(order) {
  const result = []
  for (const category of order) {
    if (CATEGORY_SET.has(category) && !result.includes(category)) result.push(category)
  }
  for (const category of ORDER_CATEGORIES) {
    if (!result.includes(category)) result.push(category)
  }
  return result
}

function addUnique(list, value) {
  if (typeof value === 'string' && value.length > 0 && !list.includes(value)) list.push(value)
}

function groupOrderFrom(nativeSorted) {
  const groups = []
  for (const entry of nativeSorted) {
    if (entry.category === 'guidance') addUnique(groups, entry.guidanceGroupId)
  }
  return groups
}

function sortedBuckets(entries) {
  const buckets = {
    base: [],
    custom: [],
    guidance: new Map(),
  }
  for (const entry of entries) {
    if (entry.category === 'guidance') {
      const bucket = buckets.guidance.get(entry.guidanceGroupId) ?? []
      bucket.push(entry)
      buckets.guidance.set(entry.guidanceGroupId, bucket)
    } else {
      buckets[entry.category].push(entry)
    }
  }
  return buckets
}

function emitOrder(buckets, categoryOrder, guidanceGroupOrder) {
  const order = []
  for (const category of categoryOrder) {
    if (category === 'guidance') {
      for (const groupId of guidanceGroupOrder) {
        const bucket = buckets.guidance.get(groupId) ?? []
        for (const entry of bucket) order.push(entry.name)
      }
    } else {
      for (const entry of buckets[category]) order.push(entry.name)
    }
  }
  return order
}

/**
 * Derive the initial block layout from the current DSH native order.
 * Categories become contiguous blocks, in first-native-occurrence order; within
 * a category, sections keep their native order. Guidance groups are ordered by
 * the first native occurrence of their primary guidance section.
 * @param {readonly {name: string, category: string, guidanceGroupId?: string|null, nativeOrder?: number}[]} entries
 */
export function initialBlockOrder(entries) {
  const list = normalizeEntries(entries)
  const nativeSorted = [...list].sort(nativeCompare)
  const categoryOrder = completeCategoryOrder(nativeSorted.map(entry => entry.category))
  const guidanceGroupOrder = groupOrderFrom(nativeSorted)
  const buckets = sortedBuckets(nativeSorted)
  const order = emitOrder(buckets, categoryOrder, guidanceGroupOrder)
  return { order, categoryOrder, guidanceGroupOrder }
}

/**
 * Reconcile a saved flat custom order with the currently present entries.
 * Existing category/group order is derived from the saved list; sections missing
 * from the saved list are appended to their category/group block in native
 * order. Categories are always contiguous blocks.
 * @param {readonly {name: string, category: string, guidanceGroupId?: string|null, nativeOrder?: number}[]} entries
 * @param {readonly string[]|null|undefined} layout
 */
export function arrangeCustomOrder(entries, layout) {
  const list = normalizeEntries(entries)
  if (!Array.isArray(layout)) return initialBlockOrder(list)

  const byName = new Map(list.map(entry => [entry.name, entry]))
  const storedPosition = new Map()
  const storedKnown = []
  for (let index = 0; index < layout.length; index += 1) {
    const name = layout[index]
    if (typeof name !== 'string' || storedPosition.has(name)) continue
    storedPosition.set(name, index)
    if (byName.has(name)) storedKnown.push(byName.get(name))
  }

  const categoryOrder = completeCategoryOrder(storedKnown.map(entry => entry.category))
  const guidanceGroupOrder = []
  for (const entry of storedKnown) {
    if (entry.category === 'guidance') addUnique(guidanceGroupOrder, entry.guidanceGroupId)
  }
  const nativeSorted = [...list].sort(nativeCompare)
  for (const entry of nativeSorted) {
    if (entry.category === 'guidance') addUnique(guidanceGroupOrder, entry.guidanceGroupId)
  }

  const buckets = sortedBuckets(list)
  const byNativeThenStored = (a, b) => {
    const pa = storedPosition.get(a.name)
    const pb = storedPosition.get(b.name)
    if (pa !== undefined && pb !== undefined) return pa - pb || nativeCompare(a, b)
    if (pa !== undefined) return -1
    if (pb !== undefined) return 1
    return nativeCompare(a, b)
  }
  buckets.base.sort(byNativeThenStored)
  buckets.custom.sort(byNativeThenStored)
  for (const bucket of buckets.guidance.values()) bucket.sort(byNativeThenStored)

  const order = emitOrder(buckets, categoryOrder, guidanceGroupOrder)
  return { order, categoryOrder, guidanceGroupOrder }
}
