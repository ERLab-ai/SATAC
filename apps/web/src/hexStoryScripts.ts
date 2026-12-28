import {haversineKm, type HexEraId, type HexLayerId} from './hexAtlasData';

export type StoryArchetypeId =
  | 'crossing-turning-point'
  | 'tile-time-machine'
  | 'living-artery'
  | 'continental-sync'
  | 'phenomenon-anatomy'
  | 'cultural-ripple';

export type StoryEffectType =
  | 'dual-spotlight'
  | 'multi-spotlight'
  | 'territory-pulse'
  | 'area-bloom'
  | 'trim-path'
  | 'era-morph'
  | 'anatomy-overlay'
  | 'ripple-wave';

export interface StoryPoint {
  label: string;
  lat: number;
  lon: number;
  role?: 'origin' | 'waypoint' | 'target' | 'halt';
}

export interface StoryKineticCounter {
  value: number;
  prefix?: string;
  suffix: string;
  label: string;
}

export interface StoryBeat {
  id: string;
  stepTitle: string;
  yearBadge: string;
  effect: StoryEffectType;
  effectLabel: string;
  accentColor: string;
  camera: {
    lat: number;
    lon: number;
    zoomRatio: number;
  };
  eraId: HexEraId;
  layerId: HexLayerId;
  paradoxHook: string;
  caption: string;
  historicalNote: string;
  spotlightPoints: StoryPoint[];
  routePoints?: StoryPoint[];
  bloom?: {
    lat: number;
    lon: number;
    radiusDeg: number;
    label: string;
    color: string;
    haltPoint?: StoryPoint;
  };
  measureArc?: {
    from: StoryPoint;
    to: StoryPoint;
    label: string;
  };
  anatomyOverlay?: {
    lat: number;
    lon: number;
    radiusDeg: number;
    color: string;
    layers: readonly {label: string; value: string}[];
  };
  rippleWave?: {
    origin: StoryPoint;
    targets: readonly StoryPoint[];
    color: string;
    waveLabel?: string;
  };
  kineticCounter: StoryKineticCounter;
}

export interface StoryScript {
  id:
    | 'khalid-desert-march'
    | 'people-of-the-elephant'
    | 'year-92-three-continents'
    | 'darb-zubaydah-hydrology';
  archetype: StoryArchetypeId;
  archetypeLabel: string;
  title: string;
  hookTitle?: string;
  subtitle: string;
  eraBadge: string;
  styleTag: string;
  accentColor: string;
  durationHint: string;
  verticalVideoSpec?: {
    aspect: '9:16';
    targetSec: number;
    voiceoverHint: string;
  };
  beats: readonly StoryBeat[];
}

const PT_HIRAH: StoryPoint = {label: 'الحيرة (العراق)', lat: 31.88, lon: 44.49, role: 'origin'};
const PT_QURAQIR: StoryPoint = {label: 'قراقر · المفازة', lat: 31.22, lon: 41.35, role: 'waypoint'};
const PT_DUMA: StoryPoint = {label: 'دومة الجندل', lat: 29.81, lon: 39.87, role: 'waypoint'};
const PT_SUWA_SHAM: StoryPoint = {label: 'تخوم الشام (سوى)', lat: 31.92, lon: 37.35, role: 'target'};
const PT_MADINAH: StoryPoint = {label: 'المدينة المنورة', lat: 24.47, lon: 39.61, role: 'origin'};

const PT_SANAA: StoryPoint = {label: 'صنعاء', lat: 15.37, lon: 44.19, role: 'origin'};
const PT_HIMA_NAJRAN: StoryPoint = {label: 'نجران · بئر حِمى', lat: 17.80, lon: 44.20, role: 'waypoint'};
const PT_TAIF: StoryPoint = {label: 'الطائف', lat: 21.27, lon: 40.42, role: 'waypoint'};
const PT_MUGHAMMAS: StoryPoint = {label: 'المغمّس · وادي مُحسّر', lat: 21.39, lon: 39.96, role: 'halt'};
const PT_MAKKAH: StoryPoint = {label: 'مكة المكرمة', lat: 21.42, lon: 39.83, role: 'target'};

const DIST_HIRAH_SHAM = haversineKm([PT_HIRAH.lon, PT_HIRAH.lat], [PT_SUWA_SHAM.lon, PT_SUWA_SHAM.lat]);
const DIST_SANAA_MAKKAH = haversineKm([PT_SANAA.lon, PT_SANAA.lat], [PT_MAKKAH.lon, PT_MAKKAH.lat]);

