export type StoryStyle = 'campaign' | 'seasonal_dual' | 'journey' | 'corridor' | 'engineering';

export type VignetteKey =
  | 'elephant_sanaa'
  | 'elephant_sarawat'
  | 'elephant_mughammas'
  | 'elephant_makkah'
  | 'trade_makkah'
  | 'trade_winter_yemen'
  | 'trade_summer_sham'
  | 'trade_markets'
  | 'hijra_thawr'
  | 'hijra_coast'
  | 'hijra_quba'
  | 'hijra_madinah'
  | 'zubaydah_pools'
  | 'zubaydah_desert'
  | 'zubaydah_makkah'
  | 'hejaz_damascus'
  | 'hejaz_hegra'
  | 'hejaz_madinah'
  | 'dammam_dry'
  | 'dammam_gusher'
  | 'riyadh_masmak'
  | 'faw_incense';

export interface StoryScene {
  id: string;
  title: string;
  placeLabel: string;
  dateLabel: string;
  narration: string;
  lon: number;
  lat: number;
  zoom: number;
  counterValue: number;
  counterUnit: string;
  vignette: VignetteKey;
  /** Optional branch color override for dual-corridor stories (e.g. Winter vs Summer) */
  arcColor?: string;
  /** Optional origin override if this scene branches out from the hub instead of the previous scene */
  branchFromIdx?: number;
}

export interface CuratedStory {
  id: string;
  hubId: string;
  articleId?: string;
  title: string;
  subtitle: string;
  eraLabel: string;
  eraColor: string;
  style: StoryStyle;
  accentColor: string;
  /** Explicit historical uncertainty note per SATAC v1.2 policy */
  uncertaintyNote: string;
  scenes: readonly StoryScene[];
}

export type LandmarkPlateType =
  | 'zamzam'
  | 'kiswa'
  | 'haram_evolution'
  | 'tuwaiq'
  | 'hegra'
  | 'lunayyir';

export interface LandmarkPart {
  id: string;
  title: string;
  tag: string;
  body: string;
}

export interface CuratedLandmark {
  id: string;
  hubId: string;
  articleId?: string;
  title: string;
  subtitle: string;
  kindLabel: string;
  plateType: LandmarkPlateType;
  lon: number;
  lat: number;
  uncertaintyNote?: string;
  referenceSummary: string;
  parts: readonly LandmarkPart[];
}

export interface CuratedHub {
  id: string;
  name: string;
  region: string;
  tagline: string;
  lon: number;
  lat: number;
  motif: 'sanctuary' | 'oasis' | 'canyon' | 'citadel' | 'incense' | 'oil' | 'rockart' | 'port';
  archiveRadiusDeg: number;
  storyIds: readonly string[];
  landmarkIds: readonly string[];
}

export const CURATED_HUBS: readonly CuratedHub[] = [
  {
    id: 'makkah',
    name: 'مكة المكرمة',
    region: 'الحجاز · وادي إبراهيم',
    tagline: 'تتجاور في هذه البلاطة حكايات تاريخية مستقلة ومعالم فريدة — لكل منها مسارها وبصريتها الخاصة.',
    lon: 39.826,
    lat: 21.422,
    motif: 'sanctuary',
    archiveRadiusDeg: 0.72,
    storyIds: ['year_of_elephant', 'winter_summer_caravans', 'hijra_story', 'darb_zubaydah_story'],
    landmarkIds: ['zamzam_landmark', 'kiswa_landmark', 'haram_expansion']
  },
  {
    id: 'madinah',
    name: 'المدينة المنورة',
    region: 'الحجاز · واحة يثرب والحرّات',
    tagline: 'واحة محاطة بالحرّات البازلتية؛ نقطة وصول الهجرة ومحطة ختام سكة حديد الحجاز.',
    lon: 39.611,
    lat: 24.468,
    motif: 'oasis',
    archiveRadiusDeg: 0.75,
    storyIds: ['hijra_story', 'hejaz_rail_story'],
    landmarkIds: ['lunayyir_landmark']
  },
  {
    id: 'hegra',
    name: 'الحِجر والعلا',
    region: 'شمال غرب الجزيرة · واحة دادان والأنباط',
    tagline: 'واجهات صخرية نُحتت من الأعلى إلى الأسفل، ومحطة محورية على سكة حديد الحجاز.',
    lon: 37.953,
    lat: 26.791,
    motif: 'canyon',
    archiveRadiusDeg: 0.9,
    storyIds: ['hejaz_rail_story'],
    landmarkIds: ['hegra_landmark']
  },
  {
    id: 'riyadh',
    name: 'الرياض والدرعية',
    region: 'قلب نجد · وادي حنيفة وحافة طويق',
    tagline: 'تاريخ سياسي متعاقب فوق حافة بحر جوراسي قديم تشكّل قبل أكثر من 150 مليون عام.',
    lon: 46.716,
    lat: 24.64,
    motif: 'citadel',
    archiveRadiusDeg: 0.85,
    storyIds: ['riyadh_1902_story'],
    landmarkIds: ['tuwaiq_landmark']
  },
  {
    id: 'faw',
    name: 'قرية الفاو',
    region: 'جنوب نجد · ملتقى طويق والربع الخالي',
    tagline: 'عاصمة مملكة كندة ومحطة حاسمة على طرق اللبان والذهب العابرة للجزيرة.',
    lon: 45.146,
    lat: 19.786,
    motif: 'incense',
    archiveRadiusDeg: 0.95,
    storyIds: ['faw_incense_story'],
    landmarkIds: ['tuwaiq_landmark']
  },
  {
    id: 'dammam',
    name: 'الدمام والظهران',
    region: 'المنطقة الشرقية · ساحل الخليج العربي',
    tagline: 'نقطة التحوّل الاقتصادي الحديث من بئر الدمام رقم 7 إلى شبكة الموانئ والسكك.',
    lon: 50.11,
    lat: 26.31,
    motif: 'oil',
    archiveRadiusDeg: 0.85,
    storyIds: ['dammam7_story'],
    landmarkIds: []
  },
  {
    id: 'hima',
    name: 'بئر حِمى ونجران',
    region: 'جنوب الجزيرة · ذاكرة الصخر والآبار',
    tagline: 'أحد أقدم متاحف النقوش الصخرية المفتوحة ومعبر القوافل الجنوبية عبر آلاف السنين.',
    lon: 44.45,
    lat: 18.25,
    motif: 'rockart',
    archiveRadiusDeg: 0.95,
    storyIds: ['faw_incense_story', 'year_of_elephant'],
    landmarkIds: []
  },
  {
    id: 'jeddah',
    name: 'جدة وساحل البحر الأحمر',
    region: 'تهامة · ميناء الحرمين والبحر الأحمر',
    tagline: 'بوابة البحر الأحمر التاريخية وعمارة الحجر المنقبي والرواشين الخشبية.',
    lon: 39.186,
    lat: 21.485,
    motif: 'port',
    archiveRadiusDeg: 0.65,
    storyIds: ['winter_summer_caravans'],
    landmarkIds: []
  }
];

