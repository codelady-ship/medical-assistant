import { useEffect, useRef, useState } from 'react'
import { useI18n } from './i18n/I18n'

/**
 * Hero (master prompt §04: tünd göy səhnə + mavi/cyan işıq, ağ və konturlu ağ CTA; bənövşəyi/çəhrayı yoxdur — B098).
 * Video: public/hero/hero.mp4 (Medical_Assistant_Hero_Slow.gif-dən) — scroll ilə idarə olunur (həkim və robotun əlləri yaxınlaşır → toxunur → işıq → zoom).
 * Video yoxdursa yalnız ribbon görünür (müvəqqəti boz əllər YOXDUR).
 */
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const seg = (p: number, from: number, to: number) => clamp((p - from) / (to - from))

export default function Hero({ onStart, onHow }: { onStart: () => void; onHow: () => void }) {
  const { t } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [p, setP] = useState(0)
  const [hasVideo, setHasVideo] = useState(false)
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  /* Scroll mövqeyi → videonun vaxtı. Video oynamır: kadr yalnız scroll ilə dəyişir,
     sürəti də scroll sürətinə bərabərdir (sürətli sürüşdür → sürətli, dayan → dayanır, yuxarı → geri).
     Hər kadr açar kadrdır (public/hero/README.txt), ona görə axtarış ani olur; kiçik yumşaltma sıçrayışı aradan qaldırır. */
  /* The sticky top menu must not cover the video: the frame starts below it (--topbar-h). */
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.topbar')
    const el = ref.current
    if (!bar || !el) return
    const set = () => el.style.setProperty('--topbar-h', `${bar.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [])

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
        <video ref={video} className={'hero-video' + (hasVideo ? ' on' : '')} muted playsInline preload="auto"
          aria-hidden="true" onLoadedData={() => setHasVideo(true)} onError={() => setHasVideo(false)}>
          {/* Same framing in both files; phones get the lighter one. A missing file is reported by the last source, a later error by the video. */}
          <source src="/hero/hero-small.mp4" type="video/mp4" media="(max-width: 700px)" />
          <source src="/hero/hero.mp4" type="video/mp4" onError={() => setHasVideo(false)} />
        </video>
        <svg className="hero-ribbon-svg" viewBox="0 0 1440 600" preserveAspectRatio="none" aria-hidden="true" style={{ opacity: hasVideo ? 0.35 : 1 }}>
          <defs>
            <linearGradient id="rib" x1="1" y1="0" x2="0" y2="0">
              <stop offset="40%" stopColor="#006bff" /><stop offset="100%" stopColor="#0099ff" />
            </linearGradient>
            <filter id="ribblur"><feGaussianBlur stdDeviation="18" /></filter>
          </defs>
          <path d="M-60 430 C 260 250, 520 560, 820 360 S 1300 180, 1500 300 L 1500 380 C 1300 270, 1080 430, 840 470 S 300 360, -60 540 Z" fill="url(#rib)" filter="url(#ribblur)" opacity=".9" />
        </svg>
        <div className="hero-shade" aria-hidden="true" />

        <div className="hero-copy" inert={intro === 0} style={{ opacity: intro, transform: `translateY(${-40 * (1 - intro)}px)` }}>
          <p className="eyebrow">{t('hero.eyebrow')}</p>
          <h1 className="display">{t('hero.title1')}<br />{t('hero.title2')}</h1>
          <p className="lead">{t('hero.lead')}</p>
          <div className="hero-ctas">
            <button className="pill light" onClick={onStart}>{t('hero.start')}</button>
            <button className="pill ghost" onClick={onHow}>{t('hero.how')}</button>
          </div>
          <p className="hero-urgent">{t('hero.urgent')} <a href="tel:103">103</a> · {t('hero.childLine')} <a href="tel:116111">116 111</a></p>
        </div>

        {animated && (
          <div className="hero-final" inert={outro <= 0.5} style={{ opacity: outro }}>
            <h2 className="display">{t('hero.final1')}<br />{t('hero.final2')}</h2>
            <button className="pill light" onClick={onStart}>{t('hero.start')}</button>
          </div>
        )}
      </div>
    </section>
  )
}
