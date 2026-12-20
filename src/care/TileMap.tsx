import { useEffect, useRef, useState } from 'react'
import type { Point } from './places'

/**
 * Small street map on OpenStreetMap tiles (no library). The list next to it holds the same information,
 * so the map is an extra for sight users; markers are still real buttons.
 */
const T = 256, MIN = 6, MAX = 17
const x = (lng: number, z: number) => ((lng + 180) / 360) * T * 2 ** z
const y = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * T * 2 ** z
const back = (px: number, py: number, z: number): Point => [(Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / (T * 2 ** z)))) * 180) / Math.PI, (px / (T * 2 ** z)) * 360 - 180]

export interface Marker { id: string; at: Point; label: string; text: string; tone: 'ok' | 'bad' | 'plain' }

export function TileMap({ center, me, markers, selected, onSelect, onPick, text }: {
  center: Point; me: Point | null; markers: Marker[]; selected: string | null
  onSelect: (id: string) => void; onPick?: (p: Point) => void
  text: { map: string; zoomIn: string; zoomOut: string; me: string }
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number]>([0, 0])
  const [view, setView] = useState({ at: center, z: 13 })
  const [last, setLast] = useState(center)
  if (last !== center) { setLast(center); setView({ at: center, z: view.z }) } // a new starting point recentres the map
  const drag = useRef<{ x: number; y: number; at: Point; moved: boolean } | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const [w, h] = size, { z } = view
  const left = x(view.at[1], z) - w / 2, top = y(view.at[0], z) - h / 2
  const tiles: { k: string; src: string; l: number; t: number }[] = []
  if (w) for (let i = Math.floor(left / T); i * T < left + w; i++) for (let j = Math.floor(top / T); j * T < top + h; j++) {
    if (j < 0 || j >= 2 ** z) continue
    const i2 = ((i % 2 ** z) + 2 ** z) % 2 ** z
    tiles.push({ k: `${z}/${i}/${j}`, src: `https://tile.openstreetmap.org/${z}/${i2}/${j}.png`, l: i * T - left, t: j * T - top })
  }
  const place = (p: Point) => ({ left: x(p[1], z) - left, top: y(p[0], z) - top })
  const zoom = (d: number) => setView((v) => ({ ...v, z: Math.min(MAX, Math.max(MIN, v.z + d)) }))

  return (
    <div className="caremap" role="group" aria-label={text.map}>
      <div ref={box} className="caremap-view"
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button,a')) return; drag.current = { x: e.clientX, y: e.clientY, at: view.at, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x, dy = e.clientY - d.y
          if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true
          if (d.moved) setView({ z, at: back(x(d.at[1], z) - dx, Math.min(T * 2 ** z, Math.max(0, y(d.at[0], z) - dy)), z) })
        }}
        onPointerCancel={() => { drag.current = null }}
        onPointerUp={(e) => {
          const d = drag.current; drag.current = null
          if (!d || d.moved || !onPick) return
          const r = e.currentTarget.getBoundingClientRect()
          onPick(back(left + e.clientX - r.left, top + e.clientY - r.top, z))
        }}>
        {tiles.map((t) => <img key={t.k} src={t.src} alt="" width={T} height={T} draggable={false} style={{ left: t.l, top: t.t }} />)}
        {me && <span className="caremap-me" role="img" aria-label={text.me} style={place(me)} />}
        {markers.map((m) => (
          <button key={m.id} className={`caremap-pin ${m.tone}${m.id === selected ? ' on' : ''}`} aria-label={m.label} aria-pressed={m.id === selected} style={place(m.at)} onClick={() => onSelect(m.id)}>{m.text}</button>
        ))}
      </div>
      <div className="caremap-zoom"><button aria-label={text.zoomIn} disabled={z >= MAX} onClick={() => zoom(1)}>+</button><button aria-label={text.zoomOut} disabled={z <= MIN} onClick={() => zoom(-1)}>−</button></div>
      <a className="caremap-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
    </div>
  )
}
