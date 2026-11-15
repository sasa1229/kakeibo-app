import { useEffect, useRef, useState } from 'react'

// 長押し（0.4秒）で行を持ち上げ、上下にドラッグして並び替える一覧。
// ・長押しの前に指を動かしたら、ふつうのスクロールになる
// ・ふつうのタップは、そのまま中の行のボタンに届く
// ・指を離したら onReorder(新しい並び) を呼ぶ（保存は呼んだ側で行う）
const LONG_PRESS_MS = 400
const MOVE_TOLERANCE = 8

export default function SortableList({ items, getKey = item => item.id, onReorder, renderItem, canDrag = () => true, hintKey }) {
  const wrapRefs = useRef([])
  const press = useRef(null)
  const dragRef = useRef(null)
  const suppressClick = useRef(false)
  const [drag, setDrag] = useState(null)
  // 初めて開いたときだけ、1行目を浮かせて「長押しで動かせる」ことを見せる
  const [hint, setHint] = useState(() => {
    if (!hintKey) return false
    try { return !localStorage.getItem(hintKey) } catch { return false }
  })

  function updateDrag(next) {
    dragRef.current = next
    setDrag(next)
  }

  function dismissHint() {
    setHint(false)
    try { localStorage.setItem(hintKey, '1') } catch { /* 保存できなくても動く */ }
  }

  // 持ち上げている間は、画面がスクロールしないようにする
  useEffect(() => {
    const block = event => { if (dragRef.current) event.preventDefault() }
    document.addEventListener('touchmove', block, { passive: false })
    return () => {
      document.removeEventListener('touchmove', block)
      if (press.current) clearTimeout(press.current.timer)
    }
  }, [])

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }

  function startDrag(index) {
    const current = press.current
    if (!current) return
    const rects = items.map((_, i) => wrapRefs.current[i]?.getBoundingClientRect())
    if (rects.some(rect => !rect)) return
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0
    updateDrag({ index, over: index, dy: 0, rects, size: rects[index].height + gap })
    try { current.el.setPointerCapture(current.pointerId) } catch { /* 対応していない端末はそのまま */ }
    try { navigator.vibrate?.(12) } catch { /* 振動できない端末はそのまま */ }
    if (hint) dismissHint()
  }

  function onPointerDown(event, index) {
    if (event.button !== undefined && event.button !== 0) return
    if (items.length < 2 || !canDrag(items[index])) return
    cancelPress()
    press.current = {
      index, x: event.clientX, y: event.clientY, pointerId: event.pointerId, el: event.currentTarget,
      timer: setTimeout(() => startDrag(index), LONG_PRESS_MS),
    }
  }

  function onPointerMove(event) {
    const current = press.current
    if (!current) return
    const active = dragRef.current
    if (!active) {
      if (Math.abs(event.clientX - current.x) > MOVE_TOLERANCE || Math.abs(event.clientY - current.y) > MOVE_TOLERANCE) cancelPress()
      return
    }
    const dy = event.clientY - current.y
    const own = active.rects[active.index]
    const center = own.top + own.height / 2 + dy
    const over = active.rects.filter((rect, i) => i !== active.index && center > rect.top + rect.height / 2).length
    updateDrag({ ...active, dy, over })
  }

  function finish() {
    cancelPress()
    const active = dragRef.current
    if (!active) return
    updateDrag(null)
    // 持ち上げた行の「タップ」で詳細が開かないようにする
    suppressClick.current = true
    setTimeout(() => { suppressClick.current = false }, 350)
    if (active.over !== active.index) {
      const next = [...items]
      const [moved] = next.splice(active.index, 1)
      next.splice(active.over, 0, moved)
      onReorder(next)
    }
  }

  function shiftFor(i) {
    if (!drag || i === drag.index) return 0
    if (drag.index < i && i <= drag.over) return -drag.size
    if (drag.over <= i && i < drag.index) return drag.size
    return 0
  }

  return items.map((item, index) => {
    const lifted = drag?.index === index
    return (
      <div key={getKey(item)} ref={el => { wrapRefs.current[index] = el }}
        className={hint && index === 0 ? 'lift-hint' : undefined}
        onAnimationEnd={event => { if (event.animationName === 'liftHint') dismissHint() }}
        onPointerDown={event => onPointerDown(event, index)}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onContextMenu={event => { if (press.current || dragRef.current) event.preventDefault() }}
        onClickCapture={event => { if (suppressClick.current) { event.stopPropagation(); event.preventDefault() } }}
        style={{
          position: 'relative',
          zIndex: lifted ? 20 : 'auto',
          transform: lifted ? `translateY(${drag.dy}px) scale(1.03)` : `translateY(${shiftFor(index)}px)`,
          transition: lifted ? 'box-shadow 0.2s ease' : 'transform 0.22s ease',
          boxShadow: lifted ? '0 12px 28px rgba(0, 0, 0, 0.2)' : 'none',
          borderRadius: '16px',
          WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
        }}>
        {renderItem(item, index, { lifted })}
      </div>
    )
  })
}
