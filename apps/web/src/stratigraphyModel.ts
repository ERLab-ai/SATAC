import type {FeatureCollection} from 'geojson';
import type {MapCamera} from './discoveryContext';

export type EraTone = 'deep' | 'caravan' | 'later';

export type EpistemicLayerTag =
  | 'verified_repo_text'
  | 'later_continuity_context'
  | 'geological_deep_context';

export interface SourceReference {
  label: string;
  url?: string;
}

export interface PlaceStratum {
  id: string;
  era_label_ar: string;
  valid_year_start?: number;
  valid_year_end?: number;
  tone: EraTone;
  epistemic_tag: EpistemicLayerTag;
  heading_ar: string;
  body_ar: string;
  source_refs?: SourceReference[];
}

export interface CorridorEchoLayer {
  era_ar: string;
  epistemic_tag: EpistemicLayerTag;
  heading_ar: string;
  body_ar: string;
  source_refs?: SourceReference[];
}

export interface CorridorEcho {
  id: string;
  from_place_id: string;
  to_place_id: string;
  geodesic_km: number;
  h3_corridor_cells?: string[];
  title_ar: string;
  subtitle_ar: string;
  question_prompt_ar: string;
  tone: EraTone;
  midpoint: [number, number];
  camera: MapCamera;
  layers: CorridorEchoLayer[];
}

export interface StratigraphyStation {
  id: 'hima' | 'faw' | 'hegra' | 'petra';
  article_id?: string;
  name_ar: string;
  name_en: string;
  region_ar: string;
  coords: [number, number];
  coords_display: string;
  camera: MapCamera;
  unesco_id: string;
  unesco_url: string;
  lead_ar: string;
  temporal_note_ar: string;
  strata: PlaceStratum[];
  echo_ids: string[];
}

export const EPISTEMIC_META: Record<
  EpistemicLayerTag,
  {label_ar: string; detail_ar: string}
> = {
  verified_repo_text: {
    label_ar: 'نص موثق في السجل',
    detail_ar: 'مستمد من سجل SATAC الموسوعي وملفات التراث العالمي.'
  },
  later_continuity_context: {
    label_ar: 'سياق استمرارية لاحق',
    detail_ar: 'سياق تاريخي يربط الموضع بطبقاته وتحولاته في قرون تالية.'
  },
  geological_deep_context: {
    label_ar: 'سياق جيولوجي عميق',
    detail_ar: 'طبقة جغرافية وبيئية تشرح تشكل الواحة أو الممر قبل العصور التاريخية.'
  }
};

export const OVERVIEW_CAMERA: MapCamera = [40.8, 24.2, 4.3, 0, 0];
export const MOBILE_OVERVIEW_CAMERA: MapCamera = [40.8, 24.2, 3.4, 0, 0];

export function getOverviewCamera(): MapCamera {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 860px)').matches
  ) {
    return MOBILE_OVERVIEW_CAMERA;
  }
  return OVERVIEW_CAMERA;
}

