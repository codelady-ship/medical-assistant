import type { Lang } from '../i18n/strings'

const en = {
  title: 'Find care near you', back: 'Back',
  demo: 'Demo: these places, people, stock and prices are invented. Do not travel to them.',
  urgent: 'Emergency? Call 103 now. Do not search here.',
  where: 'Where should we search?', gps: 'Where I am now', gpsHint: 'this device’s location stays in this browser; if you open the map, OpenStreetMap sees the area shown', mine: 'My address', mineHint: 'choose an area or tap the map',
  area: 'Area', choose: 'Choose an area', locating: 'Finding your location…',
  denied: 'Location is not available. Choose “My address” instead, or allow location in the browser.',
  from: 'Distances are measured from', here: 'your current location', point: 'the point you chose on the map', update: 'Update my location', accuracy: 'accuracy about',
  what: 'What do you need?', doctor: 'Doctor', psychologist: 'Psychologist', pharmacy: 'Pharmacy or medicine',
  language: 'They speak', any: 'Any language', drug: 'Medicine name', drugHint: 'For example: Panadol 500 mg',
  sort: 'Sort by', distance: 'Nearest first', price: 'Lowest price first',
  showMap: 'Show the map', mapNote: 'The map comes from OpenStreetMap, which will see your IP address and the area you view.', map: 'Map', zoomIn: 'Zoom in', zoomOut: 'Zoom out', me: 'Search starts here',
  results: 'Results', none: 'Nothing matches. Try another language or area.',
  in: 'In stock', out: 'Sold out', unknown: 'Not known — call the pharmacy', left: 'left', noPrice: 'price not given', noQty: 'quantity not given', noted: 'Pharmacy confirmed', away: 'km away', call: 'Call',
  askFirst: 'Stock and prices can change. Call before you go. A prescription may be needed; a doctor or pharmacist decides what is right for you.',
  speaks: 'Speaks', straight: 'Straight-line distance',
}
type Text = { [K in keyof typeof en]: string }
const az: Text = {
  title: 'Yaxınlıqda kömək tap', back: 'Geri',
  demo: 'Demo: bu yerlər, şəxslər, stok və qiymətlər uydurmadır. Bu ünvanlara getməyin.',
  urgent: 'Təcili haldır? Dərhal 103-ə zəng edin, burada axtarmayın.',
  where: 'Harada axtaraq?', gps: 'İndi olduğum yer', gpsHint: 'cihazın yeri bu brauzerdə qalır; xəritəni açsanız, OpenStreetMap göstərilən ərazini görür', mine: 'Öz ünvanım', mineHint: 'ərazini seçin və ya xəritəyə toxunun',
  area: 'Ərazi', choose: 'Ərazini seçin', locating: 'Yeriniz müəyyən edilir…',
  denied: 'Yeriniz müəyyən olunmadı. “Öz ünvanım” seçin və ya brauzerdə yer icazəsini verin.',
  from: 'Məsafə buradan ölçülür:', here: 'indi olduğunuz yer', point: 'xəritədə seçdiyiniz nöqtə', update: 'Yerimi yenilə', accuracy: 'dəqiqlik təxminən',
  what: 'Nə axtarırsınız?', doctor: 'Həkim', psychologist: 'Psixoloq', pharmacy: 'Aptek və ya dərman',
  language: 'Danışdığı dil', any: 'İstənilən dil', drug: 'Dərmanın adı', drugHint: 'Məsələn: Panadol 500 mg',
  sort: 'Sıralama', distance: 'Əvvəl ən yaxın', price: 'Əvvəl ən ucuz',
  showMap: 'Xəritəni göstər', mapNote: 'Xəritə OpenStreetMap-dən yüklənir, o, IP ünvanınızı və baxdığınız ərazini görəcək.', map: 'Xəritə', zoomIn: 'Yaxınlaşdır', zoomOut: 'Uzaqlaşdır', me: 'Axtarış buradan başlayır',
  results: 'Nəticələr', none: 'Uyğun nəticə yoxdur. Başqa dil və ya ərazi seçin.',
  in: 'Var', out: 'Bitib', unknown: 'Məlum deyil, aptekə zəng edin', left: 'ədəd qalıb', noPrice: 'qiymət yazılmayıb', noQty: 'miqdar yazılmayıb', noted: 'Aptek təsdiqləyib', away: 'km uzaqda', call: 'Zəng et',
  askFirst: 'Stok və qiymət dəyişə bilər, getməzdən əvvəl zəng edin. Resept lazım ola bilər; sizə nəyin uyğun olduğunu həkim və ya əczaçı deyir.',
  speaks: 'Danışır', straight: 'Düz xətt üzrə məsafə',
}
export const careText = (l: Lang): Text => (l === 'en' ? en : az)
export const LANGUAGES: Record<string, Record<Lang, string>> = { en: { en: 'English', az: 'İngilis' }, az: { en: 'Azerbaijani', az: 'Azərbaycan' }, ru: { en: 'Russian', az: 'Rus' }, tr: { en: 'Turkish', az: 'Türk' } }
