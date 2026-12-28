import {
  getMacroErasForSpan,
  haversineKm,
  type HexSiteId,
  type MacroEraId
} from './hexAtlasData';
import type {StoryScript} from './hexStoryScripts';

export interface WorldlineNode {
  id: string;
  title: string;
  /** Astronomical year (ADR-003) */
  year: number;
  dateLabel: string;
  lat: number;
  lon: number;
  /** Optional link to a vertical Place Strata for 1-click Pivot Navigation */
  placeId?: HexSiteId;
  /** Optional Level-3 Deep Dive into StoryDirector */
  storyId?: StoryScript['id'];
  summary: string;
  isIllustrativeRoute?: boolean;
}

export interface WorldlineRecord {
  id:
    | 'khalid-ibn-al-walid'
    | 'unification-trail'
    | 'amr-ibn-al-as'
    | 'abd-al-rahman-al-dakhil'
    | 'muhammad-ibn-al-qasim'
    | 'qutayba-ibn-muslim';
  name: string;
  subtitle: string;
  kind: 'person' | 'campaign';
  /** Spatial framing hint: Arabia core vs. Old-World continental span (ADR-016 §2.8) */
  scope?: 'arabia' | 'continental';
  spanYears: readonly [number, number];
  spanLabel: string;
  accentColor: string;
  /** Optional boundary year if this worldline crosses two Macro Eras */
  eraBoundaryYear?: number;
  eraBoundaryLabel?: string;
  nodes: readonly WorldlineNode[];
}

