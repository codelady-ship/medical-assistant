import { useI18n } from './i18n/I18n'
import { useEffect, useState } from 'react'

type BIP = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

/** "Telefona yüklə": Android/Chrome-da birbaşa quraşdırma; iPhone-da Safari "Paylaş → Əsas ekrana əlavə et" göstərişi */
export function InstallButton() {
  const { tx } = useI18n()
  const [evt, setEvt] = useState<BIP | null>(null)
  const [ios, setIos] = useState(false)
  const [hide, setHide] = useState(() => localStorage.getItem('medasist.installHidden') === '1')
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BIP) }
    window.addEventListener('beforeinstallprompt', h)
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent))
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])
  if (standalone || hide || (!evt && !ios)) return null
  const close = () => { setHide(true); localStorage.setItem('medasist.installHidden', '1') }
  return (
    <div className="card install" role="dialog" aria-label={tx('Tətbiqi telefona yüklə')}>
      {evt
        ? <button className="primary big" onClick={async () => { await evt.prompt(); setEvt(null) }}>{tx('📱 Telefona yüklə')}</button>
        : <p>{tx('📱 Telefona yükləmək üçün: Safari-də')} <b>{tx('Paylaş')}</b> ⬆️ → <b>{tx('“Əsas ekrana əlavə et”')}</b></p>}
      <button onClick={close}>{tx('Bağla')}</button>
    </div>
  )
}
