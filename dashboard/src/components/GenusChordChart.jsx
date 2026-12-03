import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

const GENUS_COLORS = [
  '#0284c7', '#0d9488', '#e11d48', '#f59e0b', '#7c3aed', '#10b981',
  '#ec4899', '#ea580c', '#4f46e5', '#06b6d4', '#84cc16', '#a855f7',
  '#14b8a6', '#f43f5e', '#3b82f6', '#d97706',
];

const PRIMER_COLORS = {
  CoralITS2: '#0284c7',
  CoralITS2_acro: '#0d9488',
};

// Strip leading marker prefix (c/a/s) to match sites across primers when needed
function baseSiteName(sample) {
  return sample.replace(/^[cas]/, '');
}

export function GenusChordChart({ markers, activeMarker, selectedGenus, onSelectGenus, onTooltip }) {
  const [wrapRef, width] = useContainerWidth(760);
  const svgRef = useRef(null);

  const [chordMode, setChordMode] = useState('cooccurrence'); // 'cooccurrence' | 'primer_genus'
  const [markerScope, setMarkerScope] = useState(activeMarker || 'CoralITS2'); // 'CoralITS2' | 'CoralITS2_acro' | 'Combined'
  const [minReads, setMinReads] = useState(10); // presence threshold per sample
  const [topN, setTopN] = useState(12);
  const [hoveredIdx, setHoveredIdx] = useState(null);

  useEffect(() => {
    if (activeMarker && markerScope !== 'Combined') {
      setMarkerScope(activeMarker);
    }
  }, [activeMarker]);

  // Exact set of Scleractinian genera across both primers
  const scleractiniaSet = useMemo(() => {
    const s = new Set();
    for (const m of ['CoralITS2', 'CoralITS2_acro']) {
      for (const a of markers?.[m]?.asvs || []) {
        if (a.order === 'Scleractinia' && a.genus) {
          s.add(a.genus);
        }
      }
    }
    return s;
  }, [markers]);

  const chordModel = useMemo(() => {
    const its2 = markers?.CoralITS2;
    const acro = markers?.CoralITS2_acro;
    if (!its2 || !acro) return null;

    if (chordMode === 'primer_genus') {
      // Bipartite chord: CoralITS2 & CoralITS2_acro <-> Top N Scleractinian genera
      const genusTotals = new Map();
      for (const m of [its2, acro]) {
        for (const g of m.genus_summary || []) {
          if (!scleractiniaSet.has(g.genus)) continue;
          genusTotals.set(g.genus, (genusTotals.get(g.genus) || 0) + g.rel_abund);
        }
      }
      const topGenera = Array.from(genusTotals.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, topN)
        .map(([g]) => g);

      const labels = ['CoralITS2', 'CoralITS2_acro', ...topGenera];
      const n = labels.length;
      const matrix = Array.from({ length: n }, () => Array(n).fill(0));
      const meta = {};

      const its2Map = new Map((its2.genus_summary || []).map((g) => [g.genus, g]));
      const acroMap = new Map((acro.genus_summary || []).map((g) => [g.genus, g]));

      topGenera.forEach((genus, i) => {
        const gIdx = i + 2;
        const g1 = its2Map.get(genus);
        const g2 = acroMap.get(genus);
        // Weight ribbons by relative abundance (%) so both primers are balanced on the circle
        const w1 = g1 ? Number(g1.rel_abund.toFixed(2)) : 0;
        const w2 = g2 ? Number(g2.rel_abund.toFixed(2)) : 0;
        matrix[0][gIdx] = w1;
        matrix[gIdx][0] = w1;
        matrix[1][gIdx] = w2;
        matrix[gIdx][1] = w2;

        meta[`0-${gIdx}`] = {
          primer: 'CoralITS2',
          genus,
          relAbund: w1,
          reads: g1?.reads || 0,
          asvs: g1?.n_asvs || 0,
        };
        meta[`1-${gIdx}`] = {
          primer: 'CoralITS2_acro',
          genus,
          relAbund: w2,
          reads: g2?.reads || 0,
          asvs: g2?.n_asvs || 0,
        };
      });

      return { labels, matrix, meta, mode: 'primer_genus' };
    }

    // Mode: 'cooccurrence' — Genus x Genus sample co-occurrence
    let sampleList = [];
    if (markerScope === 'CoralITS2') {
      sampleList = (its2.sample_composition || []).map((s) => ({
        sample: s.sample,
        genera: s.genera,
      }));
    } else if (markerScope === 'CoralITS2_acro') {
      sampleList = (acro.sample_composition || []).map((s) => ({
        sample: s.sample,
        genera: s.genera,
      }));
    } else {
      // Combined by base site name (union of detections across CoralITS2 & CoralITS2_acro)
      const siteMap = new Map();
      for (const src of [its2, acro]) {
        for (const s of src.sample_composition || []) {
          const site = baseSiteName(s.sample);
          if (!siteMap.has(site)) siteMap.set(site, { sample: site, genera: {} });
          const entry = siteMap.get(site);
          for (const [g, c] of Object.entries(s.genera || {})) {
            entry.genera[g] = (entry.genera[g] || 0) + c;
          }
        }
      }
      sampleList = Array.from(siteMap.values());
    }

    // Rank Scleractinian genera by sample prevalence (then total reads)
    const genusStats = new Map();
    for (const s of sampleList) {
      for (const [g, c] of Object.entries(s.genera || {})) {
        if (!scleractiniaSet.has(g)) continue;
        if (!genusStats.has(g)) genusStats.set(g, { genus: g, samples: new Set(), reads: 0 });
        const st = genusStats.get(g);
        st.reads += c;
        if (c >= minReads) st.samples.add(s.sample);
      }
    }

    const topGenera = Array.from(genusStats.values())
      .filter((g) => g.samples.size > 0)
      .sort((a, b) => b.samples.size - a.samples.size || b.reads - a.reads)
      .slice(0, topN)
      .map((g) => g.genus);

    const n = topGenera.length;
    const matrix = Array.from({ length: n }, () => Array(n).fill(0));
    const pairMeta = {};

    for (let i = 0; i < n; i++) {
      const setA = genusStats.get(topGenera[i]).samples;
      for (let j = i + 1; j < n; j++) {
        const setB = genusStats.get(topGenera[j]).samples;
        const shared = [...setA].filter((x) => setB.has(x)).sort();
        if (shared.length > 0) {
          matrix[i][j] = shared.length;
          matrix[j][i] = shared.length;
          const unionCount = new Set([...setA, ...setB]).size;
          const jaccard = unionCount > 0 ? (100 * shared.length) / unionCount : 0;
          const info = {
            gA: topGenera[i],
            gB: topGenera[j],
            sharedCount: shared.length,
            countA: setA.size,
            countB: setB.size,
            jaccard,
            sharedSamples: shared,
          };
          pairMeta[`${i}-${j}`] = info;
          pairMeta[`${j}-${i}`] = info;
        }
      }
    }

    return {
      labels: topGenera,
      matrix,
      pairMeta,
      genusStats,
      totalSamples: sampleList.length,
      mode: 'cooccurrence',
    };
  }, [markers, chordMode, markerScope, minReads, topN, scleractiniaSet]);

  useEffect(() => {
    if (!chordModel || !chordModel.labels.length || width < 220) return;

    const { labels, matrix } = chordModel;
    const size = Math.min(width, 620);
    const height = Math.max(460, Math.min(size, 560));
    const outerRadius = Math.min(width, height) * 0.34;
    const innerRadius = outerRadius - 16;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${width / 2},${height / 2})`);

    const chordLayout = d3
      .chord()
      .padAngle(0.045)
      .sortSubgroups(d3.descending)
      .sortChords(d3.descending);

    const chords = chordLayout(matrix);

    const getColor = (idx) => {
      const label = labels[idx];
      if (PRIMER_COLORS[label]) return PRIMER_COLORS[label];
      const colorIdx = chordModel.mode === 'primer_genus' ? idx - 2 : idx;
      return GENUS_COLORS[Math.max(0, colorIdx) % GENUS_COLORS.length];
    };

    const arc = d3.arc().innerRadius(innerRadius).outerRadius(outerRadius);
    const ribbon = d3.ribbon().radius(innerRadius - 2);

    const activeIndex =
      hoveredIdx != null
        ? hoveredIdx
        : selectedGenus && labels.includes(selectedGenus)
          ? labels.indexOf(selectedGenus)
          : null;

    // Ribbons
    g.append('g')
      .attr('class', 'chords')
      .selectAll('path')
      .data(chords)
      .join('path')
      .attr('d', ribbon)
      .attr('fill', (d) => getColor(d.source.index))
      .attr('stroke', (d) => d3.color(getColor(d.source.index)).darker(0.4))
      .attr('stroke-width', 0.5)
      .attr('fill-opacity', (d) => {
        if (activeIndex == null) return 0.65;
        return d.source.index === activeIndex || d.target.index === activeIndex ? 0.88 : 0.08;
      })
      .attr('stroke-opacity', (d) => {
        if (activeIndex == null) return 0.45;
        return d.source.index === activeIndex || d.target.index === activeIndex ? 0.7 : 0.06;
      })
      .style('cursor', 'pointer')
      .on('mousemove', (event, d) => {
        if (chordModel.mode === 'primer_genus') {
          const a = Math.min(d.source.index, d.target.index);
          const b = Math.max(d.source.index, d.target.index);
          const info = chordModel.meta[`${a}-${b}`];
          if (!info) return;
          onTooltip({
            x: event.clientX,
            y: event.clientY,
            title: `${info.primer} ↔ ${info.genus}`,
            lines: [
              { label: 'Relative Abundance', value: `${info.relAbund.toFixed(2)}%` },
              { label: 'Total Reads', value: info.reads.toLocaleString() },
              { label: 'Curated ASVs', value: String(info.asvs) },
            ],
          });
        } else {
          const info = chordModel.pairMeta[`${d.source.index}-${d.target.index}`];
          if (!info) return;
          const preview =
            info.sharedSamples.length > 6
              ? `${info.sharedSamples.slice(0, 6).join(', ')} +${info.sharedSamples.length - 6} more`
              : info.sharedSamples.join(', ');
          onTooltip({
            x: event.clientX,
            y: event.clientY,
            title: `${info.gA} ↔ ${info.gB}`,
            lines: [
              { label: 'Co-occurring Samples', value: `${info.sharedCount} / ${chordModel.totalSamples}` },
              { label: 'Jaccard Similarity', value: `${info.jaccard.toFixed(1)}%` },
              { label: `${info.gA} / ${info.gB}`, value: `${info.countA} / ${info.countB} samples` },
              { label: 'Shared', value: preview },
            ],
          });
        }
      })
      .on('mouseleave', () => onTooltip(null));

    // Outer group arcs
    const group = g
      .append('g')
      .selectAll('g.group')
      .data(chords.groups)
      .join('g')
      .attr('class', 'group');

    group
      .append('path')
      .attr('d', arc)
      .attr('fill', (d) => getColor(d.index))
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 1.2)
      .attr('opacity', (d) => (activeIndex == null || d.index === activeIndex ? 1 : 0.45))
      .style('cursor', 'pointer')
      .on('mouseenter', (_, d) => setHoveredIdx(d.index))
      .on('mouseleave', () => {
        setHoveredIdx(null);
        onTooltip(null);
      })
      .on('mousemove', (event, d) => {
        const label = labels[d.index];
        if (chordModel.mode === 'primer_genus') {
          onTooltip({
            x: event.clientX,
            y: event.clientY,
            title: label,
            lines: [
              { label: 'Chord Weight', value: `${d.value.toFixed(1)}% rel. abundance sum` },
              { label: 'Tip', value: label.startsWith('CoralITS2') ? 'Hover ribbons for genera' : 'Click to cross-filter' },
            ],
          });
        } else {
          const st = chordModel.genusStats.get(label);
          onTooltip({
            x: event.clientX,
            y: event.clientY,
            title: label,
            lines: [
              { label: 'Present in Samples', value: `${st?.samples.size || 0} / ${chordModel.totalSamples}` },
              { label: 'Total Co-occurrences', value: `${d.value} sample-links` },
              { label: 'Total Reads', value: (st?.reads || 0).toLocaleString() },
              { label: 'Click arc', value: label === selectedGenus ? 'Clear filter' : 'Filter dashboard' },
            ],
          });
        }
      })
      .on('click', (_, d) => {
        const label = labels[d.index];
        if (label.startsWith('CoralITS2')) return;
        onSelectGenus(selectedGenus === label ? null : label);
      });

    // Radial labels
    group
      .append('text')
      .each((d) => {
        d.angle = (d.startAngle + d.endAngle) / 2;
      })
      .attr('dy', '0.35em')
      .attr(
        'transform',
        (d) => `
          rotate(${(d.angle * 180) / Math.PI - 90})
          translate(${outerRadius + 10})
          ${d.angle > Math.PI ? 'rotate(180)' : ''}
        `,
      )
      .attr('text-anchor', (d) => (d.angle > Math.PI ? 'end' : 'start'))
      .style('font-size', '11.5px')
      .style('font-style', (d) => (labels[d.index].startsWith('CoralITS2') ? 'normal' : 'italic'))
      .style('font-weight', (d) =>
        labels[d.index].startsWith('CoralITS2') || labels[d.index] === selectedGenus ? '700' : '500',
      )
      .style('fill', (d) => (labels[d.index] === selectedGenus ? '#e11d48' : '#1e293b'))
      .style('cursor', 'pointer')
      .text((d) => labels[d.index])
      .on('mouseenter', (_, d) => setHoveredIdx(d.index))
      .on('mouseleave', () => setHoveredIdx(null))
      .on('click', (_, d) => {
        const label = labels[d.index];
        if (label.startsWith('CoralITS2')) return;
        onSelectGenus(selectedGenus === label ? null : label);
      });
  }, [chordModel, width, hoveredIdx, selectedGenus, onSelectGenus, onTooltip]);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">
            {chordMode === 'cooccurrence'
              ? `Scleractinian Genus Co-occurrence Chord Diagram (${markerScope})`
              : 'Primer ↔ Scleractinian Genus Chord Diagram (CoralITS2 & CoralITS2_acro)'}
          </h2>
          <p className="chart-subtitle">
            {chordMode === 'cooccurrence'
              ? `Ribbons connect Scleractinian genera co-occurring in the same egg slick samples (≥ ${minReads} reads). Hover an arc or ribbon to inspect shared sites.`
              : 'Bipartite chord showing how CoralITS2 and CoralITS2_acro share and enrich top Scleractinian genera (ribbon width = relative read abundance %).'}
          </p>
        </div>

        <div className="control-group" style={{ gap: '0.55rem' }}>
          <div className="control-group" role="group" aria-label="Chord diagram mode">
            <button
              type="button"
              className={`pill-btn ${chordMode === 'cooccurrence' ? 'active' : ''}`}
              onClick={() => setChordMode('cooccurrence')}
            >
              Genus × Genus Co-occurrence
            </button>
            <button
              type="button"
              className={`pill-btn ${chordMode === 'primer_genus' ? 'active' : ''}`}
              onClick={() => setChordMode('primer_genus')}
            >
              Primer ↔ Genus Overlap
            </button>
          </div>

          {chordMode === 'cooccurrence' && (
            <div className="control-group" role="group" aria-label="Primer scope">
              {['CoralITS2', 'CoralITS2_acro', 'Combined'].map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`pill-btn ${markerScope === sc ? 'active' : ''}`}
                  onClick={() => setMarkerScope(sc)}
                >
                  {sc}
                </button>
              ))}
            </div>
          )}

          <select
            className="select-input"
            value={topN}
            onChange={(e) => setTopN(Number(e.target.value))}
            aria-label="Number of top genera"
          >
            <option value={8}>Top 8 genera</option>
            <option value={12}>Top 12 genera</option>
            <option value={16}>Top 16 genera</option>
          </select>

          {chordMode === 'cooccurrence' && (
            <select
              className="select-input"
              value={minReads}
              onChange={(e) => setMinReads(Number(e.target.value))}
              aria-label="Minimum reads for presence"
            >
              <option value={1}>Presence ≥ 1 read</option>
              <option value={10}>Presence ≥ 10 reads</option>
              <option value={100}>Presence ≥ 100 reads</option>
            </select>
          )}
        </div>
      </div>

      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label="Interactive D3 Scleractinian genus chord diagram" />
      </div>
    </section>
  );
}
