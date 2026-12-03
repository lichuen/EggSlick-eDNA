import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

const STAGES = [
  { key: 'input', label: 'Input', color: '#94a3b8' },
  { key: 'filtered', label: 'Filtered', color: '#64748b' },
  { key: 'denoisedF', label: 'Denoised F', color: '#38bdf8' },
  { key: 'denoisedR', label: 'Denoised R', color: '#0284c7' },
  { key: 'merged', label: 'Merged', color: '#0891b2' },
  { key: 'nonchim', label: 'Non-chimeric', color: '#0d9488' },
];

export function ReadTrackingChart({ readTracking, activeMarker, onTooltip }) {
  const [wrapRef, width] = useContainerWidth(900);
  const svgRef = useRef(null);
  const [trackMarker, setTrackMarker] = useState(activeMarker || 'CoralITS2');
  const [viewMode, setViewMode] = useState('samples'); // 'samples' | 'retained' | 'funnel'

  useEffect(() => {
    if (activeMarker && readTracking?.[activeMarker]) {
      setTrackMarker(activeMarker);
    }
  }, [activeMarker, readTracking]);

  const current = readTracking?.[trackMarker];

  useEffect(() => {
    if (!current || width < 160) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const height = 310;

    if (viewMode === 'funnel') {
      const margin = { top: 24, right: 24, bottom: 44, left: 72 };
      const innerW = width - margin.left - margin.right;
      const innerH = height - margin.top - margin.bottom;

      svg.attr('width', width).attr('height', height);
      const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

      const stageData = STAGES.map((s) => {
        const val = current.totals[s.key] || 0;
        const pct = current.totals.input > 0 ? (100 * val) / current.totals.input : 0;
        return { ...s, value: val, pct };
      });

      const x = d3
        .scaleBand()
        .domain(stageData.map((d) => d.label))
        .range([0, innerW])
        .padding(0.28);

      const y = d3
        .scaleLinear()
        .domain([0, (current.totals.input || 1) * 1.12])
        .nice()
        .range([innerH, 0]);

      g.append('g')
        .attr('stroke', '#e2e8f0')
        .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
        .select('.domain')
        .remove();

      g.append('g')
        .attr('transform', `translate(0,${innerH})`)
        .call(d3.axisBottom(x).tickSizeOuter(0))
        .selectAll('text')
        .style('font-size', '12px')
        .style('fill', '#334155');

      g.append('g')
        .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(',')))
        .selectAll('text')
        .style('font-size', '11px')
        .style('fill', '#475569');

      g.selectAll('rect.stage-bar')
        .data(stageData)
        .join('rect')
        .attr('class', 'stage-bar')
        .attr('x', (d) => x(d.label))
        .attr('y', innerH)
        .attr('width', x.bandwidth())
        .attr('height', 0)
        .attr('rx', 5)
        .attr('fill', (d) => d.color)
        .style('cursor', 'pointer')
        .on('mousemove', (event, d) => {
          onTooltip({
            x: event.clientX,
            y: event.clientY,
            title: `${trackMarker} — ${d.label}`,
            lines: [
              { label: 'Total Reads', value: d.value.toLocaleString() },
              { label: '% of Input', value: `${d.pct.toFixed(2)}%` },
              { label: 'Samples', value: String(current.n_samples) },
            ],
          });
        })
        .on('mouseleave', () => onTooltip(null))
        .transition()
        .duration(400)
        .attr('y', (d) => y(d.value))
        .attr('height', (d) => innerH - y(d.value));

      g.selectAll('text.stage-lbl')
        .data(stageData)
        .join('text')
        .attr('x', (d) => x(d.label) + x.bandwidth() / 2)
        .attr('y', (d) => y(d.value) - 6)
        .attr('text-anchor', 'middle')
        .style('font-size', '11px')
        .style('font-weight', '600')
        .style('fill', '#1e293b')
        .text((d) => `${d.pct.toFixed(1)}%`);

      return;
    }

    // Per-sample views ('samples' or 'retained')
    const margin = { top: 20, right: 20, bottom: 72, left: 66 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    svg.attr('width', width).attr('height', height);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const samples = [...current.samples].sort((a, b) => a.sample.localeCompare(b.sample));
    const x = d3
      .scaleBand()
      .domain(samples.map((s) => s.sample))
      .range([0, innerW])
      .padding(0.2);

    const makeSampleTooltip = (event, s) => {
      onTooltip({
        x: event.clientX,
        y: event.clientY,
        title: `${trackMarker} — ${s.sample}`,
        lines: [
          { label: 'Input', value: s.input.toLocaleString() },
          { label: 'Filtered', value: s.filtered.toLocaleString() },
          { label: 'Denoised F / R', value: `${s.denoisedF.toLocaleString()} / ${s.denoisedR.toLocaleString()}` },
          { label: 'Merged', value: s.merged.toLocaleString() },
          { label: 'Non-chimeric', value: s.nonchim.toLocaleString() },
          { label: 'Retained', value: `${s.retained_pct.toFixed(1)}%` },
        ],
      });
    };

    if (viewMode === 'retained') {
      const y = d3.scaleLinear().domain([0, 105]).range([innerH, 0]);

      g.append('g')
        .attr('stroke', '#e2e8f0')
        .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
        .select('.domain')
        .remove();

      g.append('g')
        .attr('transform', `translate(0,${innerH})`)
        .call(d3.axisBottom(x).tickSizeOuter(0))
        .selectAll('text')
        .attr('transform', 'rotate(-48)')
        .style('text-anchor', 'end')
        .attr('dx', '-0.5em')
        .attr('dy', '0.15em')
        .style('font-size', '10.5px')
        .style('fill', '#334155');

      g.append('g')
        .call(d3.axisLeft(y).ticks(5).tickFormat((d) => `${d}%`))
        .selectAll('text')
        .style('font-size', '11px')
        .style('fill', '#475569');

      g.selectAll('rect.ret-bar')
        .data(samples)
        .join('rect')
        .attr('class', 'ret-bar')
        .attr('x', (d) => x(d.sample))
        .attr('y', innerH)
        .attr('width', x.bandwidth())
        .attr('height', 0)
        .attr('rx', 3)
        .attr('fill', (d) =>
          d.retained_pct >= 85 ? '#0d9488' : d.retained_pct >= 70 ? '#f59e0b' : '#e11d48',
        )
        .style('cursor', 'pointer')
        .on('mousemove', makeSampleTooltip)
        .on('mouseleave', () => onTooltip(null))
        .transition()
        .duration(350)
        .attr('y', (d) => y(d.retained_pct))
        .attr('height', (d) => innerH - y(d.retained_pct));

      // 80% reference line
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y(80))
        .attr('y2', y(80))
        .attr('stroke', '#64748b')
        .attr('stroke-width', 1.25)
        .attr('stroke-dasharray', '4,4');

      return;
    }

    // Default: 'samples' — overlaid Input (light) vs Non-chimeric (teal) bars
    const yMax = d3.max(samples, (s) => s.input) || 1;
    const y = d3.scaleLinear().domain([0, yMax * 1.08]).nice().range([innerH, 0]);

    g.append('g')
      .attr('stroke', '#e2e8f0')
      .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
      .select('.domain')
      .remove();

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x).tickSizeOuter(0))
      .selectAll('text')
      .attr('transform', 'rotate(-48)')
      .style('text-anchor', 'end')
      .attr('dx', '-0.5em')
      .attr('dy', '0.15em')
      .style('font-size', '10.5px')
      .style('fill', '#334155');

    g.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(',')))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    // Background bar: input reads
    g.selectAll('rect.in-bar')
      .data(samples)
      .join('rect')
      .attr('class', 'in-bar')
      .attr('x', (d) => x(d.sample))
      .attr('y', (d) => y(d.input))
      .attr('width', x.bandwidth())
      .attr('height', (d) => innerH - y(d.input))
      .attr('rx', 3)
      .attr('fill', '#cbd5e1')
      .style('cursor', 'pointer')
      .on('mousemove', makeSampleTooltip)
      .on('mouseleave', () => onTooltip(null));

    // Foreground bar: non-chimeric reads
    g.selectAll('rect.nc-bar')
      .data(samples)
      .join('rect')
      .attr('class', 'nc-bar')
      .attr('x', (d) => x(d.sample))
      .attr('y', innerH)
      .attr('width', x.bandwidth())
      .attr('height', 0)
      .attr('rx', 3)
      .attr('fill', '#0d9488')
      .style('cursor', 'pointer')
      .on('mousemove', makeSampleTooltip)
      .on('mouseleave', () => onTooltip(null))
      .transition()
      .duration(350)
      .attr('y', (d) => y(d.nonchim))
      .attr('height', (d) => innerH - y(d.nonchim));
  }, [current, trackMarker, viewMode, width, onTooltip]);

  if (!readTracking || !current) return null;

  const availableMarkers = Object.keys(readTracking);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">DADA2 Read Tracking ({trackMarker})</h2>
          <p className="chart-subtitle">
            {current.totals.input.toLocaleString()} input → {current.totals.nonchim.toLocaleString()} non-chimeric reads ({current.totals.retained_pct}% overall retained across {current.n_samples} samples)
          </p>
        </div>
        <div className="control-group" style={{ gap: '0.6rem' }}>
          <div className="control-group" role="group" aria-label="Read tracking marker">
            {availableMarkers.map((m) => (
              <button
                key={m}
                type="button"
                className={`pill-btn ${trackMarker === m ? 'active' : ''}`}
                onClick={() => setTrackMarker(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="control-group" role="group" aria-label="Read tracking view">
            <button
              type="button"
              className={`pill-btn ${viewMode === 'samples' ? 'active' : ''}`}
              onClick={() => setViewMode('samples')}
            >
              Per-Sample Reads
            </button>
            <button
              type="button"
              className={`pill-btn ${viewMode === 'retained' ? 'active' : ''}`}
              onClick={() => setViewMode('retained')}
            >
              Retained (%)
            </button>
            <button
              type="button"
              className={`pill-btn ${viewMode === 'funnel' ? 'active' : ''}`}
              onClick={() => setViewMode('funnel')}
            >
              Pipeline Funnel
            </button>
          </div>
        </div>
      </div>

      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label={`DADA2 read tracking chart for ${trackMarker}`} />
      </div>

      <div className="legend-row">
        {viewMode === 'samples' && (
          <>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#cbd5e1' }} />
              Input Reads (post-cutadapt)
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#0d9488' }} />
              Non-chimeric Reads (final DADA2)
            </span>
          </>
        )}
        {viewMode === 'retained' && (
          <>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#0d9488' }} />
              ≥ 85% retained
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#f59e0b' }} />
              70–85% retained
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#e11d48' }} />
              &lt; 70% retained
            </span>
          </>
        )}
        {viewMode === 'funnel' &&
          STAGES.map((s) => (
            <span key={s.key} className="legend-item">
              <span className="legend-swatch" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
      </div>
    </section>
  );
}