export function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export const STRATIGRAPHY_STATIONS: StratigraphyStation[] = [
  {
    id: 'hima',
    article_id: 'hima',
    name_ar: 'بئر حِمى',
    name_en: 'Hima Cultural Area',
    region_ar: 'نجران · جنوب الجزيرة العربية',
    coords: [44.2, 17.8],
    coords_display: '17.80°N, 44.20°E',
    camera: [44.2, 17.8, 6.2, 0, 0],
    unesco_id: 'UNESCO #1619',
    unesco_url: 'https://whc.unesco.org/en/list/1619/',
    lead_ar:
      'سجلّ صخري مفتوح على بوابة الممر الجنوبي؛ آبارٌ عذبة عبرت بها القوافل، وكتبت على صخورها أجيالٌ متعاقبة بآلاف السنين.',
    temporal_note_ar:
      'موضعٌ أقدم من ذروة القوافل النبطية بآلاف السنين، لكنه ظلّ محطة سقيا وعبور نشطة خلالها.',
    echo_ids: ['corridor-hima-faw'],
    strata: [
      {
        id: 'hima-later',
        era_label_ar: 'العصور الإسلامية والحديثة',
        valid_year_start: 622,
        tone: 'later',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'استمرارية الآبار على درب القوافل والحج اليمني',
        body_ar:
          'لم تنقطع الحياة عند آبار حِمى بانتهاء تجارة البخور الكلاسيكية؛ بل بقيت موارد المياه نقطة التقاء للقبائل والقوافل المتجهة شمالاً نحو نجد والحجاز، وتجاورت الكتابات العربية المبكرة مع النقوش الأقدم على الواجهات الصخرية ذاتها.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #1619', url: 'https://whc.unesco.org/en/list/1619/'}
        ]
      },
      {
        id: 'hima-caravan',
        era_label_ar: 'ذروة القوافل · نحو 1000 ق.م – 500 م',
        valid_year_start: -1000,
        valid_year_end: 500,
        tone: 'caravan',
        epistemic_tag: 'verified_repo_text',
        heading_ar: 'سجلّ المسند والثمودي والآرامي على صخور الممر',
        body_ar:
          'تضم المنطقة الثقافية في حِمى آلاف النقوش الصخرية والكتابات بخطوط متعددة منها المسند والثمودي والنبطي واليوناني والعربي المبكر، تركها المسافرون والجيوش والقوافل العابرة على الطريق القديم بين جنوب الجزيرة وشمالها.',
        source_refs: [
          {label: 'سجل SATAC · ملف حِمى', url: 'https://whc.unesco.org/en/list/1619/'}
        ]
      },
      {
        id: 'hima-deep',
        era_label_ar: 'العمق القديم · نحو 7000 عام',
        valid_year_start: -5000,
        valid_year_end: -1000,
        tone: 'deep',
        epistemic_tag: 'geological_deep_context',
        heading_ar: 'الصخور الرملية ورسوم الصيد في مناخ أرطب',
        body_ar:
          'قبل استقرار مسارات التجارة بقرون طويلة، حفظت المنحدرات الرملية في حِمى رسوماً صخرية للصيد والحيوانات والطقوس، شاهدةً على استيطان بشري مبكر ارتبط بتجدد المياه الجوفية في أحواض جنوب الجزيرة.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #1619', url: 'https://whc.unesco.org/en/list/1619/'}
        ]
      }
    ]
  },
  {
    id: 'faw',
    article_id: 'qaryat_al_faw',
    name_ar: 'قرية الفاو',
    name_en: 'Qaryat al-Faw',
    region_ar: 'حافة طويق والربع الخالي · وسط الجزيرة',
    coords: [45.17, 19.77],
    coords_display: '19.77°N, 45.17°E',
    camera: [45.17, 19.77, 6.2, 0, 0],
    unesco_id: 'UNESCO #1712',
    unesco_url: 'https://whc.unesco.org/en/list/1712/',
    lead_ar:
      'عاصمة مملكة كندة الأولى على عنق زجاجة جغرافي؛ حيث يشقّ وادي الدواسر جرف طويق ليفتح بوابة العبور نحو الخليج والشام.',
    temporal_note_ar:
      'ازدهرت مدينةً وسوقاً على الممر من نحو القرن الرابع ق.م حتى القرن الرابع الميلادي، ثم تحولت تدريجياً إلى سجلّ أثري مطمور بالرمال.',
    echo_ids: ['corridor-hima-faw', 'corridor-faw-hegra'],
    strata: [
      {
        id: 'faw-later',
        era_label_ar: 'ما بعد القرن 4 م حتى الإدراج التراثي',
        valid_year_start: 400,
        tone: 'later',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'انكفاء المدينة تحت الرمال ثم عودتها إلى الذاكرة الأثرية',
        body_ar:
          'مع تبدّل مسارات التجارة الإقليمية وجفاف الموارد، تراجع العمران الحضري في الفاو وغطّت الرمال أسواقها وقصورها قروناً طويلة، قبل أن تكشف الحفريات الحديثة عن طبقات عمرانية وفنية غير مسبوقة في قلب الجزيرة.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #1712', url: 'https://whc.unesco.org/en/list/1712/'}
        ]
      },
      {
        id: 'faw-caravan',
        era_label_ar: 'ذروة كندة والقوافل · ق 4 ق.م – ق 4 م',
        valid_year_start: -400,
        valid_year_end: 400,
        tone: 'caravan',
        epistemic_tag: 'verified_repo_text',
        heading_ar: 'السوق المحصّن والريّ واللوحات الجدارية في قلب الصحراء',
        body_ar:
          'مثّلت قرية الفاو محطة محورية على طريق القوافل القديم، وجمعت بين سوقٍ مسوّر، وأحياء سكنية، ومعابد، ومقابر، وشبكات ريّ وآبار أتاحت زراعة النخيل والكروم في تخوم الربع الخالي.',
        source_refs: [
          {label: 'سجل SATAC · قرية الفاو', url: 'https://whc.unesco.org/en/list/1712/'}
        ]
      },
      {
        id: 'faw-deep',
        era_label_ar: 'العمق التضاريسي · ممر جرف طويق',
        tone: 'deep',
        epistemic_tag: 'geological_deep_context',
        heading_ar: 'لماذا قامت المدينة هنا تحديداً؟',
        body_ar:
          'تفرض حافة جبل طويق الصخرية حاجزاً طبيعياً ممتداً، ويشكّل الفجّ الطبيعي عند الفاو ممراً جبلياً تلتقي فيه الرواسب المائية العميقة بالمسار الأقصر نحو وسط الجزيرة وشرقها.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #1712', url: 'https://whc.unesco.org/en/list/1712/'}
        ]
      }
    ]
  },
  {
    id: 'hegra',
    article_id: 'al_hijr',
    name_ar: 'الحِجر (مدائن صالح)',
    name_en: 'Hegra (Al-Hijr)',
    region_ar: 'العُلا · شمال غرب الجزيرة العربية',
    coords: [37.9, 26.8],
    coords_display: '26.80°N, 37.90°E',
    camera: [37.9, 26.8, 6.2, 0, 0],
    unesco_id: 'UNESCO #1293',
    unesco_url: 'https://whc.unesco.org/en/list/1293/',
    lead_ar:
      'واحة صخرية وحاضرة نبطية جنوبية؛ نحتت واجهاتها في الحجر الرملي وتقاطعت فيها طرق البخور ثم درب الحج الشامي وسكة الحديد.',
    temporal_note_ar:
      'شهد الموضع ذروته المعمارية النبطية بين القرن 1 ق.م والقرن 1 م، لكنه استقبل لاحقاً محطة على درب الحج الشامي ومحطة لسكة حديد الحجاز.',
    echo_ids: ['corridor-faw-hegra', 'corridor-hegra-petra'],
    strata: [
      {
        id: 'hegra-later',
        era_label_ar: 'العصر الإسلامي والعثماني · حتى 1908 م',
        valid_year_start: 700,
        valid_year_end: 1918,
        tone: 'later',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'من قلعة درب الحج الشامي إلى محطة سكة حديد الحجاز',
        body_ar:
          'لم ينتهِ تاريخ الحِجر عند الأنباط؛ فقد مرّ بها درب الحج الشامي، وأُقيمت فيها قلعة وموارد مياه لخدمة القوافل، ثم أصبحت في مطلع القرن العشرين محطة بارزة على خط سكة حديد الحجاز الواصل بين دمشق والمدينة المنورة.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #1293', url: 'https://whc.unesco.org/en/list/1293/'}
        ]
      },
      {
        id: 'hegra-caravan',
        era_label_ar: 'الحاضرة النبطية · ق 1 ق.م – ق 1 م',
        valid_year_start: -100,
        valid_year_end: 106,
        tone: 'caravan',
        epistemic_tag: 'verified_repo_text',
        heading_ar: 'المقابر المنحوتة والهندسة الهيدرولوجية النبطية',
        body_ar:
          'تُعدّ الحِجر أبرز موقع محفوظ للحضارة النبطية جنوب البتراء، وتضم أكثر من مئة واجهة صخرية منحوتة، إلى جانب آبار وقنوات محفورة في الصخر لإدارة المياه في بيئة صحراوية قاحلة.',
        source_refs: [
          {label: 'سجل SATAC · الحِجر', url: 'https://whc.unesco.org/en/list/1293/'}
        ]
      },
      {
        id: 'hegra-deep',
        era_label_ar: 'العمق التضاريسي · أحواض الحجر الرملي',
        tone: 'deep',
        epistemic_tag: 'geological_deep_context',
        heading_ar: 'التكوين الرملي الكمبري–الأردوفيشي القابل للنحت',
        body_ar:
          'منحت الكتل الصخرية الرملية المنعزلة في سهل الحِجر جدراناً متماسكة قابلة للنحت المعماري الدقيق، فيما شكّلت الطبقات الرملية خزانات جوفية قريبة نسبياً سمحت باستدامة الواحة.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #1293', url: 'https://whc.unesco.org/en/list/1293/'}
        ]
      }
    ]
  },
  {
    id: 'petra',
    article_id: 'petra',
    name_ar: 'البتراء',
    name_en: 'Petra',
    region_ar: 'جنوب بلاد الشام · بوابة المتوسط',
    coords: [35.45, 30.33],
    coords_display: '30.33°N, 35.45°E',
    camera: [35.45, 30.33, 6.2, 0, 0],
    unesco_id: 'UNESCO #326',
    unesco_url: 'https://whc.unesco.org/en/list/326/',
    lead_ar:
      'العقدة الشمالية التي تلتقي عندها مسارات الجزيرة العربية بأسواق الشام وموانئ المتوسط، محميةً داخل شقّ صخري ضيق.',
    temporal_note_ar:
      'عاصمة الأنباط ومركز توزيع القوافل نحو غزة ودمشق، تلتها طبقات رومانية وبيزنطية قبل أن تتراجع أهميتها التجارية البحرية.',
    echo_ids: ['corridor-hegra-petra'],
    strata: [
      {
        id: 'petra-later',
        era_label_ar: 'العصر الروماني والبيزنطي وما بعده · بعد 106 م',
        valid_year_start: 106,
        tone: 'later',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'من الولاية العربية الرومانية إلى التحوّل نحو الملاحة البحرية',
        body_ar:
          'بعد ضمّ المملكة النبطية عام 106 م ضمن الولاية العربية الرومانية، شهدت البتراء مرحلة ازدهار عمراني وكنائس بيزنطية، قبل أن تتضافر الزلازل وتبدّل طرق التجارة البحرية في إضعاف دورها كمحور للقوافل البرية.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #326', url: 'https://whc.unesco.org/en/list/326/'}
        ]
      },
      {
        id: 'petra-caravan',
        era_label_ar: 'عاصمة الأنباط · ق 3 ق.م – ق 1 م',
        valid_year_start: -300,
        valid_year_end: 106,
        tone: 'caravan',
        epistemic_tag: 'verified_repo_text',
        heading_ar: 'المدينة الوردية ومفترق القوافل بين الجزيرة والمتوسط',
        body_ar:
          'احتلت البتراء موقعاً استراتيجياً بين البحر الأحمر والبحر الميت، وتحكمت بشبكات تجارة اللبان والتوابل عبر نظام معقّد من السدود والخزانات وقنوات المياه التي حوّلت وادياً جافاً إلى مدينة مزدهرة.',
        source_refs: [
          {label: 'سجل SATAC · البتراء', url: 'https://whc.unesco.org/en/list/326/'}
        ]
      },
      {
        id: 'petra-deep',
        era_label_ar: 'العمق التضاريسي · السيق وأخدود وادي عربة',
        tone: 'deep',
        epistemic_tag: 'geological_deep_context',
        heading_ar: 'الصدع الصخري الضيق كدرع طبيعي ومجمع سيول',
        body_ar:
          'شكّل السيق الصخري الضيق المدخل الطبيعي الأكثر تحصيناً للمدينة، كما فرض هندسة دقيقة لتحويل السيول المفاجئة وتخزينها بدلاً من أن تجرف قلب الوادي.',
        source_refs: [
          {label: 'ملف التراث العالمي UNESCO #326', url: 'https://whc.unesco.org/en/list/326/'}
        ]
      }
    ]
  }
];

