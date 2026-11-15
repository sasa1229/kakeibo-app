import { useEffect, useRef, useState } from 'react'

// 数字を前の値から新しい値まで、すっと増やす（減らす）。最初は0から。
// スマホで「視差効果を減らす」がオンのときは、動かさずにすぐ出す
export function useCountUp(target, duration = 600) {
  const [value, setValue] = useState(0)
  const shownRef = useRef(0)

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const from = shownRef.current
    const start = performance.now()
    let frame
    const tick = now => {
      const t = reduce ? 1 : Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const next = Math.round(from + (target - from) * eased)
      shownRef.current = next
      setValue(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])

  return value
}
