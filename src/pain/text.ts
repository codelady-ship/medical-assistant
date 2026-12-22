import type { Lang } from '../i18n/strings'
import { place, type Author, type Feel, type Level, type Part, type Sign } from './pain'

const en = {
  title: 'Where does it hurt?', lead: 'Touch the place on the picture. If the patient cannot speak, a relative can show it for them.',
  front: 'Front', back: 'Back', view: 'Side of the body', right: 'patient’s right', left: 'patient’s left', list: 'Places as a list', chosen: 'Chosen', nothing: 'nothing yet',
  how: 'How strong is the pain?', cannot: 'Cannot say', feel: 'What is it like? (optional)', signs: 'What do you see? (if the patient cannot speak)', note: 'In the patient’s words (optional)', save: 'Save', saved: 'Saved. The doctor will see it on this page.',
  empty: 'Touch a place, or choose what you see', urgent: 'This may be an emergency. Call 103 now, do not wait for an answer here.',
  history: 'Pain notes', none: 'No notes yet.', strengthOpen: 'strength not answered', fillerFirst: 'Choose who is filling this in', filler: 'Who is filling this in?', patient: 'The patient', relative: 'A relative', sureWrong: 'Yes, mark as a mistake', keep: 'No, keep it', wrong: 'This is a mistake', marked: 'marked as a mistake', yourName: 'Your name or who you are to the patient (optional)', place: 'Place', notSaid: 'place not shown',
  who: 'Seen by the patient, the family members added here, a doctor and a nurse you allowed. It only passes on what was said or seen: it is not a diagnosis or a medical pain scale.',
}
type Text = { [K in keyof typeof en]: string }
const az: Text = {
  title: 'Haranız ağrıyır?', lead: 'Şəkildə ağrıyan yerə toxunun. Xəstə danışa bilmirsə, yaxını onun yerinə göstərə bilər.',
  front: 'Ön', back: 'Arxa', view: 'Bədənin tərəfi', right: 'xəstənin sağı', left: 'xəstənin solu', list: 'Yerlər siyahı ilə', chosen: 'Seçilib', nothing: 'hələ heç nə',
  how: 'Ağrı nə qədər güclüdür?', cannot: 'Deyə bilmir', feel: 'Necə ağrıyır? (istəyə görə)', signs: 'Nə görürsünüz? (xəstə danışa bilmirsə)', note: 'Xəstənin öz sözləri ilə (istəyə görə)', save: 'Yadda saxla', saved: 'Saxlanıldı. Həkim bunu bu səhifədə görəcək.',
  empty: 'Ağrıyan yerə toxunun və ya nə gördüyünüzü seçin', urgent: 'Bu, təcili hal ola bilər. İndi 103-ə zəng edin, burada cavab gözləməyin.',
  history: 'Ağrı qeydləri', none: 'Hələ qeyd yoxdur.', strengthOpen: 'gücü qeyd edilməyib', fillerFirst: 'Bunu kimin doldurduğunu seçin', filler: 'Bunu kim doldurur?', patient: 'Xəstə özü', relative: 'Yaxını', sureWrong: 'Bəli, səhv kimi işarələ', keep: 'Xeyr, saxla', wrong: 'Səhv yazılıb', marked: 'səhv kimi işarələnib', yourName: 'Adınız və ya xəstəyə kim olduğunuz (istəyə görə)', place: 'Yer', notSaid: 'yer göstərilməyib',
  who: 'Xəstə, burada əlavə edilmiş yaxınlar, həkim və icazə verdiyiniz tibb bacısı görür. Yalnız deyiləni və görünəni çatdırır: diaqnoz və ya tibbi ağrı şkalası deyil.',
}
export const painText = (l: Lang): Text => (l === 'en' ? en : az)

type Names<K extends string> = Record<Lang, Record<K, string>>
export const LEVELS: Names<`${Level}`> = { az: { 1: 'Az', 2: 'Orta', 3: 'Güclü', 4: 'Dözülməz' }, en: { 1: 'Mild', 2: 'Medium', 3: 'Strong', 4: 'Unbearable' } }
export const FEELS: Names<Feel> = {
  az: { sharp: 'sancır', burning: 'yandırır', pressing: 'sıxır', throbbing: 'döyünür', cramping: 'qıc olur' },
  en: { sharp: 'stabbing', burning: 'burning', pressing: 'pressing', throbbing: 'throbbing', cramping: 'cramping' },
}
export const SIGNS: Names<Sign> = {
  az: { face: 'üzünü turşudur', moan: 'inildəyir', holds: 'bir yeri tutur və ya toxunmağa qoymur', restless: 'narahatdır, yerində dura bilmir' },
  en: { face: 'pulls a face', moan: 'moans', holds: 'holds a place or does not let it be touched', restless: 'is restless' },
}
export const AUTHORS: Names<Author> = { az: { self: 'xəstə özü', relative: 'yaxını', nurse: 'tibb bacısı' }, en: { self: 'the patient', relative: 'a relative', nurse: 'a nurse' } }

const PART: Names<Part> = {
  az: { head: 'baş', neck: 'boyun', chest: 'sinə', upper: 'qarnın yuxarısı', lower: 'qarnın aşağısı', shoulder: 'çiyin', arm: 'qol', hand: 'əl', thigh: 'bud', knee: 'diz', leg: 'baldır', foot: 'ayaq pəncəsi' },
  en: { head: 'head', neck: 'neck', chest: 'chest', upper: 'upper belly', lower: 'lower belly', shoulder: 'shoulder', arm: 'arm', hand: 'hand', thigh: 'thigh', knee: 'knee', leg: 'lower leg', foot: 'foot' },
}
const BACK: Record<Lang, Partial<Record<Part, string>>> = { az: { chest: 'kürək', upper: 'belin yuxarısı', lower: 'belin aşağısı' }, en: { chest: 'upper back', upper: 'middle back', lower: 'lower back' } }
const SIDE = { az: { R: 'sağ ', L: 'sol ' }, en: { R: 'right ', L: 'left ' } }
/** "sol diz (arxa)", "right shoulder" */
export function placeName(l: Lang, k: string): string {
  const p = place(k)
  if (!p) return ''
  const own = p.view === 'back' ? BACK[l][p.part] : undefined
  return (p.side ? SIDE[l][p.side] : '') + (own ?? PART[l][p.part]) + (p.view === 'back' && !own ? (l === 'en' ? ' (back)' : ' (arxa)') : '')
}
