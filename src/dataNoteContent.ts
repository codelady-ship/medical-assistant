// #64 One-page data note (AZ/EN): who sees what, where it is stored, how consent is withdrawn,
// how deletion is requested. Plain-language explanation, NOT a legal text: legal review is the
// owner's separate task. Every statement must match what the app actually does today
// (AccessPolicy.java on the server, cloud.ts encrypted backup, server/gemini.mjs AI calls, Alarm.tsx contacts,
// PsychCards.tsx grants/revoke, ResearchConsent, App.tsx DoctorSearch). Demo and server rules differ: say which.
import type { Lang } from './i18n/strings'

export interface NoteSection { id: string; title: string; items: string[] }
export interface DataNote { title: string; intro: string; sections: NoteSection[]; notLegal: string; back: string }

export const DATA_NOTE: Record<Lang, DataNote> = {
  az: {
    title: 'Məlumatlarınız: kim görür, harada saxlanır',
    intro: 'Bu səhifə məlumatlarınızla nə baş verdiyini sadə dildə izah edir. "Bu demoda" indi açdığınız sayta, "Server versiyasında (pilot)" isə pilot üçün hazırlanan serverə aiddir.',
    sections: [
      {
        id: 'who',
        title: 'Kim nəyi görür',
        items: [
          'Bu demoda: hesab sahibi, pasiyentin özü və əlavə etdiyiniz yaxınlar həmin üzvün məlumatını görür.',
          'Bu demoda: həkim rolu həkim ekranını göstərmək üçün uydurma pasiyenti FİN ilə aça bilir. Bu, real razılıq yoxlaması deyil.',
          'Server versiyasında (pilot): həkim yalnız müalicə əlaqəsi və ya pasiyentin razılığı ilə görür. Yaxınlar da yalnız pasiyentin razılığı ilə görür; ailə üzvü olmaq kifayət deyil.',
          'Psixoloq seanslarının qeydləri ayrıca saxlanılır və yalnız pasiyentin açıq razılığı ilə görünür.',
          'Tibb bacısı (demo) yalnız pasiyentin və ya hesab sahibinin icazə verdiyi üzvün dializ və ağrı qeydlərini, dərman siyahısını və verilən dərmanları görür, yeni qeyd əlavə edir.',
          'Verilən dərmanların jurnalını pasiyent, hesab sahibi, icazəli tibb bacısı, demoda həkim və ayrıca icazə ilə psixoloq görür. Digər yaxınlar görmür. Qeydi silmək üçün PIN istənilir (demo imza, SİMA deyil), silinmiş qeyd işarələnmiş halda qalır.',
          'Admin tibbi qeydləri görmür. Admin hesabları, planları, mütəxəssis yoxlamasını və tədqiqat təsdiqlərini idarə edir.',
          'Abunə və ödəniş heç kimə tibbi məlumata giriş vermir.',
          'Tədqiqat: yalnız könüllü qoşulanlar, yalnız qrup cəmi kimi. Kiçik qruplar gizlədilir, ad və FİN göstərilmir.',
        ],
      },
      {
        id: 'where',
        title: 'Harada saxlanır',
        items: [
          'Bu demo: bütün adlar və rəqəmlər uydurmadır (sintetik). Real FİN və ya tibbi məlumat daxil etməyin.',
          'Məlumat bu cihazda, brauzerinizdə saxlanılır.',
          'Serverə şifrəli ehtiyat nüsxə göndərilir. Açar FİN və PIN-dən sizin cihazınızda yaranır; PIN bərpasını qoşmamısınızsa, serverə göndərilmir və server yalnız şifrəli nüsxəni saxlayır.',
          'AI köməkçiləri (AI məsləhət, elmi analiz, AI psixoloq, kamera, fayl oxuma, səsləndirmə, dərman yoxlaması) yazdığınızı və ya göstərdiyinizi cavab almaq üçün serverimizə və xarici AI xidmətinə (Google Gemini) göndərir. Orada şəxsi məlumat yazmayın.',
          'Server versiyasında (pilot): məlumat qorunan bazada saxlanılır. Pasiyent qeydinə hər müraciət (icazə verilən və ya rədd edilən) kim tərəfindən və nə vaxt olduğu ilə audit jurnalına yazılır.',
        ],
      },
      {
        id: 'pin',
        title: 'PIN-i unutsanız',
        items: [
          'PIN bərpasını özünüz qoşursunuz: daxil olandan sonra bu bölmədə e-poçt ünvanınızı yazıb kodla təsdiqləyirsiniz. Funksiya yalnız saytda e-poçt xidməti qoşulanda işləyir.',
          'Qoşanda e-poçt ünvanınız və nüsxənizin açarı serverdə şifrəli saxlanılır, PIN-in bərpa vaxtları da qeyd olunur. Yəni server texniki olaraq nüsxəni aça bilər. Kod göndərmək üçün ünvanınız xarici e-poçt xidmətinə (Resend) verilir; məktubda FİN və tibbi məlumat olmur.',
          'Söndürmək üçün həmin e-poçta gələn kod lazımdır; poçta girişiniz yoxdursa, 7 gündən sonra söndürülür. Söndürəndə ünvan və açar serverdən silinir. Serverdəki nüsxəni silsəniz, saxlamanı yenidən aça bilməyiniz üçün onlar serverdə qalır; istəmirsinizsə, əvvəl PIN bərpasını söndürün.',
        ],
      },
      {
        id: 'withdraw',
        title: 'Razılığı necə geri götürmək olar',
        items: [
          'Psixoloqa və ya həkimə verilən giriş: üzvün səhifəsində "Psixoloji dəstək (məxfi)" bölməsində "Ləğv et" düyməsi (pasiyent öz FİN-i ilə daxil olduqda görünür).',
          'Tibb bacısına verilən icazə: üzvün səhifəsində "Tibb bacısına icazə" bölməsində "İcazəni geri al" düyməsi. Artıq yazılmış qeydlər üzvün profilində qalır.',
          'Yaxını siyahıdan çıxarmaq: üzvün səhifəsində "Təhlükədə xəbər veriləcək yaxınlar" bölməsində "Sil" düyməsi.',
          'Tədqiqatdan çıxmaq: ana səhifədə "Tədqiqatda iştirak" bölməsində işarəni götürün.',
          'Server versiyasında razılıq istənilən vaxt geri götürülür. Yeni giriş dərhal dayanır, çünki razılıq hər sorğuda yenidən yoxlanılır. Artıq baxılmış və ya yüklənmiş nüsxəni geri almaq mümkün deyil.',
        ],
      },
      {
        id: 'delete',
        title: 'Silmə tələbi',
        items: [
          'Bu demoda real məlumat yoxdur. Bu cihazdakı nüsxəni silmək üçün brauzer ayarlarında bu saytın məlumatlarını təmizləyin.',
          'Serverdəki şifrəli nüsxəni özünüz silə bilərsiniz: daxil olun, yuxarıdakı ☁️ işarəsinə basın və bu bölmədəki "Serverdəki nüsxəni sil" düyməsini seçin.',
          'Silmədən sonra serverdə yalnız silinmə qeydi qalır: kodlaşdırılmış nömrə, silmə və yenidən açma vaxtları, PIN-i yoxlamaq üçün kod. O, başqasının və ya başqa qoşulu cihazın nüsxəni yenidən yaratmasının qarşısını alır. Saxlamanı yenidən açmaq üçün həmin PIN və ya PIN bərpası lazımdır. PIN bərpası qoşuludursa, onun qeydi də qalır ("PIN-i unutsanız" bölməsinə baxın).',
          'Pilot hesabını silmək üçün avtomatik düymə hələ yoxdur.',
          'Daxil ola bilmirsinizsə və ya pilot hesabınızı silmək istəyirsinizsə, silmə tələbini bu bölmədəki forma ilə göndərin. Forma yalnız saytda server yaddaşı və e-poçt xidməti qoşulanda görünür. Heç nə avtomatik silinmir: məsul şəxs əvvəl kim olduğunuzu yoxlayır. Qayda hüquqi yoxlamadan sonra rəsmiləşəcək.',
          'Formada e-poçt ünvanınız və tələbin növü serverdə şifrəli saxlanılır; tələb bağlananda, ən geci 180 gündən sonra silinir. Məsul şəxsə Resend ilə gedən bildirişdə yalnız tələbin nömrəsi olur.',
        ],
      },
    ],
    notLegal: 'Bu hüquqi sənəd deyil. Hüquqi mətn ayrıca yoxlanılacaq.',
    back: '← Geri',
  },
  en: {
    title: 'Your data: who sees it, where it is stored',
    intro: 'This page explains in plain words what happens to your data. "In this demo" means the site you have open now; "In the server version (pilot)" means the server being prepared for the pilot.',
    sections: [
      {
        id: 'who',
        title: 'Who sees what',
        items: [
          'In this demo: the account owner, the patient and the close contacts you add see that member\'s data.',
          'In this demo: the doctor role can open a made-up patient by FIN to show the doctor screen. This is not a real consent check.',
          'In the server version (pilot): a doctor sees data only with a treatment relationship or the patient\'s consent. Close contacts also see it only with the patient\'s consent; being a family member is not enough.',
          'Notes from psychologist sessions are kept separately and can be seen only with the patient\'s explicit consent.',
          'A nurse (demo) sees the dialysis records, the pain notes, the medicine list and the medicines given only for a member whose patient or account owner allowed it, and can add entries.',
          'The log of medicines given is seen by the patient, the account owner, an allowed nurse, in the demo a doctor, and a psychologist with a separate permission. Other relatives do not see it. Deleting an entry asks for the PIN (a demo signature, not SİMA), and a deleted entry stays marked.',
          'Admins do not see medical records. Admins manage accounts, plans, specialist checks and study approvals.',
          'A subscription or payment gives no one access to medical data.',
          'Research: only people who opt in, and only as group totals. Small groups are hidden; names and FINs are not shown.',
        ],
      },
      {
        id: 'where',
        title: 'Where it is stored',
        items: [
          'This demo: all names and numbers are made up (synthetic). Do not enter a real FIN or real health data.',
          'Data is stored on this device, in your browser.',
          'An encrypted backup is sent to the server. The key is made from your FIN and PIN on your device. Unless you turn on PIN recovery, it is not sent to the server, and the server stores only the encrypted copy.',
          'The AI helpers (AI advice, evidence search, AI psychologist, camera, file reading, read-aloud, medicine check) send what you type or show to our server and to an external AI service (Google Gemini) to get an answer. Do not type personal details there.',
          'In the server version (pilot): data is kept in a protected database. Every access to a patient record (allowed or refused) is written to an audit log with who and when.',
        ],
      },
      {
        id: 'pin',
        title: 'If you forget your PIN',
        items: [
          'You turn PIN recovery on yourself: after signing in, enter your email address in this section and confirm it with a code. It works only when an email service is connected to the site.',
          'When it is on, your email address and the key of your copy are stored encrypted on the server, together with the times the PIN was reset. This means the server could technically open the copy. To send the code, your address is given to an external email service (Resend); the email contains no FIN and no health data.',
          'Turning it off needs a code sent to that email; if you have lost access to the mailbox, it is turned off after 7 days. When it is off, the address and the key are deleted from the server. If you delete the server copy, they stay on the server so that you can turn saving back on; if you do not want that, turn PIN recovery off first.',
        ],
      },
      {
        id: 'withdraw',
        title: 'How to withdraw consent',
        items: [
          'Access given to a psychologist or doctor: on the member\'s page, in the section "Psixoloji dəstək (məxfi)" (confidential psychological support), press "Ləğv et" (Revoke). This shows when the patient signs in with their own FIN.',
          'Access given to a nurse: on the member\'s page, in the section "Tibb bacısına icazə" (Nurse access), press "İcazəni geri al" (Withdraw). Entries already written stay in the member\'s profile.',
          'Remove a close contact: on the member\'s page, in the section "Təhlükədə xəbər veriləcək yaxınlar" (close contacts to alert), press "Sil" (Remove).',
          'Leave research: on the home page, untick the box in "Tədqiqatda iştirak" (research participation).',
          'In the server version, consent can be withdrawn at any time. New access stops at once, because consent is checked again on every request. A copy that was already viewed or downloaded cannot be taken back.',
        ],
      },
      {
        id: 'delete',
        title: 'Asking for deletion',
        items: [
          'This demo holds no real data. To delete the copy on this device, clear this site\'s data in your browser settings.',
          'You can delete the encrypted copy on the server yourself: sign in, press the ☁️ sign at the top and choose "Delete the server copy" in this section.',
          'After deletion only a deletion record stays on the server: an encoded number, the times of deletion and of turning saving back on, and a code for checking the PIN. It stops someone else or another linked device from creating the copy again. Turning saving back on needs the same PIN or PIN recovery. If PIN recovery is on, its record stays too (see "If you forget your PIN").',
          'There is no automatic button yet to delete a pilot account.',
          'If you cannot sign in, or want a pilot account deleted, send a deletion request with the form in this section. The form shows only when server storage and an email service are connected to the site. Nothing is deleted automatically: the person in charge first checks who you are. The procedure will be set after legal review.',
          'Your email address and the type of request are stored encrypted on the server; they are deleted when the request is closed, after 180 days at the latest. The notice sent to the person in charge through Resend contains only the request number.',
        ],
      },
    ],
    notLegal: 'This is not a legal document. The legal text will be reviewed separately.',
    back: '← Back',
  },
}