export const CURATED_STORIES: readonly CuratedStory[] = [
  {
    id: 'year_of_elephant',
    hubId: 'makkah',
    articleId: 'mecca_before_islam',
    title: 'أصحاب الفيل (عام الفيل)',
    subtitle: 'حملة عسكرية عبر مرتفعات السراة توقفت عند مشارف مكة وصارت معلمًا لتأريخ العرب',
    eraLabel: 'ما قبل الإسلام',
    eraColor: '#c97848',
    style: 'campaign',
    accentColor: '#d98a42',
    uncertaintyNote: 'التأريخ التقليدي نحو 570 م (مع نقاش تأريخي بين ~552–570 م)؛ المسار المرسوم يمثّل الممرّ الجغرافي المروي التقريبي.',
    scenes: [
      {
        id: 'ele-1',
        title: 'انطلاق الحملة من صنعاء',
        placeLabel: 'صنعاء · اليمن',
        dateLabel: 'نحو 570 م (تقريبي)',
        narration: 'خرجت حملة أبرهة من صنعاء متجهة شمالًا نحو الحجاز في مسيرة عسكرية استثنائية ضمّت فيلًا لافتًا في ذاكرة الجزيرة.',
        lon: 44.206,
        lat: 15.354,
        zoom: 1.05,
        counterValue: 1050,
        counterUnit: 'كم طول المسيرة التقريبي',
        vignette: 'elephant_sanaa'
      },
      {
        id: 'ele-2',
        title: 'عبور ممرات السراة ونجران',
        placeLabel: 'ممر الفيل · السراة وعسير',
        dateLabel: 'طريق المرتفعات الداخلي',
        narration: 'سلكت الحملة الممرات الجبلية المأهولة بالماء شمال اليمن وعبر عسير، وهو المحور الذي عُرف لاحقًا في الذاكرة المحلية بطريق الفيل.',
        lon: 43.35,
        lat: 18.22,
        zoom: 1.02,
        counterValue: 480,
        counterUnit: 'كم عبر المرتفعات',
        vignette: 'elephant_sarawat'
      },
      {
        id: 'ele-3',
        title: 'الطائف والدليل نحو الوادي',
        placeLabel: 'الطائف · أعالي الحجاز',
        dateLabel: 'المشارف الشرقية',
        narration: 'بلغت الحملة هضبة الطائف المرتفعة، ومنها انحدرت باتجاه تخوم مكة حيث تشتدّ وعورة الشعاب والأودية.',
        lon: 40.415,
        lat: 21.27,
        zoom: 1.25,
        counterValue: 960,
        counterUnit: 'كم من نقطة الانطلاق',
        vignette: 'elephant_sarawat'
      },
      {
        id: 'ele-4',
        title: 'التوقف عند المُغَمَّس',
        placeLabel: 'المُغَمَّس · شرق مكة',
        dateLabel: 'لحظة التحوّل',
        narration: 'عند وادي المُغَمَّس على مشارف الحرم توقّف تقدم الحملة وتعطّلت قبل بلوغ مكة، ووقعت الحادثة التي خُلِّدت في القرآن والشعر العربي.',
        lon: 39.97,
        lat: 21.40,
        zoom: 1.55,
        counterValue: 18,
        counterUnit: 'كم فقط قبل الحرم',
        vignette: 'elephant_mughammas'
      },
      {
        id: 'ele-5',
        title: 'عام الفيل: تقويم في ذاكرة مكة',
        placeLabel: 'مكة المكرمة',
        dateLabel: 'بداية التأريخ بالعام',
        narration: 'ارتدّت الحملة ولم تدخل الحرم، فعظُمت مكانة مكة في جزيرة العرب، وصار «عام الفيل» نقطة إسناد زمنية يؤرِّخ بها الناس عقودًا.',
        lon: 39.826,
        lat: 21.422,
        zoom: 1.15,
        counterValue: 570,
        counterUnit: 'م · السنة المألوفة في التأريخ',
        vignette: 'elephant_makkah'
      }
    ]
  },
  {
    id: 'winter_summer_caravans',
    hubId: 'makkah',
    articleId: 'mecca_before_islam',
    title: 'رحلة الشتاء والصيف',
    subtitle: 'شبكة إيقاع موسمي مستقلة ربطت مكة بأسواق اليمن شتاءً وبأسواق الشام صيفًا',
    eraLabel: 'إيقاع تجاري · قبل الإسلام',
    eraColor: '#2d8196',
    style: 'seasonal_dual',
    accentColor: '#3f9fb5',
    uncertaintyNote: 'تمثّل المسارات المحاور الموسمية الكبرى للإيلاف القريشي دون حصر لطرق القوافل الفرعية.',
    scenes: [
      {
        id: 'ws-1',
        title: 'مكة: عقدة الإيلاف بين إقليمين',
        placeLabel: 'مكة المكرمة',
        dateLabel: 'القرن السادس الميلادي',
        narration: 'في وادٍ غير ذي زرع، ابتكرت قريش عهود «الإيلاف» لتأمين قوافلها التجارية في اتجاهين متعاكسين يتبعان الفصول والمناخ.',
        lon: 39.826,
        lat: 21.422,
        zoom: 0.92,
        counterValue: 2,
        counterUnit: 'موسمان متكاملان في العام',
        vignette: 'trade_makkah'
      },
      {
        id: 'ws-2',
        title: 'رحلة الشتاء: جنوبًا إلى دفء اليمن',
        placeLabel: 'اليمن · صنعاء وموانئ الجنوب',
        dateLabel: 'موسم الشتاء',
        narration: 'مع برودة الشمال تتحرك القافلة جنوبًا عبر تهامة وعسير نحو اليمن، لتجلب البخور والطيوب والمنسوجات والسلع القادمة عبر بحر العرب.',
        lon: 44.206,
        lat: 15.354,
        zoom: 0.85,
        counterValue: 1120,
        counterUnit: 'كم جنوبًا في الشتاء',
        vignette: 'trade_winter_yemen',
        arcColor: '#d98a42',
        branchFromIdx: 0
      },
      {
        id: 'ws-3',
        title: 'رحلة الصيف: شمالًا إلى بُصرى الشام',
        placeLabel: 'بُصرى الشام · شمالًا',
        dateLabel: 'موسم الصيف',
        narration: 'وحين يشتد قيظ الجنوب تنطلق قافلة الصيف شمالًا بمحاذاة واحات الحجاز وتبوك نحو بُصرى وغزة لتبادل السلع بالحبوب والزيوت والمنسوجات.',
        lon: 36.48,
        lat: 32.52,
        zoom: 0.72,
        counterValue: 1350,
        counterUnit: 'كم شمالًا في الصيف',
        vignette: 'trade_summer_sham',
        arcColor: '#3f9fb5',
        branchFromIdx: 0
      },
      {
        id: 'ws-4',
        title: 'مواسم الأسواق: عكاظ ومجنة وذو المجاز',
        placeLabel: 'نطاق أسواق الحجاز حول مكة',
        dateLabel: 'ذروة الموسم',
        narration: 'تعود عوائد الرحلتين لتتقاطع في أسواق العرب الموسمية حول مكة، حيث يلتقي الاقتصاد بالشعر واللغة والتحكيم قبل موسم الحج.',
        lon: 40.32,
        lat: 21.46,
        zoom: 0.82,
        counterValue: 2470,
        counterUnit: 'كم إجمالي الذراعين الشمالي والجنوبي',
        vignette: 'trade_markets',
        arcColor: '#b88435',
        branchFromIdx: 0
      }
    ]
  },
  {
    id: 'hijra_story',
    hubId: 'makkah',
    articleId: 'hijra',
    title: 'الهجرة إلى المدينة المنورة',
    subtitle: 'مسار دقيق غيّر الاتجاه جنوبًا ثم ساحلًا قبل الوصول إلى واحة يثرب وتأسيس مجتمعها',
    eraLabel: 'صدر الإسلام · 1 هـ / 622 م',
    eraColor: '#3f9fb5',
    style: 'journey',
    accentColor: '#3f9fb5',
    uncertaintyNote: 'مسار تاريخي موثّق عبر المحطات الرئيسية؛ المواضع الدقيقة لبعض المنازل الفرعية على الساحل تقريبية.',
    scenes: [
      {
        id: 'hj-1',
        title: 'الانعطاف جنوبًا نحو غار ثور',
        placeLabel: 'جبل ثور · جنوب مكة',
        dateLabel: '622 م / 1 هـ',
        narration: 'بدل الاتجاه المباشر شمالًا، بدأ المسار بالخروج جنوبًا إلى غار ثور لثلاث ليالٍ، في خطوة تخطيطية حاسمة لتجاوز المطاردات.',
        lon: 39.85,
        lat: 21.377,
        zoom: 1.45,
        counterValue: 3,
        counterUnit: 'ليالٍ في غار ثور',
        vignette: 'hijra_thawr'
      },
      {
        id: 'hj-2',
        title: 'سلوك طريق الساحل غير المطروق',
        placeLabel: 'ساحل تهامة · عسفان وأم معبد',
        dateLabel: 'الطريق الساحلي الغربي',
        narration: 'انحدر الدليل نحو طريق الساحل الموازي للبحر الأحمر بعيدًا عن مسار القوافل المعتاد، عابرًا وديانًا ساحلية متعرجة شمالًا.',
        lon: 39.15,
        lat: 22.65,
        zoom: 1.12,
        counterValue: 220,
        counterUnit: 'كم عبر مسار الساحل',
        vignette: 'hijra_coast'
      },
      {
        id: 'hj-3',
        title: 'الوصول إلى قباء',
        placeLabel: 'قباء · أطراف يثرب الجنوبية',
        dateLabel: 'ربيع الأول 1 هـ',
        narration: 'بعد مسيرة امتدت نحو ثمانية أيام وصل الركب إلى واحة قباء على المدخل الجنوبي ليثرب، حيث أُسِّس أول مسجد في الإسلام.',
        lon: 39.617,
        lat: 24.439,
        zoom: 1.32,
        counterValue: 450,
        counterUnit: 'كم طول المسار التقريبي',
        vignette: 'hijra_quba'
      },
      {
        id: 'hj-4',
        title: 'المدينة المنورة وصحيفة المجتمع',
        placeLabel: 'المدينة المنورة',
        dateLabel: 'تأسيس التاريخ الهجري',
        narration: 'في قلب يثرب بدأت مرحلة تاريخية جديدة ببناء المسجد النبوي وكتابة صحيفة المدينة، وصارت الهجرة مبدأ التقويم الهجري.',
        lon: 39.611,
        lat: 24.468,
        zoom: 1.12,
        counterValue: 622,
        counterUnit: 'م · انطلاق التقويم الهجري',
        vignette: 'hijra_madinah'
      }
    ]
  },
  {
    id: 'darb_zubaydah_story',
    hubId: 'makkah',
    articleId: 'zub',
    title: 'درب زبيدة: هندسة الماء في الصحراء',
    subtitle: 'منظومة برك وقنوات ومنارات حوّلت الصحراء بين الكوفة ومكة إلى شريان مائي هندسي',
    eraLabel: 'العصر العباسي · القرن 8–9 م',
    eraColor: '#2d7a94',
    style: 'corridor',
    accentColor: '#3f9fb5',
    uncertaintyNote: 'تُظهر المحطات أبرز المنازل الموثقة أثريًا على مسار الدرب الممتد قرابة 1,400 كم.',
    scenes: [
      {
        id: 'zb-1',
        title: 'الكوفة: نقطة انطلاق القافلة',
        placeLabel: 'الكوفة · جنوب العراق',
        dateLabel: 'القرن الثاني الهجري',
        narration: 'من الكوفة تبدأ قوافل الحج والتجارة رحلتها عبر بادية قاسية، ما دفع السيدة زبيدة لتخطيط شبكة بنية مائية غير مسبوقة.',
        lon: 44.40,
        lat: 32.03,
        zoom: 0.78,
        counterValue: 1400,
        counterUnit: 'كم إجمالي مسار الدرب',
        vignette: 'zubaydah_pools'
      },
      {
        id: 'zb-2',
        title: 'زبالا والبرك الدائرية شمال المملكة',
        placeLabel: 'زبالا · قرب رفحاء',
        dateLabel: 'هندسة حصاد السيول',
        narration: 'بُنيت برك دائرية ومربعة مدرّجة مزودة بمصافٍ لتصفية الطمي ومجارٍ توجّه مياه السيول الموسمية وتحتفظ بها لأشهر.',
        lon: 43.55,
        lat: 29.40,
        zoom: 0.88,
        counterValue: 57,
        counterUnit: 'محطة وبركة رئيسية على الدرب',
        vignette: 'zubaydah_pools'
      },
      {
        id: 'zb-3',
        title: 'فيد: منتصف الطريق في حائل',
        placeLabel: 'فيد · منطقة حائل',
        dateLabel: 'عقدة المنتصف والمخازن',
        narration: 'شكّلت «فيد» المحطة الوسطى الأبرز لتخزين المؤن وإصلاح القوافل وتأمين الحجاج قبل اجتياز هضبة نجد الغربية.',
        lon: 42.52,
        lat: 27.12,
        zoom: 0.9,
        counterValue: 720,
        counterUnit: 'كم منتصف الدرب',
        vignette: 'zubaydah_desert'
      },
      {
        id: 'zb-4',
        title: 'بلوغ مكة ومشروع عين زبيدة',
        placeLabel: 'مكة المكرمة',
        dateLabel: 'استدامة الماء في المشاعر',
        narration: 'تُوج المسار بمشروع عين زبيدة الذي جلب المياه عبر قنوات مائلة من وادي نعمان إلى عرفات ومكة وبقي أثره قرونًا.',
        lon: 39.826,
        lat: 21.422,
        zoom: 0.84,
        counterValue: 1200,
        counterUnit: 'عام من بقاء الأثر المعماري',
        vignette: 'zubaydah_makkah'
      }
    ]
  },
  {
    id: 'hejaz_rail_story',
    hubId: 'hegra',
    articleId: 'hejaz_railway',
    title: 'سكة حديد الحجاز (1900–1908م)',
    subtitle: 'قاطرة بخار شقّت مسار الحج الشامي من دمشق عبر تبوك والحِجر حتى المدينة المنورة',
    eraLabel: 'مطلع القرن العشرين · 1908 م',
    eraColor: '#9c5a3c',
    style: 'engineering',
    accentColor: '#c46a42',
    uncertaintyNote: 'توقفت السكة عن التشغيل المنتظم بعد أحداث الحرب العالمية الأولى؛ وما زالت محطات تبوك والحِجر والمدينة قائمة كشواهد.',
    scenes: [
      {
        id: 'hr-1',
        title: 'دمشق: انطلاق المشروع والقطار',
        placeLabel: 'دمشق · الشام',
        dateLabel: '1900 م',
        narration: 'انطلق مشروع السكة بتمويل وتبرعات واسعة لاختصار رحلة الحج الشامي من نحو أربعين يومًا بالقوافل إلى بضعة أيام بالقطار.',
        lon: 36.29,
        lat: 33.51,
        zoom: 0.78,
        counterValue: 1308,
        counterUnit: 'كم طول الخط إلى المدينة',
        vignette: 'hejaz_damascus'
      },
      {
        id: 'hr-2',
        title: 'محطة تبوك وعبور شمال الحجاز',
        placeLabel: 'تبوك',
        dateLabel: '1906 م',
        narration: 'تشكّلت محطة تبوك كعقدة إدارية وفنية للصيانة والتزود بالماء والفحم في قلب السهول الشمالية.',
        lon: 36.57,
        lat: 28.38,
        zoom: 0.92,
        counterValue: 692,
        counterUnit: 'كم جنوب دمشق',
        vignette: 'hejaz_hegra'
      },
      {
        id: 'hr-3',
        title: 'الحِجر (مدائن صالح): القاطرة أمام الواجهات النبطية',
        placeLabel: 'الحِجر · العلا',
        dateLabel: '1907 م',
        narration: 'التقى الحديد والبخار بواجهات الأنباط المنحوتة قبل ألفي عام في محطة الحِجر التي ضمّت ورشة القاطرات وبيت السكة الحجري.',
        lon: 37.953,
        lat: 26.791,
        zoom: 1.15,
        counterValue: 955,
        counterUnit: 'كم من دمشق إلى الحِجر',
        vignette: 'hejaz_hegra'
      },
      {
        id: 'hr-4',
        title: 'محطة العنبرية في المدينة المنورة',
        placeLabel: 'المدينة المنورة',
        dateLabel: 'سبتمبر 1908 م',
        narration: 'دخل أول قطار محطة المدينة المنورة عام 1908م في مشهد تاريخي لا يزال مبناه الحجري اليوم متحفًا يوثّق تلك الحقبة.',
        lon: 39.611,
        lat: 24.468,
        zoom: 0.92,
        counterValue: 1908,
        counterUnit: 'م · وصول أول قطار للمدينة',
        vignette: 'hejaz_madinah'
      }
    ]
  },
  {
    id: 'riyadh_1902_story',
    hubId: 'riyadh',
    articleId: 'king_abdulaziz',
    title: 'استعادة الرياض وتأسيس الدولة الحديثة (1902م)',
    subtitle: 'مسيرة سرّية عبر الصحراء أعادت الرياض مركزًا لنجد وفتحت مسار توحيد المملكة',
    eraLabel: 'الدولة السعودية الثالثة · 1902 م',
    eraColor: '#3d8f68',
    style: 'campaign',
    accentColor: '#3d8f68',
    uncertaintyNote: 'توثّق المحطات المسار التاريخي العام لمسيرة شتاء 1901–1902 م وصولًا إلى الرياض في 5 شوال 1319 هـ (15 يناير 1902 م).',
    scenes: [
      {
        id: 'ry-1',
        title: 'الانطلاق من الكويت عبر أطراف الصحراء',
        placeLabel: 'الكويت · نقطة الانطلاق',
        dateLabel: 'أواخر 1901 م',
        narration: 'انطلق الملك عبدالعزيز مع رفاقه في حملة صغيرة وسريعة الحركة، متجهًا نحو عمق الصحراء الشرقية لتفادي الرصد.',
        lon: 47.97,
        lat: 29.37,
        zoom: 0.85,
        counterValue: 600,
        counterUnit: 'كم عبر الصحراء',
        vignette: 'riyadh_masmak'
      },
      {
        id: 'ry-2',
        title: 'الكمون في واحة يبرين وأطراف الدهناء',
        placeLabel: 'يبرين · جنوب شرق نجد',
        dateLabel: 'رمضان 1319 هـ',
        narration: 'أمضت المجموعة أسابيع في تخوم يبرين وصحراء الجافورة لإعداد خطة الدخول الهادئ ليلًا نحو الرياض.',
        lon: 48.96,
        lat: 23.27,
        zoom: 0.92,
        counterValue: 40,
        counterUnit: 'يومًا من التخفي والتخطيط',
        vignette: 'riyadh_masmak'
      },
      {
        id: 'ry-3',
        title: 'المصمك واستعادة الرياض فجر 5 شوال',
        placeLabel: 'الرياض · قصر المصمك',
        dateLabel: '15 يناير 1902 م',
        narration: 'تسلّل الملك عبدالعزيز ورفاقه إلى الرياض ليلًا وواجهوا الحامية عند بوابة المصمك فجرًا؛ لتبدأ ثلاثون عامًا من توحيد أقاليم المملكة.',
        lon: 46.716,
        lat: 24.631,
        zoom: 1.35,
        counterValue: 1902,
        counterUnit: 'م · نقطة تحوّل تاريخي',
        vignette: 'riyadh_masmak'
      }
    ]
  },
  {
    id: 'dammam7_story',
    hubId: 'dammam',
    articleId: 'oil_well',
    title: 'بئر الدمام رقم 7 (مارس 1938م)',
    subtitle: 'بعد ست محاولات مخيّبة، غيّر قرار الحفر الأعمق تاريخ الطاقة والعمران في المملكة',
    eraLabel: 'المملكة المعاصرة · 1938 م',
    eraColor: '#8b6ea8',
    style: 'engineering',
    accentColor: '#9b6db8',
    uncertaintyNote: 'تواريخ الحفر والتدفق التجاري (4 مارس 1938م) والعمق (~1,440 م في المنطقة العربية) موثّقة في السجلات الجيولوجية.',
    scenes: [
      {
        id: 'dm-1',
        title: 'ست آبار جافة على قبة الدمام',
        placeLabel: 'قبة الدمام · الظهران',
        dateLabel: '1935 – 1937 م',
        narration: 'توقّع الجيولوجيون تشابه التكوين مع البحرين، لكن ست آبار متتالية لم تعطِ إنتاجًا تجاريًا وارتفعت احتمالات الانسحاب.',
        lon: 50.11,
        lat: 26.31,
        zoom: 1.35,
        counterValue: 6,
        counterUnit: 'آبار متتالية دون جدوى تجارية',
        vignette: 'dammam_dry'
      },
      {
        id: 'dm-2',
        title: 'قرار الحفر الأعمق: 1,440 مترًا',
        placeLabel: 'بئر الدمام رقم 7 · الظهران',
        dateLabel: '4 مارس 1938 م',
        narration: 'بإصرار كبير الجيولوجيين ماكس ستاينكي، واصل الحفارون النزول إلى «المنطقة العربية» على عمق 1,440 مترًا فتدفّق النفط بكميات تجارية ضخمة.',
        lon: 50.13,
        lat: 26.315,
        zoom: 1.45,
        counterValue: 1440,
        counterUnit: 'مترًا عمق الاكتشاف',
        vignette: 'dammam_gusher'
      },
      {
        id: 'dm-3',
        title: 'من رأس تنورة إلى شريان العالم',
        placeLabel: 'ميناء رأس تنورة · الخليج العربي',
        dateLabel: 'مايو 1939 م',
        narration: 'مُدّ خط الأنابيب إلى ميناء رأس تنورة وشُحنت أول ناقلة نفط سعودية، لتبدأ موجة بناء المدن والموانئ وسكة الحديد نحو الرياض.',
        lon: 50.16,
        lat: 26.64,
        zoom: 1.15,
        counterValue: 1938,
        counterUnit: 'م · بئر الخير',
        vignette: 'dammam_gusher'
      }
    ]
  },
  {
    id: 'faw_incense_story',
    hubId: 'faw',
    articleId: 'faw',
    title: 'قوافل اللبان وعاصمة كندة في الفاو',
    subtitle: 'كيف ازدهرت مدينة كاملة على حافة الربع الخالي لأنها كانت بوابة طريق اللبان نحو الخليج والشمال',
    eraLabel: 'الممالك القديمة · 400 ق.م – 400 م',
    eraColor: '#d9a44b',
    style: 'corridor',
    accentColor: '#d9a44b',
    uncertaintyNote: 'تستند التواريخ والمحاور إلى مكتشفات التنقيبات الأثرية في قرية الفاو والنقوش المسندية في حِمى ونجران.',
    scenes: [
      {
        id: 'fw-1',
        title: 'بساتين اللبان وموانئ ظفار',
        placeLabel: 'ظفار · جنوب الجزيرة',
        dateLabel: 'الألف الأول ق.م',
        narration: 'من أشجار اللبان على السفوح الموسمية في جنوب الجزيرة تبدأ أثمن سلعة عطرية في العالم القديم رحلتها البرّية الطويلة.',
        lon: 54.09,
        lat: 17.01,
        zoom: 0.78,
        counterValue: 2400,
        counterUnit: 'عام قبل الحاضر',
        vignette: 'faw_incense'
      },
      {
        id: 'fw-2',
        title: 'آبار حِمى ونجران: بوابة الانقسام',
        placeLabel: 'بئر حِمى · نجران',
        dateLabel: 'مفترق الطرق القديم',
        narration: 'عند نجران وآبار حِمى تتفرّع القافلة: ذراع يتجه غربًا نحو الحجاز والبتراء، وآخر يشق طريقه شمال شرق نحو قلب نجد.',
        lon: 44.45,
        lat: 18.25,
        zoom: 0.88,
        counterValue: 1050,
        counterUnit: 'كم من ظفار إلى نجران',
        vignette: 'faw_incense'
      },
      {
        id: 'fw-3',
        title: 'قرية الفاو: سوق ومكتبة على حافة الرمال',
        placeLabel: 'قرية الفاو · جنوب طويق',
        dateLabel: 'ذروة مملكة كندة',
        narration: 'في ممرّ يخترق حافة طويق أقامت كندة مدينة متكاملة بأسواق وآبار عميقة وفنون برونزية وجداريات وتجارة ممتدة حتى البحرين والرافدين.',
        lon: 45.146,
        lat: 19.786,
        zoom: 1.15,
        counterValue: 800,
        counterUnit: 'عام من ازدهار المدينة',
        vignette: 'faw_incense'
      }
    ]
  }
];