export const CORRIDOR_ECHOES: CorridorEcho[] = [
  {
    id: 'corridor-hima-faw',
    from_place_id: 'hima',
    to_place_id: 'faw',
    geodesic_km: haversineKm([44.2, 17.8], [45.17, 19.77]),
    title_ar: 'ممر حِمى – قرية الفاو',
    subtitle_ar: 'من آبار نجران الشمالية إلى فجّ جرف طويق',
    question_prompt_ar: 'ماذا يربط بين آبار حِمى وسوق الفاو عبر 242 كم؟',
    tone: 'caravan',
    midpoint: [44.69, 18.79],
    camera: [44.7, 18.8, 6.0, 0, 0],
    layers: [
      {
        era_ar: 'طبقة القوافل والانتقال',
        epistemic_tag: 'verified_repo_text',
        heading_ar: 'حماية الممر بين أطراف الربع الخالي وسفوح طويق',
        body_ar:
          'تمتد المسافة الجيوديسية المباشرة بين حِمى وقرية الفاو نحو 242 كيلومتراً على حافة الرمال، حيث يشكّل تتابع الآبار والكتابات الصخرية دليلاً على حركة مستمرة للقوافل والقبائل الصاعدة من جنوب الجزيرة نحو نجد.'
      },
      {
        era_ar: 'الاستمرارية اللاحقة',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'تقاطع الدروب القبلية ومناهل المياه',
        body_ar:
          'حتى بعد تراجع العمران في الفاو، حافظت الأطراف الصخرية والمناهل الواقعة على طول هذا الممر على وظيفتها كممر طبيعي يتجنب كثبان الربع الخالي العميقة شرقاً.'
      }
    ]
  },
  {
    id: 'corridor-faw-hegra',
    from_place_id: 'faw',
    to_place_id: 'hegra',
    geodesic_km: haversineKm([45.17, 19.77], [37.9, 26.8]),
    title_ar: 'الامتداد الكبير: الفاو – الحِجر',
    subtitle_ar: 'عبور الدرع العربي والواحات الفاصلة بين وسط الجزيرة وشمال غربها',
    question_prompt_ar: 'كيف تصل الممرات البعيدة بين الفاو والحِجر عبر الدرع العربي؟',
    tone: 'deep',
    midpoint: [41.54, 23.29],
    camera: [41.5, 23.3, 5.0, 0, 0],
    layers: [
      {
        era_ar: 'الطبقة التضاريسية',
        epistemic_tag: 'geological_deep_context',
        heading_ar: 'خط استدلالي لا يختزل شبكة المسارات المتفرعة',
        body_ar:
          'تفصل نحو 1,078 كيلومتراً جيوديسياً بين الفاو والحِجر؛ ولم تكن القوافل تسير في خط مستقيم، بل تتفرع عبر واحات عالية نجد والحجاز وممرات الدرع العربي تبعاً للموسم والأمن ووفرة الماء.'
      },
      {
        era_ar: 'التحولات اللاحقة',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'التقاء طرق التجارة القديمة بدروب الحج اللاحقة',
        body_ar:
          'في العصور الإسلامية، أعادت دروب الحج (اليمني والعراقي والمصري والشامي) توظيف العديد من الأودية والآبار نفسها، مما خلق ذاكرة مكانية متراكبة فوق الجغرافيا ذاتها.'
      }
    ]
  },
  {
    id: 'corridor-hegra-petra',
    from_place_id: 'hegra',
    to_place_id: 'petra',
    geodesic_km: haversineKm([37.9, 26.8], [35.45, 30.33]),
    title_ar: 'ممر الحِجر – البتراء',
    subtitle_ar: 'محور الشمال الغربي من واحات العُلا نحو بلاد الشام',
    question_prompt_ar: 'أي طبقات تاريخية تراكبت على ممر الحِجر – البتراء؟',
    tone: 'later',
    midpoint: [36.68, 28.57],
    camera: [36.7, 28.6, 5.8, 0, 0],
    layers: [
      {
        era_ar: 'طبقة الأنباط',
        epistemic_tag: 'verified_repo_text',
        heading_ar: 'الشريان الواصل بين العاصمة والحاضرة الجنوبية',
        body_ar:
          'تربط نحو 460 كيلومتراً جيوديسياً بين الحِجر والبتراء عبر أودية شمال غرب الجزيرة وتبوك، وكانت تمثّل الشريان الإداري والتجاري الأهم داخل المجال النبطي.'
      },
      {
        era_ar: 'طبقة درب الحج وسكة الحديد',
        epistemic_tag: 'later_continuity_context',
        heading_ar: 'طريق واحد تتعاقب عليه القوافل ثم القطار',
        body_ar:
          'بعد قرابة ألفي عام من القوافل النبطية، سلك درب الحج الشامي ثم سكة حديد الحجاز (1900–1908 م) الممر الطبيعي ذاته تقريباً بين الشام والحِجر، وهو مثال حيّ على الزمن الرأسي للمكان.'
      }
    ]
  }
];

