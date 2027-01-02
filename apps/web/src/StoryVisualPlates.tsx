import {useState} from 'react';
import type {CuratedLandmark, VignetteKey} from './storyCatalog';

const INK = '#2a2016';
const MUTED = '#6a5640';
const GOLD = '#b88435';
const TERRA = '#b85d3b';
const TEAL = '#2c768c';
const GREEN = '#3d7d59';

/**
 * Bespoke warm parchment-and-ink miniature visual vignette for each Story Scene.
 * Crafted to feel like an illustrated historical atlas plate (NOT a BI chart).
 */
export function StorySceneVignette({vignette}: {vignette: VignetteKey}) {
  if (vignette === 'elephant_sanaa' || vignette === 'elephant_sarawat' || vignette === 'elephant_mughammas' || vignette === 'elephant_makkah') {
    const halted = vignette === 'elephant_mughammas' || vignette === 'elephant_makkah';
    return (
      <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="مشهد مصور من عام الفيل">
        <rect x="0" y="0" width="180" height="96" rx="10" fill="#efe2c4" />
        {/* Warm desert sky halo */}
        <circle cx="144" cy="24" r="18" fill="#e5b96b" fillOpacity="0.45" />
        {/* Sarawat jagged mountain ridge */}
        <path d="M 0 76 L 30 46 L 56 62 L 88 34 L 118 58 L 150 42 L 180 68 L 180 96 L 0 96 Z" fill="#c79e6c" fillOpacity="0.58" />
        <path d="M 0 82 L 42 58 L 84 72 L 128 52 L 180 78 L 180 96 L 0 96 Z" fill="#9c7248" fillOpacity="0.5" />
        {/* Caravan / Elephant stylized warm ink silhouette */}
        <g transform={halted ? 'translate(58, 52)' : 'translate(74, 48)'}>
          <ellipse cx="14" cy="14" rx="16" ry="11" fill={INK} />
          <circle cx="29" cy="11" r="7" fill={INK} />
          <path d="M 35 12 Q 41 18 37 25" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M 33 16 L 40 18" stroke="#f8efd9" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="4" y="21" width="4.5" height="11" rx="2" fill={INK} />
          <rect x="19" y="21" width="4.5" height="11" rx="2" fill={INK} />
          <rect x="9" y="0" width="12" height="6" rx="2" fill={TERRA} />
        </g>
        {halted && (
          <g>
            {/* Distant Sanctuary cube silhouette on horizon */}
            <rect x="136" y="48" width="16" height="18" fill="#231c15" stroke={GOLD} strokeWidth="1.2" />
            <line x1="136" y1="53" x2="152" y2="53" stroke={GOLD} strokeWidth="1.4" />
            {/* Protective boundary arc */}
            <path d="M 118 76 Q 112 52 126 32" fill="none" stroke={TERRA} strokeWidth="1.8" strokeDasharray="3 3" />
          </g>
        )}
      </svg>
    );
  }

  if (vignette.startsWith('trade_')) {
    const isWinter = vignette === 'trade_winter_yemen';
    const isSummer = vignette === 'trade_summer_sham';
    return (
      <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="مشهد رحلة الشتاء والصيف">
        <rect x="0" y="0" width="180" height="96" rx="10" fill="#efe2c4" />
        {/* Dual seasonal compass */}
        <path d="M 90 48 Q 134 22 158 26" fill="none" stroke={TEAL} strokeWidth={isSummer ? 3.5 : 2} strokeDasharray={isSummer ? '' : '4 3'} />
        <path d="M 90 48 Q 46 74 22 70" fill="none" stroke={TERRA} strokeWidth={isWinter ? 3.5 : 2} strokeDasharray={isWinter ? '' : '4 3'} />
        <circle cx="158" cy="26" r="6" fill={TEAL} />
        <circle cx="22" cy="70" r="6" fill={TERRA} />
        {/* Central Makkah hub */}
        <circle cx="90" cy="48" r="14" fill="#fbf4e4" stroke={GOLD} strokeWidth="2" />
        <rect x="85" y="43" width="10" height="10" fill={INK} />
        <text x="148" y="16" textAnchor="middle" fill={TEAL} fontSize="9.5" fontWeight="700">الشام · صيفًا</text>
        <text x="38" y="88" textAnchor="middle" fill={TERRA} fontSize="9.5" fontWeight="700">اليمن · شتاءً</text>
      </svg>
    );
  }

  if (vignette.startsWith('hijra_')) {
    return (
      <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="مشهد الهجرة إلى المدينة">
        <rect x="0" y="0" width="180" height="96" rx="10" fill="#ece2ca" />
        {/* Red Sea coastal strip on left */}
        <path d="M 0 0 L 42 0 Q 52 46 34 96 L 0 96 Z" fill="#5e96ab" fillOpacity="0.45" />
        {/* Detour path: south to Thawr -> west to coast -> north to Madinah */}
        <path d="M 118 72 Q 124 84 106 84 Q 62 76 58 46 Q 64 20 112 20" fill="none" stroke={TEAL} strokeWidth="2.6" strokeDasharray="4 3" />
        <circle cx="118" cy="72" r="5" fill={GOLD} stroke={INK} strokeWidth="1.2" />
        <circle cx="106" cy="84" r="4" fill={TERRA} />
        <circle cx="112" cy="20" r="6" fill={GREEN} stroke={INK} strokeWidth="1.3" />
        <text x="136" y="75" fill={INK} fontSize="9" fontWeight="700">مكة</text>
        <text x="136" y="23" fill={GREEN} fontSize="9" fontWeight="700">المدينة</text>
        <text x="20" y="50" fill="#23576b" fontSize="8.5" fontWeight="700">الساحل</text>
      </svg>
    );
  }

  if (vignette.startsWith('zubaydah_')) {
    return (
      <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="برك درب زبيدة المائية">
        <rect x="0" y="0" width="180" height="96" rx="10" fill="#efe2c4" />
        {/* Stepped circular stone desert reservoir */}
        <ellipse cx="90" cy="54" rx="54" ry="26" fill="#d5be95" stroke={INK} strokeWidth="1.4" />
        <ellipse cx="90" cy="54" rx="42" ry="19" fill="#b79c71" stroke={INK} strokeWidth="1" />
        <ellipse cx="90" cy="55" rx="31" ry="13" fill="#4f95ad" fillOpacity="0.86" stroke="#225b6e" strokeWidth="1.2" />
        <path d="M 16 26 Q 50 38 72 48" fill="none" stroke={TEAL} strokeWidth="2.5" strokeDasharray="3 3" />
        <text x="90" y="20" textAnchor="middle" fill={INK} fontSize="9.5" fontWeight="700">بركة دائرية لحصاد السيول</text>
      </svg>
    );
  }

  if (vignette.startsWith('hejaz_')) {
    return (
      <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="سكة حديد الحجاز">
        <rect x="0" y="0" width="180" height="96" rx="10" fill="#eee0c1" />
        {/* Sandstone Hegra cliff behind tracks */}
        <path d="M 110 72 L 116 22 L 164 22 L 170 72 Z" fill="#c79563" stroke="#855a34" strokeWidth="1.2" />
        <rect x="134" y="50" width="12" height="22" fill="#4d3420" />
        {/* Steam locomotive silhouette */}
        <line x1="10" y1="74" x2="170" y2="74" stroke={INK} strokeWidth="2" />
        <rect x="28" y="48" width="54" height="20" rx="3" fill="#3a2f27" />
        <rect x="24" y="40" width="18" height="28" rx="2" fill="#5e3e28" />
        <rect x="68" y="36" width="7" height="14" fill="#3a2f27" />
        <circle cx="75" cy="28" r="6" fill="#fff8ea" fillOpacity="0.8" />
        <circle cx="86" cy="22" r="8" fill="#fff8ea" fillOpacity="0.65" />
        <circle cx="38" cy="70" r="5" fill={GOLD} stroke={INK} strokeWidth="1.4" />
        <circle cx="56" cy="70" r="5" fill={GOLD} stroke={INK} strokeWidth="1.4" />
        <circle cx="74" cy="70" r="5" fill={GOLD} stroke={INK} strokeWidth="1.4" />
      </svg>
    );
  }

  if (vignette.startsWith('dammam_')) {
    const gusher = vignette === 'dammam_gusher';
    return (
      <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="بئر الدمام رقم 7">
        <rect x="0" y="0" width="180" height="96" rx="10" fill="#efe2c4" />
        <rect x="0" y="68" width="180" height="28" fill="#c7a97c" />
        <rect x="0" y="80" width="180" height="16" fill="#6f5a44" />
        {/* Derrick tower */}
        <path d="M 74 68 L 86 20 L 94 20 L 106 68" fill="none" stroke={INK} strokeWidth="2.2" />
        <line x1="80" y1="48" x2="100" y2="48" stroke={INK} strokeWidth="1.4" />
        <line x1="83" y1="34" x2="97" y2="34" stroke={INK} strokeWidth="1.4" />
        <line x1="90" y1="20" x2="90" y2="90" stroke={TERRA} strokeWidth="1.8" strokeDasharray="3 2" />
        {gusher && (
          <path d="M 90 20 Q 76 6 62 18 M 90 20 Q 104 6 118 18" fill="none" stroke="#261e17" strokeWidth="3.2" strokeLinecap="round" />
        )}
      </svg>
    );
  }

  // Default: Masmak / Faw citadel & caravan horizon
  return (
    <svg className="hm-vig-svg" viewBox="0 0 180 96" role="img" aria-label="مشهد تاريخي من الجزيرة العربية">
      <rect x="0" y="0" width="180" height="96" rx="10" fill="#efe2c4" />
      <path d="M 0 72 Q 60 58 180 70 L 180 96 L 0 96 Z" fill="#c8a06b" />
      {/* Mudbrick fortress / caravan gateway */}
      <rect x="46" y="34" width="88" height="40" fill="#d9ba86" stroke="#7d5932" strokeWidth="1.5" />
      <rect x="40" y="24" width="16" height="50" fill="#c9a168" stroke="#7d5932" strokeWidth="1.4" />
      <rect x="124" y="24" width="16" height="50" fill="#c9a168" stroke="#7d5932" strokeWidth="1.4" />
      <rect x="82" y="52" width="16" height="22" rx="7" fill="#593a1e" />
    </svg>
  );
}