export const CURATED_LANDMARKS: readonly CuratedLandmark[] = [
  {
    id: 'zamzam_landmark',
    hubId: 'makkah',
    title: 'بئر زمزم',
    subtitle: 'مقطع هيدرولوجي ومكاني داخل وادي إبراهيم — ظاهرة مائية ومَعلم قائم بذاته بلا ربط قسري بأحداث أخرى',
    kindLabel: 'مقطع معلم ومائية',
    plateType: 'zamzam',
    lon: 39.826,
    lat: 21.422,
    uncertaintyNote: 'الأعماق (~30.5 م إجمالًا: ~13.5 م طمي وادي إبراهيم + ~17 م شقوق الصخر القاعدي) مستندة إلى الدراسات الهيدروجيولوجية الموثقة لحوض مكة.',
    referenceSummary: 'تقع بئر زمزم شرق الكعبة بنحو عشرين مترًا في قاع وادي إبراهيم، وتستمد مياهها من تفاعل الطمي الرسوبي للوادي مع تشقّقات صخور الدرع العربي المحيطة.',
    parts: [
      {
        id: 'zm-surface',
        title: 'صحن المطاف وقاع وادي إبراهيم',
        tag: 'السطح · ~20 م شرق الكعبة',
        body: 'تتوسط البئر نقطة التقاء تصريف أودية مكة الضيقة المحاطة بالجبال الجرانيتية، ما يفسّر ثبات موضعها عبر القرون.'
      },
      {
        id: 'zm-alluvium',
        title: 'طبقة الطمي والرواسب الحصوية',
        tag: 'عمق 0 – 13.5 م',
        body: 'رواسب وادي إبراهيم المسامية التي تختزن مياه الأمطار الموسمية وترشّحها ببطء نحو تجويف البئر المبني بالحجارة.'
      },
      {
        id: 'zm-fracture',
        title: 'شقوق صخور الدرع العربي المتجوّية',
        tag: 'عمق 13.5 – 30.5 م',
        body: 'نطاق صخري بلوري متشقق يمدّ قاع البئر بتغذية جوفية عميقة متجددة عبر صدوع وشقوق حوض وادي إبراهيم.'
      },
      {
        id: 'zm-recharge',
        title: 'نطاق التغذية من شعاب مكة المحيطة',
        tag: 'حوض تصريف طبيعي',
        body: 'تغذي الأمطار الساقطة على جبال وشعاب الحوض العلوي لوادي إبراهيم هذا النظام المائي المحدود المساحة والعالي الانتظام.'
      }
    ]
  },
  {
    id: 'kiswa_landmark',
    hubId: 'makkah',
    articleId: 'craft_kiswa_workshops',
    title: 'صناعة كسوة الكعبة المشرفة',
    subtitle: 'تشريح حِرفي لمراحل الحرير الطبيعي وخيوط الفضة المذهّبة وخط الثلث في مجمع الملك عبدالعزيز بمكة',
    kindLabel: 'تشريح حرفة وفن',
    plateType: 'kiswa',
    lon: 39.80,
    lat: 21.43,
    referenceSummary: 'حرفة تقليدية ومؤسسية دقيقة تجمع بين صباغة الحرير الطبيعي، والنسيج الجاكارد، والتطريز اليدوي بأسلاك الفضة المطلية بالذهب.',
    parts: [
      {
        id: 'ks-silk',
        title: 'النسيج الحريري الأسود الطبيعي',
        tag: 'الطبقة الأساسية · ~670 كجم حرير',
        body: 'يُصبغ الحرير الخام بالأسود العميق ويُنسج بنقوش هندسية دقيقة لا تظهر إلا مع انكسار الضوء.'
      },
      {
        id: 'ks-belt',
        title: 'الحزام والآيات المذهّبة',
        tag: 'خيوط فضة مطلية بالذهب',
        body: 'تُثبّت حشوات قطنية بارزة فوق القماش ثم تُغطّى يدويًا بغرز كثيفة من أسلاك الفضة والذهب لإبراز حروف خط الثلث.'
      },
      {
        id: 'ks-curtain',
        title: 'ستارة باب الكعبة (البرقع)',
        tag: 'أدق أجزاء التطريز',
        body: 'قطعة مستقلة عالية الكثافة من الزخارف النباتية والهندسية والآيات، تستغرق أشهرًا من العمل اليدوي المتخصص.'
      },
      {
        id: 'ks-lining',
        title: 'البطانة والتركيب الموسمي',
        tag: 'التدعيم الهيكلي',
        body: 'تُبطَّن الجوانب الأربعة بقطن متين يحفظ ثبات الكسوة في مواجهة الرياح والشمس قبل استبدالها السنوي.'
      }
    ]
  },
  {
    id: 'haram_expansion',
    hubId: 'makkah',
    articleId: 'holy_mosques_expansion',
    title: 'توسعات الحرمين الشريفين',
    subtitle: 'تطور معماري وهندسي متدرّج للصحن والأروقة والقباب والخدمات عبر العصور',
    kindLabel: 'مقارنة معمارية',
    plateType: 'haram_evolution',
    lon: 39.826,
    lat: 21.422,
    referenceSummary: 'شهد المسجد الحرام تحوّلًا عمرانيًا غير مسبوق من الفناء المحدود المحاط بالأروقة التاريخية إلى منظومة معمارية متعددة الأدوار.',
    parts: [
      {
        id: 'hr-historic',
        title: 'النواة والرواق التاريخي',
        tag: 'العمارة الإسلامية المتعاقبة',
        body: 'صحن المطاف المحاط بالبوائك والقباب الحجرية المتناسبة مع مقياس المشاة والمناخ الحار.'
      },
      {
        id: 'hr-first',
        title: 'التوسعة السعودية الأولى والثانية',
        tag: '1955 – 1990 م',
        body: 'دمج المسعى ضمن البناء المسقوف ورفع الطاقة الاستيعابية بأدوار متعددة مع الحفاظ على البوابة والتناظر المعماري.'
      },
      {
        id: 'hr-modern',
        title: 'التوسعة السعودية الثالثة والمنظومة الذكية',
        tag: 'القرن الحادي والعشرون',
        body: 'ساحات مظلّلة وتكييف هائل وتدفقات حركة مفصولة المستويات لاستيعاب الملايين بأمان وانسيابية.'
      }
    ]
  },
  {
    id: 'tuwaiq_landmark',
    hubId: 'riyadh',
    articleId: 'tuwaiq_geography',
    title: 'جبل طويق: حافة البحر الجوراسي',
    subtitle: 'مقطع جيولوجي يكشف أن هضبة نجد كانت قاع بحر دافئ قبل أكثر من 150 مليون عام',
    kindLabel: 'مقطع جيولوجي',
    plateType: 'tuwaiq',
    lon: 46.32,
    lat: 24.85,
    referenceSummary: 'يمتد جرف طويق نحو 800 كم على شكل قوس جيري شاهق يضم أحافير شعاب مرجانية وأمونيتات بحرية من العصر الجوراسي.',
    parts: [
      {
        id: 'tw-cap',
        title: 'الهضبة الجيرية العلوية',
        tag: 'قمة الجرف · جير مقاوم للتعرية',
        body: 'طبقات سميكة من الحجر الجيري تحمي الحافة من الانهيار وتشرف على السهل الغربي بإطلالة حادة.'
      },
      {
        id: 'tw-fossil',
        title: 'طبقات الأحافير البحرية الجوراسية',
        tag: '~160 مليون سنة',
        body: 'شعاب مرجانية وأصداف وأمونيتات محفوظة داخل الصخر تثبت غمر بحر تيثس القديم لوسط الجزيرة.'
      },
      {
        id: 'tw-talus',
        title: 'المنحدرات والأودية التحتية',
        tag: 'تكوينات أقدم وتعرية مائية',
        body: 'صخور طينية ورملية ألين تآكلت أسرع من القمة الجيرية، فصنعت المشهد الدرامي لـ«نهاية العالم».'
      }
    ]
  },
  {
    id: 'hegra_landmark',
    hubId: 'hegra',
    articleId: 'hegra',
    title: 'واجهات الحِجر النبطية (النحت من الأعلى)',
    subtitle: 'كيف نحت البنّاؤون الأنباط واجهات شاهقة في الصخر الرملي بدقّة هندسية من السقف نزولًا إلى الباب',
    kindLabel: 'تشريح معماري صخري',
    plateType: 'hegra',
    lon: 37.953,
    lat: 26.791,
    referenceSummary: 'تضم الحِجر (مدائن صالح) أكثر من مئة واجهة مقبرة نبطية منحوتة في الصخر الرملي ومؤرّخة بنقوش تذكر اسم المالك والنحّات والسنة.',
    parts: [
      {
        id: 'hg-crow',
        title: 'الشرفات المدرّجة العلوية',
        tag: 'بداية النحت من الأعلى',
        body: 'بدأ النحّاتون من أعلى الكتلة الصخرية دون سقالات خشبية معقدة؛ فالصخر نفسه كان منصّة عملهم أثناء النزول.'
      },
      {
        id: 'hg-frieze',
        title: 'الإفريز والأعمدة المدمجة',
        tag: 'مزيج نبطي – متوسطي',
        body: 'تزاوج فريد بين العناصر الشرقية القديمة والأعمدة والتيجان النبطية المقطوعة بدقة في صخر واحد.'
      },
      {
        id: 'hg-inscription',
        title: 'لوحة النقش التأريخي والقانوني',
        tag: 'توثيق نبطي مباشر',
        body: 'تحمل الواجهات نقوشًا بالخط النبطي تحدد ملكية القبر وسنة نحته في عهد ملوك الأنباط (القرن الأول الميلادي).'
      },
      {
        id: 'hg-chamber',
        title: 'الحجرة الداخلية',
        tag: 'فراغ منحوت بعمق الصخر',
        body: 'على عكس ثراء الواجهة الخارجية، صُمّمت الحجرات الداخلية ببساطة صارمة تضم كوى دفن محفورة في الجدران.'
      }
    ]
  },
  {
    id: 'lunayyir_landmark',
    hubId: 'madinah',
    title: 'سرب حرة لونير (2009م): صهارة لم تبلغ السطح',
    subtitle: 'مقطع تحت سطحي يفسّر كيف تسبّب قاطع صهاري متوقف على عمق كيلومترات في أكثر من 30 ألف هزة دقيقة',
    kindLabel: 'مقطع بركاني وجيوفيزيائي',
    plateType: 'lunayyir',
    lon: 37.75,
    lat: 25.17,
    uncertaintyNote: 'تعتمد التقديرات على بيانات الرصد الزلزالي وصور الرادار الفضائي (InSAR) لحادثة ربيع 2009 م.',
    referenceSummary: 'سجّلت حرة لونير غرب المدينة المنورة نشاطًا زلزاليًا مكثفًا عام 2009م نتيجة تداخل قاطع صهاري توقف تحت السطح دون ثوران بركاني.',
    parts: [
      {
        id: 'ln-basalt',
        title: 'حقول البازلت والتشوه السطحي',
        tag: 'السطح · صدع سطحي ~8 كم',
        body: 'كشف الرادار الفضائي ارتفاعًا طفيفًا وتباعدًا للقشرة فوق القاطع الصاعد دون انبثاق حمم إلى السطح.'
      },
      {
        id: 'ln-swarm',
        title: 'نطاق السرب الزلزالي',
        tag: 'عمق 2 – 6 كم · >30,000 هزة',
        body: 'أدّى ضغط الصهارة الصاعدة إلى تكسّر الصخور القشرية فوقها مطلقًا سلسلة هزات رُصدت بدقة وأدت لإخلاء احترازي.'
      },
      {
        id: 'ln-dike',
        title: 'القاطع الصهاري المتوقف',
        tag: 'عمق ~6 – 12 كم',
        body: 'صهارة ساخنة شقّت طريقها صعودًا ثم بردت وتوقّفت قبل الوصول إلى السطح؛ شاهد حي على نشاط الحرّات الجيولوجي.'
      }
    ]
  }
];

export const STORIES_BY_ID: Record<string, CuratedStory> = Object.fromEntries(
  CURATED_STORIES.map((s) => [s.id, s])
);

export const LANDMARKS_BY_ID: Record<string, CuratedLandmark> = Object.fromEntries(
  CURATED_LANDMARKS.map((l) => [l.id, l])
);

export const HUBS_BY_ID: Record<string, CuratedHub> = Object.fromEntries(
  CURATED_HUBS.map((h) => [h.id, h])
);
