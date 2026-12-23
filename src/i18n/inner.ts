import { GUIDES } from './guides'
import type { Lang } from './strings'

/**
 * English for the inner screens, looked up by the Azerbaijani text itself when it is shown. Stored data (alerts, notices, history) is never
 * changed: it is translated only on the screen. A text that is not here stays Azerbaijani; e2e/en-screens.spec.ts fails when that happens.
 */
const EN: Record<string, string> = {
  ...GUIDES,
  // shared
  '← Geri': '← Back', 'Geri': 'Back', 'Yadda saxla': 'Save', 'Sil': 'Delete', 'Ləğv et': 'Cancel', 'Bağla': 'Close', 'Tarix': 'Date', 'Qeyd': 'Note', 'Dərman': 'Medicine', 'Miqdar': 'Quantity',
  'Ətraflı bax': 'See details', 'FİN kod 7 simvol olmalıdır': 'A FIN has 7 characters', 'FİN': 'FIN', 'FİN kodu': 'FIN', 'Adı': 'Name', 'Telefon': 'Phone', 'Xəta': 'Something went wrong',
  'normal': 'normal', 'özü': 'patient or family', 'həkim': 'doctor', 'tibb bacısı': 'nurse', 'yox': 'no',
  'Bu bölmə hələlik yalnız azərbaycancadır.': 'This part is only in Azerbaijani for now.',
  // sign-in
  'PIN-kodu daxil edin': 'Enter your PIN', 'Yeni 4 rəqəmli PIN yaradın': 'Create a new 4-digit PIN', 'PIN-i təkrarlayın': 'Repeat the PIN', 'Köhnə PIN-i daxil edin': 'Enter your old PIN',
  'FİN kod 7 simvol olmalıdır (hərf və rəqəm). Məsələn: 7XYZ789': 'A FIN has 7 characters (letters and digits). For example: 7XYZ789',
  'PIN-lər eyni deyil. Yenidən yaradın.': 'The PINs are not the same. Create a new one.', 'Açar hazırlanır…': 'Preparing the key…', 'Serverdən məlumatlar gətirilir…': 'Getting your data from the server…', 'PIN səhvdir': 'Wrong PIN',
  'Dövlət və özəl klinika həkimləri. Pasiyentin məlumatını FİN kodu ilə açırsınız.': 'For doctors in public and private clinics. You open a patient’s data with their FIN.',
  'Pasiyent paylaşdığı seansları FİN kodu ilə görürsünüz.': 'You see the sessions a patient has shared, using their FIN.',
  'Demo tibb bacısı FİN 4NRS004. Yalnız sizə icazə vermiş xəstəni görürsünüz.': 'Demo nurse FIN 4NRS004. You see only patients who have given you permission.',
  'Demo aptek FİN 1APT001. Resepti yalnız pasiyentin QR kodu ilə açırsınız.': 'Demo pharmacy FIN 1APT001. You open a prescription only with the patient’s QR code.',
  'Demo: ailə FİN 7XYZ789, xəstə FİN 5ABC123': 'Demo: family FIN 7XYZ789, patient FIN 5ABC123',
  'Məlumatları geri gətir': 'Restore my data',
  'Məlumatlar köhnə PIN ilə şifrələnib — PIN bərpasını qoşmamısınızsa, onsuz açmaq mümkün deyil.': 'Your data is encrypted with the old PIN. Without it the data cannot be opened, unless you turned on PIN recovery.',
  'Kompüterdə istifadə edin': 'Use it on a computer', 'Telefonda tətbiqə daxil olun': 'Sign in to the app on your phone', 'Bu QR-ı telefonun kamerası ilə oxudun və ya kodu yazın': 'Scan this QR code with the phone’s camera, or type the code',
  'Qoşulma QR kodu': 'QR code for linking', 'Kod hazırlanır…': 'Preparing the code…', 'Qoşulma kodu': 'Linking code',
  'Kod 3 dəqiqə etibarlıdır, sonra avtomatik yenilənir. Məlumat telefondan kompüterə şifrəli ötürülür.': 'The code is valid for 3 minutes, then it renews itself. Data goes from the phone to the computer encrypted.',
  'Tətbiqi telefona yüklə': 'Install the app on your phone', '📱 Telefona yüklə': '📱 Install on your phone',
  '☁️ Bu FİN üçün serverdə məlumatlarınız var ({date}).': '☁️ There is data for this FIN on the server ({date}).', '{n} / {all} rəqəm': '{n} of {all} digits', 'Yuxarıda 💻 Web düyməsinə basın': 'Press 💻 Web at the top',
  '📱 Telefona yükləmək üçün: Safari-də': '📱 To install it: in Safari press', 'Paylaş': 'Share', '“Əsas ekrana əlavə et”': '“Add to Home Screen”',
  // messages of the server (server/*.mjs) and of the file reader
  'AI hələ qoşulmayıb (GEMINI_API_KEY yoxdur).': 'The AI is not connected yet (no GEMINI_API_KEY).', 'Fayl çox böyükdür (maks. ~8 MB)': 'The file is too large (max. ~8 MB)',
  'AI limiti dolub və ya məşğuldur. Bir az sonra yenidən cəhd edin.': 'The AI limit is used up or the AI is busy. Try again a little later.', 'Xidmət cavab vermədi. Bir az sonra yenidən cəhd edin.': 'The service did not answer. Try again a little later.',
  'AI bu suala cavab verə bilmir. Təcili vəziyyətdirsə, dərhal 103-ə zəng edin; digər hallarda həkiminizə müraciət edin.': 'The AI cannot answer this question. If it is an emergency, call 103 at once; otherwise contact your doctor.',
  'Server cavab vermədi': 'The server did not answer', 'Server yaddaşı hələ qoşulmayıb (Upstash Redis)': 'Server storage is not connected yet (Upstash Redis)', 'Serverdəki nüsxə silinib, avtomatik saxlama söndürülüb': 'The server copy is deleted and automatic saving is off',
  'Serverlə əlaqə yoxdur. İnterneti yoxlayın və yenidən cəhd edin.': 'There is no connection to the server. Check the internet and try again.',
  'Serverdə başqa cihazdan yazılmış daha yeni məlumat var. Səhifəni yeniləyib yenidən cəhd edin.': 'The server has newer data written by another device. Reload the page and try again.',
  'Başqa cihaz eyni anda yazır. Yenidən cəhd edin.': 'Another device is writing at the same time. Try again.', 'Çox səhv cəhd. 15 dəqiqə sonra yenidən yoxlayın.': 'Too many wrong attempts. Try again in 15 minutes.', 'Çox səhv cəhd. 15 dəqiqə gözləyin.': 'Too many wrong attempts. Wait 15 minutes.',
  'Ehtiyat nüsxə çox böyükdür': 'The backup copy is too large', 'Bu FİN üçün serverdə ehtiyat nüsxə tapılmadı': 'No backup copy was found on the server for this FIN', 'Kod tapılmadı və ya vaxtı bitib': 'The code was not found or has expired', 'Bu kod artıq istifadə olunub': 'This code has already been used', 'Kodun vaxtı bitdi': 'The code has expired',
  'Faylı oxumaq mümkün olmadı.': 'The file could not be read.', 'Fayl emal edilmədi.': 'The file could not be processed.',
  // family home
  'Normal': 'Normal', 'Diqqət': 'Attention', 'Həkimə müraciət edin': 'Contact a doctor', 'Ölçmə yoxdur': 'No readings yet', 'Abunə yoxdur': 'No subscription', 'Abunəni idarə et': 'Manage subscription', 'Abunə ol (aylıq / illik)': 'Subscribe (monthly / yearly)',
  'aylıq': 'monthly', 'illik': 'yearly', 'Abunə: {plan}, {date} tarixinədək': 'Subscription: {plan}, until {date}',
  'Ailə paneli: xəbərdarlıqlar, təqvim, sənədlər': 'Family panel: alerts, calendar, documents', 'Ailə üzvləri': 'Family members', 'Hələ heç kim əlavə edilməyib.': 'Nobody has been added yet.', '+ Ailə üzvü əlavə et': '+ Add a family member', 'Dializ': 'Dialysis',
  'Ailə üzvü əlavə et': 'Add a family member', 'Adı yazın': 'Enter the name', 'Bu FİN kod artıq əlavə edilib': 'This FIN has already been added', 'Doğum ili (istəyə görə)': 'Year of birth (optional)', 'Xəstəlik': 'Condition', 'Dializ (böyrək çatışmazlığı)': 'Dialysis (kidney failure)',
  'Tədqiqatda iştirak (könüllü)': 'Taking part in research (voluntary)', 'Yalnız anonim say kimi istifadə olunur; istənilən vaxt geri götürə bilərsiniz.': 'Used only as an anonymous count; you can withdraw at any time.',
  // family panel
  'Ailə paneli': 'Family panel', 'Burada yalnız sizə icazə verilmiş ailə üzvləri görünür. Abunə başqasının məlumatına giriş vermir.': 'You see only the family members you are allowed to see. A subscription does not give access to anyone else’s data.',
  'Profil seçimi': 'Choose a profile', 'Hamısı': 'All', '{name} — profilini aç': 'Open the profile of {name}', 'Xəbərdarlıqlar': 'Alerts', 'Xəbərdarlıq yoxdur.': 'No alerts.', 'Təcili': 'Urgent', 'oxunub': 'read', 'Oxudum': 'Mark as read',
  'Ortaq təqvim': 'Shared calendar', 'Qarşıda plan yoxdur.': 'No upcoming plans.', 'Sil: {title}': 'Delete: {title}', 'Plan əlavə et': 'Add a plan', 'Kim üçün': 'For whom', 'Başlıq': 'Title', 'Saat': 'Time', 'Növ': 'Type', 'Təqvimə əlavə et': 'Add to the calendar',
  'dializ': 'dialysis', 'görüş': 'appointment', 'analiz': 'lab test', 'dərman': 'medicine', 'digər': 'other', 'epikriz': 'discharge summary', 'resept': 'prescription', 'sığorta': 'insurance',
  'Ortaq sənədlər': 'Shared documents', 'Sənəd yoxdur.': 'No documents.', 'Sənəd qeydi əlavə et': 'Add a document note', 'Kimin': 'Whose', 'Ad': 'Name', 'Sənədi əlavə et': 'Add the document',
  'Fayl yükləmə server (şifrəli saxlama) qoşulandan sonra əlavə olunacaq; indi yalnız qeyd saxlanır.': 'File upload will be added once the server (encrypted storage) is connected; for now only the note is saved.',
  'Ailə üzvünü seçin': 'Choose a family member', 'Başlıq yazın (ən çox 120 simvol)': 'Enter a title (up to 120 characters)', 'Tarixi düzgün yazın': 'Enter a correct date', 'Saat SS:DD formatında olsun': 'Enter the time as HH:MM', 'Növü seçin': 'Choose a type', 'Sənəd tarixi gələcəkdə ola bilməz': 'The document date cannot be in the future', 'Plan tarixi keçmişdə ola bilməz': 'The plan date cannot be in the past',
  // specialists, appointments and the specialist's own profile
  'Mütəxəssislər': 'Specialists', 'Axtar': 'Search', '🔍 Axtar: ixtisas, ad, xəstəxana (məs. LOR, cərrah, ailə psixoloqu)': '🔍 Search: specialty, name, hospital (e.g. ENT, surgeon, family psychologist)', 'Süzgəc': 'Filter',
  'Həkim və psixoloqlar': 'Doctors and psychologists', 'hamısı': 'all', 'psixoloq': 'psychologist', 'dövlət': 'public', 'özəl': 'private', 'onlayn': 'online', 'oflayn': 'in person', 'Reytinq {v}, {n} rəy': 'Rating {v}, {n} reviews',
  '{n} rəy': '{n} reviews', 'Hələ rəy yoxdur': 'No reviews yet', 'Hələ rəy yoxdur.': 'No reviews yet.', '⚖️ Pulla yuxarı çıxmaq yoxdur. Reytinq yalnız görüşə gəlmiş pasiyentlərin rəyindəndir. AI ilə yaradılmış iş qəbul edilmir.': '⚖️ Nobody can pay to be higher. The rating comes only from reviews by patients who came to an appointment. Work made with AI is not accepted.',
  'Lisenziya yoxlanılıb': 'License checked', 'Lisenziya hələ yoxlanılmayıb': 'License not checked yet', 'Ən yaxın boş vaxt: {at}': 'Next free time: {at}', 'Yaxın 3 həftədə boş vaxt yoxdur': 'No free time in the next 3 weeks',
  'Profilə bax və görüş təyin et': 'See the profile and book', 'Uyğun mütəxəssis tapılmadı.': 'No matching specialist was found.', '← Lent': '← List', 'Demo profil — uydurma şəxs': 'Demo profile: an invented person', 'iş': 'works',
  'reytinq': 'rating', 'rəy': 'reviews', 'Görüş təyin et': 'Book an appointment', 'işlər': 'work', 'rəylər': 'reviews', 'məlumat': 'details', 'Hələ iş paylaşılmayıb.': 'No work has been shared yet.', 'Mütəxəssis təsdiqləyib: real işdir, AI ilə yaradılmayıb, pasiyent razılığı var.': 'The specialist confirms: this is real work, not made with AI, and the patient has agreed.',
  'Mənbəyə keç': 'Open the source', 'Rəyi yalnız bu mütəxəssisdə görüşü olmuş pasiyent yaza bilər (hər görüşə bir rəy). Reytinq yalnız bu rəylərin ortalamasıdır.': 'Only a patient who had an appointment with this specialist can write a review (one per appointment). The rating is just the average of these reviews.',
  'təsdiqlənmiş görüş': 'confirmed appointment', 'Dillər': 'Languages', 'Forma': 'Type of visit', '{n} dəq': '{n} min', 'Təhsil': 'Education', 'İş saatları': 'Working hours', 'Öz profilinizə görüş təyin edə bilməzsiniz.': 'You cannot book an appointment with yourself.',
  'Görüş təsdiqləndi': 'The appointment is confirmed', '{date} saat {time}': '{date} at {time}', 'demo ödəniş': 'demo payment', 'Video görüş linki görüşdən əvvəl göndəriləcək (növbəti mərhələ).': 'The video link will be sent before the appointment (next stage).',
  'Ünvan': 'Address', 'Gün': 'Day', '{n} boş': '{n} free', 'Bu gün boş vaxt yoxdur.': 'No free time on this day.', 'Müraciət səbəbi (qısa)': 'Reason for the visit (short)', '{price} ₼ ödənişi təsdiqləyirəm (demo — real ödəniş hələ qoşulmayıb)': 'I confirm the payment of {price} ₼ (demo: real payment is not connected yet)',
  'Ödə və təsdiqlə': 'Pay and confirm', 'Mənim görüşlərim': 'My appointments', 'Görüşünüz necə keçdi? Rəy yazın': 'How was your appointment? Write a review', 'Ulduz': 'Stars', '{n} ulduz': '{n} stars', 'Rəy': 'Review', 'Rəyi göndər': 'Send the review',
  'Mənim profilim': 'My profile', 'Profili redaktə et': 'Edit the profile', 'Qarşıdakı görüşlər': 'Upcoming appointments', 'Profil şəkli': 'Profile picture', 'Ad, soyad': 'Full name', 'İxtisas': 'Specialty', 'məs. LOR, cərrah, ailə psixoloqu': 'e.g. ENT, surgeon, family psychologist',
  'Lisenziya / diplom №': 'License / diploma no.', 'Xəstəxana / mərkəz': 'Hospital / centre', 'Sektor': 'Sector', 'Qiymət (₼)': 'Price (₼)', 'Görüş müddəti (dəq)': 'Length of a visit (min)', 'İşə başladığınız il': 'Year you started working',
  'Haqqında': 'About', '{day} başlama': '{day} start', '{day} bitmə': '{day} end', 'Lisenziya administrator tərəfindən yoxlanılana qədər profildə "yoxlanılmayıb" görünəcək. Reytinqi siz dəyişə bilməzsiniz — yalnız pasiyent rəyləri.': 'Until an administrator checks the license, the profile shows “not checked”. You cannot change the rating: it comes only from patient reviews.',
  'Şəkil oxunmadı. Fayl zədəli ola bilər — başqa şəkil seçin.': 'The picture could not be read. The file may be damaged. Choose another picture.', 'Qiyməti rəqəmlə yazın (məs. 30 və ya 9.99)': 'Enter the price as a number (e.g. 30 or 9.99)', 'Görüş müddəti ən azı 10 dəqiqə və tam ədəd olmalıdır': 'The length of a visit must be a whole number, at least 10 minutes',
  'İşə başladığınız ili düzgün yazın (1950-ci ildən bu ilə qədər)': 'Enter a correct year you started working (from 1950 to this year)', 'İş saatlarının bitməsi başlamasından sonra olmalıdır': 'Working hours must end after they start',
  'Yalnız JPG, PNG və ya WEBP şəkil': 'Only a JPG, PNG or WEBP picture', 'Bu şəkildə AI generatorunun izi tapıldı (“{mark}”). AI ilə yaradılmış şəkil qəbul edilmir — yalnız real iş.': 'This picture has the mark of an AI generator (“{mark}”). Pictures made with AI are not accepted, only real work.',
  'İş paylaş (post)': 'Share your work (post)', 'Məs. cərrahiyyədən əvvəl/sonra, nəşr, sertifikat. Şəkildə pasiyentin üzü və şəxsi məlumatı olmamalıdır.': 'For example before/after surgery, a publication, a certificate. The picture must not show the patient’s face or personal data.',
  'Önbaxış': 'Preview', 'Şəkil seç': 'Choose a picture', 'İl': 'Year', 'Link (istəyə görə, məs. PubMed)': 'Link (optional, e.g. PubMed)', 'Təsvir': 'Description', 'Qısa təsvir': 'Short description', 'Təsdiqləyirəm: bu mənim real işimdir, AI ilə yaradılmayıb və ya dəyişdirilməyib, pasiyentin yazılı razılığı var.': 'I confirm: this is my own real work, not made or changed with AI, and the patient has agreed in writing.',
  // alerts
  '🚨 Təhlükəli vəziyyət: {name}': '🚨 Dangerous values: {name}', 'yaxınınız': 'your relative', 'Xəbərim var': 'I have seen this',
  'Bu xəbərdarlığın səbəbi olan seansı tibb bacısı sonra sildi. Səbəb: {reason} · {at}. Narahatlıq qalırsa, həkimə müraciət edin.': 'A nurse later deleted the session behind this alert. Reason: {reason} · {at}. If you are still worried, contact a doctor.',
  'Bu səviyyədə qalsa nəyə səbəb ola bilər:': 'What it can lead to if it stays at this level:', 'Elmi əsasını göstər (30+ məqalə)': 'Show the evidence (30+ articles)',
  'Özünü pis hiss edir': 'Feels unwell', 'DEMO hədd': 'DEMO limit', 'Dializdən əvvəl təzyiq çox yüksəkdir (demo)': 'Blood pressure before dialysis is very high (demo)',
  'İki dializ arasında çox maye yığılması ürəyə əlavə yük salır: təzyiq qalxa, ayaqlarda və ağciyərdə ödem, nəfəs darlığı yarana bilər. Uzun müddət belə qalması ürək-damar ağırlaşmaları riskini artırır.': 'Too much fluid between two dialysis sessions puts extra load on the heart: blood pressure can rise, and swelling in the legs, fluid in the lungs and shortness of breath can appear. If it stays like this for a long time, the risk of heart and blood vessel complications grows.',
  'Dializ xəstəsində uzun müddət yüksək təzyiq insult, ürək çatışmazlığı və ürək əzələsinin qalınlaşması riskini artırır.': 'In a dialysis patient, high blood pressure over a long time raises the risk of stroke, heart failure and thickening of the heart muscle.',
  'Dializ zamanı və ya sonra təzyiqin düşməsi baş gicəllənmə, huşunu itirmə, yıxılma və ürəyə, beynə qan axınının azalmasına səbəb ola bilər.': 'A drop in blood pressure during or after dialysis can cause dizziness, fainting, falls and less blood flow to the heart and brain.',
  'Nəbzin çox sürətli və ya çox yavaş olması ürək ritmi pozğunluğunun əlaməti ola bilər; dializ xəstələrində bu, kalium kimi duzların dəyişməsi ilə əlaqəli ola bilər. EKQ və analiz lazım ola bilər.': 'A very fast or very slow pulse can be a sign of a heart rhythm problem; in dialysis patients it can be linked to changes in salts such as potassium. An ECG and blood tests may be needed.',
  // member page
  'Son vəziyyət: {level}': 'Latest status: {level}', 'Hədd:': 'Limit:', 'İzahlar ümumi tibbi məlumatdır; hədləri və qərarı həkim təyin edir.': 'The explanations are general medical information; the doctor sets the limits and makes the decision.',
  'Bugünkü dializ nəticəsini yaz': 'Enter today’s dialysis result', '↺ Boş xanalara son seansın rəqəmlərini köçür ({date})': '↺ Copy the last session’s numbers into the empty boxes ({date})',
  '{date} seansından köçürülüb (işarəli xanalar). Bu seansda fərqli olanları dəyişin.': 'Copied from the session of {date} (marked boxes). Change what was different this time.', 'Son': 'the last date',
  'Çəki dializdən ƏVVƏL (kq)': 'Weight BEFORE dialysis (kg)', 'Çəki dializdən SONRA (kq)': 'Weight AFTER dialysis (kg)', 'Təzyiq əvvəl — yuxarı': 'Pressure before — upper', 'Təzyiq əvvəl — aşağı': 'Pressure before — lower',
  'Təzyiq sonra — yuxarı': 'Pressure after — upper', 'Təzyiq sonra — aşağı': 'Pressure after — lower', 'Nəbz': 'Pulse', 'Ölçülmüş maye çəkilməsi (L), istəyə bağlı': 'Measured fluid removal (L), optional',
  'Vacib xanaları rəqəmlə doldurun (maye çəkilməsi istəyə bağlıdır)': 'Fill in the required boxes with numbers (fluid removal is optional)', 'Bəzi dəyərlər mümkün aralıqdan kənardır — yazılışı yoxlayın': 'Some values are outside the possible range. Check what you typed',
  'Təzyiqin yuxarı rəqəmi aşağı rəqəmdən böyük olmalıdır': 'The upper pressure number must be higher than the lower one', 'Tarix gələcəkdə ola bilməz': 'The date cannot be in the future', 'Maye çəkilməsini yalnız rəqəmlə yazın (məs. 2,1) və ya boş saxlayın': 'Enter the fluid removal as a number only (e.g. 2.1) or leave it empty',
  'Aparat və ya heyət göstərirsə yazın; çəki fərqindən hesablanmır.': 'Enter it if the machine or the staff shows it; it is not calculated from the weight difference.', 'Çəki fərqi: {kg} kq — bu, ölçülmüş maye çəkilməsi deyil.': 'Weight difference: {kg} kg. This is not the measured fluid removal.',
  'Bu rəqəmlər {date} seansından köçürülüb və dəyişdirilməyib:': 'These numbers were copied from the session of {date} and not changed:', 'Bugünkü seansda da eynidirsə, təsdiqləyin. Deyilsə, həmin xanaları düzəldin.': 'If they are the same today, confirm. If not, correct those boxes.',
  'Bəli, bugünkü seansda da belədir — saxla': 'Yes, it is the same today. Save', '🚨 Təhlükəli nəticə — xəbərdarlıq göndərildi': '🚨 Dangerous result: an alert was sent', 'yaxın əlavə edilməyib': 'no contacts have been added',
  'Kimə: {to}. Onlar FİN kodu ilə daxil olanda ekranlarında görəcəklər (tətbiqdaxili bildiriş).': 'To: {to}. They will see it on their screen when they sign in with their FIN (a notice inside the app).',
  'SMS sandbox rejimində qeyd olundu — demoda real SMS göndərilmir.': 'The SMS was recorded in sandbox mode. The demo sends no real SMS.', 'SMS seçilib, amma yaxınların telefon nömrəsi yoxdur — yalnız tətbiqdaxili bildiriş.': 'SMS is chosen, but the contacts have no phone number. Only the notice inside the app.',
  'SMS göndərilmədi: yalnız tətbiqdaxili bildiriş seçilib.': 'No SMS was sent: only the notice inside the app is chosen.',
  'Tarixçə': 'History', 'Dializ tarixçəsi': 'Dialysis history', 'Çəki əvvəl / sonra': 'Weight before / after', 'Çəki fərqi': 'Weight difference', 'Təzyiq əvvəl': 'Pressure before', 'Təzyiq sonra': 'Pressure after', 'Ölçülmüş maye': 'Measured fluid', 'Yoxlanıb': 'Checked', 'Vəziyyət': 'Status',
  // contacts
  'Təhlükədə xəbər veriləcək yaxınlar': 'Who is told in case of danger', 'Qırmızı siqnal yazılanda bu insanlar FİN kodu ilə daxil olduqda ekranlarında dərhal görəcəklər. Bu, tətbiqdaxili bildirişdir və pulsuzdur.': 'When a red alert is recorded, these people see it on their screen as soon as they sign in with their FIN. It is a notice inside the app and it is free.',
  'SMS ilə də xəbər ver (sandbox: demoda real SMS göndərilmir)': 'Also tell them by SMS (sandbox: the demo sends no real SMS)', 'Kimdir (qızı, oğlu, həyat yoldaşı…)': 'Who they are (daughter, son, spouse…)', '+ Yaxın əlavə et': '+ Add a contact',
  'Ad və qohumluq yazın': 'Enter the name and who they are', 'Telefon nömrəsi düzgün deyil (məs. +994 50 123 45 67)': 'The phone number is not correct (e.g. +994 50 123 45 67)', 'Bu FİN artıq əlavə edilib': 'This FIN has already been added',
  // PHQ-4: the original English questionnaire wording (Kroenke et al., 2009)
  'İşlərə az maraq və ya onlardan az zövq almaq': 'Little interest or pleasure in doing things', 'Özünü kədərli, ruhsuz və ya ümidsiz hiss etmək': 'Feeling down, depressed, or hopeless',
  'Əsəbilik, narahatlıq və ya gərginlik hissi': 'Feeling nervous, anxious or on edge', 'Narahatlığı dayandıra və ya idarə edə bilməmək': 'Not being able to stop or control worrying',
  'Heç vaxt': 'Not at all', 'Bir neçə gün': 'Several days', 'Günlərin yarısından çoxu': 'More than half the days', 'Demək olar hər gün': 'Nearly every day',
  '✓ Yadda saxlanıldı. Sağ olun.': '✓ Saved. Thank you.', 'Əhval yoxlaması (2 həftədə bir)': 'Mood check (every 2 weeks)', 'Son 2 həftədə aşağıdakılar sizi nə qədər tez-tez narahat edib?': 'Over the last 2 weeks, how often have you been bothered by the following problems?',
  'PHQ-4 beynəlxalq skrininq sorğusudur, diaqnoz deyil. Azərbaycan dilinə tərcüməsi hələ rəsmi validasiyadan keçməyib.': 'PHQ-4 is an international screening questionnaire, not a diagnosis. Its Azerbaijani translation has not been formally validated yet.',
  // subscription
  'Profiliniz dayandırılıb — pasiyent məlumatları açılmır. Suallar üçün administratora yazın.': 'Your profile is suspended, so patient data does not open. For questions, write to the administrator.',
  'Aylıq ailə abunəsi': 'Monthly family subscription', 'İllik ailə abunəsi': 'Yearly family subscription', 'ay': 'month', 'il': 'year', 'İstədiyiniz vaxt dayandırın': 'Stop at any time', '2 ay pulsuz — aylıqdan sərfəli': '2 months free: better value than monthly',
  'Ailə abunəsi': 'Family subscription', 'Aktiv: {plan}': 'Active: {plan}', 'Bitmə tarixi:': 'Ends on:', 'Bir abunə ailənin': 'One subscription covers', 'bütün üzvlərini': 'every member',
  'əhatə edir: izləmə, xəbərdarlıqlar, həkimlə paylaşma, dəstək və təlimlər.': 'of the family: tracking, alerts, sharing with the doctor, support and guides.', 'Qiymət təyin edilməyib': 'No price set', 'Uzat': 'Extend', 'Seç': 'Choose',
  'Demo: ödəniş hələ qoşulmayıb, "Seç" dərhal aktivləşdirir.': 'Demo: payment is not connected yet, “Choose” activates it at once.',
  // medical history
  'Tibbi tarixçə (keçmiş xəstəliklər, müalicələr)': 'Medical history (past illnesses and treatment)', 'Pasiyent həkimə deməsə də, burada yazılan hər şey resept yoxlamasında nəzərə alınır.': 'Everything written here is used in the prescription check, even if the patient does not tell the doctor.',
  'Tarixi il-ay kimi yazın (məs. 2025-03); gələcək tarix olmaz': 'Enter the date as year-month (e.g. 2025-03), not in the future', 'Bu dərman artıq siyahıdadır': 'This medicine is already on the list', 'Doğum ilini düzgün yazın (məs. 1950)': 'Enter a correct year of birth (e.g. 1950)',
  'Tarixi yazılmamış seansda siqnal var — bu, son seans ola bilər': 'A session saved without a date has an alert; it may be the latest one',
  'Qeyd yoxdur.': 'No entries.', 'Tarix (il-ay)': 'Date (year-month)', 'Nə olub': 'What happened', 'Orqan (istəyə görə)': 'Organ (optional)', '+ Əlavə et': '+ Add',
  'Hazırda qəbul etdiyi dərmanlar': 'Medicines taken now', 'Yoxdur.': 'None.', '{name} sil': 'Delete {name}', 'Dərman adı': 'Medicine name', '+ Dərman': '+ Medicine',
  'Mədə xorası, müalicə alıb': 'Stomach ulcer, treated', 'mədə': 'stomach',
  // lab reports
  'Laborator analizlər': 'Lab results', 'Şəxsi məlumatlardan təmizlənmiş demo PDF seçin. Göstəriciləri çıxarmaq üçün fayl Gemini-yə göndərilir. Təsdiqlədiyiniz göstəricilər pasiyentin tarixçəsində saxlanılır.': 'Choose a demo PDF with no personal data. The file is sent to Gemini to read the values. The values you confirm are kept in the patient’s history.',
  'Göstəriciləri, vahidləri və referens intervallarını PDF ilə tutuşdurun. Sənəddə tarix və ya laboratoriya göstərilməyibsə, xananı boş saxlayın.': 'Compare the values, units and reference ranges with the PDF. If the document shows no date or laboratory, leave the box empty.',
  'Sənəddəki tarix': 'Date on the document', 'Laboratoriya və ya klinika': 'Laboratory or clinic', 'Göstərici': 'Test', 'Nəticə': 'Result', 'Vahid': 'Unit', 'Referens intervalı': 'Reference range', 'Göstərici {n}': 'Test {n}', 'Sətri çıxar': 'Remove the row', 'Göstərici əlavə et': 'Add a test',
  'Təsdiqlə və saxla': 'Confirm and save', 'Analiz cavabı (PDF, ən çox 3 MB)': 'Lab result (PDF, up to 3 MB)', 'PDF oxunur…': 'Reading the PDF…', 'PDF-i göndər və oxu': 'Send and read the PDF', 'Saxlanmış analiz yoxdur.': 'No saved results.',
  'Tarix göstərilməyib': 'No date shown', 'Yüklənmiş PDF': 'Uploaded PDF', '{n} göstərici': '{n} tests', 'Silməni təsdiqlə': 'Confirm deletion', 'Analizi sil': 'Delete the result', 'Analiz nəticələri': 'Lab result values',
  'PDF faylı 3 MB-dan böyükdür.': 'The PDF is larger than 3 MB.', 'Etibarlı PDF faylı seçin.': 'Choose a valid PDF file.', 'PDF-də göstərici oxunmadı.': 'No values could be read from the PDF.', 'PDF emal edilmədi.': 'The PDF could not be processed.',
  'Hər sətirdə göstəricinin adını və nəticəsini yoxlayın. Oxunmayan sətirləri çıxara bilərsiniz.': 'Check the name and the result in every row. You can remove rows that could not be read.', 'Təsdiqlənmiş nəticələr saxlanıldı.': 'The confirmed results were saved.',
  // prescriptions and pharmacy
  'E-resept': 'E-prescription', 'Reseptlər': 'Prescriptions', 'Qaralama → həkim təsdiqi. İmza': 'Draft → doctor’s approval. The signature is a', '-dur (hüquqi e-imza deyil). Rəsmi e-Resept sistemi yalnız sandbox adapter vasitəsilə.': ' (not a legal e-signature). The official e-Resept system is reached only through a sandbox adapter.',
  'Təsiredici maddə': 'Active ingredient', 'Doza': 'Dose', 'Qəbul rejimi': 'How to take it', 'Müddət (gün)': 'Duration (days)', 'Təkrar': 'Refills', 'Etibarlıdır (tarixədək)': 'Valid until', 'Nəzarətli / psixotrop dərman': 'Controlled / psychotropic medicine', 'Qaralamanı saxla': 'Save the draft',
  'qaralama': 'draft', 'təsdiqlənib': 'approved', 'ləğv edilib': 'cancelled', 'nəzarətli': 'controlled', 'imza': 'signature', 'səbəb': 'reason', 'Təsdiqlə': 'Approve', 'Ləğv səbəbi': 'Reason for cancelling', '{n} əd. · {date}-dək': '{n} pcs · until {date}',
  'Dərmanın adını yazın': 'Enter the medicine', 'Təsiredici maddəni yazın': 'Enter the active ingredient', 'Dozanı yazın': 'Enter the dose', 'Qəbul rejimini yazın': 'Enter how to take it', 'Müddət 1–365 gün olmalıdır': 'The duration must be 1–365 days', 'Miqdar 1–1000 olmalıdır': 'The quantity must be 1–1000',
  'Müddət, miqdar və təkrar tam ədəd olmalıdır': 'The duration, the quantity and the refills must be whole numbers', 'Miqdar 1 və ya daha böyük tam ədəd olmalıdır': 'The quantity must be a whole number, 1 or more',
  'Təkrar 0–12 olmalıdır': 'Refills must be 0–12', 'Etibarlılıq tarixi gələcəkdə və 1 il içində olmalıdır': 'The valid-until date must be in the future and within 1 year', 'Yalnız resepti yazan həkim təsdiqləyə bilər': 'Only the doctor who wrote the prescription can approve it',
  'Nəzarətli dərman qaydaları (maksimum müddət) təyin edilməyib — təsdiq mümkün deyil': 'The rules for controlled medicines (longest duration) are not set, so it cannot be approved', 'Yalnız resepti yazan həkim ləğv edə bilər': 'Only the doctor who wrote the prescription can cancel it',
  'Yalnız təsdiqlənmiş resept ləğv olunur': 'Only an approved prescription can be cancelled', 'Səbəb yazın': 'Enter a reason',
  'Yeni QR yarat': 'Make a new QR code', 'Aptek üçün QR yarat': 'Make a QR code for the pharmacy', 'Resept QR kodu — yalnız aptekdə oxunur, daxilində şəxsi məlumat yoxdur': 'Prescription QR code: read only at a pharmacy, holds no personal data', 'Kod:': 'Code:', '{date}-dək': 'until {date}', 'Verilib:': 'Dispensed:',
  'QR yalnız təsdiqlənmiş reseptə verilir': 'A QR code is made only for an approved prescription', 'Reseptin müddəti bitib': 'The prescription has expired',
  'Dərman tapılmır? Aptekdən sorğu': 'Cannot find a medicine? Ask a pharmacy', 'Yalnız yoxlanmış apteklər. Stok "var" yalnız aptek son 24 saatda təsdiqləyibsə göstərilir. Qiymət müqayisəsi deyil.': 'Checked pharmacies only. “In stock” is shown only if the pharmacy confirmed it in the last 24 hours. This is not a price comparison.',
  'Aptek': 'Pharmacy', 'Sorğu göndər': 'Send the request', 'Dərman sorğularım': 'My medicine requests', 'sorğu göndərilib': 'request sent', 'aptek qəbul etdi': 'accepted by the pharmacy', 'yoldadır': 'on its way', 'aptekdə hazırdır': 'ready at the pharmacy', 'aptek imtina etdi': 'refused by the pharmacy',
  // psychology and chronic illness cards
  'Psixoloji dəstək (məxfi)': 'Psychological support (confidential)',
  'Psixoloji qeydləri yalnız siz icazə verdiyiniz psixoloq görür. Verilən dərmanların siyahısını psixoloqun görməsi üçün hər iki icazə lazımdır: giriş və dərmanlar. Həkim yalnız ayrıca icazə ilə və yalnız təhlükəsizlik məlumatını görür. Ailə üzvləri görmür.': 'Only a psychologist you allow sees the psychology notes. To see the list of medicines given, the psychologist needs both permissions: access and medicines. A doctor sees only the safety information, and only with a separate permission. Family members do not see any of it.',
  'Mütəxəssisin FİN kodu': 'The specialist’s FIN', 'Psixoloqa giriş ver': 'Give a psychologist access', 'Psixoloqa verilən dərmanları göstər': 'Show a psychologist the medicines given', 'Həkimə təhlükəsizlik məlumatı ver': 'Give a doctor the safety information', 'Verilmiş icazələr': 'Permissions given',
  'psixoloji qeydlər': 'psychology notes', 'verilən dərmanlar': 'medicines given', 'təhlükəsizlik məlumatı': 'safety information', 'Paylaşılan psixoloji qeydlər': 'Shared psychology notes', 'Ev tapşırıqlarım': 'My homework', 'edildi ({date})': 'done ({date})', 'Edildi': 'Done',
  'Şəxsi (yalnız müəllif)': 'Private (author only)', 'Pasiyentlə paylaşılan xülasə': 'Summary shared with the patient', 'Həkim üçün təhlükəsizlik məlumatı': 'Safety information for the doctor',
  'Bu FİN ilə təsdiqli mütəxəssis tapılmadı': 'No approved specialist was found with this FIN', 'Psixoloji qeydlər yalnız psixoloqla paylaşılır': 'Psychology notes are shared only with a psychologist', 'Bu icazə psixoloq üçündür': 'This permission is for a psychologist', 'Təhlükəsizlik məlumatı yalnız həkimlə paylaşılır': 'Safety information is shared only with a doctor',
  'Xroniki xəstəlik izləmə': 'Chronic illness tracking', 'Şablonlar': 'Templates', 'Son dəyər': 'Latest value', 'məlumat yoxdur': 'no data', 'Hipertoniya': 'Hypertension', 'Diabet': 'Diabetes', 'Ürək xəstəlikləri': 'Heart disease',
  'Sistolik təzyiq': 'Systolic pressure', 'Diastolik təzyiq': 'Diastolic pressure', 'Çəki': 'Weight', 'Qan şəkəri': 'Blood sugar', '/dəq': '/min', 'kq': 'kg',
  'Risk kalkulyatorları ({list}) söndürülüb: bu populyasiya üçün validasiya və model reyestrində (#19) təsdiq yoxdur. Hədləri həkim təyin edir.': 'Risk calculators ({list}) are off: they are not validated for this population or approved in the model register (#19). The doctor sets the limits.',
}