export interface LandmarkPlateModalProps {
  landmark: CuratedLandmark;
  onClose: () => void;
}

/**
 * Intimate In-Canvas Museum Plate for a Standalone Landmark / Craft / Phenomenon.
 * Opens beside the tile on the warm parchment side-plate WITHOUT turning it into a fake story!
 */
export function LandmarkMuseumPlate({landmark, onClose}: LandmarkPlateModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [showRef, setShowRef] = useState(false);
  const cur = landmark.parts[activeIdx] ?? landmark.parts[0];

  const renderInteractiveSvg = () => {
    if (landmark.plateType === 'zamzam') {
      return (
        <svg className="hm-svg" viewBox="0 0 460 250" role="img" aria-label="مقطع هيدرولوجي ومكاني لبئر زمزم">
          <text x="444" y="20" textAnchor="end" fill={INK} fontSize="12" fontWeight="700">
            مقطع هيدرولوجي لوادي إبراهيم وبئر زمزم (انقر أي نطاق)
          </text>
          {/* Surrounding Makkah hills & recharge arrows (Part 3) */}
          <g className="hm-hit" onClick={() => setActiveIdx(3)}>
            <path d="M 14 78 L 62 34 L 116 78 Z" fill="#a88b67" fillOpacity={activeIdx === 3 ? 0.92 : 0.6} stroke={activeIdx === 3 ? TERRA : '#755c42'} strokeWidth={activeIdx === 3 ? 2.2 : 1} />
            <path d="M 344 78 L 398 32 L 446 78 Z" fill="#a88b67" fillOpacity={activeIdx === 3 ? 0.92 : 0.6} stroke={activeIdx === 3 ? TERRA : '#755c42'} strokeWidth={activeIdx === 3 ? 2.2 : 1} />
            <path d="M 76 74 Q 130 98 188 122" fill="none" stroke={TEAL} strokeWidth="2" strokeDasharray="4 3" />
            <path d="M 384 74 Q 330 98 272 122" fill="none" stroke={TEAL} strokeWidth="2" strokeDasharray="4 3" />
            <text x="400" y="56" textAnchor="middle" fill="#fff8ea" fontSize="9.5" fontWeight="700">شعاب مكة</text>
          </g>
          {/* Surface & Kaaba spatial reference (Part 0) */}
          <g className="hm-hit" onClick={() => setActiveIdx(0)}>
            <rect x="112" y="72" width="236" height="14" rx="3" fill={activeIdx === 0 ? '#f0dec0' : '#e6d6b8'} stroke={activeIdx === 0 ? TERRA : '#9e845c'} strokeWidth={activeIdx === 0 ? 2 : 1} />
            <rect x="140" y="42" width="28" height="30" fill="#231c15" stroke={GOLD} strokeWidth="1.5" />
            <line x1="140" y1="50" x2="168" y2="50" stroke={GOLD} strokeWidth="1.6" />
            <text x="154" y="36" textAnchor="middle" fill={INK} fontSize="9.5" fontWeight="700">الكعبة</text>
            <line x1="172" y1="62" x2="218" y2="62" stroke={GOLD} strokeWidth="1.4" strokeDasharray="2 2" />
            <text x="195" y="57" textAnchor="middle" fill={MUTED} fontSize="8.5" fontWeight="700">~20 م</text>
          </g>
          {/* Alluvial Wadi Ibrahim layer (Part 1: 0 - 13.5m) */}
          <g className="hm-hit" onClick={() => setActiveIdx(1)}>
            <rect x="14" y="86" width="432" height="68" fill="#d9be8c" fillOpacity={activeIdx === 1 ? 0.96 : 0.72} stroke={activeIdx === 1 ? TERRA : '#9e8156'} strokeWidth={activeIdx === 1 ? 2.2 : 1} />
            <text x="434" y="114" textAnchor="end" fill={INK} fontSize="11" fontWeight="700">طمي وحصى وادي إبراهيم</text>
            <text x="434" y="131" textAnchor="end" fill="#4f3e2d" fontSize="9.5">عمق 0 – 13.5 م (خزان رسوبي مسامي)</text>
          </g>
          {/* Fractured Arabian Shield bedrock (Part 2: 13.5 - 30.5m) */}
          <g className="hm-hit" onClick={() => setActiveIdx(2)}>
            <rect x="14" y="154" width="432" height="84" rx="4" fill="#5e524b" fillOpacity={activeIdx === 2 ? 0.96 : 0.8} stroke={activeIdx === 2 ? GOLD : '#3e3530'} strokeWidth={activeIdx === 2 ? 2.2 : 1} />
            <path d="M 80 162 L 130 194 L 194 206 M 370 164 L 312 192 L 266 208 M 230 238 L 230 218" fill="none" stroke="#8ad3e8" strokeWidth="1.6" strokeDasharray="3 3" />
            <text x="434" y="186" textAnchor="end" fill="#fff7e8" fontSize="11" fontWeight="700">صخور الدرع العربي المتشققة</text>
            <text x="434" y="203" textAnchor="end" fill="#dfd5c7" fontSize="9.5">عمق 13.5 – 30.5 م (تغذية عبر الشقوق)</text>
          </g>
          {/* The Well Shaft itself */}
          <rect x="214" y="72" width="32" height="150" fill="#fbf4e2" stroke={INK} strokeWidth="1.8" />
          <rect x="216" y="128" width="28" height="92" fill="#3f9fb5" fillOpacity="0.88" />
          <text x="230" y="233" textAnchor="middle" fill="#a8e4f5" fontSize="9.5" fontWeight="700">~30.5 م</text>
        </svg>
      );
    }

    if (landmark.plateType === 'kiswa') {
      return (
        <svg className="hm-svg" viewBox="0 0 460 250" role="img" aria-label="تشريح حرفة صناعة كسوة الكعبة">
          <text x="444" y="20" textAnchor="end" fill={INK} fontSize="12" fontWeight="700">
            تشريح طبقات وحرفة كسوة الكعبة (انقر أي عنصر)
          </text>
          {/* Base Black Silk Drape (Part 0) */}
          <g className="hm-hit" onClick={() => setActiveIdx(0)}>
            <rect x="86" y="34" width="288" height="196" rx="8" fill="#1e1b18" stroke={activeIdx === 0 ? GOLD : '#4c4338'} strokeWidth={activeIdx === 0 ? 3 : 1.5} />
            <text x="360" y="216" textAnchor="end" fill="#d9cbb0" fontSize="9.5">الحرير الطبيعي الأسود المنقوش</text>
          </g>
          {/* Embroidered Golden Belt (Part 1) */}
          <g className="hm-hit" onClick={() => setActiveIdx(1)}>
            <rect x="88" y="64" width="284" height="36" fill={activeIdx === 1 ? '#d4a348' : '#b88435'} fillOpacity="0.92" stroke="#f7dfa8" strokeWidth={activeIdx === 1 ? 2.4 : 1} />
            <text x="230" y="86" textAnchor="middle" fill="#1e1710" fontSize="12" fontWeight="700">
              الحزام المذهّب · خط الثلث بأسلاك الفضة والذهب
            </text>
          </g>
          {/* Door Curtain / Burqa (Part 2) */}
          <g className="hm-hit" onClick={() => setActiveIdx(2)}>
            <rect x="188" y="114" width="84" height="106" rx="4" fill="#2c241b" stroke={activeIdx === 2 ? '#f7dfa8' : GOLD} strokeWidth={activeIdx === 2 ? 2.8 : 1.5} />
            <rect x="198" y="124" width="64" height="30" rx="3" fill={GOLD} fillOpacity="0.32" stroke={GOLD} />
            <rect x="198" y="162" width="64" height="44" rx="3" fill={GOLD} fillOpacity="0.24" stroke={GOLD} />
            <text x="230" y="143" textAnchor="middle" fill="#fae5b4" fontSize="10" fontWeight="700">ستارة الباب</text>
            <text x="230" y="186" textAnchor="middle" fill="#e6cfa0" fontSize="9">تطريز يدوي بارز</text>
          </g>
          {/* Structural Lining peel corner (Part 3) */}
          <g className="hm-hit" onClick={() => setActiveIdx(3)}>
            <path d="M 86 186 L 136 230 L 86 230 Z" fill="#efe4cc" stroke={activeIdx === 3 ? TERRA : GOLD} strokeWidth={activeIdx === 3 ? 2.5 : 1.3} />
            <text x="104" y="222" textAnchor="middle" fill={INK} fontSize="8.5" fontWeight="700">البطانة</text>
          </g>
        </svg>
      );
    }

    if (landmark.plateType === 'tuwaiq') {
      return (
        <svg className="hm-svg" viewBox="0 0 460 250" role="img" aria-label="مقطع جيولوجي لحافة طويق">
          <text x="444" y="20" textAnchor="end" fill={INK} fontSize="12" fontWeight="700">
            مقطع حافة جبل طويق · بحر تيثس الجوراسي (انقر أي طبقة)
          </text>
          {/* Cap limestone plateau (Part 0) */}
          <g className="hm-hit" onClick={() => setActiveIdx(0)}>
            <path d="M 150 58 L 444 58 L 444 108 L 166 108 Z" fill="#dfc492" fillOpacity={activeIdx === 0 ? 1 : 0.78} stroke={activeIdx === 0 ? TERRA : INK} strokeWidth={activeIdx === 0 ? 2.4 : 1.2} />
            <text x="430" y="88" textAnchor="end" fill={INK} fontSize="11" fontWeight="700">الهضبة الجيرية العلوية</text>
          </g>
          {/* Fossiliferous Jurassic reefs (Part 1) */}
          <g className="hm-hit" onClick={() => setActiveIdx(1)}>
            <path d="M 134 108 L 444 108 L 444 166 L 104 166 Z" fill="#b79161" fillOpacity={activeIdx === 1 ? 1 : 0.78} stroke={activeIdx === 1 ? TERRA : INK} strokeWidth={activeIdx === 1 ? 2.4 : 1.2} />
            <circle cx="204" cy="138" r="10" fill="none" stroke="#fff5dc" strokeWidth="1.6" />
            <circle cx="204" cy="138" r="5" fill="none" stroke="#fff5dc" strokeWidth="1.2" />
            <text x="430" y="142" textAnchor="end" fill="#fff8ea" fontSize="11" fontWeight="700">طبقات الشعاب والأحافير (~160 مليون سنة)</text>
          </g>
          {/* Lower plain & talus (Part 2) */}
          <g className="hm-hit" onClick={() => setActiveIdx(2)}>
            <path d="M 16 206 L 104 166 L 444 166 L 444 232 L 16 232 Z" fill="#8b6b4a" fillOpacity={activeIdx === 2 ? 0.96 : 0.74} stroke={activeIdx === 2 ? GOLD : INK} strokeWidth={activeIdx === 2 ? 2.4 : 1.2} />
            <text x="430" y="204" textAnchor="end" fill="#fff8ea" fontSize="11" fontWeight="700">السهل التحتي والأودية الحافرة</text>
          </g>
        </svg>
      );
    }

    if (landmark.plateType === 'hegra') {
      return (
        <svg className="hm-svg" viewBox="0 0 460 250" role="img" aria-label="تشريح واجهة نبطية في الحجر">
          <text x="444" y="20" textAnchor="end" fill={INK} fontSize="12" fontWeight="700">
            تشريح واجهة الحِجر النبطية — نُحتت من الأعلى للأسفل
          </text>
          {/* Sandstone monolith backdrop */}
          <path d="M 116 236 L 128 36 L 332 36 L 344 236 Z" fill="#d29c68" stroke="#7d522c" strokeWidth="1.5" />
          {/* Top crowstep crenelations (Part 0) */}
          <g className="hm-hit" onClick={() => setActiveIdx(0)}>
            <path d="M 150 76 V 64 H 170 V 52 H 192 V 64 H 268 V 52 H 290 V 64 H 310 V 76 Z" fill={activeIdx === 0 ? '#f4dbb0' : '#e5be8a'} stroke={activeIdx === 0 ? TERRA : '#6e4725'} strokeWidth="2" />
            <text x="230" y="45" textAnchor="middle" fill={INK} fontSize="9.5" fontWeight="700">1. الشرفات العليا (بداية النحت)</text>
          </g>
          {/* Frieze & Pilasters (Part 1) */}
          <g className="hm-hit" onClick={() => setActiveIdx(1)}>
            <rect x="150" y="78" width="160" height="34" fill={activeIdx === 1 ? '#f4dbb0' : '#deb178'} stroke={activeIdx === 1 ? TERRA : '#6e4725'} strokeWidth="1.6" />
            <text x="230" y="99" textAnchor="middle" fill={INK} fontSize="10" fontWeight="700">2. الإفريز والتيجان النبطية</text>
          </g>
          {/* Inscription tablet (Part 2) */}
          <g className="hm-hit" onClick={() => setActiveIdx(2)}>
            <rect x="192" y="122" width="76" height="26" rx="3" fill={activeIdx === 2 ? '#fff3d6' : '#f2dfc0'} stroke={activeIdx === 2 ? TERRA : '#5e3d1f'} strokeWidth="1.8" />
            <text x="230" y="139" textAnchor="middle" fill={INK} fontSize="9.5" fontWeight="700">3. لوحة النقش</text>
          </g>
          {/* Inner burial chamber (Part 3) */}
          <g className="hm-hit" onClick={() => setActiveIdx(3)}>
            <rect x="200" y="158" width="60" height="76" fill={activeIdx === 3 ? '#3b2617' : '#261910'} stroke={activeIdx === 3 ? GOLD : '#6e4725'} strokeWidth="2" />
            <text x="230" y="200" textAnchor="middle" fill="#f7dfa8" fontSize="9.5" fontWeight="700">4. الحجرة</text>
          </g>
        </svg>
      );
    }

    if (landmark.plateType === 'lunayyir') {
      return (
        <svg className="hm-svg" viewBox="0 0 460 250" role="img" aria-label="مقطع سرب حرة لونير 2009">
          <text x="444" y="20" textAnchor="end" fill={INK} fontSize="12" fontWeight="700">
            مقطع القاطع الصهاري تحت حرة لونير (2009م)
          </text>
          <g className="hm-hit" onClick={() => setActiveIdx(0)}>
            <rect x="16" y="38" width="428" height="46" fill="#73665c" fillOpacity={activeIdx === 0 ? 1 : 0.78} stroke={activeIdx === 0 ? GOLD : INK} strokeWidth="1.6" />
            <text x="432" y="65" textAnchor="end" fill="#fff7e8" fontSize="10.5" fontWeight="700">السطح البازلتي والصدع (دون ثوران)</text>
          </g>
          <g className="hm-hit" onClick={() => setActiveIdx(1)}>
            <rect x="16" y="84" width="428" height="68" fill="#5e4d42" fillOpacity={activeIdx === 1 ? 1 : 0.78} stroke={activeIdx === 1 ? GOLD : INK} strokeWidth="1.6" />
            {[172, 198, 224, 248, 272].map((cx, i) => (
              <circle key={cx} cx={cx} cy={112 + (i % 2) * 16} r="4.5" fill="#f5c36c" />
            ))}
            <text x="432" y="122" textAnchor="end" fill="#fff7e8" fontSize="10.5" fontWeight="700">نطاق السرب الزلزالي (&gt;30 ألف هزة)</text>
          </g>
          <g className="hm-hit" onClick={() => setActiveIdx(2)}>
            <rect x="16" y="152" width="428" height="82" fill="#3f3632" fillOpacity={activeIdx === 2 ? 1 : 0.85} stroke={activeIdx === 2 ? TERRA : INK} strokeWidth="1.6" />
            <path d="M 214 234 L 222 134 Q 230 120 238 134 L 246 234 Z" fill="#c94b32" stroke="#f7be6d" strokeWidth="1.8" />
            <text x="432" y="198" textAnchor="end" fill="#ffd9c7" fontSize="10.5" fontWeight="700">القاطع الصهاري المتوقف (~6 كم)</text>
          </g>
        </svg>
      );
    }

    // Default: Haram architectural evolution concentric plate
    return (
      <svg className="hm-svg" viewBox="0 0 460 250" role="img" aria-label="توسعات المسجد الحرام عبر العصور">
        <text x="444" y="20" textAnchor="end" fill={INK} fontSize="12" fontWeight="700">
          تدرّج التوسعات العمرانية حول الكعبة (انقر أي نطاق)
        </text>
        <g className="hm-hit" onClick={() => setActiveIdx(2)}>
          <rect x="44" y="36" width="372" height="196" rx="18" fill={activeIdx === 2 ? '#e6d3ad' : '#f2e6ce'} stroke={activeIdx === 2 ? TERRA : '#b89b6c'} strokeWidth="2" />
          <text x="404" y="56" textAnchor="end" fill={INK} fontSize="10" fontWeight="700">التوسعة السعودية الثالثة والساحات</text>
        </g>
        <g className="hm-hit" onClick={() => setActiveIdx(1)}>
          <rect x="108" y="68" width="244" height="134" rx="14" fill={activeIdx === 1 ? '#dfc392' : '#ead8b6'} stroke={activeIdx === 1 ? TERRA : '#a8844c'} strokeWidth="1.8" />
          <text x="340" y="86" textAnchor="end" fill={INK} fontSize="10" fontWeight="700">التوسعتان الأولى والثانية والمسعى</text>
        </g>
        <g className="hm-hit" onClick={() => setActiveIdx(0)}>
          <rect x="172" y="102" width="116" height="68" rx="10" fill={activeIdx === 0 ? '#d8b474' : '#e4ca9c'} stroke={activeIdx === 0 ? TERRA : GOLD} strokeWidth="2" />
          <rect x="220" y="126" width="20" height="20" fill="#231c15" stroke={GOLD} strokeWidth="1.4" />
          <text x="230" y="118" textAnchor="middle" fill={INK} fontSize="9.5" fontWeight="700">الصحن والرواق</text>
        </g>
      </svg>
    );
  };

  return (
    <aside className="hm-cutaway" aria-label={`لوحة المعلم: ${landmark.title}`} data-testid="landmark-museum-plate">
      <div className="hm-cut-head">
        <div>
          <span className="hm-cut-badge">{landmark.kindLabel}</span>
          <h2>{landmark.title}</h2>
          <p className="hm-cut-lead">{landmark.subtitle}</p>
        </div>
        <button type="button" className="hm-cut-close" onClick={onClose} aria-label="إغلاق لوحة المعلم">
          ✕
        </button>
      </div>

      <div className="hm-visual-frame" style={{marginTop: 10}}>
        {renderInteractiveSvg()}
        {cur && (
          <div className="hm-visual-caption">
            <div className="hm-vc-top">
              <strong>{cur.title}</strong>
              <span>{cur.tag}</span>
            </div>
            <p>{cur.body}</p>
          </div>
        )}
      </div>

      <div className="hm-chip-list" style={{marginBottom: 10}}>
        {landmark.parts.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            className={'hm-peer-chip' + (idx === activeIdx ? ' active' : '')}
            onClick={() => setActiveIdx(idx)}
          >
            {idx + 1}. {p.title}
          </button>
        ))}
      </div>

      {landmark.uncertaintyNote && (
        <div className="hm-uncertainty-box">{landmark.uncertaintyNote}</div>
      )}

      <div className="hm-section">
        <button type="button" className="hm-prose-btn" onClick={() => setShowRef((v) => !v)}>
          {showRef ? '▲ إخفاء الخلاصة المرجعية' : '▼ تعمّق بالخلاصة المرجعية (النص المساعد)'}
        </button>
        {showRef && <div className="hm-prose-box">{landmark.referenceSummary}</div>}
      </div>
    </aside>
  );
}
