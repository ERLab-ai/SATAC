import type {HexArtKey} from './hexAtlasData';

export default function HexStoryBanner({artKey}: {artKey: HexArtKey}) {
  if (artKey === 'hegra1908') {
    return (
      <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hx-sky-1908" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b2638" />
            <stop offset="55%" stopColor="#5c3d34" />
            <stop offset="100%" stopColor="#261918" />
          </linearGradient>
        </defs>
        <rect width="400" height="150" fill="url(#hx-sky-1908)" />
        <circle cx="86" cy="46" r="22" fill="#e8b878" opacity="0.28" />
        <path d="M0 98 L65 72 L120 88 L190 62 L275 84 L340 58 L400 78 L400 150 L0 150 Z" fill="#2c2020" />
        <rect x="220" y="64" width="84" height="44" rx="2" fill="#3e2d25" stroke="#8a6349" strokeWidth="1" />
        <path d="M236 108 V86 A7 7 0 0 1 250 86 V108 M264 108 V86 A7 7 0 0 1 278 86 V108" fill="#181214" />
        <path d="M20 148 L195 106 M95 148 L215 106" stroke="#d46a4c" strokeWidth="2.4" />
        <path d="M52 138 H115 M78 130 H136 M108 122 H158 M140 114 H182" stroke="#8f5844" strokeWidth="2" />
      </svg>
    );
  }
  if (artKey === 'hegraNab') {
    return (
      <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hx-sky-nab" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1c2736" />
            <stop offset="60%" stopColor="#8f5b3c" />
            <stop offset="100%" stopColor="#2e1d16" />
          </linearGradient>
        </defs>
        <rect width="400" height="150" fill="url(#hx-sky-nab)" />
        <circle cx="310" cy="42" r="24" fill="#f2cf8d" opacity="0.34" />
        <path d="M0 112 L75 84 L132 95 L180 34 L250 38 L272 96 L335 76 L400 94 L400 150 L0 150 Z" fill="#4f3325" />
        <path d="M188 106 V48 H242 V106 Z" fill="#7c4e35" stroke="#d8ab62" strokeWidth="0.9" opacity="0.92" />
        <path d="M192 56 H238 M198 63 H232" stroke="#f2cf8d" strokeWidth="1.5" opacity="0.65" />
        <rect x="208" y="80" width="14" height="26" fill="#18100d" />
      </svg>
    );
  }
  if (artKey === 'deep') {
    return (
      <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hx-deep-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#221c18" />
            <stop offset="52%" stopColor="#142934" />
            <stop offset="100%" stopColor="#091720" />
          </linearGradient>
        </defs>
        <rect width="400" height="150" fill="url(#hx-deep-bg)" />
        <path d="M0 36 Q100 26 200 40 T400 32" fill="none" stroke="#8a6c4c" strokeWidth="2" opacity="0.55" />
        <path d="M0 64 Q120 52 240 68 T400 58" fill="none" stroke="#b38756" strokeWidth="1.5" opacity="0.4" />
        <path d="M0 98 Q95 82 195 102 T400 90" fill="none" stroke="#38c6bd" strokeWidth="4.5" opacity="0.85" />
        <path d="M0 114 Q115 104 220 120 T400 112" fill="none" stroke="#7aeae2" strokeWidth="2" opacity="0.65" />
        <circle cx="196" cy="100" r="24" fill="#38c6bd" opacity="0.18" />
      </svg>
    );
  }
  if (artKey === 'hima') {
    return (
      <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hx-sky-hima" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1a2232" />
            <stop offset="60%" stopColor="#855233" />
            <stop offset="100%" stopColor="#261914" />
          </linearGradient>
        </defs>
        <rect width="400" height="150" fill="url(#hx-sky-hima)" />
        <circle cx="104" cy="48" r="28" fill="#f2cf8d" opacity="0.3" />
        <path d="M0 105 L90 52 L175 88 L265 44 L345 78 L400 66 L400 150 L0 150 Z" fill="#3d271c" />
        <ellipse cx="190" cy="116" rx="34" ry="10" fill="#182b34" stroke="#c99445" strokeWidth="1.8" />
        <ellipse cx="190" cy="116" rx="22" ry="5" fill="#38c6bd" opacity="0.52" />
      </svg>
    );
  }
  if (artKey === 'faw') {
    return (
      <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hx-sky-faw" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#142430" />
            <stop offset="58%" stopColor="#6c5938" />
            <stop offset="100%" stopColor="#1b221d" />
          </linearGradient>
        </defs>
        <rect width="400" height="150" fill="url(#hx-sky-faw)" />
        <path d="M0 54 L145 58 L170 106 L0 106 Z" fill="#4f3e28" />
        <path d="M232 106 L256 54 L400 48 L400 106 Z" fill="#5b482e" />
        <path d="M168 150 Q198 112 204 82 Q212 112 246 150 Z" fill="#2c8a66" opacity="0.72" />
        <path d="M202 150 Q204 114 205 74" fill="none" stroke="#f2cf8d" strokeWidth="2.4" strokeDasharray="5 5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="hx-sky-ov" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0f2538" />
          <stop offset="52%" stopColor="#4f3e29" />
          <stop offset="100%" stopColor="#141a24" />
        </linearGradient>
      </defs>
      <rect width="400" height="150" fill="url(#hx-sky-ov)" />
      <path d="M40 120 Q120 62 210 78 T360 36" fill="none" stroke="#f2cf8d" strokeWidth="2.2" strokeDasharray="6 6" opacity="0.85" />
      <circle cx="96" cy="96" r="5" fill="#38c6bd" />
      <circle cx="170" cy="76" r="5" fill="#38c6bd" />
      <circle cx="268" cy="64" r="5" fill="#d8ab62" />
      <circle cx="332" cy="44" r="5" fill="#55a6d9" />
    </svg>
  );
}
