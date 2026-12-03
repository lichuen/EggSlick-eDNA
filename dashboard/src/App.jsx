import React, { useEffect, useRef, useState } from 'react';
import { Tooltip } from './components/Tooltip.jsx';
import { ReadTrackingChart } from './components/ReadTrackingChart.jsx';
import { ScleractiniaSummaryCard } from './components/ScleractiniaSummaryCard.jsx';
import { GenusChordChart } from './components/GenusChordChart.jsx';
import { LuluCurationChart } from './components/LuluCurationChart.jsx';
import { AssignmentRatesChart } from './components/AssignmentRatesChart.jsx';
import { TopGeneraChart } from './components/TopGeneraChart.jsx';
import { TaxonRankChart } from './components/TaxonRankChart.jsx';
import { SampleCompositionChart } from './components/SampleCompositionChart.jsx';
import { PidentHistogramChart } from './components/PidentHistogramChart.jsx';
import { AsvExplorerTable } from './components/AsvExplorerTable.jsx';

const MARKERS = [
  { id: 'CoralITS2', label: 'CoralITS2', color: '#38bdf8' },
  { id: 'CoralITS2_acro', label: 'CoralITS2_acro', color: '#2dd4bf' },
  { id: '12S_Scle', label: '12S_Scle', color: '#fbbf24' },
];

const VIEWS = [
  { id: 'overview', label: 'Overview & Cross-Marker' },
  { id: 'taxonomy', label: 'Taxonomy & Samples' },
  { id: 'qc', label: 'QC & Pipeline' },
  { id: 'asvs', label: 'ASV Explorer' },
  { id: 'all', label: 'All Charts' },
];

function getSystemScheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getStoredScheme() {
  try {
    const val = localStorage.getItem('color-scheme');
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applySchemeMeta(stored) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = stored ?? 'light dark';
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [marker, setMarker] = useState('CoralITS2');
  const [activeView, setActiveView] = useState('overview');
  const [selectedGenus, setSelectedGenus] = useState(null);
  const [tooltip, setTooltip] = useState(null);
  const [storedScheme, setStoredScheme] = useState(() => getStoredScheme());
  const [systemScheme, setSystemScheme] = useState(() => getSystemScheme());
  const tabRefs = useRef({});

  const renderedScheme = storedScheme ?? systemScheme;

  useEffect(() => {
    applySchemeMeta(storedScheme);
  }, [storedScheme]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemScheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);

    const onStorage = (e) => {
      if (e.key === 'color-scheme') {
        const next = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : null;
        setStoredScheme(next);
        applySchemeMeta(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleTheme = () => {
    const target = renderedScheme === 'dark' ? 'light' : 'dark';
    const nextStored = target === systemScheme ? null : target;
    setStoredScheme(nextStored);
    applySchemeMeta(nextStored);
    try {
      if (nextStored) {
        localStorage.setItem('color-scheme', nextStored);
      } else {
        localStorage.removeItem('color-scheme');
      }
    } catch {
      // Theme still applies even if storage is unavailable
    }
  };

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/eggslick_data.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  const handleMarkerChange = (nextMarker) => {
    setMarker(nextMarker);
    setSelectedGenus(null);
  };

  const handleViewChange = (viewId) => {
    setActiveView(viewId);
    const el = tabRefs.current[viewId];
    if (el && el.scrollIntoView) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % VIEWS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + VIEWS.length) % VIEWS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = VIEWS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const nextId = VIEWS[nextIdx].id;
      handleViewChange(nextId);
      tabRefs.current[nextId]?.focus();
    }
  };

  if (error) {
    return (
      <div className="loading-state">
        Failed to load dashboard data ({error}). Run <code>npm run build:data</code>.
      </div>
    );
  }

  if (!data) {
    return <div className="loading-state">Loading EggSlick coral eDNA data…</div>;
  }

  const active = data.markers[marker];
  const luluRow = data.lulu_summary.find((r) => r.marker === marker);
  const genusRate = data.assignment_rates.find((r) => r.marker === marker && r.rank === 'Genus');
  const topAssignedGenus = active.genus_summary.find((g) => !g.genus.startsWith('Unassigned'));
  const hits97 = active.asvs.filter((a) => a.pident != null && a.pident >= 97).length;

  const showOverview = activeView === 'overview' || activeView === 'all';
  const showTaxonomy = activeView === 'taxonomy' || activeView === 'all';
  const showQC = activeView === 'qc' || activeView === 'all';
  const showASVs = activeView === 'asvs' || activeView === 'all';

  return (
    <div className="app-shell" data-marker={marker}>
      <div className="app-chrome">
        <header className="app-header">
          <div className="header-inner">
            <div className="brand-block">
              <div className="brand-mark" aria-hidden="true">
                🪸
              </div>
              <div>
                <h1 className="header-title">EggSlick Coral eDNA Dashboard</h1>
                <p className="header-subtitle">
                  LULU post-clustering curation &amp; vsearch ITS2 + 12S coral taxonomic assignment
                </p>
              </div>
            </div>

            <div className="header-actions">
              <nav className="marker-switcher" aria-label="Marker selection">
                {MARKERS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`marker-btn ${marker === m.id ? 'active' : ''}`}
                    aria-pressed={marker === m.id}
                    onClick={() => handleMarkerChange(m.id)}
                  >
                    <span className="marker-dot" style={{ background: m.color }} aria-hidden="true" />
                    {m.label}
                  </button>
                ))}
              </nav>

              <button
                type="button"
                className="theme-toggle-btn"
                onClick={toggleTheme}
                aria-label={renderedScheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={renderedScheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              >
                <span aria-hidden="true">{renderedScheme === 'dark' ? '☀️' : '🌙'}</span>
                <span>{renderedScheme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="subnav-bar">
          <div className="subnav-inner">
            <div className="view-tablist" role="tablist" aria-label="Dashboard sections">
              {VIEWS.map((v, idx) => (
                <button
                  key={v.id}
                  ref={(el) => {
                    tabRefs.current[v.id] = el;
                  }}
                  id={`tab-${v.id}`}
                  type="button"
                  role="tab"
                  className="view-tab"
                  aria-selected={activeView === v.id}
                  tabIndex={activeView === v.id ? 0 : -1}
                  onClick={() => handleViewChange(v.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <span>{v.label}</span>
                  {v.id === 'asvs' && <span className="tab-count">{active.n_asvs}</span>}
                </button>
              ))}
            </div>

            {selectedGenus && (
              <div className="sticky-filter-pill" role="status">
                <span>
                  Genus: <em>{selectedGenus}</em>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedGenus(null)}
                  aria-label={`Clear ${selectedGenus} filter`}
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <main className="dashboard-main">
        {selectedGenus && (
          <div className="filter-banner" role="status">
            <span>
              Cross-filter active: highlighting <strong>{selectedGenus}</strong> across sample composition, % identity histogram, and ASV Explorer.
            </span>
            <button
              type="button"
              className="clear-filter-btn"
              onClick={() => setSelectedGenus(null)}
            >
              Clear Filter
            </button>
          </div>
        )}

        <section className="kpi-grid" aria-label="Summary metrics">
          <article className="kpi-card">
            <span className="kpi-label">Curated ASVs ({marker})</span>
            <span className="kpi-value">{active.n_asvs.toLocaleString()}</span>
            <span className="kpi-sub">
              From {luluRow?.input_ASVs.toLocaleString()} pre-LULU ({luluRow?.pct_ASVs_retained}% retained)
            </span>
          </article>

          <article className="kpi-card">
            <span className="kpi-label">Total Reads Conserved</span>
            <span className="kpi-value">{active.total_reads.toLocaleString()}</span>
            <span className="kpi-sub">Across {active.samples.length} egg slick samples</span>
          </article>

          <article className="kpi-card">
            <span className="kpi-label">SINTAX Genus Assigned</span>
            <span className="kpi-value">{genusRate?.pct_reads.toFixed(1)}% reads</span>
            <span className="kpi-sub">
              {genusRate?.n_asvs.toLocaleString()} ASVs ({genusRate?.pct_asvs.toFixed(1)}%) at bootstrap ≥ 0.8
            </span>
          </article>

          <article className="kpi-card">
            <span className="kpi-label">Dominant Coral Genus</span>
            <span className="kpi-value italic">{topAssignedGenus?.genus || '—'}</span>
            <span className="kpi-sub">
              {topAssignedGenus?.rel_abund.toFixed(1)}% of reads ({topAssignedGenus?.n_asvs} curated ASVs)
            </span>
          </article>

          <article className="kpi-card">
            <span className="kpi-label">High-Identity Hits (≥ 97%)</span>
            <span className="kpi-value">{hits97.toLocaleString()} ASVs</span>
            <span className="kpi-sub">
              vsearch --usearch_global vs. {marker === '12S_Scle' ? 'Scleractinia 12S DB' : 'Cnidaria ITS2 DB'}
            </span>
          </article>
        </section>

        <div
          key={`${activeView}-${marker}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeView}`}
          className="tab-panel-body"
        >
          {showOverview && (
            <>
              <ScleractiniaSummaryCard
                markers={data.markers}
                selectedGenus={selectedGenus}
                onSelectGenus={setSelectedGenus}
                onTooltip={setTooltip}
              />

              <GenusChordChart
                markers={data.markers}
                activeMarker={marker}
                selectedGenus={selectedGenus}
                onSelectGenus={setSelectedGenus}
                onTooltip={setTooltip}
              />
            </>
          )}

          {showTaxonomy && (
            <>
              <SampleCompositionChart
                sampleComposition={active.sample_composition}
                genusSummary={active.genus_summary}
                marker={marker}
                selectedGenus={selectedGenus}
                onSelectGenus={setSelectedGenus}
                onTooltip={setTooltip}
              />

              <div className="chart-grid-2">
                <TopGeneraChart
                  genusSummary={active.genus_summary}
                  marker={marker}
                  selectedGenus={selectedGenus}
                  onSelectGenus={setSelectedGenus}
                  onTooltip={setTooltip}
                />
                <TaxonRankChart
                  summaryData={active.family_summary}
                  rankLabel="Family"
                  parentLabel="Order"
                  marker={marker}
                  accentColor="#0891b2"
                  maxItems={14}
                  onTooltip={setTooltip}
                />
              </div>

              <TaxonRankChart
                summaryData={active.order_summary}
                rankLabel="Order"
                parentLabel="Class"
                marker={marker}
                accentColor="#6366f1"
                maxItems={12}
                onTooltip={setTooltip}
              />
            </>
          )}

          {showQC && (
            <>
              <ReadTrackingChart
                readTracking={data.read_tracking}
                activeMarker={marker}
                onTooltip={setTooltip}
              />

              <div className="chart-grid-2">
                <LuluCurationChart
                  data={data.lulu_summary}
                  activeMarker={marker}
                  onTooltip={setTooltip}
                />
                <AssignmentRatesChart
                  rates={data.assignment_rates}
                  marker={marker}
                  onTooltip={setTooltip}
                />
              </div>

              <PidentHistogramChart
                asvs={active.asvs}
                marker={marker}
                selectedGenus={selectedGenus}
                onTooltip={setTooltip}
              />
            </>
          )}

          {showASVs && (
            <AsvExplorerTable
              asvs={active.asvs}
              marker={marker}
              selectedGenus={selectedGenus}
              onSelectGenus={setSelectedGenus}
            />
          )}
        </div>
      </main>

      <footer className="app-footer">
        EggSlick eDNA Analysis · Reference DBs: <code>cnidaria_its2.sintax.fasta</code> (5,203 Cnidaria ITS2 seqs) &amp; <code>scleractinia_12s.sintax.fasta</code> (495 Scleractinia 12S seqs)
      </footer>

      <Tooltip tooltip={tooltip} />
    </div>
  );
}
