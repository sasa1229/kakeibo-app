// 口座・カテゴリの並び替え。順番は sort_order に保存し、選ぶ画面はこの順で表示する。

// id の項目を direction（-1: 上へ / 1: 下へ）に1つ動かした新しい配列を返す
export function moveItem(items, id, direction) {
  const list = [...items]
  const from = list.findIndex(item => item.id === id)
  const to = from + direction
  if (from < 0 || to < 0 || to >= list.length) return list
  const [item] = list.splice(from, 1)
  list.splice(to, 0, item)
  return list
}

// 今の並びに合わせて 1, 2, 3... と番号を振ったとき、更新が必要な項目だけを返す
export function sortOrderChanges(items) {
  return items
    .map((entry, index) => ({ id: entry.id, sort_order: index + 1, previous: entry.sort_order }))
    .filter(item => item.sort_order !== item.previous)
    .map(({ id, sort_order }) => ({ id, sort_order }))
}
