import type {CSSProperties, RefObject} from 'react';
import type {HexEraId, HexSiteId} from './hexAtlasData';
import type {StoryScript} from './hexStoryScripts';
import type {WorldlineRecord} from './hexWorldlines';

export type ExplorerKindFilter = 'all' | 'worldline' | 'story' | 'site' | 'knowledge';

export interface ExplorerEntry {
  uid: string;
  kind: Exclude<ExplorerKindFilter, 'all'>;
  title: string;
  subtitle: string;
  badge: string;
  meta: string;
  accent: string;
  eraIds: HexEraId[];
  points: Array<{x: number; y: number}>;
  worldlineId?: WorldlineRecord['id'];
  storyId?: StoryScript['id'];
  siteId?: HexSiteId;
  lat?: number;
  lon?: number;
}

export interface HexExplorerDrawerProps {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  kind: ExplorerKindFilter;
  inViewport: boolean;
  eraOnly: boolean;
  activeEra: HexEraId;
  limit: number;
  totalCount: number;
  filteredEntries: readonly ExplorerEntry[];
  onQueryChange: (q: string) => void;
  onKindChange: (kind: ExplorerKindFilter) => void;
  onToggleInViewport: () => void;
  onToggleEraOnly: () => void;
  onLoadMore: () => void;
  onSelectEntry: (entry: ExplorerEntry) => void;
  onClose: () => void;
}

export default function HexExplorerDrawer({
  inputRef,
  query,
  kind,
  inViewport,
  eraOnly,
  activeEra,
  limit,
  totalCount,
  filteredEntries,
  onQueryChange,
  onKindChange,
  onToggleInViewport,
  onToggleEraOnly,
  onLoadMore,
  onSelectEntry,
  onClose
}: HexExplorerDrawerProps) {
  return (
    <div
      className="hx-explorer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="مستكشف الأطلس الموحّد"
      data-testid="hex-explorer-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hx-explorer-panel">
        <div className="hx-explorer-header">
          <div className="hx-explorer-search-row">
            <span className="hx-explorer-search-icon" aria-hidden="true">⌕</span>
            <input
              ref={inputRef}
              type="search"
              className="hx-explorer-input"
              data-testid="hex-explorer-input"
              placeholder="ابحث في خطوط الحياة، الحكايات، المواقع، والمعرفة التاريخية والجيولوجية..."
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
            />
            <button
              type="button"
              className="hx-explorer-close"
              aria-label="إغلاق المستكشف"
              onClick={onClose}
            >
              ✕
            </button>
          </div>

          <div className="hx-explorer-controls">
            <div className="hx-explorer-tabs" role="tablist" aria-label="تصنيف النتائج">
              {(
                [
                  {id: 'all', label: 'الكل'},
                  {id: 'worldline', label: 'خطوط حياة'},
                  {id: 'story', label: 'حكايات'},
                  {id: 'site', label: 'مواقع رئيسية'},
                  {id: 'knowledge', label: 'معرفة ومواضع'}
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={kind === tab.id}
                  className={'hx-explorer-tab' + (kind === tab.id ? ' active' : '')}
                  onClick={() => onKindChange(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="hx-explorer-scopes">
              <button
                type="button"
                className={'hx-explorer-scope-btn' + (inViewport ? ' active' : '')}
                data-testid="hex-explorer-viewport-toggle"
                onClick={onToggleInViewport}
              >
                في الإطار الحالي
              </button>
              <button
                type="button"
                className={'hx-explorer-scope-btn' + (eraOnly ? ' active' : '')}
                data-testid="hex-explorer-era-toggle"
                disabled={activeEra === 'all'}
                title={activeEra === 'all' ? 'اختر عصراً من الشريط العلوي لتفعيل التصفية بالعصر' : undefined}
                onClick={onToggleEraOnly}
              >
                العصر النشط
              </button>
            </div>
          </div>
        </div>

        <div className="hx-explorer-status">
          <span>
            النتائج: <bdi dir="ltr">{filteredEntries.length}</bdi> من أصل{' '}
            <bdi dir="ltr">{totalCount}</bdi> عنصر مفهرس
          </span>
          {inViewport && <span className="hx-explorer-pill-note">مقيد بإطار الكاميرا</span>}
        </div>

        <div className="hx-explorer-list" role="list">
          {filteredEntries.length === 0 ? (
            <div className="hx-explorer-empty">
              لا توجد نتائج مطابقة ضمن المرشحات الحالية. جرّب إلغاء «في الإطار الحالي» أو تعديل عبارة البحث.
            </div>
          ) : (
            filteredEntries.slice(0, limit).map((entry) => (
              <button
                key={entry.uid}
                type="button"
                role="listitem"
                className="hx-explorer-item"
                style={{'--entry-accent': entry.accent} as CSSProperties}
                onClick={() => onSelectEntry(entry)}
              >
                <div className="hx-explorer-item-top">
                  <span className="hx-explorer-item-badge">{entry.badge}</span>
                  <span className="hx-explorer-item-meta">{entry.meta}</span>
                </div>
                <strong className="hx-explorer-item-title">{entry.title}</strong>
                <span className="hx-explorer-item-sub">{entry.subtitle}</span>
              </button>
            ))
          )}
        </div>

        {filteredEntries.length > limit && (
          <div className="hx-explorer-footer">
            <button
              type="button"
              className="hx-explorer-more-btn"
              onClick={onLoadMore}
            >
              عرض المزيد (<bdi dir="ltr">{filteredEntries.length - limit}</bdi> متبقية)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
