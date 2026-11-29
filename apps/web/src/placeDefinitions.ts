/* Public labels and category mapping only; synchronized with ontology/knowledge_definitions.v1.json. */
export const placeDefinitions:{version:string;domains:{id:string;label:string;lens:string}[];category_roots:Record<string,string[]>} = {
  "version": "kdb-v1",
  "domains": [
    {
      "id": "natural_history",
      "label": "التاريخ الطبيعي العميق",
      "lens": "الأرض"
    },
    {
      "id": "geology",
      "label": "الجيولوجيا",
      "lens": "الأرض"
    },
    {
      "id": "geography",
      "label": "الجغرافيا",
      "lens": "الأرض"
    },
    {
      "id": "water",
      "label": "المياه",
      "lens": "الطبيعة"
    },
    {
      "id": "climate",
      "label": "المناخ",
      "lens": "الطبيعة"
    },
    {
      "id": "biodiversity",
      "label": "الحياة الفطرية",
      "lens": "الطبيعة"
    },
    {
      "id": "human",
      "label": "الإنسان والاستيطان",
      "lens": "الإنسان"
    },
    {
      "id": "civilization",
      "label": "الحضارات",
      "lens": "الحضارة"
    },
    {
      "id": "culture",
      "label": "اللغات والثقافة",
      "lens": "المعرفة والثقافة"
    },
    {
      "id": "science",
      "label": "العلم والتقنية",
      "lens": "المعرفة والثقافة"
    },
    {
      "id": "economy",
      "label": "الاقتصاد والموارد",
      "lens": "الموارد والاقتصاد"
    },
    {
      "id": "urbanism",
      "label": "العمران",
      "lens": "الموارد والاقتصاد"
    },
    {
      "id": "global_connections",
      "label": "الاتصال العالمي",
      "lens": "العلاقات"
    }
  ],
  "category_roots": {
    "التاريخ الطبيعي": [
      "natural_history"
    ],
    "الجيولوجيا العميقة والأحافير": [
      "natural_history",
      "geology"
    ],
    "الجيولوجيا والأحافير": [
      "natural_history",
      "geology"
    ],
    "الجيولوجيا والتاريخ الطبيعي العميق": [
      "natural_history",
      "geology"
    ],
    "الأقاليم الجيولوجية": [
      "geology"
    ],
    "البراكين والحرات": [
      "geology"
    ],
    "الجيولوجيا": [
      "geology"
    ],
    "البحار والبيئات الساحلية": [
      "geography",
      "biodiversity"
    ],
    "الجغرافيا": [
      "geography"
    ],
    "الجغرافيا الحضارية المقارنة": [
      "geography",
      "global_connections"
    ],
    "الجغرافيا الزراعية التاريخية": [
      "geography",
      "economy"
    ],
    "الجغرافيا المحلية": [
      "geography"
    ],
    "الجغرافيا والموارد والحياة الفطرية": [
      "geography",
      "biodiversity",
      "economy"
    ],
    "المناطق الإدارية": [
      "geography"
    ],
    "الواحات": [
      "geography",
      "water"
    ],
    "هندسة المياه": [
      "water",
      "science"
    ],
    "المياه الجوفية": [
      "water"
    ],
    "المياه والأحواض": [
      "water"
    ],
    "المناخ القديم والتاريخ البيئي": [
      "climate"
    ],
    "المناخ والأقاليم البيئية": [
      "climate"
    ],
    "التنوع الحيوي": [
      "biodiversity"
    ],
    "التنوع الحيوي والبيئات": [
      "biodiversity"
    ],
    "التنوع النباتي والبيئات": [
      "biodiversity"
    ],
    "الطبيعة": [
      "biodiversity"
    ],
    "المحميات الطبيعية": [
      "biodiversity"
    ],
    "الموارد والتنوع الحيوي": [
      "biodiversity",
      "economy"
    ],
    "الآثار والاستيطان": [
      "human",
      "civilization"
    ],
    "الآثار والتاريخ الاجتماعي": [
      "human",
      "civilization"
    ],
    "الآثار والمشهد البشري": [
      "human",
      "civilization"
    ],
    "التاريخ الاجتماعي والمؤسسي": [
      "human",
      "civilization"
    ],
    "المجتمعات": [
      "human"
    ],
    "عصور ما قبل التاريخ": [
      "human"
    ],
    "ما قبل التاريخ": [
      "human"
    ],
    "مجتمعات الواحات القديمة": [
      "human",
      "civilization"
    ],
    "الرحلات": [
      "human",
      "global_connections"
    ],
    "الآثار": [
      "civilization"
    ],
    "الأحداث": [
      "civilization"
    ],
    "التاريخ الإسلامي": [
      "civilization"
    ],
    "التاريخ المحلي": [
      "civilization"
    ],
    "الحضارات": [
      "civilization"
    ],
    "الدولة السعودية": [
      "civilization"
    ],
    "المدن والمراكز القديمة": [
      "civilization",
      "urbanism"
    ],
    "الممالك والكيانات القديمة": [
      "civilization"
    ],
    "المنشآت الحجرية": [
      "civilization"
    ],
    "مدن الحضارة الإسلامية": [
      "civilization",
      "urbanism"
    ],
    "التراث": [
      "culture"
    ],
    "التراث الحي": [
      "culture"
    ],
    "التراث الصناعي": [
      "culture",
      "economy"
    ],
    "الحرف التقليدية": [
      "culture"
    ],
    "اللغات والنقوش": [
      "culture"
    ],
    "النقوش والفخار القديم": [
      "culture"
    ],
    "العمران والتراث": [
      "culture",
      "urbanism"
    ],
    "الاقتصاد والكتابات القديمة": [
      "culture",
      "economy"
    ],
    "الاتصال الثقافي عبر القارات": [
      "culture",
      "global_connections"
    ],
    "الاقتصاد والتقنيات القديمة": [
      "science",
      "economy"
    ],
    "الشخصيات والمؤلفات": [
      "science"
    ],
    "العلوم والتقنيات التاريخية": [
      "science"
    ],
    "العلوم والمعارف": [
      "science"
    ],
    "المؤسسات العلمية والاجتماعية": [
      "science"
    ],
    "الاقتصاد": [
      "economy"
    ],
    "التجارة والملاحة القديمة": [
      "economy",
      "global_connections"
    ],
    "الزراعة والتربة والموارد": [
      "economy"
    ],
    "الزراعة والموارد": [
      "economy"
    ],
    "الطاقة": [
      "economy"
    ],
    "الموارد الطبيعية": [
      "economy"
    ],
    "الموارد المعدنية": [
      "economy"
    ],
    "شبكات التبادل": [
      "economy",
      "global_connections"
    ],
    "العمارة المحلية": [
      "urbanism"
    ],
    "العمران الريفي": [
      "urbanism"
    ],
    "العمران والمؤسسات الحديثة": [
      "urbanism"
    ],
    "النقل": [
      "urbanism"
    ],
    "الموانئ التاريخية": [
      "urbanism",
      "global_connections"
    ],
    "طرق الحج والنقل": [
      "urbanism",
      "global_connections"
    ],
    "الاتصال الحضاري والملاحة": [
      "global_connections"
    ],
    "الحج": [
      "global_connections"
    ],
    "العلاقات الدولية": [
      "global_connections"
    ],
    "المؤسسات والاتصال الحضاري": [
      "global_connections"
    ],
    "عبر القارات": [
      "global_connections"
    ]
  }
};
