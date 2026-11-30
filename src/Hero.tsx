import { useEffect, useRef, useState } from 'react'

/**
 * Scroll hero: solda həkim, sağda həkim xalatında robot-assistent.
 * Scroll etdikcə əllər yaxınlaşır → toxunur → toxunma nöqtəsində işıq halqası → zoom.
 * Şəkillər: public/hero/doctor.png və public/hero/robot.png (Google Flow ilə; şəffaf fon).
 * Fayl yoxdursa müvəqqəti SVG əllər görünür.
 */
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const seg = (p: number, from: number, to: number) => clamp((p - from) / (to - from))
const ease = (t: number) => 1 - Math.pow(1 - t, 3)

export default function Hero({ onStart }: { onStart: () => void }) {
  const ref = useRef<HTMLElement>(null)
  const [p, setP] = useState(0)
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    if (reduced) { setP(1); return }
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = ref.current
        if (!el) return
        const r = el.getBoundingClientRect()
        setP(clamp(-r.top / (r.height - window.innerHeight)))
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf) }
  }, [reduced])

  const approach = ease(seg(p, 0, 0.55)) // əllər yaxınlaşır
  const touch = seg(p, 0.5, 0.68) // işıq
  const zoom = ease(seg(p, 0.65, 1)) // zoom
  const gap = 46 - 45 * approach // mərkəzdən məsafə (vw)

  return (
    <section ref={ref} className="hero" style={{ height: reduced ? '100vh' : '320vh' }}>
      <div className="hero-sticky">
        <div className="hero-ribbon" aria-hidden="true" style={{ opacity: 0.35 + 0.4 * touch }} />

        <div className="hero-stage" style={{ transform: `scale(${1 + 1.6 * zoom})`, opacity: 1 - 0.85 * seg(p, 0.85, 1) }}>
          <Figure side="left" src="/hero/doctor.png" alt="Həkim" x={-gap} />
          <Figure side="right" src="/hero/robot.png" alt="Həkim xalatında robot-assistent" x={gap} />
          <div className="spark" aria-hidden="true"
            style={{ opacity: touch, transform: `translate(-50%, -50%) scale(${0.4 + touch * 0.8 + zoom * 1.5})` }} />
        </div>

        <div className="hero-copy" style={{ opacity: 1 - seg(p, 0.08, 0.3) }}>
          <p className="eyebrow">Həkim + süni intellekt</p>
          <h1 className="display">Ailənizin sağlığı<br /><span className="muted">bir toxunuş</span> uzaqlığında</h1>
          <p className="hint-scroll">Aşağı sürüşdürün ↓</p>
        </div>

        <div className="hero-final" style={{ opacity: seg(p, 0.78, 0.95), pointerEvents: p > 0.85 ? 'auto' : 'none' }}>
          <h2 className="display-sm">İnsan qayğısı.<br />Maşın dəqiqliyi.</h2>
          <p>Dializdən hamiləliyə — ailənizin sağlamlığını izləyin, həkimlə paylaşın, 24 saat məsləhət alın.</p>
          <button className="pill light" onClick={onStart}>Başla</button>
        </div>
      </div>
    </section>
  )
}

function Figure({ side, src, alt, x }: { side: 'left' | 'right'; src: string; alt: string; x: number }) {
  const [ok, setOk] = useState(true)
  return (
    <div className={'figure ' + side} style={{ transform: `translateX(${x}vw)` }}>
      {ok
        ? <img src={src} alt={alt} onError={() => setOk(false)} draggable={false} />
        : <PlaceholderArm robot={side === 'right'} label={alt} />}
    </div>
  )
}

/** Müvəqqəti əl: xalat qolu + uzadılmış şəhadət barmağı. Sağ tərəf güzgü kimi çevrilir. */
function PlaceholderArm({ robot, label }: { robot: boolean; label: string }) {
  const skin = robot ? 'url(#metal)' : '#e9b99a'
  return (
    <svg viewBox="0 0 600 240" role="img" aria-label={label} style={robot ? { transform: 'scaleX(-1)' } : undefined}>
      <defs>
        <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f6fa" /><stop offset=".5" stopColor="#aab3c2" /><stop offset="1" stopColor="#6c7584" />
        </linearGradient>
      </defs>
      {/* xalat qolu */}
      <path d="M0 70 L330 92 Q350 120 330 150 L0 175 Z" fill="#ffffff" />
      <rect x="318" y="88" width="22" height="66" rx="8" fill={robot ? '#4541fe' : '#7fb2e5'} />
      {/* ovuc */}
      <path d="M338 96 Q420 90 450 112 Q462 124 448 136 Q420 158 338 150 Z" fill={skin} />
      {/* şəhadət barmağı */}
      <path d="M440 110 L585 116 Q598 120 585 126 L444 132 Z" fill={skin} />
      {/* qatlanmış barmaqlar */}
      <path d="M400 140 Q440 150 446 138" stroke={robot ? '#4b5260' : '#c99478'} strokeWidth="5" fill="none" />
      {robot && <g stroke="#4b5260" strokeWidth="3"><line x1="490" y1="112" x2="490" y2="129" /><line x1="540" y1="114" x2="540" y2="127" /></g>}
    </svg>
  )
}