/** Fields people fill in themselves (relation, history): only the demo entries and the usual relations are translated, everything else is shown as typed. */
const TYPED: Record<string, string> = {
  'qızı': 'daughter', 'oğlu': 'son', 'həyat yoldaşı': 'spouse', 'anası': 'mother', 'atası': 'father', 'bacısı': 'sister', 'qardaşı': 'brother', 'nəvəsi': 'grandchild',
  'Mədə xorası, müalicə alıb': 'Stomach ulcer, treated', 'Xroniki böyrək xəstəliyi — hemodializə başlanıb': 'Chronic kidney disease, haemodialysis started', 'mədə': 'stomach', 'böyrək': 'kidney',
  'Dializ seansı (demo)': 'Dialysis session (demo)', 'Nefroloq görüşü (demo)': 'Nephrologist appointment (demo)', 'Aylıq analiz nəticəsi (demo)': 'Monthly lab result (demo)', 'Sintetik nümunə sənəd': 'Synthetic sample document',
  'LOR — qulaq, burun, boğaz': 'ENT: ear, nose and throat', 'Demo Klinika №1': 'Demo Clinic No. 1', 'Bakı (demo ünvan)': 'Baku (demo address)', 'Uşaq və böyüklərdə xroniki sinusit, adenoid, eşitmə problemləri.': 'Chronic sinusitis, adenoids and hearing problems in children and adults.',
  'Tibb Universiteti (demo), LOR rezidenturası': 'Medical University (demo), ENT residency', 'Uşaqlarda adenoid hipertrofiyası: 5 illik müşahidə (demo)': 'Enlarged adenoids in children: 5 years of observation (demo)', 'Endoskopik sinus cərrahiyyəsi təcrübəsi (demo)': 'Experience with endoscopic sinus surgery (demo)',
  'Ailə və uşaq psixoloqu': 'Family and child psychologist', 'Demo Psixoloji Mərkəz': 'Demo Psychology Centre', 'Valideyn–uşaq münasibətləri, doğuşdan sonrakı depressiya, ailə seansları. KDT və sübut əsaslı valideynlik proqramları.': 'Parent–child relationships, postnatal depression, family sessions. CBT and evidence-based parenting programmes.',
  'Psixologiya magistri (demo), KDT sertifikatı': 'Master of Psychology (demo), CBT certificate', 'Yeni valideynlərdə stress: qrup proqramı nəticələri (demo)': 'Stress in new parents: results of a group programme (demo)',
  'Nefroloq — böyrək, dializ': 'Nephrologist: kidneys, dialysis', 'Demo Dializ Mərkəzi': 'Demo Dialysis Centre', 'Sumqayıt (demo ünvan)': 'Sumgait (demo address)', 'Hemodializ xəstələrinin izlənməsi, maye və təzyiq nəzarəti.': 'Follow-up of haemodialysis patients, fluid and blood pressure control.',
  'Tibb Universiteti (demo), nefrologiya': 'Medical University (demo), nephrology', 'Diqqətli idi, hər şeyi izah etdi (demo rəy).': 'Attentive, explained everything (demo review).', 'Növbə bir az gecikdi, amma müalicə kömək etdi (demo rəy).': 'The queue ran a little late, but the treatment helped (demo review).',
  'Valideyn kimi özümü günahkar hiss etmədim, konkret addımlar verdi (demo rəy).': 'I did not feel guilty as a parent, and got concrete steps (demo review).',
}
export const typed = (lang: Lang, text: string) => (lang === 'en' && Object.hasOwn(TYPED, text) ? TYPED[text] : text)