export const HEX_WORLDLINES: readonly WorldlineRecord[] = [
  {
    id: 'khalid-ibn-al-walid',
    name: 'خط حياة: خالد بن الوليد',
    subtitle: 'من أُحد ومؤتة إلى اليمامة والعراق ثم مسير السماوة واليرموك',
    kind: 'person',
    spanYears: [625, 636],
    spanLabel: '٣ هـ – ١٥ هـ (٦٢٥ – ٦٣٦ م)',
    accentColor: '#e8a849',
    nodes: [
      {
        id: 'kw-uhud',
        title: 'أُحد · المدينة المنورة',
        year: 625,
        dateLabel: '٣ هـ / ٦٢٥ م',
        lat: 24.50,
        lon: 39.61,
        summary: 'بروزه العسكري المبكر في معركة أُحد شمال المدينة، قبل إسلامه عام ٨ هـ والتحاقه بالمدينة المنورة.'
      },
      {
        id: 'kw-mutah',
        title: 'مؤتة · تخوم الشام الجنوبية',
        year: 629,
        dateLabel: '٨ هـ / ٦٢٩ م',
        lat: 31.09,
        lon: 35.70,
        placeId: 'petra',
        summary: 'تسلّم القيادة في أشد لحظات المعركة ونفّذ انسحاباً تكتيكياً منظّماً حفظ الجيش، فلُقّب بسيف الله المسلول.'
      },
      {
        id: 'kw-yamama',
        title: 'حروب الردة · اليمامة',
        year: 632,
        dateLabel: '١١ – ١٢ هـ / ٦٣٢ م',
        lat: 24.16,
        lon: 47.34,
        summary: 'حسم معارك الردة في قلب نجد واليمامة (بُزاخة ثم عقرباء والقضاء على مسيلمة)، فأعاد توحيد الجزيرة.'
      },
      {
        id: 'kw-hirah',
        title: 'جبهة الفرس · الحيرة والفرات',
        year: 633,
        dateLabel: '١٢ – ١٣ هـ / ٦٣٣ م',
        lat: 31.88,
        lon: 44.49,
        summary: 'قاد حملة العراق السفلى (ذات السلاسل، أُليس، الحيرة، عين التمر) ففتح بوابة الفرات في أشهر معدودة.'
      },
      {
        id: 'kw-samawah',
        title: 'مسير السماوة المستحيل',
        year: 634,
        dateLabel: '١٣ هـ / ٦٣٤ م',
        lat: 31.22,
        lon: 41.35,
        storyId: 'khalid-desert-march',
        isIllustrativeRoute: true,
        summary: 'عبور مفازة السماوة القاحلة في ١٨ يوماً من العراق إلى الشام؛ يمكنك الغوص هنا إلى الحكاية التفاعلية الكاملة.'
      },
      {
        id: 'kw-yarmouk',
        title: 'جبهة البيزنطيين · اليرموك والشام',
        year: 636,
        dateLabel: '١٥ هـ / ٦٣٦ م',
        lat: 32.02,
        lon: 36.25,
        summary: 'توحيد جيوش الشام وخوض معركة اليرموك الحاسمة التي غيّرت خريطة المشرق.'
      }
    ]
  },
  {
    id: 'unification-trail',
    name: 'مسار التوحيد · عابر لطبقتين',
    subtitle: 'من استرداد الرياض ١٩٠٢ إلى إعلان المملكة العربية السعودية ١٩٣٢',
    kind: 'campaign',
    spanYears: [1902, 1932],
    spanLabel: '١٩٠٢ – ١٩٣٢ م (عابر لطبقتين)',
    accentColor: '#46c297',
    eraBoundaryYear: 1932,
    eraBoundaryLabel: 'فاصل الطبقة · إعلان المملكة ١٩٣٢ م',
    nodes: [
      {
        id: 'ut-riyadh',
        title: 'استرداد الرياض',
        year: 1902,
        dateLabel: '١٩٠٢ م',
        lat: 24.63,
        lon: 46.71,
        summary: 'نقطة الانطلاق التاريخية للملك عبدالعزيز من قلب نجد وبداية مسيرة التوحيد.'
      },
      {
        id: 'ut-qassim',
        title: 'توحيد القصيم',
        year: 1904,
        dateLabel: '١٩٠٤ – ١٩٠٦ م',
        lat: 26.33,
        lon: 43.97,
        summary: 'تثبيت المحور الأوسط للجزيرة وربط نجد بطرق القوافل الشمالية.'
      },
      {
        id: 'ut-ahsa',
        title: 'ضم الأحساء والمنفذ الشرقي',
        year: 1913,
        dateLabel: '١٩١٣ م',
        lat: 25.38,
        lon: 49.59,
        summary: 'تأمين الواحة الشرقية والميناء البحري على الخليج العربي.'
      },
      {
        id: 'ut-hail',
        title: 'توحيد حائل وشمال الجزيرة',
        year: 1921,
        dateLabel: '١٩٢١ م',
        lat: 27.52,
        lon: 41.69,
        placeId: 'hegra',
        summary: 'اكتمال الجبهة الشمالية وربطها بممرات العلا والحِجر وتبوك.'
      },
      {
        id: 'ut-hijaz',
        title: 'توحيد الحجاز ومكة وجدة',
        year: 1925,
        dateLabel: '١٩٢٤ – ١٩٢٥ م',
        lat: 21.42,
        lon: 39.83,
        summary: 'انضمام الحرمين الشريفين وساحل البحر الأحمر وتكامل شطري الجزيرة.'
      },
      {
        id: 'ut-kingdom',
        title: 'إعلان المملكة العربية السعودية',
        year: 1932,
        dateLabel: '١٩٣٢ م · فاصل الطبقة',
        lat: 24.71,
        lon: 46.67,
        summary: 'لحظة العبور من طبقة «الدولة السعودية والتوحيد» إلى طبقة «المملكة المعاصرة» في ٢٣ سبتمبر ١٩٣٢.'
      }
    ]
  },
  {
    id: 'amr-ibn-al-as',
    name: 'خط حياة: عمرو بن العاص',
    subtitle: 'من المدينة المنورة عبر الشام وسيناء إلى الفسطاط والإسكندرية وبرقة',
    kind: 'person',
    scope: 'continental',
    spanYears: [634, 643],
    spanLabel: '١٣ هـ – ٢٢ هـ (٦٣٤ – ٦٤٣ م)',
    accentColor: '#38bdf8',
    nodes: [
      {
        id: 'aa-madinah',
        title: 'المدينة المنورة · الانطلاقة',
        year: 634,
        dateLabel: '١٣ هـ / ٦٣٤ م',
        lat: 24.47,
        lon: 39.61,
        placeId: 'madinah',
        summary: 'انطلاقه من المدينة المنورة بتكليف الخلافة الراشدة على رأس أحد جيوش الفتح المتجهة شمالاً نحو الشام ثم مصر.'
      },
      {
        id: 'aa-gaza',
        title: 'تخوم الشام · غزة',
        year: 639,
        dateLabel: '١٨ هـ / ٦٣٩ م',
        lat: 31.50,
        lon: 34.47,
        summary: 'انطلاق عمرو بن العاص بجيشه من جنوب الشام عبر بوابة سيناء نحو مصر.'
      },
      {
        id: 'aa-arish',
        title: 'العريش · بوابة سيناء',
        year: 639,
        dateLabel: '١٨ هـ / ديسمبر ٦٣٩ م',
        lat: 31.13,
        lon: 33.80,
        summary: 'أول محطة داخل حدود مصر الشرقية حيث استقر المسير قبل التوغل غرباً نحو الدلتا.'
      },
      {
        id: 'aa-farama',
        title: 'الفرما (بيلوزيوم)',
        year: 640,
        dateLabel: '١٩ هـ / يناير ٦٤٠ م',
        lat: 31.04,
        lon: 32.55,
        summary: 'سقوط الحصن الشرقي للدلتا بعد حصار دام قرابة شهر، فُتح بعده الطريق نحو النيل.'
      },
      {
        id: 'aa-babylon',
        title: 'حصن بابليون · النيل',
        year: 640,
        dateLabel: '١٩ – ٢٠ هـ / ٦٤٠ – ٦٤١ م',
        lat: 30.01,
        lon: 31.23,
        summary: 'معركة عين شمس ثم حصار حصن بابليون الاستراتيجي على رأس دلتا النيل.'
      },
      {
        id: 'aa-fustat',
        title: 'تأسيس الفسطاط',
        year: 641,
        dateLabel: '٢٠ – ٢١ هـ / ٦٤١ م',
        lat: 30.00,
        lon: 31.23,
        summary: 'تخطيط أول عاصمة إسلامية في مصر وبناء جامع عمرو بن العاص عند موضع فسطاطه.'
      },
      {
        id: 'aa-alexandria',
        title: 'الإسكندرية · المتوسط',
        year: 641,
        dateLabel: '٢٠ – ٢١ هـ / ٦٤١ – ٦٤٢ م',
        lat: 31.20,
        lon: 29.92,
        summary: 'معاهدة الإسكندرية التي أنهت السيادة البيزنطية في مصر وربطتها بالبحر المتوسط.'
      },
      {
        id: 'aa-barqa',
        title: 'برقة · ليبيا',
        year: 643,
        dateLabel: '٢٢ هـ / ٦٤٣ م',
        lat: 32.50,
        lon: 20.90,
        isIllustrativeRoute: true,
        summary: 'تأمين الجناح الغربي لمصر وفتح بوابة شمال أفريقيا نحو المغرب.'
      }
    ]
  },
  {
    id: 'abd-al-rahman-al-dakhil',
    name: 'مسار صقر قريش: عبدالرحمن الداخل',
    subtitle: 'من الجذر القرشي في مكة عبر الشام وشمال أفريقيا إلى قرطبة والأندلس',
    kind: 'person',
    scope: 'continental',
    spanYears: [750, 756],
    spanLabel: '١٣٢ هـ – ١٣٨ هـ (٧٥٠ – ٧٥٦ م)',
    accentColor: '#a78bfa',
    nodes: [
      {
        id: 'ad-makkah-root',
        title: 'مكة المكرمة · الجذر القرشي',
        year: 750,
        dateLabel: 'الجذر الحجازي · قريش',
        lat: 21.42,
        lon: 39.83,
        placeId: 'makkah',
        isIllustrativeRoute: true,
        summary: 'ينحدر من بني أمية من قريش في مكة المكرمة؛ ومن هذا الإرث الحجازي حمل لقب «صقر قريش» من المشرق إلى قرطبة والأندلس.'
      },
      {
        id: 'ad-rusafa',
        title: 'الرصافة · الفرات والشام',
        year: 750,
        dateLabel: '١٣٢ هـ / ٧٥٠ م',
        lat: 35.63,
        lon: 38.76,
        summary: 'نقطة انطلاق عبدالرحمن بن معاوية من بوادي الشام متخفياً بعد سقوط الدولة الأموية.'
      },
      {
        id: 'ad-egypt',
        title: 'مصر · العبور الأول',
        year: 751,
        dateLabel: '١٣٣ هـ / ٧٥١ م',
        lat: 30.05,
        lon: 31.24,
        summary: 'الوصول إلى مصر والانتقال منها غرباً على امتداد سواحل شمال أفريقيا.'
      },
      {
        id: 'ad-kairouan',
        title: 'إفريقية · القيروان',
        year: 752,
        dateLabel: '١٣٤ هـ / ٧٥٢ م',
        lat: 35.68,
        lon: 10.10,
        isIllustrativeRoute: true,
        summary: 'التوقف عند تخوم إفريقية ثم مواصلة المسير غرباً نحو قبائل نفزة وأخواله في المغرب.'
      },
      {
        id: 'ad-sabta',
        title: 'سبتة · مضيق جبل طارق',
        year: 754,
        dateLabel: '١٣٦ – ١٣٧ هـ / ٧٥٤ – ٧٥٥ م',
        lat: 35.89,
        lon: -5.32,
        summary: 'التواصل مع موالي بني أمية في الأندلس والترتيب للعبور البحري شمالاً.'
      },
      {
        id: 'ad-almunecar',
        title: 'المنكب · ساحل الأندلس',
        year: 755,
        dateLabel: '١٣٨ هـ / أغسطس ٧٥٥ م',
        lat: 36.73,
        lon: -3.69,
        isIllustrativeRoute: true,
        summary: 'رسوّ المركب على ساحل غرناطة الجنوبي وبداية التحالفات في جنوب الأندلس.'
      },
      {
        id: 'ad-seville',
        title: 'إشبيلية · حشد الأنصار',
        year: 756,
        dateLabel: '١٣٨ هـ / ربيع ٧٥٦ م',
        lat: 37.39,
        lon: -5.99,
        summary: 'انضمام الجند اليمانية والأنصار قبل الزحف الحاسم على طول الوادي الكبير.'
      },
      {
        id: 'ad-cordoba',
        title: 'قرطبة · إمارة الأندلس',
        year: 756,
        dateLabel: '١٣٨ هـ / مايو ٧٥٦ م',
        lat: 37.88,
        lon: -4.78,
        summary: 'دخول قرطبة وتأسيس الإمارة الأموية في الأندلس، التي استمرت قروناً منارةً للعلم والعمران.'
      }
    ]
  },
  {
    id: 'muhammad-ibn-al-qasim',
    name: 'مسار السند: محمد بن القاسم الثقفي',
    subtitle: 'من الطائف في الحجاز عبر واسط وشيراز ومكران إلى الديبل والملتان في السند',
    kind: 'person',
    scope: 'continental',
    spanYears: [695, 713],
    spanLabel: '٧٥ هـ – ٩٤ هـ (٦٩٥ – ٧١٣ م)',
    accentColor: '#f97316',
    nodes: [
      {
        id: 'mq-taif-origin',
        title: 'الطائف · المولد والمنشأ (ثقيف)',
        year: 695,
        dateLabel: '٧٥ هـ / ٦٩٥ م',
        lat: 21.27,
        lon: 40.42,
        summary: 'وُلد ونشأ في الطائف بالحجاز من قبيلة ثقيف، ومنها انطلق لتولّي قيادة الجبهة الشرقية وفتح حوض السند.'
      },
      {
        id: 'mq-wasit',
        title: 'واسط · التجهيز والانطلاق',
        year: 709,
        dateLabel: '٩٠ هـ / ٧٠٩ م',
        lat: 32.19,
        lon: 46.29,
        summary: 'تكليف محمد بن القاسم الثقفي بقيادة الحملة الشرقية وتجهيز الجند والإمدادات.'
      },
      {
        id: 'mq-shiraz',
        title: 'شيراز · تجميع الحملة',
        year: 710,
        dateLabel: '٩١ هـ / ٧١٠ م',
        lat: 29.59,
        lon: 52.58,
        summary: 'تجمّع فرق الجيش والعتاد في فارس قبل التحرك عبر مكران نحو بحر العرب.'
      },
      {
        id: 'mq-makran',
        title: 'مكران · بلوشستان',
        year: 711,
        dateLabel: '٩٢ هـ / ٧١١ م',
        lat: 26.00,
        lon: 63.05,
        isIllustrativeRoute: true,
        summary: 'اجتياز إقليم مكران الوعر بالتوازي مع إمداد الأسطول البحري الساحلي.'
      },
      {
        id: 'mq-debal',
        title: 'الديبل · مصب السند',
        year: 711,
        dateLabel: '٩٢ هـ / ٧١١ م',
        lat: 24.75,
        lon: 67.52,
        summary: 'فتح ميناء الديبل الساحلي عند دلتا نهر السند ونقطة الارتكاز البحرية للحملة.'
      },
      {
        id: 'mq-nerun',
        title: 'نيرون (حيدر آباد)',
        year: 712,
        dateLabel: '٩٣ هـ / ٧١٢ م',
        lat: 25.39,
        lon: 68.36,
        summary: 'العبور شمالاً داخل وادي السند والتقدّم المنظّم نحو وسط الإقليم.'
      },
      {
        id: 'mq-aror',
        title: 'أرور · عاصمة السند',
        year: 712,
        dateLabel: '٩٣ هـ / ٧١٢ م',
        lat: 27.65,
        lon: 68.93,
        summary: 'السيطرة على أرور (قرب روهري الحديثة) وتثبيت الإدارة المحلية.'
      },
      {
        id: 'mq-multan',
        title: 'الملتان · شمال السند',
        year: 713,
        dateLabel: '٩٤ هـ / ٧١٣ م',
        lat: 30.16,
        lon: 71.52,
        summary: 'أقصى نقطة شمالية للحملة في البنجاب الجنوبي وربط حوض السند بطرق التجارة العالمية.'
      }
    ]
  },
  {
    id: 'qutayba-ibn-muslim',
    name: 'مسار ما وراء النهر: قتيبة بن مسلم الباهلي',
    subtitle: 'من جذور باهلة في قلب نجد عبر خراسان ومرو إلى بخارى وسمرقند وفرغانة',
    kind: 'person',
    scope: 'continental',
    spanYears: [705, 715],
    spanLabel: '٨٦ هـ – ٩٦ هـ (٧٠٥ – ٧١٥ م)',
    accentColor: '#fbbf24',
    nodes: [
      {
        id: 'qm-najd-origin',
        title: 'ديار باهلة · قلب نجد',
        year: 705,
        dateLabel: 'الجذر النجدي · باهلة',
        lat: 24.48,
        lon: 44.38,
        isIllustrativeRoute: true,
        summary: 'ينتمي إلى قبيلة باهلة من قلب نجد في الجزيرة العربية، ومن امتداد الهجرات العربية شرقاً قاد جيوش خراسان إلى بخارى وسمرقند وفرغانة.'
      },
      {
        id: 'qm-merv',
        title: 'مرو · قاعدة خراسان',
        year: 705,
        dateLabel: '٨٦ هـ / ٧٠٥ م',
        lat: 37.66,
        lon: 62.19,
        summary: 'مقر ولاية خراسان وقاعدة انطلاق الحملات السنوية نحو أقاليم ما وراء النهر.'
      },
      {
        id: 'qm-paykand',
        title: 'بيكند · مدينة التجار',
        year: 706,
        dateLabel: '٨٧ هـ / ٧٠٦ م',
        lat: 39.59,
        lon: 64.02,
        summary: 'فتح واحدة من أغنى محطات طريق الحرير غرب بخارى.'
      },
      {
        id: 'qm-bukhara',
        title: 'بخارى · حوض زرافشان',
        year: 709,
        dateLabel: '٩٠ هـ / ٧٠٩ م',
        lat: 39.77,
        lon: 64.42,
        summary: 'استقرار النفوذ في واحة بخارى الكبرى التي غدت لاحقاً من أعظم حواضر العلم.'
      },
      {
        id: 'qm-khwarazm',
        title: 'خوارزم · نهر جيحون',
        year: 712,
        dateLabel: '٩٣ هـ / ٧١٢ م',
        lat: 41.55,
        lon: 60.63,
        isIllustrativeRoute: true,
        summary: 'دخول إقليم خوارزم عند مصب جيحون قبل التوجّه المباشر شرقاً نحو سمرقند.'
      },
      {
        id: 'qm-samarkand',
        title: 'سمرقند · قلب الصغد',
        year: 712,
        dateLabel: '٩٣ هـ / ٧١٢ م',
        lat: 39.65,
        lon: 66.96,
        summary: 'فتح سمرقند بعد حصار طويل، ما فتح بوابة آسيا الوسطى وطريق الحرير.'
      },
      {
        id: 'qm-fergana',
        title: 'فرغانة · تخوم الشرق',
        year: 714,
        dateLabel: '٩٥ – ٩٦ هـ / ٧١٤ – ٧١٥ م',
        lat: 40.38,
        lon: 71.79,
        summary: 'الوصول إلى وادي فرغانة على أقصى التخوم الشرقية لما وراء النهر.'
      }
    ]
  }
];

/** Dynamically compute spanned Macro Eras from astronomical years (ADR-016) */
export function getWorldlineEraIds(wl: WorldlineRecord): MacroEraId[] {
  return getMacroErasForSpan(wl.spanYears[0], wl.spanYears[1]);
}

/** Total geodesic distance along a Worldline up to a given node index */
export function getWorldlineDistanceKm(wl: WorldlineRecord, upToIdx: number): number {
  let total = 0;
  const maxIdx = Math.min(upToIdx, wl.nodes.length - 1);
  for (let i = 0; i < maxIdx; i++) {
    const a = wl.nodes[i];
    const b = wl.nodes[i + 1];
    total += haversineKm([a.lon, a.lat], [b.lon, b.lat]);
  }
  return total;
}
