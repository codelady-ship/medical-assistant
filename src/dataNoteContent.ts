// #64 One-page data note (AZ/EN): who sees what, where it is stored, how consent is withdrawn,
// how deletion is requested. Plain-language explanation, NOT a legal text: legal review is the
// owner's separate task. Every statement must match what the app actually does today
// (AccessPolicy.java on the server, cloud.ts encrypted backup, Alarm.tsx contacts, ResearchConsent).
import type { Lang } from './i18n/strings'

export interface NoteSection { id: string; title: string; items: string[] }
export interface DataNote { title: string; intro: string; sections: NoteSection[]; notLegal: string; back: string }

export const DATA_NOTE: Record<Lang, DataNote> = {
  az: {
    title: 'Məlumatlarınız: kim görür, harada saxlanır',
    intro: 'Bu səhifə məlumatlarınızla nə baş verdiyini sadə dildə izah edir.',
    sections: [
      {
        id: 'who',
        title: 'Kim nəyi görür',
        items: [
          'Ailə: hesab sahibi, pasiyentin özü və sizin əlavə etdiyiniz yaxınlar həmin üzvün məlumatını görür.',
          'Həkim: yalnız müalicə əlaqəsi olduqda və ya pasiyent razılıq verdikdə görür, həm də yalnız razılıq verilən hissəni.',
          'Psixoloji qeydlər ayrıca saxlanılır. Onları yalnız pasiyentin açıq razılığı ilə görmək olar; həkim əlaqəsi bunun üçün kifayət deyil.',
          'Admin tibbi qeydləri görmür. Admin yalnız planları, mütəxəssis yoxlamasını və sistem ayarlarını idarə edir.',
          'Abunə və ödəniş heç kimə tibbi məlumata giriş vermir.',
          'Tədqiqat: yalnız könüllü qoşulanlar, yalnız anonim say kimi; ad və FİN göstərilmir.',
        ],
      },
      {
        id: 'where',
        title: 'Harada saxlanır',
        items: [
          'Bu demo: bütün adlar və rəqəmlər uydurmadır (sintetik). Real FİN və ya tibbi məlumat daxil etməyin.',
          'Məlumat əvvəlcə bu cihazda, brauzerinizdə saxlanılır.',
          'Serverə yalnız şifrəli ehtiyat nüsxə gedir. Açar FİN və PIN-dən yalnız sizin cihazınızda yaranır, server onu aça bilmir.',
          'Server versiyasında (pilot) məlumat qorunan bazada saxlanılır və hər baxış kimin, nə vaxt baxdığı ilə audit jurnalına yazılır.',
        ],
      },
      {
        id: 'withdraw',
        title: 'Razılığı necə geri götürmək olar',
        items: [
          'Yaxını siyahıdan çıxarmaq: üzvün səhifəsində "Təhlükədə xəbər veriləcək yaxınlar" bölməsində "Sil" düyməsi.',
          'Tədqiqatdan çıxmaq: ana səhifədə "Tədqiqatda iştirak" bölməsində işarəni götürün.',
          'Server versiyasında həkimə və ya yaxına verilən razılıq istənilən vaxt geri götürülür. Giriş dərhal dayanır, çünki razılıq hər sorğuda yenidən yoxlanılır.',
        ],
      },
      {
        id: 'delete',
        title: 'Silmə tələbi',
        items: [
          'Bu cihazdakı nüsxəni silmək üçün brauzer ayarlarında bu saytın məlumatlarını təmizləyin.',
          'Serverdəki şifrəli nüsxənin və pilot hesabının silinməsi üçün xidmət operatoruna yazılı tələb göndərilir.',
          'Demoda silmə üçün avtomatik düymə hələ yoxdur. Qayda hüquqi yoxlamadan sonra rəsmiləşəcək.',
        ],
      },
    ],
    notLegal: 'Bu hüquqi sənəd deyil. Hüquqi mətn ayrıca yoxlanılacaq.',
    back: '← Geri',
  },
  en: {
    title: 'Your data: who sees it, where it is stored',
    intro: 'This page explains in plain words what happens to your data.',
    sections: [
      {
        id: 'who',
        title: 'Who sees what',
        items: [
          'Family: the account owner, the patient and the close contacts you add see that member\'s data.',
          'Doctor: sees it only with a treatment relationship or the patient\'s consent, and only the part that was consented to.',
          'Mental health notes are kept separately. They can be seen only with the patient\'s explicit consent; a doctor relationship is not enough.',
          'Admins do not see medical records. Admins only manage plans, specialist checks and system settings.',
          'A subscription or payment gives no one access to medical data.',
          'Research: only people who opt in, and only as anonymous counts; names and FINs are not shown.',
        ],
      },
      {
        id: 'where',
        title: 'Where it is stored',
        items: [
          'This demo: all names and numbers are made up (synthetic). Do not enter a real FIN or real health data.',
          'Data is stored first on this device, in your browser.',
          'Only an encrypted backup goes to the server. The key is made from your FIN and PIN on your device only; the server cannot open it.',
          'In the server version (pilot), data is kept in a protected database and every view is written to an audit log with who looked and when.',
        ],
      },
      {
        id: 'withdraw',
        title: 'How to withdraw consent',
        items: [
          'Remove a close contact: on the member\'s page, in the section "Təhlükədə xəbər veriləcək yaxınlar" (close contacts to alert), press "Sil" (Remove).',
          'Leave research: on the home page, untick the box in "Tədqiqatda iştirak" (research participation).',
          'In the server version, consent given to a doctor or a contact can be withdrawn at any time. Access stops at once, because consent is checked again on every request.',
        ],
      },
      {
        id: 'delete',
        title: 'Asking for deletion',
        items: [
          'To delete the copy on this device, clear this site\'s data in your browser settings.',
          'To delete the encrypted copy on the server and your pilot account, send a written request to the service operator.',
          'The demo has no automatic delete button yet. The procedure will be set after legal review.',
        ],
      },
    ],
    notLegal: 'This is not a legal document. The legal text will be reviewed separately.',
    back: '← Back',
  },
}
