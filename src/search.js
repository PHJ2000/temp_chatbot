// Normalize Korean spacing and punctuation without interpreting user input as a pattern.
const key = (value) =>
  value
    .toLocaleLowerCase('ko')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
export function ranked(items, query) {
  const text = key(query)
  if (!text) return items.map((item) => ({ item, weight: 0 }))
  const words = [
    ...new Set(
      query
        .split(/\s+/)
        .map(key)
        .filter((t) => t.length >= 2),
    ),
  ]
  return items
    .map((item) => {
      const title = key(item.q),
        category = key(item.category),
        tags = item.tags.map(key).filter(Boolean)
      let weight = title === text ? 2000 : 0
      for (const tag of tags) {
        if (tag === text) weight = Math.max(weight, 500 + tag.length)
        else if (tag.length >= 2 && text.includes(tag)) weight = Math.max(weight, 120 + tag.length * 5)
        else if (tag.includes(text)) weight = Math.max(weight, 26)
      }
      if (title.includes(text)) weight = Math.max(weight, 45)
      if (category.includes(text) || text.includes(category)) weight = Math.max(weight, 30)
      const candidates = [title, category, ...tags].join(' ')
      weight += words.filter((t) => candidates.includes(t)).length * 4
      if (!weight && text.length > 1 && key(item.a).includes(text)) weight = 2
      return { item, weight }
    })
    .filter((row) => row.weight > 0)
    .sort((a, b) => b.weight - a.weight)
}
export function match(items, query) {
  const hits = ranked(items, query)
  const top = hits[0]
  if (!top) return { related: [] }
  if (top.weight >= 120 && (hits[1]?.weight ?? 0) < 120)
    return { faq: top.item, related: hits.slice(1, 4).map((h) => h.item) }
  if (top.weight >= 500) return { faq: top.item, related: [] }
  return { related: hits.slice(0, 3).map((h) => h.item) }
}
