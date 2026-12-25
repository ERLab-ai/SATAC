import {useEffect,useMemo,useRef,useState} from 'react';
import {get,type ArticleDetail} from './api';
import type {MapCamera} from './discoveryContext';
import {
  CORRIDOR_ECHOES,
  EPISTEMIC_META,
  STRATIGRAPHY_STATIONS,
  echoById,
  getOverviewCamera,
  haversineKm,
  stationById,
  type EraTone,
  type StratigraphyStation
} from './stratigraphyModel';

export type StratigraphyPhase = 'prologue' | 'station' | 'epilogue';
export type StratigraphyCompareCase = 'a' | 'b' | 'c';

export interface QuietStratigraphyState {
  phase: StratigraphyPhase;
  stationId: StratigraphyStation['id'] | null;
  echoId: string | null;
  tone: EraTone;
  cameraPadding: boolean;
}

interface Props {
  release?: string;
  bordersEnabled: boolean;
  onToggleBorders: (next: boolean) => void;
  onCamera: (camera: MapCamera) => void;
  onStateChange: (state: QuietStratigraphyState) => void;
  externalSelection: {kind: 'station' | 'echo'; id: string; seq: number} | null;
  onOpenArticle?: (articleId: string) => void;
  onClose: () => void;
}

function initialCompareCase(): StratigraphyCompareCase {
  if (typeof window === 'undefined') return 'b';
  const v = new URLSearchParams(window.location.search).get('stratigraphy_case');
  return v === 'a' || v === 'b' || v === 'c' ? v : 'b';
}

function defaultStratumFor(station: StratigraphyStation): string {
  return (
    station.strata.find((s) => s.tone === 'caravan')?.id ??
    station.strata[0]?.id ??
    ''
  );
}

