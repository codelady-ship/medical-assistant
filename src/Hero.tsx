import { useEffect, useRef, useState } from 'react'

/**
 * Hero (DESIGN.md: midnight canvas + pink→iris ribbon + nəhəng Inter başlıq + ağ pill CTA).
 * Video: public/hero/hero.mp4 (Google Flow) — scroll ilə idarə olunur (həkim və robotun əlləri yaxınlaşır → toxunur → işıq → zoom).
 * Video yoxdursa yalnız ribbon görünür (müvəqqəti boz əllər YOXDUR).
 */
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const seg = (p: number, from: number, to: number) => clamp((p - from) / (to - from))

export default function Hero({ onStart, onHow }: { onStart: () => void; onHow: () => void }) {
  const ref = useRef<HTMLElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [p, setP] = useState(0)
  const [hasVideo, setHasVideo] = useState(false)
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = ref.current
        if (!el) return
        const r = el.getBoundingClientRect()
        const np = clamp(-r.top / Math.max(1, r.height - window.innerHeight))
        setP(np)
        const v = video.current
        if (v && hasVideo && !reduced && v.duration) v.currentTime = np * (v.duration - 0.05)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf) }
  }, [hasVideo, reduced])

  const intro = 1 - seg(p, 0.12, 0.32)
  const outro = seg(p, 0.72, 0.9)

  return (
    <section ref={ref} className="hero" style={{ height: hasVideo && !reduced ? '300vh' : '100vh' }}>
      <div className="hero-sticky">
        <video ref={video} className={'hero-video' + (hasVideo ? ' on' : '')} src="/hero/hero.mp4" muted playsInline preload="auto"
          aria-hidden="true" onLoadedData={() => setHasVideo(true)} onError={() => setHasVideo(false)} {...(reduced ? { autoPlay: false } : {})} />
        <svg className="hero-ribbon-svg" viewBox="0 0 1440 600" preserveAspectRatio="none" aria-hidden="true" style={{ opacity: hasVideo ? 0.35 : 1 }}>
          <defs>
            <linearGradient id="rib" x1="1" y1="0" x2="0" y2="0">
              <stop offset="40%" stopColor="#4541fe" /><stop offset="100%" stopColor="#fe0f83" />
            </linearGradient>
            <filter id="ribblur"><feGaussianBlur stdDeviation="18" /></filter>
          </defs>
          <path d="M-60 430 C 260 250, 520 560, 820 360 S 1300 180, 1500 300 L 1500 380 C 1300 270, 1080 430, 840 470 S 300 360, -60 540 Z" fill="url(#rib)" filter="url(#ribblur)" opacity=".9" />
        </svg>
        <div className="hero-shade" aria-hidden="true" />

        <div className="hero-copy" style={{ opacity: hasVideo ? intro : 1, transform: `translateY(${hasVideo ? -40 * (1 - intro) : 0}px)` }}>
          <p className="eyebrow">Xərçəng · Hamiləlik · Xroniki xəstəlik · Psixoloji dəstək</p>
          <h1 className="display">Çətin anda<br />tək deyilsiniz.</h1>
          <p className="lead">Həkim, psixoloq və elmi sübuta əsaslanan köməkçi — sizin və ailəniz üçün, gecə-gündüz.</p>
          <div className="hero-ctas">
            <button className="pill light" onClick={onStart}>Kömək al</button>
            <button className="pill ghost" onClick={onHow}>Necə işləyir</button>
          </div>
          <p className="hero-urgent">Təcili hal: <a href="tel:103">103</a> · Uşaq Qaynar Xətti: <a href="tel:116111">116 111</a></p>
        </div>

        {hasVideo && (
          <div className="hero-final" style={{ opacity: outro, pointerEvents: outro > 0.5 ? 'auto' : 'none' }}>
            <h2 className="display">İnsan qayğısı.<br />Maşın dəqiqliyi.</h2>
            <button className="pill light" onClick={onStart}>Kömək al</button>
          </div>
        )}
      </div>
    </section>
  )
}
