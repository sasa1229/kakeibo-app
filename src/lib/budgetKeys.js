export function catKey(name, isCycle) { return isCycle ? `__cyc:${name}` : name }
export function ccKey(id, isCycle) { return isCycle ? `__cyc_cc:${id}` : `__cc:${id}` }
export function cashKey(id, isCycle) { return isCycle ? `__cyc_cash:${id}` : `__cash:${id}` }
