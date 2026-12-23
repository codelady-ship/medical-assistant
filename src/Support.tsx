import { useState } from 'react'
import { useStartOnChange } from './focusHeading'
import { useI18n } from './i18n/I18n'
import { LANG_NAMES, ROLE_TITLES, TOPICS, type Lang, type Topic, type Video } from './supportContent'

export default function Support({ onBack }: { onBack: () => void }) {
  const [topic, setTopic] = useState<Topic | null>(null)
  useStartOnChange(topic?.key ?? null)
  // Subtitle language of the videos: kept apart from the language of the app
  const { lang: app, tx } = useI18n()
  const [lang, setLang] = useState<Lang>(() => { const s = localStorage.getItem('medasist.videoLang'); return s && Object.hasOwn(LANG_NAMES, s) ? s as Lang : app })
  const pickLang = (l: Lang) => { setLang(l); localStorage.setItem('medasist.videoLang', l) }

  if (!topic) {
    return (
      <section>
        <button className="big" onClick={onBack}>{tx('← Geri')}</button>
        <h2>{tx('Dəstək və təlimlər')}</h2>
        <p>{tx('Həkim və psixoloq tövsiyələri — ÜST (WHO), NHS, UNICEF və Qırmızı Xaç/Aypara mənbələrinə əsasən.')}</p>
        <div className="topics">
          {TOPICS.map((t) => (
            <button key={t.key} className="topicbtn" onClick={() => setTopic(t)}>
              <span className="ticon" aria-hidden="true">{t.icon}</span>
              <span>{tx(t.title)}</span>
            </button>
          ))}
        </div>
      </section>
    )
  }

  // Seçilmiş dildə olan videolar əvvəl, qalanları (adətən ingiliscə) altyazı ilə
  const videos = [...topic.videos].sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang))

  return (
    <section>
      <button className="big" onClick={() => setTopic(null)}>{tx('← Mövzular')}</button>
      <h2>{topic.icon} {tx(topic.title)}</h2>
      <p>{tx(topic.intro)}</p>

      {topic.sections.map((s) => (
        <div key={s.role} className={'card section-' + s.role}>
          <h3>{tx(ROLE_TITLES[s.role])}</h3>
          <ul>{s.points.map((p, i) => <li key={i}>{tx(p)}</li>)}</ul>
        </div>
      ))}

      <h3>{tx('Video təlimlər')}</h3>
      <div className="row langrow" role="group" aria-label={tx('Altyazı dili')}>
        <span>{tx('Altyazı dili')}:</span>
        {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
          <button key={l} className={'size' + (l === lang ? ' active' : '')} onClick={() => pickLang(l)}>{tx(LANG_NAMES[l])}</button>
        ))}
      </div>
      {videos.length === 0 && <p className="hint">{tx('Videolar yoxlanılır və tezliklə əlavə olunacaq.')}</p>}
      <div className="videos">
        {videos.map((v) => <VideoCard key={v.id} v={v} lang={lang} />)}
      </div>

      {topic.sources.length > 0 && (
        <>
          <h3>{tx('Mənbələr')}</h3>
          <ul className="sources">
            {topic.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{tx(s.name)}</a></li>)}
          </ul>
        </>
      )}
      <p className="hint">{tx('Bu məlumat ümumi maarifləndirmədir, həkim müayinəsini əvəz etmir.')}</p>
    </section>
  )
}

function VideoCard({ v, lang }: { v: Video; lang: Lang }) {
  const { tx } = useI18n()
  const src = `https://www.youtube-nocookie.com/embed/${v.id}?hl=${lang}&cc_load_policy=1&cc_lang_pref=${lang}&rel=0`
  return (
    <figure className="video card">
      <div className="frame">
        <iframe src={src} title={tx(v.title)} loading="lazy" allowFullScreen
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" />
      </div>
      <figcaption>
        <b>{tx(v.title)}</b><br />
        <span className="msub">{tx(v.channel)} · {tx('dili: {lang}', { lang: tx(LANG_NAMES[v.lang]) })}
          {v.lang !== lang && ` · ${tx('{lang} altyazı (avtomatik tərcümə ola bilər)', { lang: tx(LANG_NAMES[lang]) })}`}</span>
      </figcaption>
    </figure>
  )
}
