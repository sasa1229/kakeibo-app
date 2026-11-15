import { useRef, useState } from 'react'

// 写真のどの部分をアイコンにするかを決める画面。指1本で動かし、指2本で広げる・つまむと拡大・縮小できる
const CROP_SIZE = 240
const MIN_SCALE = 0.1
const MAX_SCALE = 12
const clampScale = value => Math.max(MIN_SCALE, Math.min(MAX_SCALE, value))

// 選んだ写真を読み込み、大きすぎる写真は縮めてから切り抜き画面に渡す
export function loadImageForCrop(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reject
    reader.onload = event => {
      const img = new Image()
      img.onerror = reject
      img.onload = () => {
        const scale = Math.min(1, 800 / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve({
          src: canvas.toDataURL('image/jpeg', 0.92),
          initialScale: Math.max(CROP_SIZE / canvas.width, CROP_SIZE / canvas.height),
        })
      }
      img.src = event.target.result
    }
    reader.readAsDataURL(file)
  })
}

const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

export default function ImageCropper({ src, initialScale = 1, shape = 'circle', outSize = 200, title = 'アイコン画像を編集', accent, onCancel, onSave }) {
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [scale, setScale] = useState(initialScale)
  const [saving, setSaving] = useState(false)
  const drag = useRef(null)
  const pinch = useRef(null)
  const radius = shape === 'circle' ? '50%' : '22%'

  const startDrag = point => { drag.current = { x: point.clientX, y: point.clientY, ox: offset.x, oy: offset.y } }
  const moveDrag = point => {
    if (!drag.current) return
    setOffset({ x: drag.current.ox + point.clientX - drag.current.x, y: drag.current.oy + point.clientY - drag.current.y })
  }

  function onTouchStart(event) {
    if (event.touches.length >= 2) {
      drag.current = null
      pinch.current = { distance: distance(event.touches), scale }
    } else {
      startDrag(event.touches[0])
    }
  }
  function onTouchMove(event) {
    if (event.touches.length >= 2 && pinch.current) {
      setScale(clampScale(pinch.current.scale * distance(event.touches) / pinch.current.distance))
    } else if (event.touches.length === 1) {
      moveDrag(event.touches[0])
    }
  }
  function onTouchEnd(event) {
    pinch.current = null
    // 2本指から1本指に戻ったら、残った指でそのまま動かせるようにする
    if (event.touches.length === 1) startDrag(event.touches[0])
    else drag.current = null
  }

  async function save() {
    setSaving(true)
    const img = new Image()
    img.src = src
    await new Promise(resolve => { img.onload = resolve; if (img.complete) resolve() })
    const canvas = document.createElement('canvas')
    canvas.width = outSize
    canvas.height = outSize
    const ctx = canvas.getContext('2d')
    if (shape === 'circle') {
      ctx.beginPath()
      ctx.arc(outSize / 2, outSize / 2, outSize / 2, 0, Math.PI * 2)
      ctx.clip()
    }
    const ratio = outSize / CROP_SIZE
    const width = img.naturalWidth * scale * ratio
    const height = img.naturalHeight * scale * ratio
    ctx.drawImage(img, outSize / 2 + offset.x * ratio - width / 2, outSize / 2 + offset.y * ratio - height / 2, width, height)
    await onSave(canvas.toDataURL('image/jpeg', 0.88))
    setSaving(false)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.88)', zIndex: 500, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div style={{ color: '#fff', fontSize: '15px', fontWeight: '700', marginBottom: '8px' }}>{title}</div>
      <div style={{ fontSize: '15px', color: 'rgba(255,255,255,0.7)', marginBottom: '20px', textAlign: 'center' }}>ずらす・2本指で拡大</div>
      <div
        style={{ width: `${CROP_SIZE}px`, height: `${CROP_SIZE}px`, borderRadius: radius, overflow: 'hidden', position: 'relative', cursor: 'grab', border: `3px solid ${accent}`, touchAction: 'none', flexShrink: 0 }}
        onMouseDown={event => startDrag(event)}
        onMouseMove={event => moveDrag(event)}
        onMouseUp={() => { drag.current = null }}
        onMouseLeave={() => { drag.current = null }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onWheel={event => setScale(value => clampScale(value * (event.deltaY > 0 ? 0.92 : 1.08)))}
      >
        <span aria-hidden="true" className="hint-finger a" style={{ zIndex: 2 }} />
        <span aria-hidden="true" className="hint-finger b" style={{ zIndex: 2 }} />
        <img
          src={src}
          alt=""
          draggable={false}
          style={{ position: 'absolute', top: '50%', left: '50%', transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${scale})`, transformOrigin: 'center', maxWidth: 'none', userSelect: 'none', pointerEvents: 'none' }}
        />
      </div>
      <div style={{ marginTop: '20px', width: `${CROP_SIZE}px`, display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '18px' }}>−</span>
        <input type="range" aria-label="ズーム" min="0.2" max="10" step="0.05" value={scale} onChange={event => setScale(parseFloat(event.target.value))} style={{ flex: 1, accentColor: accent }} />
        <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '18px' }}>＋</span>
      </div>
      <div style={{ display: 'flex', gap: '12px', marginTop: '24px', width: `${CROP_SIZE}px` }}>
        <button onClick={onCancel} style={{ flex: 1, padding: '12px', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '12px', color: '#fff', fontSize: '15px', cursor: 'pointer' }}>
          キャンセル
        </button>
        <button onClick={save} disabled={saving} style={{ flex: 1, padding: '12px', background: accent, border: 'none', borderRadius: '12px', color: '#fff', fontSize: '15px', cursor: saving ? 'default' : 'pointer', fontWeight: '700' }}>
          {saving ? '保存中...' : 'この範囲で決定'}
        </button>
      </div>
    </div>
  )
}
