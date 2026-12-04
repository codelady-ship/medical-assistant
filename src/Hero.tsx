import { useEffect, useRef, useState } from 'react'

/**
 * Hero (DESIGN.md: midnight canvas + pink→iris ribbon + nəhəng Inter başlıq + ağ pill CTA).
 * Video: public/hero/hero.mp4 (Medical_Assistant_Hero_Slow.gif-dən) — scroll ilə idarə olunur (həkim və robotun əlləri yaxınlaşır → toxunur → işıq → zoom).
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

  /* Scroll mövqeyi → videonun vaxtı. Video oynamır: kadr yalnız scroll ilə dəyişir,
     sürəti də scroll sürətinə bərabərdir (sürətli sürüşdür → sürətli, dayan → dayanır, yuxarı → geri).
     Hər kadr açar kadrdır (public/hero/README.txt), ona görə axtarış ani olur; kiçik yumşaltma sıçrayışı aradan qaldırır. */
  useEffect(() => {
    let raf = 0
    let target = 0
    let shown = -1
    const progress = () => {
      const el = ref.current
      if (!el) return 0
      const r = el.getBoundingClientRect()
      const frameHeight = el.firstElementChild?.clientHeight ?? window.innerHeight
      return clamp(-r.top / Math.max(1, r.height - frameHeight))
    }
    const tick = () => {
      raf = 0
      const v = video.current
      if (!v || !hasVideo || reduced || !v.duration) return
      const goal = target * (v.duration - 0.05)
      if (shown < 0) shown = goal
      const diff = goal - shown
      shown = Math.abs(diff) < 1 / 48 ? goal : shown + diff * 0.35
      if (!v.seeking && Math.abs(v.currentTime - shown) > 1 / 48) v.currentTime = shown
      if (shown !== goal || v.seeking) raf = requestAnimationFrame(tick)
    }
    const onScroll = () => {
      target = progress()
      setP(target)
      if (!raf) raf = requestAnimationFrame(tick)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf) }
  }, [hasVideo, reduced])

  const animated = hasVideo && !reduced
  const intro = animated ? 1 - seg(p, 0.12, 0.32) : 1
  const outro = seg(p, 0.72, 0.9)

  return (
    <section ref={ref} className={animated ? 'hero hero--animated' : 'hero'}>
      <div className="hero-sticky">
        <video ref={video} className={'hero-video' + (hasVideo ? ' on' : '')} src="/hero/hero.mp4" muted playsInline preload="auto"
          aria-hidden="true" onLoadedData={() => setHasVideo(true)} onError={() => setHasVideo(false)} />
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

        <div className="hero-copy" inert={intro === 0} style={{ opacity: intro, transform: `translateY(${-40 * (1 - intro)}px)` }}>
          <p className="eyebrow">Xərçəng · Hamiləlik · Xroniki xəstəlik · Psixoloji dəstək</p>
          <h1 className="display">Çətin anda<br />tək deyilsiniz.</h1>
          <p className="lead">Siz və ailəniz üçün elmi mənbələrə əsaslanan sağlamlıq izahları. Klinik qərarı həkim verir.</p>
          <div className="hero-ctas">
            <button className="pill light" onClick={onStart}>Kömək al</button>
            <button className="pill ghost" onClick={onHow}>Necə işləyir</button>
          </div>
          <p className="hero-urgent">Təcili hal: <a href="tel:103">103</a> · Uşaq Qaynar Xətti: <a href="tel:116111">116 111</a></p>
        </div>

        {animated && (
          <div className="hero-final" inert={outro <= 0.5} style={{ opacity: outro }}>
            <h2 className="display">Elmi sübuta əsaslanan<br />qərar dəstəyi.</h2>
            <button className="pill light" onClick={onStart}>Kömək al</button>
          </div>
        )}
      </div>
    </section>
  )
}
