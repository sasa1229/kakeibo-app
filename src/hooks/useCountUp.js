import { useEffect, useState, useRef } from 'react'

export function useCountUp(target, duration = 900) {
  const [value, setValue] = useState(0)
  const prev = useRef(0)

  useEffect(() => {
    const start = prev.current
    const diff = target - start
    if (diff === 0) return
    const startTime = performance.now()

    const tick = (now) => {
      const p = Math.min((now - startTime) / duration, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      setValue(Math.round(start + diff * eased))
      if (p < 1) requestAnimationFrame(tick)
      else { setValue(target); prev.current = target }
    }
    requestAnimationFrame(tick)
  }, [target])

  return value
}
