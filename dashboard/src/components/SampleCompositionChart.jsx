import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

const PALETTE = [
  '#0284c7', '#0d9488', '#e11d48', '#f59e0b', '#7c3aed',
  '#10b981', '#ec4899', '#ea580c', '#4f46e5', '#06b6d4',
];

export function SampleCompositionChart({
  sampleComposition,
  genusSummary,
  marker,
  selectedGenus,
  onSelectGenus,
  onTooltip,
}) {
  const [wrapRef, width] = useContainerWidth(900);
  const svgRef = useRef(null);
  const [mode, setMode] = useState('relative'); // 'relative' | 'absolute'

  const { keys, colorMap } = useMemo(() => {
    const top10 = (genusSummary || [])
      .filter((g) => !g.genus.startsWith('Unassigned'))
      .slice(0, 10)
      .map((g) => g.genus);

    // If user clicked a genus outside top 10, include it so it highlights cleanly
    if (selectedGenus && !selectedGenus.startsWith('Unassigned') && !top10.includes(selectedGenus)) {
      top10.push(selectedGenus);
    }

    const allKeys = [...top10, 'Other assigned', 'Unassigned (<0.8)'];
    const map = {};
    top10.forEach((g, idx) => {
      map[g] = idx < PALETTE.length ? PALETTE[idx] : '#be123c';
    });
    map['Other assigned'] = '#94a3b8';
    map['Unassigned (<0.8)'] = '#e2e8f0';

    return { keys: allKeys, colorMap: map };
  }, [genusSummary, selectedGenus]);

  useEffect(() => {
    if (!sampleComposition?.length || width < 160) return;

    const height = 340;
    const margin = { top: 16, right: 20, bottom: 72, left: 62 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const topSet = new Set(keys.filter((k) => k !== 'Other assigned' && k !== 'Unassigned (<0.8)'));

    const rows = sampleComposition.map((s) => {
      const row = { sample: s.sample, total_reads: s.total_reads };
      keys.forEach((k) => {
        row[k] = 0;
      });
      for (const [g, count] of Object.entries(s.genera)) {
        if (g.startsWith('Unassigned')) {
          row['Unassigned (<0.8)'] += count;
        } else if (topSet.has(g)) {
          row[g] += count;
        } else {
          row['Other assigned'] += count;
        }
      }
      if (mode === 'relative' && s.total_reads > 0) {
        keys.forEach((k) => {
          row[k] = (100 * row[k]) / s.total_reads;
        });
      }
      return row;
    });

    const stacked = d3.stack().keys(keys)(rows);

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3
      .scaleBand()
      .domain(rows.map((r) => r.sample))
      .range([0, innerW])
      .padding(0.18);

    const yMax = mode === 'relative' ? 100 : d3.max(rows, (r) => r.total_reads) || 1;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([innerH, 0]);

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
      .call(
        d3
          .axisLeft(y)
          .ticks(5)
          .tickFormat((d) => (mode === 'relative' ? `${d}%` : d3.format(',')(d))),
      )
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    g.selectAll('g.layer')
      .data(stacked)
      .join('g')
      .attr('class', 'layer')
      .attr('fill', (d) => colorMap[d.key])
      .attr('opacity', (d) => (!selectedGenus || d.key === selectedGenus ? 1 : 0.22))
      .selectAll('rect')
      .data((layer) => layer.map((seg) => ({ key: layer.key, seg })))
      .join('rect')
      .attr('x', (d) => x(d.seg.data.sample))
      .attr('y', (d) => y(d.seg[1]))
      .attr('height', (d) => Math.max(0, y(d.seg[0]) - y(d.seg[1])))
      .attr('width', x.bandwidth())
      .style('cursor', 'pointer')
      .on('click', (_, d) => {
        if (d.key === 'Other assigned') return;
        onSelectGenus(d.key === selectedGenus ? null : d.key);
      })
      .on('mousemove', (event, d) => {
        const val = d.seg[1] - d.seg[0];
        const sampleTotal = d.seg.data.total_reads;
        const pct = mode === 'relative' ? val : sampleTotal > 0 ? (100 * val) / sampleTotal : 0;
        const abs = mode === 'absolute' ? val : Math.round((val / 100) * sampleTotal);
        onTooltip({
          x: event.clientX,
          y: event.clientY,
          title: `${d.seg.data.sample} — ${d.key}`,
          lines: [
            { label: 'Relative Abundance', value: `${pct.toFixed(2)}%` },
            { label: 'Genus Reads', value: abs.toLocaleString() },
            { label: 'Sample Total Reads', value: sampleTotal.toLocaleString() },
          ],
        });
      })
      .on('mouseleave', () => onTooltip(null));
  }, [sampleComposition, keys, colorMap, mode, width, selectedGenus, onSelectGenus, onTooltip]);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Sample-Level Coral Genus Composition ({marker})</h2>
          <p className="chart-subtitle">
            Stacked distribution across {sampleComposition?.length || 0} samples — click a genus in the legend or bars to isolate
          </p>
        </div>
        <div className="control-group" role="group" aria-label="Sample composition scale">
          <button
            type="button"
            className={`pill-btn ${mode === 'relative' ? 'active' : ''}`}
            onClick={() => setMode('relative')}
          >
            Relative (%)
          </button>
          <button
            type="button"
            className={`pill-btn ${mode === 'absolute' ? 'active' : ''}`}
            onClick={() => setMode('absolute')}
          >
            Read Counts
          </button>
        </div>
      </div>
      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label={`Sample-level genus composition stacked bar chart for ${marker}`} />
      </div>
      <div className="legend-row">
        {keys.map((k) => {
          const clickable = k !== 'Other assigned';
          return (
            <button
              key={k}
              type="button"
              className={`legend-item ${selectedGenus === k ? 'selected' : ''}`}
              style={{ background: selectedGenus === k ? '#ecfeff' : 'transparent', fontStyle: k.includes(' ') ? 'normal' : 'italic' }}
              onClick={() => clickable && onSelectGenus(selectedGenus === k ? null : k)}
            >
              <span className="legend-swatch" style={{ background: colorMap[k] }} />
              {k}
            </button>
          );
        })}
      </div>
    </section>
  );
}
