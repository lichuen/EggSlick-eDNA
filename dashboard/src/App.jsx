import React, { useEffect, useState } from 'react';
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

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [marker, setMarker] = useState('CoralITS2');
  const [selectedGenus, setSelectedGenus] = useState(null);
  const [tooltip, setTooltip] = useState(null);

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

  return (
    <>
      <header className="app-header">
        <div className="header-inner">
          <div>
            <h1 className="header-title">EggSlick Coral eDNA Dashboard</h1>
            <p className="header-subtitle">
              LULU post-clustering curation &amp; vsearch Cnidaria ITS2 taxonomic assignment (React + D3)
            </p>
          </div>
          <nav className="marker-switcher" aria-label="Marker selection">
            {['CoralITS2', 'CoralITS2_acro'].map((m) => (
              <button
                key={m}
                type="button"
                className={`marker-btn ${marker === m ? 'active' : ''}`}
                onClick={() => handleMarkerChange(m)}
              >
                {m}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="dashboard-main">
        {selectedGenus && (
          <div className="filter-banner" role="status">
            <span>
              Cross-filter active: highlighting <strong>{selectedGenus}</strong> in sample composition, % identity histogram, and ASV table.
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
            <span className="kpi-sub">vsearch --usearch_global vs. Cnidaria ITS2 DB</span>
          </article>
        </section>

        <ReadTrackingChart
          readTracking={data.read_tracking}
          activeMarker={marker}
          onTooltip={setTooltip}
        />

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

        <div className="chart-grid-2">
          <TaxonRankChart
            summaryData={active.order_summary}
            rankLabel="Order"
            parentLabel="Class"
            marker={marker}
            accentColor="#6366f1"
            maxItems={12}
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
          <PidentHistogramChart
            asvs={active.asvs}
            marker={marker}
            selectedGenus={selectedGenus}
            onTooltip={setTooltip}
          />
        </div>

        <AsvExplorerTable
          asvs={active.asvs}
          marker={marker}
          selectedGenus={selectedGenus}
          onSelectGenus={setSelectedGenus}
        />
      </main>

      <footer className="app-footer">
        EggSlick eDNA Analysis · Reference DB: <code>cnidaria_its2.sintax.fasta</code> (5,203 Cnidaria ITS2 sequences)
      </footer>

      <Tooltip tooltip={tooltip} />
    </>
  );
}