export const HEX_STORIES: readonly StoryScript[] = [
  {
    id: 'khalid-desert-march',
    archetype: 'crossing-turning-point',
    archetypeLabel: 'لحظة العبور / التحوّل',
    title: 'خالد بن الوليد: المسير المستحيل عبر المفازة',
    hookTitle: 'كيف عبر جيشٌ صحراء بلا بئر واحد في ٥ ليالٍ؟',
    subtitle: 'مناورة عسكرية خاطفة تقلب موازين جبهتَين عبر صحراء بلا ماء',
    eraBadge: '١٣ هـ · ٦٣٤ م',
    styleTag: 'أسلوب المناورة والالتفاف الاستراتيجي',
    accentColor: '#e8a849',
    durationHint: '٥ مشاهد بإيقاعك',
    verticalVideoSpec: {aspect: '9:16', targetSec: 55, voiceoverHint: 'إيقاع تشويقي سريع مع عداد المسافة والليالي'},
    beats: [
      {
        id: 'kh-1-paradox',
        stepTitle: 'المفارقة الجغرافية',
        yearBadge: '١٣ هـ / ٦٣٤ م',
        effect: 'dual-spotlight',
        effectLabel: 'عزل ثنائي + قوس قياس',
        accentColor: '#f2cf8d',
        camera: {lat: 30.2, lon: 41.2, zoomRatio: 1.38},
        eraId: 'prophetic_rashidun',
        layerId: 'terrain',
        paradoxHook: 'كيف عبر جيشٌ صحراءَ بلا بئرٍ واحد ليظهر خلف خطوط الروم خلال أيام؟',
        caption:
          'في ربيع عام ٦٣٤ م، كان خالد بن الوليد في الحيرة على تخوم العراق، بينما اشتدّ الضغط على الجيوش الإسلامية في الشام على بُعد مئات الكيلومترات غرباً.',
        historicalNote:
          'المسافة الجيوديسية المباشرة بين الحيرة وتخوم الشام (سوى) تقارب 675 كم عبر بادية السماوة القاحلة.',
        spotlightPoints: [PT_HIRAH, PT_SUWA_SHAM],
        measureArc: {
          from: PT_HIRAH,
          to: PT_SUWA_SHAM,
          label: `${DIST_HIRAH_SHAM} km عبر المفازة`
        },
        kineticCounter: {
          value: DIST_HIRAH_SHAM,
          suffix: ' كم',
          label: 'المسافة المباشرة بين الجبهتين'
        }
      },
      {
        id: 'kh-2-command',
        stepTitle: 'قرار التحوّل من المدينة',
        yearBadge: 'أمر الخليفة أبي بكر',
        effect: 'territory-pulse',
        effectLabel: 'نبض المركز الاستراتيجي',
        accentColor: '#5fa8e0',
        camera: {lat: 27.6, lon: 41.0, zoomRatio: 1.12},
        eraId: 'prophetic_rashidun',
        layerId: 'caravans',
        paradoxHook: 'نداءٌ واحد من المدينة المنورة يعيد توجيه ثقل المعركة شمالاً',
        caption:
          'جاء التوجيه من المدينة المنورة لخالد بن الوليد بأن يُنجد الشام سريعاً. الطرق المألوفة شمالاً كانت طويلة ومحروسة، فاختار المسار الذي لم يتوقعه أحد.',
        historicalNote:
          'توضح النظرة الواسعة كيف شكّلت المدينة المنورة عقدة القيادة التي تربط جبهتَي العراق والشام بقلب الجزيرة.',
        spotlightPoints: [PT_MADINAH, PT_HIRAH, PT_SUWA_SHAM],
        routePoints: [PT_MADINAH, PT_HIRAH],
        kineticCounter: {
          value: 2,
          suffix: ' جبهتان',
          label: 'تنسيق متزامن بين العراق والشام'
        }
      },
      {
        id: 'kh-3-desert-water',
        stepTitle: 'فخّ المفازة وحيلة الماء',
        yearBadge: 'بادية السماوة',
        effect: 'area-bloom',
        effectLabel: 'انتشار نطاق المفازة',
        accentColor: '#38c6bd',
        camera: {lat: 30.8, lon: 41.2, zoomRatio: 1.65},
        eraId: 'prophetic_rashidun',
        layerId: 'water',
        paradoxHook: 'خمس ليالٍ بلا منهل ماء واحد… كيف نجا الجيش والخيول؟',
        caption:
          'عطّش خالدٌ الإبل الشارفة ثم سقاها حتى ارتوت وربط أفواهها؛ فصارت خزانات ماءٍ متحركة تنحر عند كل مرحلة لسقي الخيول والجنود وسط المفازة.',
        historicalNote:
          'تروي المصادر التاريخية (الطبري وغيره) اعتماد خالد على الدليل رافع بن عميرة الطائي لعبور المفازة بين قراقر وسوى في خمس ليالٍ.',
        spotlightPoints: [PT_QURAQIR, PT_DUMA],
        bloom: {
          lat: 31.15,
          lon: 40.85,
          radiusDeg: 2.35,
          label: 'مفازة السماوة · ٥ ليالٍ بلا ماء',
          color: '#38c6bd'
        },
        kineticCounter: {
          value: 5,
          suffix: ' ليالٍ',
          label: 'عبور صحراوي بلا آبار'
        }
      },
      {
        id: 'kh-4-blitz',
        stepTitle: 'المسير الصاعق',
        yearBadge: 'قراقر ← سوى',
        effect: 'trim-path',
        effectLabel: 'رسم المسار المتدرج',
        accentColor: '#e8a849',
        camera: {lat: 31.25, lon: 40.8, zoomRatio: 1.58},
        eraId: 'prophetic_rashidun',
        layerId: 'caravans',
        paradoxHook: 'انطلاق صامت من الحيرة وظهور مفاجئ عند تخوم الشام',
        caption:
          'اندفعت القوة غرباً بمحاذاة شمال النفود نحو قراقر ثم شقّت المفازة المستقيمة إلى سوى، فظهرت في مؤخرة خطوط الخصم قبل أن تصل أنباء تحركها.',
        historicalNote:
          'خط المسار المنقط تمثيل استدلالي لمحور المسير التاريخي بين الحيرة وقراقر وتخوم الشام (سوى).',
        spotlightPoints: [PT_HIRAH, PT_QURAQIR, PT_SUWA_SHAM],
        routePoints: [PT_HIRAH, PT_QURAQIR, PT_SUWA_SHAM],
        kineticCounter: {
          value: DIST_HIRAH_SHAM,
          suffix: ' كم',
          label: 'مسار الالتفاف الصحراوي'
        }
      },
      {
        id: 'kh-5-hinge',
        stepTitle: 'حين تصبح الجغرافيا مفصل التاريخ',
        yearBadge: 'من ممر قوافل إلى محور دول',
        effect: 'era-morph',
        effectLabel: 'تحوّل الحقبة في المكان',
        accentColor: '#5fa8e0',
        camera: {lat: 30.1, lon: 39.2, zoomRatio: 1.92},
        eraId: 'prophetic_rashidun',
        layerId: 'terrain',
        paradoxHook: 'البادية التي بدت حاجزاً عازلاً تحوّلت إلى أقصر جسر عسكري',
        caption:
          'أثبتت مناورة خالد بن الوليد أن فهم التضاريس ومكامن الماء يقلب الصحراء من عائق قاتل إلى ممرّ استراتيجي يربط قلب الجزيرة بالعراق والشام.',
        historicalNote:
          'يمكنك الآن الخروج للاستكشاف الحر حول دومة الجندل وتبوك والحِجر أو الانتقال إلى حكاية أصحاب الفيل لمقارنة أسلوب سرد مختلف.',
        spotlightPoints: [PT_DUMA, PT_SUWA_SHAM],
        kineticCounter: {
          value: 634,
          suffix: ' م',
          label: 'عام التحوّل الاستراتيجي'
        }
      }
    ]
  },
  {
    id: 'people-of-the-elephant',
    archetype: 'crossing-turning-point',
    archetypeLabel: 'لحظة العبور / التحوّل',
    title: 'أصحاب الفيل: الحملة التي أوقفها المكان قبل الجيوش',
    hookTitle: 'لماذا توقفت أضخم حملة في الجزيرة على بُعد ١٠ كم من الكعبة؟',
    subtitle: 'رحلة جيش إمبراطوري فوق جدار السروات تنتهي عند مشارف مكة',
    eraBadge: 'نحو ٥٧٠ م · عام الفيل',
    styleTag: 'أسلوب الزحف الجبلي وتوقّف الحملة',
    accentColor: '#d96b4b',
    durationHint: '٥ مشاهد بإيقاعك',
    verticalVideoSpec: {aspect: '9:16', targetSec: 55, voiceoverHint: 'سرد تصاعدي ينتهي بنقطة التوقف الفاصلة'},
    beats: [
      {
        id: 'el-1-paradox',
        stepTitle: 'مفارقة القلّيس ومكة',
        yearBadge: 'نحو ٥٧٠ م',
        effect: 'dual-spotlight',
        effectLabel: 'عزل ثنائي + قوس قياس',
        accentColor: '#f2cf8d',
        camera: {lat: 18.8, lon: 42.2, zoomRatio: 1.22},
        eraId: 'late_antiquity',
        layerId: 'terrain',
        paradoxHook: 'لماذا سار جيشٌ بفيلةٍ حربية مئات الكيلومترات عبر الجبال نحو وادٍ غير ذي زرع؟',
        caption:
          'بنى أبرهة في صنعاء كنيسة القلّيس ليصرف إليها أنظار العرب وتجارتهم، وحين ظلّت مكة قبلة القلوب والقوافل، قاد حملةً ضخمة شمالاً لهدم الكعبة.',
        historicalNote:
          'المسافة المباشرة بين صنعاء ومكة المكرمة تبلغ نحو 815 كم، وتزيد فعلياً على 1,000 كم عبر الدروب الجبلية الوعرة.',
        spotlightPoints: [PT_SANAA, PT_MAKKAH],
        measureArc: {
          from: PT_SANAA,
          to: PT_MAKKAH,
          label: `${DIST_SANAA_MAKKAH} km خطاً مباشراً`
        },
        kineticCounter: {
          value: DIST_SANAA_MAKKAH,
          suffix: ' كم',
          label: 'المسافة الجيوديسية من صنعاء إلى مكة'
        }
      },
      {
        id: 'el-2-launch',
        stepTitle: 'الانطلاق من مرتفعات الجنوب',
        yearBadge: 'صنعاء ← بوابة الجنوب',
        effect: 'territory-pulse',
        effectLabel: 'نبض انطلاق الحملة',
        accentColor: '#d96b4b',
        camera: {lat: 16.9, lon: 44.1, zoomRatio: 1.62},
        eraId: 'late_antiquity',
        layerId: 'terrain',
        paradoxHook: 'جيشٌ يتقدّمه الفيل يخرج من هضبة اليمن نحو ممرّ نجران وحِمى',
        caption:
          'تحرّكت الحملة من صنعاء محاذيةً المرتفعات الجنوبية حيث تتوفر المياه والأودية، وعبرت البوابة الجنوبية التي كانت تشهد قوافل البخور منذ قرون.',
        historicalNote:
          'محور صنعاء – نجران – بئر حِمى كان الممر الطبيعي الوحيد القادر على إمداد حملة كبيرة بالماء والعلَف.',
        spotlightPoints: [PT_SANAA, PT_HIMA_NAJRAN],
        routePoints: [PT_SANAA, PT_HIMA_NAJRAN],
        kineticCounter: {
          value: 570,
          suffix: ' م',
          label: 'التأريخ التقريبي لعام الفيل'
        }
      },
      {
        id: 'el-3-sarawat',
        stepTitle: 'الزحف فوق جدار السروات إلى الطائف',
        yearBadge: 'ممر المرتفعات',
        effect: 'trim-path',
        effectLabel: 'رسم الزحف الجبلي',
        accentColor: '#d96b4b',
        camera: {lat: 19.3, lon: 42.1, zoomRatio: 1.45},
        eraId: 'late_antiquity',
        layerId: 'caravans',
        paradoxHook: 'سلسلة جبال شاهقة تقود الحملة قسراً نحو بوابة الطائف',
        caption:
          'شقّ الجيش طريقه بمحاذاة جبال السروات شمالاً حتى بلغ الطائف، آخر محطة مرتفعة قبل الهبوط الحاد نحو تهامة ومكة المكرمة.',
        historicalNote:
          'ترتفع الطائف نحو 1,879 متراً فوق سطح البحر، وتشكل العقدة الجغرافية الفاصلة بين مرتفعات الحجاز ووادي مكة.',
        spotlightPoints: [PT_SANAA, PT_HIMA_NAJRAN, PT_TAIF],
        routePoints: [PT_SANAA, PT_HIMA_NAJRAN, PT_TAIF],
        kineticCounter: {
          value: 1879,
          suffix: ' م',
          label: 'ارتفاع ممر الطائف الجبلي'
        }
      },
      {
        id: 'el-4-halt',
        stepTitle: 'التوقّف عند المغمّس ووادي مُحسّر',
        yearBadge: 'مشارف مكة المكرمة',
        effect: 'area-bloom',
        effectLabel: 'نطاق التوقّف والحرم',
        accentColor: '#f2cf8d',
        camera: {lat: 21.4, lon: 40.0, zoomRatio: 2.15},
        eraId: 'late_antiquity',
        layerId: 'terrain',
        paradoxHook: 'على بُعد خطوات من الكعبة… برك الفيل وتبدّد الجيش قبل أن يدخل الوادي',
        caption:
          'عسكر أبرهة في المغمّس شرق مكة، وحين تهيّأ الجيش للدخول في وادي مُحسّر برك الفيل وامتنع عن التقدّم نحو الحرم، ثم حلّ الهلاك بالحملة كما خُلّد في سورة الفيل.',
        historicalNote:
          'يقع المغمّس على مشارف مكة المكرمة شرقاً، ويفصل وادي مُحسّر بين منى ومزدلفة حيث ارتبطت رواية توقّف الحملة.',
        spotlightPoints: [PT_MUGHAMMAS, PT_MAKKAH],
        routePoints: [PT_TAIF, PT_MUGHAMMAS],
        bloom: {
          lat: 21.42,
          lon: 39.83,
          radiusDeg: 1.15,
          label: 'نطاق مكة والحرم · توقّف الحملة',
          color: '#f2cf8d',
          haltPoint: PT_MUGHAMMAS
        },
        kineticCounter: {
          value: 10,
          suffix: ' كم',
          label: 'المسافة التي توقفت عندها الحملة'
        }
      },
      {
        id: 'el-5-calendar',
        stepTitle: 'حين صار الحدث تقويماً للجزيرة',
        yearBadge: 'عام الفيل ← فجر العصر الإسلامي',
        effect: 'era-morph',
        effectLabel: 'تحوّل الحقبة في مكة',
        accentColor: '#5fa8e0',
        camera: {lat: 21.42, lon: 39.83, zoomRatio: 1.95},
        eraId: 'prophetic_rashidun',
        layerId: 'caravans',
        paradoxHook: 'اندثرت الحملة وبقي «عام الفيل» المرجع الزمني الذي يؤرّخ به العرب',
        caption:
          'في العام نفسه وُلد النبي محمد ﷺ، وتحوّلت مكة من هدفٍ لحملةٍ عسكرية إلى مركز روحي وتاريخي أعاد رسم خريطة الجزيرة والعالم.',
        historicalNote:
          'انتهت الحكاية دون تكرار تلقائي. يمكنك استكشاف طبقات الحجاز والجنوب بحرية أو تجربة حكاية خالد بن الوليد.',
        spotlightPoints: [PT_MAKKAH, PT_MADINAH],
        kineticCounter: {
          value: 570,
          suffix: ' م',
          label: 'عام الفيل · نقطة التحوّل'
        }
      }
    ]
  },
  {
    id: 'year-92-three-continents',
    archetype: 'continental-sync',
    archetypeLabel: 'التزامن القاري',
    title: 'عام ٩٢ هـ: ثلاث قارات في نبضة واحدة',
    hookTitle: 'لماذا تحرّكت ٣ جيوش بين إسبانيا والصين في سنة واحدة؟',
    subtitle: 'في العام نفسه (٧١١ م) تزامنت جبهات الأندلس والسند وما وراء النهر عبر ٨,٠٠٠ كم',
    eraBadge: '٩٢ هـ · ٧١١ م',
    styleTag: 'التزامن القاري العابر للخريطة العالمية',
    accentColor: '#a78bfa',
    durationHint: '٥ مشاهد قارية',
    verticalVideoSpec: {aspect: '9:16', targetSec: 60, voiceoverHint: 'خطّاف متسارع يكشف التزامن الصادم بين المحيط الأطلسي وحدود الصين'},
    beats: [
      {
        id: 'y92-1-sync',
        stepTitle: 'المفارقة القارية: سنة واحدة، ٨,٠٠٠ كم',
        yearBadge: '٩٢ هـ / ٧١١ م',
        effect: 'multi-spotlight',
        effectLabel: 'إضاءة قارية متزامنة',
        accentColor: '#a78bfa',
        camera: {lat: 30.2, lon: 36.5, zoomRatio: 0.36},
        eraId: 'islamic_eras',
        layerId: 'terrain',
        paradoxHook: 'في الكتب تُدرَس كل جبهة في فصل مستقل… لكن الخريطة تكشف أنها امتداد واحد خرج من الجزيرة العربية في العام نفسه!',
        caption:
          'في عام ٩٢ هـ (٧١١ م)، امتدّت ثلاث حركات تاريخية متزامنة جذورها وقادتها من الجزيرة العربية (المدينة والطائف ونجد) عبر مركز القرار في دمشق نحو الأندلس وبلاد السند وما وراء النهر.',
        historicalNote:
          'المسافة المباشرة بين جبل طارق غرباً وسمرقند شرقاً تتجاوز 6,500 كم، وبين الأندلس والديبل نحو 7,400 كم، وكلها امتداد قاري من منبع الجزيرة العربية.',
        spotlightPoints: [
          {label: 'الجزيرة العربية · منبع الامتداد', lat: 24.47, lon: 39.61, role: 'origin'},
          {label: 'دمشق · مركز القرار', lat: 33.51, lon: 36.29, role: 'waypoint'},
          {label: 'جبل طارق · الأندلس', lat: 36.14, lon: -5.35, role: 'target'},
          {label: 'الديبل · بلاد السند', lat: 24.75, lon: 67.52, role: 'target'},
          {label: 'سمرقند · ما وراء النهر', lat: 39.65, lon: 66.96, role: 'target'}
        ],
        kineticCounter: {value: 7400, suffix: ' كم', label: 'امتداد الجبهات المتزامنة عام ٩٢ هـ'}
      },
      {
        id: 'y92-2-west',
        stepTitle: 'الجبهة الغربية: عبور مضيق جبل طارق',
        yearBadge: 'رمضان ٩٢ هـ',
        effect: 'trim-path',
        effectLabel: 'عبور المضيق نحو الأندلس',
        accentColor: '#38bdf8',
        camera: {lat: 36.2, lon: -4.2, zoomRatio: 0.56},
        eraId: 'islamic_eras',
        layerId: 'terrain',
        paradoxHook: '١٤ كيلومتراً فقط من الماء كانت تفصل أفريقيا عن شبه الجزيرة الإيبيرية',
        caption:
          'عبر طارق بن زياد مضيق جبل طارق من سبتة إلى الأندلس، ليفتتح ثمانية قرون من التفاعل الحضاري والعلمي في غرب أوروبا.',
        historicalNote:
          'وثّقت المصادر الأندلسية والمشرقية عبور طارق في رجب/شعبان ٩٢ هـ وموقعة وادي لكة في رمضان ٩٢ هـ.',
        spotlightPoints: [
          {label: 'طنجة وسبتة', lat: 35.89, lon: -5.32, role: 'origin'},
          {label: 'جبل طارق', lat: 36.14, lon: -5.35, role: 'waypoint'},
          {label: 'قرطبة', lat: 37.88, lon: -4.78, role: 'target'}
        ],
        routePoints: [
          {label: 'سبتة', lat: 35.89, lon: -5.32, role: 'origin'},
          {label: 'جبل طارق', lat: 36.14, lon: -5.35, role: 'waypoint'},
          {label: 'قرطبة', lat: 37.88, lon: -4.78, role: 'target'}
        ],
        kineticCounter: {value: 14, suffix: ' كم', label: 'عرض مضيق جبل طارق'}
      },
      {
        id: 'y92-3-sindh',
        stepTitle: 'الجبهة الجنوبية الشرقية: بوابة السند',
        yearBadge: '٩٢ هـ · الديبل',
        effect: 'trim-path',
        effectLabel: 'الإمداد البري والبحري للسند',
        accentColor: '#f97316',
        camera: {lat: 27.5, lon: 61.0, zoomRatio: 0.52},
        eraId: 'islamic_eras',
        layerId: 'caravans',
        paradoxHook: 'في الشهر نفسه تقريباً… كانت سفن الإمداد والمنجنيق «العروس» تصل إلى ميناء الديبل',
        caption:
          'قاد محمد بن القاسم الثقفي حملةً مزدوجة براً عبر شيراز ومكران وبحراً عبر الخليج وبحر العرب حتى فتح الديبل ثم ملتان على نهر السند.',
        historicalNote:
          'جمع مسار السند بين اللوجستيات البرية عبر مكران والإمداد البحري المباشر من البصرة إلى الديبل (البلاذري: فتوح البلدان).',
        spotlightPoints: [
          {label: 'شيراز', lat: 29.59, lon: 52.58, role: 'origin'},
          {label: 'الديبل', lat: 24.75, lon: 67.52, role: 'waypoint'},
          {label: 'ملتان', lat: 30.16, lon: 71.52, role: 'target'}
        ],
        routePoints: [
          {label: 'شيراز', lat: 29.59, lon: 52.58, role: 'origin'},
          {label: 'مكران', lat: 26.0, lon: 63.05, role: 'waypoint'},
          {label: 'الديبل', lat: 24.75, lon: 67.52, role: 'waypoint'},
          {label: 'ملتان', lat: 30.16, lon: 71.52, role: 'target'}
        ],
        kineticCounter: {value: 2300, suffix: ' كم', label: 'امتداد الحملة من العراق إلى ملتان'}
      },
      {
        id: 'y92-4-transoxiana',
        stepTitle: 'الجبهة الشمالية الشرقية: قلب طريق الحرير',
        yearBadge: '٩٢–٩٣ هـ · سمرقند',
        effect: 'trim-path',
        effectLabel: 'التقدم نحو ما وراء النهر',
        accentColor: '#fbbf24',
        camera: {lat: 39.8, lon: 65.0, zoomRatio: 0.55},
        eraId: 'islamic_eras',
        layerId: 'caravans',
        paradoxHook: 'وعلى الجبهة الثالثة… كانت خيول قتيبة بن مسلم تعبر نهر جيحون نحو سمرقند وفرغانة',
        caption:
          'من قاعدته في مرو، ثبّت قتيبة بن مسلم بخارى وخوارزم ثم سمرقند، ليفتح لاحقاً بوابة انتقال صناعة الورق وعلوم الفلك والرياضيات عبر العالم.',
        historicalNote:
          'أصبحت سمرقند وبخارى لاحقاً من أعظم حواضر العلم في التاريخ الإسلامي (البيروني، ابن سينا، الخوارزمي).',
        spotlightPoints: [
          {label: 'مرو', lat: 37.66, lon: 62.19, role: 'origin'},
          {label: 'خوارزم', lat: 41.55, lon: 60.63, role: 'waypoint'},
          {label: 'سمرقند', lat: 39.65, lon: 66.96, role: 'target'},
          {label: 'فرغانة', lat: 40.39, lon: 71.78, role: 'target'}
        ],
        routePoints: [
          {label: 'مرو', lat: 37.66, lon: 62.19, role: 'origin'},
          {label: 'بخارى', lat: 39.77, lon: 64.43, role: 'waypoint'},
          {label: 'سمرقند', lat: 39.65, lon: 66.96, role: 'waypoint'},
          {label: 'فرغانة', lat: 40.39, lon: 71.78, role: 'target'}
        ],
        kineticCounter: {value: 10, suffix: ' سنوات', label: 'حملات ما وراء النهر (٨٦–٩٦ هـ)'}
      },
      {
        id: 'y92-5-ripple',
        stepTitle: 'الصدى الحضاري العابر للقارات',
        yearBadge: 'من قرطبة إلى سمرقند',
        effect: 'ripple-wave',
        effectLabel: 'موجة الانتشار الثقافي والعلمي',
        accentColor: '#38c6bd',
        camera: {lat: 31.5, lon: 34.0, zoomRatio: 0.36},
        eraId: 'islamic_eras',
        layerId: 'terrain',
        paradoxHook: 'النتيجة لم تكن حدوداً فقط… بل شبكة علوم وتجارة ولغة واحدة ربطت ٣ قارات',
        caption:
          'خلال قرن واحد، صار الطالب يتنقل بين قرطبة والقيروان ومكة وبغداد وسمرقند بلغة علمية واحدة، لينتقل الورق والأرقام الهندية-العربية والفلك والطب عبر القارات.',
        historicalNote:
          'يمكنك الآن تفعيل أي من المسارات القارية الأربعة من المستكشف (Ctrl+K) لتتبع تفاصيل محطاتها عبر الزمن.',
        spotlightPoints: [
          {label: 'الجزيرة · المركز', lat: 24.47, lon: 39.61, role: 'origin'},
          {label: 'قرطبة', lat: 37.88, lon: -4.78, role: 'target'},
          {label: 'سمرقند', lat: 39.65, lon: 66.96, role: 'target'},
          {label: 'ملتان', lat: 30.16, lon: 71.52, role: 'target'}
        ],
        rippleWave: {
          origin: {label: 'الجزيرة العربية', lat: 24.47, lon: 39.61, role: 'origin'},
          targets: [
            {label: 'قرطبة', lat: 37.88, lon: -4.78, role: 'target'},
            {label: 'القيروان', lat: 35.68, lon: 10.1, role: 'target'},
            {label: 'بغداد', lat: 33.31, lon: 44.36, role: 'target'},
            {label: 'سمرقند', lat: 39.65, lon: 66.96, role: 'target'},
            {label: 'ملتان', lat: 30.16, lon: 71.52, role: 'target'}
          ],
          color: '#38c6bd',
          waveLabel: 'شبكة المعرفة واللغة العابرة للقارات'
        },
        kineticCounter: {value: 3, suffix: ' قارات', label: 'آسيا وأفريقيا وأوروبا في شبكة واحدة'}
      }
    ]
  },
  {
    id: 'darb-zubaydah-hydrology',
    archetype: 'phenomenon-anatomy',
    archetypeLabel: 'تشريح الظاهرة / الآلة الحية',
    title: 'هندسة درب زبيدة: كيف سقت بركةٌ صحراوية مئات الآلاف؟',
    hookTitle: 'كيف سقت امرأة واحدة مئات الآلاف في قلب الصحراء قبل ١,٢٠٠ عام دون نهر؟',
    subtitle: 'تشريح النظام الهيدرولوجي الفريد الذي حوّل ١,٤٠٠ كم من البادية إلى شريان ماء آمن للحجاج',
    eraBadge: '١٧٠–٢٠٠ هـ · العصر العباسي',
    styleTag: 'تشريح الهندسة المائية والآلة الحية',
    accentColor: '#38c6bd',
    durationHint: '٥ مشاهد هندسية',
    verticalVideoSpec: {aspect: '9:16', targetSec: 55, voiceoverHint: 'شرح بصري مشوّق بأسلوب «كيف تعمل الآلة» مع أرقام هندسية حية'},
    beats: [
      {
        id: 'dz-1-hook',
        stepTitle: 'التحدي المستحيل: ١,٤٠٠ كم بلا نهر',
        yearBadge: 'الكوفة ← مكة',
        effect: 'trim-path',
        effectLabel: 'رسم شريان درب زبيدة',
        accentColor: '#38c6bd',
        camera: {lat: 26.8, lon: 42.3, zoomRatio: 0.92},
        eraId: 'islamic_eras',
        layerId: 'water',
        paradoxHook: 'كيف تعبر قافلة من عشرات الآلاف صحراء نجد والشمال دون أن يهلكوا عطشاً؟',
        caption:
          'في أواخر القرن الثاني الهجري، أشرفت السيدة زبيدة بنت جعفر على أعظم مشروع بنية تحتية مائية في الصحراء: ٥٧ محطة متكاملة من الكوفة حتى مكة المكرمة.',
        historicalNote:
          'يمتد درب زبيدة نحو 1,400 كم بمتوسط مسافة 25–30 كم بين كل محطة وأخرى (مسيرة يوم واحد للقافلة).',
        spotlightPoints: [
          {label: 'الكوفة', lat: 32.03, lon: 44.4, role: 'origin'},
          {label: 'فيد · منتصف الدرب', lat: 27.12, lon: 42.52, role: 'waypoint'},
          {label: 'الربذة', lat: 24.63, lon: 41.29, role: 'waypoint'},
          {label: 'مكة المكرمة', lat: 21.42, lon: 39.83, role: 'target'}
        ],
        routePoints: [
          {label: 'الكوفة', lat: 32.03, lon: 44.4, role: 'origin'},
          {label: 'زبالا', lat: 29.4, lon: 43.55, role: 'waypoint'},
          {label: 'فيد', lat: 27.12, lon: 42.52, role: 'waypoint'},
          {label: 'الربذة', lat: 24.63, lon: 41.29, role: 'waypoint'},
          {label: 'مكة المكرمة', lat: 21.42, lon: 39.83, role: 'target'}
        ],
        kineticCounter: {value: 57, suffix: ' محطة', label: 'محطة مائية متكاملة عبر الصحراء'}
      },
      {
        id: 'dz-2-anatomy',
        stepTitle: 'تشريح البركة: مصيدة السيل والترسيب',
        yearBadge: 'زبالا · الحدود الشمالية',
        effect: 'anatomy-overlay',
        effectLabel: 'تشريح النظام الهيدرولوجي',
        accentColor: '#38c6bd',
        camera: {lat: 29.4, lon: 43.55, zoomRatio: 1.85},
        eraId: 'islamic_eras',
        layerId: 'water',
        paradoxHook: 'السر ليس في الحفر فقط… بل في «حوض التصفية المزدوج» الذي ينقّي السيل قبل تخزينه',
        caption:
          'بُنيت البرك في أخفض نقطة لتصريف الأودية، مع جدار تحويل يلتقط السيل إلى حوض ترسيب أولي يُسقط الطمي، قبل أن ينساب الماء الصافي إلى البركة الرئيسية المدرّجة.',
        historicalNote:
          'تُظهر المسوحات الأثرية في زبالا والشيحيات وجود أحواض ترسيب (مصفاة) متصلة بالبركة الرئيسية بقنوات حجرية مبطّنة بالجص المقاوم للتسرب.',
        spotlightPoints: [{label: 'برك زبالا الأثرية', lat: 29.4, lon: 43.55, role: 'origin'}],
        anatomyOverlay: {
          lat: 29.4,
          lon: 43.55,
          radiusDeg: 0.72,
          color: '#38c6bd',
          layers: [
            {label: '١. جدار توجيه السيل', value: 'التقاط مياه الوادي'},
            {label: '٢. حوض الترسيب الأولي', value: 'فصل الطمي والرمال'},
            {label: '٣. البركة المدرّجة', value: 'تخزين + وصول آمن'}
          ]
        },
        kineticCounter: {value: 1400, suffix: ' كم', label: 'طول الشبكة الهندسية المتصلة'}
      },
      {
        id: 'dz-3-fayd',
        stepTitle: 'فيد: العاصمة اللوجستية في منتصف الدرب',
        yearBadge: 'فيد · حائل',
        effect: 'anatomy-overlay',
        effectLabel: 'تشريح محطة الإمداد المركزية',
        accentColor: '#f2cf8d',
        camera: {lat: 27.12, lon: 42.52, zoomRatio: 1.75},
        eraId: 'islamic_eras',
        layerId: 'caravans',
        paradoxHook: 'في منتصف الصحراء تماماً… كانت مدينة فيد تعمل كمخزن إمداد وقاعدة صيانة للقوافل',
        caption:
          'شكّلت فيد (شرق حائل) نقطة المنتصف المحصّنة: يخزّن فيها الحجاج نصف مؤنهم للعودة، وتضم قلعة خراش والبرك والآبار والأسواق والمستودعات.',
        historicalNote:
          'وصف الحربي في كتاب «المناسك» فيد بأنها نصف طريق مكة من الكوفة وفيها والٍ ومخازن وعيون.',
        spotlightPoints: [{label: 'مدينة فيد الأثرية', lat: 27.12, lon: 42.52, role: 'origin'}],
        anatomyOverlay: {
          lat: 27.12,
          lon: 42.52,
          radiusDeg: 0.78,
          color: '#f2cf8d',
          layers: [
            {label: 'الموقع الاستراتيجي', value: '٥٠٪ من المسافة'},
            {label: 'البنية الدفاعية', value: 'حصن خراش البازلتي'},
            {label: 'وظيفة القوافل', value: 'إيداع مؤن العودة'}
          ]
        },
        kineticCounter: {value: 50, suffix: '٪', label: 'نقطة المنتصف الدقيقة بين الكوفة ومكة'}
      },
      {
        id: 'dz-4-beacons',
        stepTitle: 'منارات الليل والأميال الحجرية',
        yearBadge: 'الربذة ← مكة',
        effect: 'dual-spotlight',
        effectLabel: 'نظام الملاحة الصحراوية',
        accentColor: '#e8a849',
        camera: {lat: 23.2, lon: 40.6, zoomRatio: 1.25},
        eraId: 'islamic_eras',
        layerId: 'caravans',
        paradoxHook: 'في الليل بلا أقمار صناعية… كيف كانت القوافل تعرف المسافة المتبقية لمكة؟',
        caption:
          'نُصبت أعلام حجرية (أميال) كل ميلٍ تقريباً ومنارات تُوقد فيها النيران ليلاً على المرتفعات لترشد التائهين، كما في الربذة ومعدن النقرة.',
        historicalNote:
          'عُثر في الربذة على شواهد معمارية ومخططات سكنية ومساجد وبرك توثق ازدهار المحطة في القرنين ٢–٣ هـ.',
        spotlightPoints: [
          {label: 'الربذة الأثرية', lat: 24.63, lon: 41.29, role: 'origin'},
          {label: 'مكة المكرمة', lat: 21.42, lon: 39.83, role: 'target'}
        ],
        measureArc: {
          from: {label: 'الربذة', lat: 24.63, lon: 41.29},
          to: {label: 'مكة المكرمة', lat: 21.42, lon: 39.83},
          label: 'المرحلة الأخيرة نحو الحرم'
        },
        kineticCounter: {value: 25, suffix: ' كم', label: 'متوسط المسافة بين كل محطتين'}
      },
      {
        id: 'dz-5-legacy',
        stepTitle: 'أثرٌ لا يزال مرئياً من الفضاء',
        yearBadge: '١,٢٠٠ عام من الصمود',
        effect: 'ripple-wave',
        effectLabel: 'إرث الهندسة المائية الصحراوية',
        accentColor: '#38c6bd',
        camera: {lat: 26.5, lon: 42.0, zoomRatio: 0.85},
        eraId: 'islamic_eras',
        layerId: 'water',
        paradoxHook: 'بعد أكثر من ألف عام… لا تزال برك درب زبيدة تمتلئ بماء المطر كل موسم!',
        caption:
          'ألهمت هندسة درب زبيدة منظومة السقيا في عين زبيدة بمكة ومحطات الحج الشامي والمصري، وتبقى اليوم أحد أبرز الشواهد الأثرية المسجّلة في قوائم التراث.',
        historicalNote:
          'يمكنك استكشاف طبقة «المياه والأودية» وطرق القوافل والحج على الخريطة لمتابعة مواقع البرك التاريخية.',
        spotlightPoints: [
          {label: 'فيد · القلب', lat: 27.12, lon: 42.52, role: 'origin'},
          {label: 'زبالا', lat: 29.4, lon: 43.55, role: 'target'},
          {label: 'الربذة', lat: 24.63, lon: 41.29, role: 'target'},
          {label: 'عين زبيدة · مكة', lat: 21.42, lon: 39.83, role: 'target'}
        ],
        rippleWave: {
          origin: {label: 'درب زبيدة', lat: 27.12, lon: 42.52, role: 'origin'},
          targets: [
            {label: 'زبالا', lat: 29.4, lon: 43.55, role: 'target'},
            {label: 'الربذة', lat: 24.63, lon: 41.29, role: 'target'},
            {label: 'عين زبيدة · مكة', lat: 21.42, lon: 39.83, role: 'target'}
          ],
          color: '#38c6bd',
          waveLabel: 'إرث ١,٢٠٠ عام في هندسة المياه'
        },
        kineticCounter: {value: 1200, suffix: ' سنة', label: 'عمر المنظومة المائية الصامدة'}
      }
    ]
  }
];