export default function QuietStratigraphyView({
  release,
  bordersEnabled,
  onToggleBorders,
  onCamera,
  onStateChange,
  externalSelection,
  onOpenArticle,
  onClose
}: Props) {
  const [compareCase, setCompareCase] = useState<StratigraphyCompareCase>(initialCompareCase);
  const [phase, setPhase] = useState<StratigraphyPhase>('prologue');
  const [stationIndex, setStationIndex] = useState<number>(0);
  const [activeStratumId, setActiveStratumId] = useState<string>(() =>
    defaultStratumFor(STRATIGRAPHY_STATIONS[0])
  );
  const [activeEchoId, setActiveEchoId] = useState<string | null>(null);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [liveArticle, setLiveArticle] = useState<{
    status: 'idle' | 'loading' | 'live' | 'fallback';
    articleId?: string;
    article?: ArticleDetail;
  }>({status: 'idle'});

  const notebookTriggerRef = useRef<HTMLButtonElement>(null);
  const notebookDialogRef = useRef<HTMLElement>(null);
  const notebookHeadingRef = useRef<HTMLHeadingElement>(null);
  const readingHeadingRef = useRef<HTMLHeadingElement>(null);
  const readingBodyRef = useRef<HTMLDivElement>(null);
  const arcNavRef = useRef<HTMLElement>(null);

  const currentStation =
    phase === 'station' ? STRATIGRAPHY_STATIONS[stationIndex] ?? null : null;
  const currentEcho = useMemo(() => echoById(activeEchoId), [activeEchoId]);

  const currentStratum = useMemo(() => {
    if (!currentStation) return null;
    return (
      currentStation.strata.find((s) => s.id === activeStratumId) ??
      currentStation.strata[0] ??
      null
    );
  }, [currentStation, activeStratumId]);

  const activeTone: EraTone = currentEcho
    ? currentEcho.tone
    : currentStratum?.tone ?? 'caravan';

  const cameraPaddingEnabled = compareCase !== 'a';

  // Sync camera and overlay state back to AtlasMap whenever the reader moves.
  useEffect(() => {
    onStateChange({
      phase,
      stationId: currentStation?.id ?? null,
      echoId: activeEchoId,
      tone: activeTone,
      cameraPadding: cameraPaddingEnabled
    });
  }, [phase, currentStation?.id, activeEchoId, activeTone, cameraPaddingEnabled, onStateChange]);

  useEffect(() => {
    if (currentEcho) {
      onCamera([...currentEcho.camera]);
      return;
    }
    if (phase === 'station' && currentStation) {
      onCamera([...currentStation.camera]);
      return;
    }
    onCamera([...getOverviewCamera()]);
  }, [phase, currentStation, currentEcho, cameraPaddingEnabled, onCamera]);

  // Case C: hydrate live SATAC encyclopedia article from /api/v1/articles/{id} with graceful fallback.
  useEffect(() => {
    if (compareCase !== 'c' || phase !== 'station' || !currentStation?.article_id) {
      setLiveArticle({status: 'idle'});
      return;
    }
    const articleId = currentStation.article_id;
    const c = new AbortController();
    setLiveArticle({status: 'loading', articleId});
    get<{release_id?: string; article?: ArticleDetail}>(
      '/api/v1/articles/' + encodeURIComponent(articleId),
      release ? {release} : {},
      c.signal
    )
      .then((res) => {
        if (c.signal.aborted) return;
        if (res?.article && res.article.id === articleId) {
          setLiveArticle({status: 'live', articleId, article: res.article});
        } else {
          setLiveArticle({status: 'fallback', articleId});
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setLiveArticle({status: 'fallback', articleId});
      });
    return () => c.abort();
  }, [compareCase, phase, currentStation?.article_id, release]);

  useEffect(() => {
    if (readingBodyRef.current) readingBodyRef.current.scrollTop = 0;
    const activeStep = arcNavRef.current?.querySelector<HTMLElement>('[aria-current="step"]');
    if (activeStep && typeof activeStep.scrollIntoView === 'function') {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      activeStep.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'center'
      });
    }
  }, [phase, stationIndex, activeEchoId]);

  // Handle direct clicks on MapLibre station or corridor echo markers.
  useEffect(() => {
    if (!externalSelection) return;
    if (externalSelection.kind === 'station') {
      const idx = STRATIGRAPHY_STATIONS.findIndex(
        (s) => s.id === externalSelection.id
      );
      if (idx >= 0) {
        const st = STRATIGRAPHY_STATIONS[idx];
        setActiveEchoId(null);
        setPhase('station');
        setStationIndex(idx);
        setActiveStratumId(defaultStratumFor(st));
        setVisitedIds((prev) => (prev.includes(st.id) ? prev : [...prev, st.id]));
        setAnnouncement(`الانتقال إلى محطة ${st.name_ar}`);
      }
    } else if (externalSelection.kind === 'echo') {
      const echo = echoById(externalSelection.id);
      if (echo) {
        setActiveEchoId(echo.id);
        setAnnouncement(`فتح صدى الممر: ${echo.title_ar}`);
      }
    }
  }, [externalSelection]);

  // Focus management and Tab trap for Researcher's Notebook drawer.
  useEffect(() => {
    if (!notebookOpen) return;
    notebookHeadingRef.current?.focus({preventScroll: true});
    const dialog = notebookDialogRef.current;
    if (!dialog) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setNotebookOpen(false);
        notebookTriggerRef.current?.focus({preventScroll: true});
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
        )
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [notebookOpen]);

  function openStation(idx: number) {
    const st = STRATIGRAPHY_STATIONS[idx];
    if (!st) return;
    setActiveEchoId(null);
    setPhase('station');
    setStationIndex(idx);
    setActiveStratumId(defaultStratumFor(st));
    setVisitedIds((prev) => (prev.includes(st.id) ? prev : [...prev, st.id]));
    setAnnouncement(`محطة ${idx + 1} من ${STRATIGRAPHY_STATIONS.length}: ${st.name_ar}`);
    readingHeadingRef.current?.focus({preventScroll: true});
  }

  function stepNext() {
    setActiveEchoId(null);
    if (phase === 'prologue') {
      openStation(0);
      return;
    }
    if (phase === 'station') {
      if (stationIndex < STRATIGRAPHY_STATIONS.length - 1) {
        openStation(stationIndex + 1);
      } else {
        setPhase('epilogue');
        setAnnouncement('خاتمة القراءة: اكتملت محطات الممر.');
        readingHeadingRef.current?.focus({preventScroll: true});
      }
    }
  }

  function stepPrev() {
    setActiveEchoId(null);
    if (phase === 'epilogue') {
      openStation(STRATIGRAPHY_STATIONS.length - 1);
      return;
    }
    if (phase === 'station') {
      if (stationIndex > 0) {
        openStation(stationIndex - 1);
      } else {
        setPhase('prologue');
        setAnnouncement('العودة إلى مفتتح القراءة.');
        readingHeadingRef.current?.focus({preventScroll: true});
      }
    }
  }

  // Reader-paced keyboard navigation (RTL: ArrowLeft = next, ArrowRight = previous, Escape = back out).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (notebookOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape' && activeEchoId) {
        e.preventDefault();
        setActiveEchoId(null);
        setAnnouncement('العودة إلى خط الرحلة.');
        return;
      }
      if (activeEchoId) return;
      if (e.key === 'ArrowLeft') {
        if (phase !== 'epilogue') {
          e.preventDefault();
          stepNext();
        }
      } else if (e.key === 'ArrowRight') {
        if (phase !== 'prologue') {
          e.preventDefault();
          stepPrev();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  function closeNotebook() {
    setNotebookOpen(false);
    notebookTriggerRef.current?.focus({preventScroll: true});
  }

  const stationEchoes = useMemo(() => {
    if (!currentStation) return [];
    return currentStation.echo_ids
      .map((id) => echoById(id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
  }, [currentStation]);

  const directHimaHegraKm = useMemo(
    () => haversineKm([44.2, 17.8], [37.9, 26.8]),
    []
  );

  return (
    <div
      className="quiet-stratigraphy-shell"
      data-era-tone={activeTone}
      data-testid="quiet-stratigraphy"
    >
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <aside
        className="quiet-reading-column"
        aria-label="القراءة الهادئة وطبقات الزمن الرأسي"
      >
        <div className="quiet-column-top">
          <div className="quiet-column-brand">
            <span className="quiet-kicker">قراءة مكانية هادئة · بلا تكرار تلقائي</span>
            <span className="quiet-epistemic-pill">
              تصور بصري توضيحي · ليس وثيقة أثرية
            </span>
          </div>
          <div className="quiet-column-actions">
            <button
              ref={notebookTriggerRef}
              type="button"
              className="quiet-ghost-btn"
              aria-expanded={notebookOpen}
              aria-controls="researcher-notebook-drawer"
              onClick={() => setNotebookOpen((v) => !v)}
            >
              دفتر الباحث
            </button>
            <button
              type="button"
              className="quiet-ghost-btn"
              aria-label="إغلاق القراءة الهادئة والعودة إلى الأطلس"
              onClick={onClose}
            >
              الأطلس ×
            </button>
          </div>
        </div>

        <nav ref={arcNavRef} className="quiet-arc-nav" aria-label="محطات المسار الاستدلالي">
          <button
            type="button"
            className="quiet-arc-dot"
            aria-current={phase === 'prologue' && !activeEchoId ? 'step' : undefined}
            onClick={() => {
              setActiveEchoId(null);
              setPhase('prologue');
              setAnnouncement('مفتتح المسار');
            }}
          >
            المفتتح
          </button>
          {STRATIGRAPHY_STATIONS.map((st, idx) => (
            <button
              key={st.id}
              type="button"
              className={
                'quiet-arc-dot' +
                (visitedIds.includes(st.id) ? ' visited' : '')
              }
              aria-current={
                phase === 'station' && stationIndex === idx && !activeEchoId
                  ? 'step'
                  : undefined
              }
              onClick={() => openStation(idx)}
            >
              {st.name_ar}
            </button>
          ))}
          <button
            type="button"
            className="quiet-arc-dot"
            aria-current={phase === 'epilogue' && !activeEchoId ? 'step' : undefined}
            onClick={() => {
              setActiveEchoId(null);
              setPhase('epilogue');
              setAnnouncement('خاتمة القراءة');
            }}
          >
            الخاتمة
          </button>
        </nav>

        <div ref={readingBodyRef} className="quiet-column-body">
          {currentEcho ? (
            <article className="quiet-echo-article" data-testid="corridor-echo-view">
              <button
                type="button"
                className="quiet-return-btn"
                onClick={() => {
                  setActiveEchoId(null);
                  setAnnouncement('العودة إلى خط الرحلة.');
                }}
              >
                → العودة إلى خط الرحلة
              </button>
              <p className="quiet-kicker">
                صدى الممر ·{' '}
                <bdi dir="ltr">{currentEcho.geodesic_km.toLocaleString('en-US')} km</bdi>{' '}
                مسافة جيوديسية
              </p>
              <h2 id="stratigraphy-heading" ref={readingHeadingRef} tabIndex={-1}>
                {currentEcho.title_ar}
              </h2>
              <p className="quiet-lead">{currentEcho.subtitle_ar}</p>

              <div className="quiet-strata-stack">
                {currentEcho.layers.map((layer, idx) => (
                  <section key={idx} className="quiet-echo-layer">
                    <div className="quiet-stratum-meta">
                      <span className="quiet-era-label">{layer.era_ar}</span>
                      <span
                        className="quiet-epistemic-badge"
                        data-tag={layer.epistemic_tag}
                      >
                        {EPISTEMIC_META[layer.epistemic_tag].label_ar}
                      </span>
                    </div>
                    <h3>{layer.heading_ar}</h3>
                    <p>{layer.body_ar}</p>
                  </section>
                ))}
              </div>
            </article>
          ) : phase === 'prologue' ? (
            <article className="quiet-prologue" data-testid="stratigraphy-prologue">
              <p className="quiet-kicker">ممر القوافل والواحات · الزمن الرأسي للمكان</p>
              <h2 id="stratigraphy-heading" ref={readingHeadingRef} tabIndex={-1}>
                المكان لا يعيش في قرنٍ واحد
              </h2>
              <p className="quiet-lead">
                بدلاً من شريطٍ زمني يقفز بسرعة أو عرضٍ يدور في حلقة، تقرأ هذه الرحلة أربعة
                مواضع من جنوب الجزيرة العربية إلى شمالها بإيقاعك الخاص — طبقةً فوق طبقة،
                من الأحدث على السطح إلى الأقدم في العمق.
              </p>
              <p>
                كل خطٍّ منقّط على الخريطة يمثّل صلةً جغرافية استدلالية بين محطتين، لا مساراً
                أثرياً مفرداً. يمكنك في أي لحظة النقر على «صدى الممر» لاستكشاف ما تراكب
                بين المحطات، أو فتح «دفتر الباحث» لمراجعة الإحداثيات وروابط التراث العالمي.
              </p>
              <div className="quiet-prologue-actions">
                <button
                  type="button"
                  className="quiet-primary-btn"
                  onClick={() => openStation(0)}
                >
                  ابدأ من بئر حِمى ←
                </button>
              </div>
            </article>
          ) : phase === 'epilogue' ? (
            <article className="quiet-epilogue" data-testid="stratigraphy-epilogue">
              <p className="quiet-kicker">خاتمة القراءة · توقف هادئ</p>
              <h2 id="stratigraphy-heading" ref={readingHeadingRef} tabIndex={-1}>
                أربعة مواضع، وطبقات زمنية ما تزال تتحدث
              </h2>
              <p className="quiet-lead">
                من آبار حِمى جنوباً، مروراً بفجّ طويق عند قرية الفاو، ثم واحة الحِجر، وصولاً
                إلى البتراء شمالاً، يتكرر المعنى ذاته: الجغرافيا والماء يرسمـان الممر،
                وتتعاقب فوقه الحضارات واللغات والدروب.
              </p>
              <p className="muted">
                تنتهي القراءة هنا دون تكرار تلقائي. يمكنك العودة إلى أي محطة أعلاه، أو
                مراجعة التوثيق في دفتر الباحث، أو متابعة الاستكشاف في أطلس SATAC الكامل.
              </p>
              <div className="quiet-epilogue-actions">
                <button
                  type="button"
                  className="quiet-primary-btn"
                  onClick={() => openStation(0)}
                >
                  قراءة المحطات من جديد
                </button>
                <button
                  type="button"
                  className="quiet-ghost-btn"
                  onClick={() => setNotebookOpen(true)}
                >
                  افتح دفتر الباحث
                </button>
                <button
                  type="button"
                  className="quiet-ghost-btn"
                  onClick={onClose}
                >
                  العودة إلى الأطلس الكامل
                </button>
              </div>
            </article>
          ) : (
            currentStation && (
              <article
                className="quiet-station"
                data-testid={`station-${currentStation.id}`}
              >
                <div className="quiet-station-header">
                  <p className="quiet-kicker">
                    محطة {stationIndex + 1} من {STRATIGRAPHY_STATIONS.length} ·{' '}
                    {currentStation.region_ar}
                  </p>
                  <h2 id="stratigraphy-heading" ref={readingHeadingRef} tabIndex={-1}>
                    {currentStation.name_ar}
                  </h2>
                  <p className="quiet-station-sub">
                    <bdi dir="ltr">{currentStation.name_en}</bdi> ·{' '}
                    <bdi dir="ltr">{currentStation.coords_display}</bdi> ·{' '}
                    <bdi dir="ltr">{currentStation.unesco_id}</bdi>
                  </p>
                </div>

                <p className="quiet-lead">{currentStation.lead_ar}</p>
                <p className="quiet-temporal-note">{currentStation.temporal_note_ar}</p>

                <section
                  className="quiet-strata-section"
                  aria-labelledby="strata-heading"
                >
                  <div className="quiet-section-title-row">
                    <h3 id="strata-heading">أعماق هذا المكان عبر الزمن</h3>
                    <span className="quiet-axis-hint">الأحدث أعلى ← الأقدم أسفل</span>
                  </div>

                  <div className="quiet-strata-stack" role="list">
                    {currentStation.strata.map((stratum) => {
                      const selected = currentStratum?.id === stratum.id;
                      const meta = EPISTEMIC_META[stratum.epistemic_tag];
                      return (
                        <div
                          key={stratum.id}
                          role="listitem"
                          className={
                            'quiet-stratum-card' + (selected ? ' is-selected' : '')
                          }
                          data-tone={stratum.tone}
                        >
                          <button
                            type="button"
                            className="quiet-stratum-toggle"
                            aria-expanded={selected}
                            onClick={() => {
                              setActiveStratumId(stratum.id);
                              setAnnouncement(
                                `${currentStation.name_ar} — ${stratum.era_label_ar}: ${stratum.heading_ar}`
                              );
                            }}
                          >
                            <span className="quiet-stratum-meta">
                              <span className="quiet-era-label">
                                {stratum.era_label_ar}
                              </span>
                              <span
                                className="quiet-epistemic-badge"
                                data-tag={stratum.epistemic_tag}
                              >
                                {meta.label_ar}
                              </span>
                            </span>
                            <strong className="quiet-stratum-heading">
                              {stratum.heading_ar}
                            </strong>
                          </button>
                          {selected && (
                            <div className="quiet-stratum-body">
                              <p>{stratum.body_ar}</p>
                              {stratum.source_refs && stratum.source_refs.length > 0 && (
                                <p className="quiet-source-line">
                                  المصدر:{' '}
                                  {stratum.source_refs.map((ref, i) =>
                                    ref.url ? (
                                      <a
                                        key={i}
                                        href={ref.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        {ref.label}
                                      </a>
                                    ) : (
                                      <span key={i}>{ref.label}</span>
                                    )
                                  )}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {compareCase === 'c' && (
                  <section
                    className="quiet-live-box"
                    data-testid="live-encyclopedia-block"
                    aria-labelledby="live-encyclopedia-heading"
                  >
                    <div className="quiet-section-title-row">
                      <h3 id="live-encyclopedia-heading">مقتطف حي من موسوعة SATAC</h3>
                      <span
                        className="quiet-live-badge"
                        data-status={liveArticle.status}
                      >
                        {liveArticle.status === 'live'
                          ? 'متصل بالموسوعة الحية'
                          : liveArticle.status === 'loading'
                            ? 'جارٍ الجلب…'
                            : 'وضع احتياطي محلي'}
                      </span>
                    </div>
                    {liveArticle.status === 'live' && liveArticle.article ? (() => {
                      const art = liveArticle.article;
                      const safeSections = Array.isArray(art.sections)
                        ? art.sections.filter(
                            (sec): sec is {title: string; text: string} =>
                              Boolean(sec && typeof sec.title === 'string' && typeof sec.text === 'string')
                          )
                        : [];
                      const safeBib = Array.isArray(art.bibliography)
                        ? art.bibliography.filter(
                            (b): b is {id: string; title: string; url: string} =>
                              Boolean(b && typeof b.title === 'string')
                          )
                        : [];
                      return (
                        <div className="quiet-live-content">
                          {typeof art.heritage_status === 'string' && art.heritage_status && (
                            <p className="quiet-live-heritage">{art.heritage_status}</p>
                          )}
                          {typeof art.summary === 'string' && art.summary && <p>{art.summary}</p>}
                          {safeSections.slice(0, 2).map((sec, idx) => (
                            <div key={idx} className="quiet-live-section">
                              <strong>{sec.title}</strong>
                              <p>{sec.text}</p>
                            </div>
                          ))}
                          {safeBib.length > 0 && (
                            <p className="quiet-source-line">
                              مراجع السجل الحي:{' '}
                              {safeBib.slice(0, 2).map((b, i) =>
                                typeof b.url === 'string' && b.url.startsWith('https://') ? (
                                  <a
                                    key={b.id || i}
                                    href={b.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    {b.title}
                                  </a>
                                ) : (
                                  <span key={b.id || i}>{b.title}</span>
                                )
                              )}
                            </p>
                          )}
                        </div>
                      );
                    })() : liveArticle.status === 'fallback' ? (
                      <p className="muted">
                        خادم الموسوعة غير متصل حالياً — تُعرض الطبقات المرجعية الموثقة محلياً دون انقطاع.
                      </p>
                    ) : null}
                  </section>
                )}

                {stationEchoes.length > 0 && (
                  <section
                    className="quiet-echo-prompts"
                    aria-labelledby="corridor-echo-heading"
                  >
                    <h3 id="corridor-echo-heading">صدى الممر</h3>
                    <div className="quiet-echo-list">
                      {stationEchoes.map((echo) => (
                        <button
                          key={echo.id}
                          type="button"
                          className="quiet-echo-btn"
                          onClick={() => {
                            setActiveEchoId(echo.id);
                            setAnnouncement(`فتح صدى الممر: ${echo.title_ar}`);
                          }}
                        >
                          <span className="quiet-echo-q">
                            {echo.question_prompt_ar}
                          </span>
                          <span className="quiet-echo-dist">
                            <bdi dir="ltr">
                              {echo.geodesic_km.toLocaleString('en-US')} km
                            </bdi>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </article>
            )
          )}
        </div>

        {!currentEcho && phase !== 'prologue' && (
          <footer className="quiet-column-footer">
            <button
              type="button"
              className="quiet-ghost-btn"
              onClick={stepPrev}
            >
              → السابق
            </button>
            <span className="quiet-footer-hint">
              {phase === 'epilogue'
                ? 'نهاية المسار'
                : `محطة ${stationIndex + 1} من ${STRATIGRAPHY_STATIONS.length}`}
            </span>
            <button
              type="button"
              className="quiet-primary-btn"
              disabled={phase === 'epilogue'}
              onClick={stepNext}
            >
              {phase === 'station' &&
              stationIndex === STRATIGRAPHY_STATIONS.length - 1
                ? 'إلى الخاتمة ←'
                : 'التالي ←'}
            </button>
          </footer>
        )}
      </aside>

      {notebookOpen && (
        <section
          id="researcher-notebook-drawer"
          ref={notebookDialogRef}
          className="quiet-notebook-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="researcher-notebook-title"
          data-testid="researcher-notebook"
        >
          <div className="quiet-notebook-header">
            <h2 id="researcher-notebook-title" ref={notebookHeadingRef} tabIndex={-1}>
              دفتر الباحث والتوثيق
            </h2>
            <button
              type="button"
              className="quiet-ghost-btn"
              aria-label="إغلاق دفتر الباحث"
              onClick={closeNotebook}
            >
              إغلاق ×
            </button>
          </div>

          <div className="quiet-notebook-body">
            <section className="quiet-notebook-block" data-testid="compare-case-switcher">
              <h3>مقارنة الحالات الثلاث (A / B / C)</h3>
              <div className="quiet-compare-grid" role="group" aria-label="اختيار حالة المقارنة">
                <button
                  type="button"
                  aria-pressed={compareCase === 'a'}
                  onClick={() => {
                    setCompareCase('a');
                    setAnnouncement('تفعيل الحالة أ: الأساس الهادئ بدون إزاحة كاميرا');
                  }}
                >
                  <strong>أ · الأساس الهادئ</strong>
                  <small>كاميرا مركزية افتراضية + نصوص محلية</small>
                </button>
                <button
                  type="button"
                  aria-pressed={compareCase === 'b'}
                  onClick={() => {
                    setCompareCase('b');
                    setAnnouncement('تفعيل الحالة ب: إزاحة الكاميرا لتوسيط المحطة');
                  }}
                >
                  <strong>ب · إزاحة الكاميرا</strong>
                  <small>توسيط الدبوس في المساحة المكشوفة يسار العمود</small>
                </button>
                <button
                  type="button"
                  aria-pressed={compareCase === 'c'}
                  onClick={() => {
                    setCompareCase('c');
                    setAnnouncement('تفعيل الحالة ج: ربط الموسوعة الحية مع إزاحة الكاميرا');
                  }}
                >
                  <strong>ج · الموسوعة الحية</strong>
                  <small>إزاحة الكاميرا + جلب حي من /api/v1/articles مع fallback</small>
                </button>
              </div>
            </section>

            <section className="quiet-notebook-block">
              <h3>المنهجية والتمييز المعرفي</h3>
              <p>
                هذه الواجهة تصورٌ بصري وتوضيحي لتراكب الزمن على المكان، وليست وثيقة أثرية.
                الخطوط المنقّطة على الخريطة هي وصلات استدلالية بين المواضع وليست مساراً
                تاريخياً مفرداً.
              </p>
              <label className="quiet-border-toggle">
                <input
                  type="checkbox"
                  checked={bordersEnabled}
                  onChange={(e) => onToggleBorders(e.target.checked)}
                />
                <span>إظهار حدود الدول المعاصرة (مرجعية فقط · مطفأة افتراضياً)</span>
              </label>
            </section>

            <section className="quiet-notebook-block">
              <h3>إحداثيات المواضع وروابط التراث العالمي</h3>
              <ul className="quiet-ref-list">
                {STRATIGRAPHY_STATIONS.map((st) => (
                  <li
                    key={st.id}
                    className={currentStation?.id === st.id ? 'is-current' : undefined}
                  >
                    <div>
                      <strong>{st.name_ar}</strong>{' '}
                      <span className="muted">
                        (<bdi dir="ltr">{st.coords_display}</bdi>)
                      </span>
                    </div>
                    <div className="quiet-ref-links">
                      <a
                        href={st.unesco_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <bdi dir="ltr">{st.unesco_id}</bdi> · ملف UNESCO
                      </a>
                      {onOpenArticle && st.article_id && (
                        <button
                          type="button"
                          className="quiet-link-btn"
                          onClick={() => {
                            setNotebookOpen(false);
                            onOpenArticle(st.article_id!);
                          }}
                        >
                          فتح في موسوعة SATAC
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="quiet-notebook-block">
              <h3>المسافات الجيوديسية المباشرة (Haversine)</h3>
              <ul className="quiet-distance-list">
                {CORRIDOR_ECHOES.map((echo) => {
                  const from = stationById(echo.from_place_id);
                  const to = stationById(echo.to_place_id);
                  return (
                    <li key={echo.id}>
                      <span>
                        {from?.name_ar} ↔ {to?.name_ar}
                      </span>
                      <bdi dir="ltr">
                        {echo.geodesic_km.toLocaleString('en-US')} km
                      </bdi>
                    </li>
                  );
                })}
                <li>
                  <span>بئر حِمى ↔ الحِجر (مباشر)</span>
                  <bdi dir="ltr">{directHimaHegraKm.toLocaleString('en-US')} km</bdi>
                </li>
              </ul>
            </section>
          </div>
        </section>
      )}
    </div>
  );
}