export function stationById(id: string | null): StratigraphyStation | undefined {
  return STRATIGRAPHY_STATIONS.find((s) => s.id === id);
}

export function echoById(id: string | null): CorridorEcho | undefined {
  return CORRIDOR_ECHOES.find((e) => e.id === id);
}

export function buildStratigraphyGeoJSON(
  activeStationId: string | null,
  activeEchoId: string | null
): FeatureCollection {
  const byId = new Map(STRATIGRAPHY_STATIONS.map((s) => [s.id, s]));
  const features: FeatureCollection['features'] = [];

  for (const echo of CORRIDOR_ECHOES) {
    const from = byId.get(echo.from_place_id as StratigraphyStation['id']);
    const to = byId.get(echo.to_place_id as StratigraphyStation['id']);
    if (!from || !to) continue;
    const isEchoActive = activeEchoId === echo.id;
    const isAdjacent =
      !activeEchoId &&
      activeStationId !== null &&
      (echo.from_place_id === activeStationId || echo.to_place_id === activeStationId);
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [from.coords, to.coords]
      },
      properties: {
        kind: 'corridor',
        id: echo.id,
        active: isEchoActive,
        adjacent: isAdjacent
      }
    });
  }

  for (const st of STRATIGRAPHY_STATIONS) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: st.coords
      },
      properties: {
        kind: 'station',
        id: st.id,
        name: st.name_ar,
        active: activeStationId === st.id && !activeEchoId
      }
    });
  }

  return {type: 'FeatureCollection', features};
}
