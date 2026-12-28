import type {ArticleDetail, ArticleSummary, RouteNetwork} from './api';
import {HEX_SITE_LIST} from './hexAtlasData';
import type {KnowledgeSourceMode} from './hexKnowledgeEngine';

export interface HexSourcesModalProps {
  sourceMode: KnowledgeSourceMode;
  release: string;
  routes: RouteNetwork | null;
  articles: ArticleSummary[];
  liveArticle: ArticleDetail | null;
  onClose: () => void;
}

export default function HexSourcesModal({
  sourceMode,
  release,
  routes,
  articles,
  liveArticle,
  onClose
}: HexSourcesModalProps) {
  return (
    <div
      className="hx-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hx-sources-title"
      data-testid="hex-sources-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hx-modal-card">
        <div className="hx-modal-head">
          <h2 id="hx-sources-title">
            المصادر والمنهجية{' '}
            <span
              className={'hx-source-chip' + (sourceMode === 'local' ? ' local' : '')}
              data-testid="hex-source-mode"
            >
              {sourceMode === 'live' ? 'بيانات حية' : sourceMode === 'hybrid' ? 'هجين' : 'نسخة محلية'}
            </span>
          </h2>
          <button
            type="button"
            className="hx-modal-close"
            aria-label="إغلاق"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="hx-disclaimer-box">
          <strong>تصور بصري توضيحي · ليس وثيقة أثرية:</strong> البلاطات السداسية ومسارات الأودية
          والقوافل ودروب الحج والسكة استدلالية لتوضيح المنطق الجغرافي والزمني، ولا تمثل مسحاً
          أثرياً ميدانياً. المسافات محسوبة بالمسافة الجيوديسية المباشرة (<bdi dir="ltr">Haversine</bdi>)
          بين إحداثيات <bdi dir="ltr">WGS84</bdi>. طبقات التضاريس الحقيقية (<bdi dir="ltr">world-relief.webp</bdi> و
          <bdi dir="ltr">arabia-detail.webp</bdi>) وقناع اليابسة مشتقة من{' '}
          <bdi dir="ltr">Natural Earth 1:10m</bdi> (ملكية عامة — <bdi dir="ltr">Public Domain</bdi>).
          {release && (
            <>
              {' '}
              الإصدار المعرفي المرتبط: <bdi dir="ltr">{release.slice(0, 8)}</bdi>
              {routes?.segments?.length ? ` · ${routes.segments.length} مقطع طريق حي` : ''}
              {articles.length ? ` · ${articles.length} مقال مرجعي` : ''}.
            </>
          )}
        </div>
        <ul className="hx-source-list">
          {HEX_SITE_LIST.map((s) => (
            <li key={s.id}>
              <strong>{s.name}</strong> —{' '}
              <a href={s.unescoUrl} target="_blank" rel="noopener noreferrer">
                <bdi dir="ltr">{s.unesco}</bdi>
              </a>
              <span className="hx-source-meta">
                الإحداثيات: <bdi dir="ltr">{s.coords}</bdi> · الارتفاع التقريبي:{' '}
                <bdi dir="ltr">~{s.elevationM} m</bdi> · {s.badge}
              </span>
            </li>
          ))}
          {liveArticle?.bibliography?.length ? (
            <li>
              <strong>مراجع سجل SATAC الحي ({liveArticle.title})</strong>
              <span className="hx-source-meta">
                {liveArticle.bibliography.map((b) => b.title).join(' · ')}
              </span>
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