/** Texts built from numbers. The numbers are passed on exactly as they are. */
const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^Çəki iki dializ arasında (-?[\d.]+) kq artıb \(çox maye yığılıb\)$/, (n) => `Weight rose by ${n} kg between two dialysis sessions (too much fluid has built up)`],
  [/^Çəki (-?[\d.]+) kq artıb — maye qəbuluna diqqət$/, (n) => `Weight rose by ${n} kg: watch the fluid intake`],
  [/^Təzyiq yüksəkdir \((əvvəl|sonra): (\d+(?:\.\d+)?)\)$/, (w, n) => `Blood pressure is high (${w === 'əvvəl' ? 'before' : 'after'}: ${n})`],
  [/^Təzyiq aşağıdır \((əvvəl|sonra): (\d+(?:\.\d+)?)\)$/, (w, n) => `Blood pressure is low (${w === 'əvvəl' ? 'before' : 'after'}: ${n})`],
  [/^Nəbz sürətlidir: (\d+(?:\.\d+)?)$/, (n) => `Pulse is fast: ${n}`],
  [/^Nəbz yavaşdır: (\d+(?:\.\d+)?)$/, (n) => `Pulse is slow: ${n}`],
  [/^Həkim həddi v(\d+)$/, (n) => `Doctor’s limit v${n}`],
  [/^Çox səhv cəhd\. (\d+) dəq sonra yenidən yoxlayın\.$/, (n) => `Too many wrong attempts. Try again in ${n} min.`],
  [/^Səhv PIN\. Qalan cəhd: (\d+)$/, (n) => `Wrong PIN. Attempts left: ${n}`],
  [/^Çox sorğu göndərildi\. (\d+) dəqiqə sonra yenidən cəhd edin\. Təcili haldırsa, dərhal 103-ə zəng edin\.$/, (n) => `Too many requests were sent. Try again in ${n} min. If it is an emergency, call 103 at once.`],
  [/^PIN səhvdir \(qalan cəhd: (\d+)\)$/, (n) => `Wrong PIN (attempts left: ${n})`],
  [/^Nəzarətli resept ən çox (\d+) gün etibarlı ola bilər$/, (n) => `A controlled prescription can be valid for at most ${n} days`],
]

function english(text: string): string {
  if (Object.hasOwn(EN, text)) return EN[text]
  for (const [re, f] of PATTERNS) { const m = re.exec(text); if (m) return f(...m.slice(1)) }
  // a stored notice joins several alerts with "; ": translated only when every part is known, never half and half
  const parts = text.split('; ')
  if (parts.length > 1) { const all = parts.map(english); if (all.every((x, i) => x !== parts[i])) return all.join('; ') }
  return text
}

export function inner(lang: Lang, az: string, vars: Record<string, string | number> = {}) {
  return (lang === 'en' ? english(az) : az).replace(/\{(\w+)\}/g, (whole, v: string) => (v in vars ? String(vars[v]) : whole))
}

/** For the coverage test: every key. */
export const INNER_KEYS = Object.keys(EN)
