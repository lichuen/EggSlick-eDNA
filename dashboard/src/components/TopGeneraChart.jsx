import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

export function TopGeneraChart({
  genusSummary,
  marker,
  selectedGenus,
  onSelectGenus,
  onTooltip,
}) {
  const [wrapRef, width] = useContainerWidth(560);
  const svgRef = useRef(null);
  const [metric, setMetric] = useState('rel_abund'); // 'rel_abund' | 'n_asvs'

  useEffect(() => {
    if (!genusSummary?.length || width < 120) return;

    const topData = [...genusSummary]
      .sort((a, b) => b[metric] - a[metric])
      .slice(0, 14);

    const rowHeight = 25;
    const margin = { top: 10, right: 78, bottom: 32, left: 138 };
    const height = topData.length * rowHeight + margin.top + margin.bottom;
    const innerW = Math.max(width - margin.left - margin.right, 100);
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const y = d3
      .scaleBand()
      .domain(topData.map((d) => d.genus))
      .range([0, innerH])
      .padding(0.22);

    const xMax = d3.max(topData, (d) => d[metric]) || 1;
    const x = d3.scaleLinear().domain([0, xMax * 1.08]).nice().range([0, innerW]);

    g.append('g')
      .attr('stroke', '#e2e8f0')
      .call(d3.axisBottom(x).ticks(5).tickSize(innerH).tickFormat(''))
      .select('.domain')
      .remove();

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x).ticks(5).tickFormat((d) => (metric === 'rel_abund' ? `${d}%` : d)))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    g.append('g')
      .call(d3.axisLeft(y).tickSizeOuter(0))
      .selectAll('text')
      .style('font-size', '11.5px')
      .style('font-style', (d) => (d.startsWith('Unassigned') ? 'normal' : 'italic'))
      .style('font-weight', (d) => (d === selectedGenus ? '700' : '500'))
      .style('fill', (d) => (d === selectedGenus ? '#0284c7' : '#1e293b'))
      .style('cursor', 'pointer')
      .on('click', (_, d) => onSelectGenus(d === selectedGenus ? null : d));

    g.selectAll('rect.genus-bar')
      .data(topData)
      .join('rect')
      .attr('class', 'genus-bar')
      .attr('x', 0)
      .attr('y', (d) => y(d.genus))
      .attr('height', y.bandwidth())
      .attr('rx', 4)
      .attr('width', 0)
      .attr('fill', (d) => {
        if (d.genus === selectedGenus) return '#e11d48';
        if (d.genus.startsWith('Unassigned')) return '#cbd5e1';
        return metric === 'rel_abund' ? '#0284c7' : '#0d9488';
      })
      .attr('opacity', (d) => (!selectedGenus || d.genus === selectedGenus ? 1 : 0.4))
      .style('cursor', 'pointer')
      .on('click', (_, d) => onSelectGenus(d.genus === selectedGenus ? null : d.genus))
      .on('mousemove', (event, d) => {
        onTooltip({
          x: event.clientX,
          y: event.clientY,
          title: d.genus,
          lines: [
            { label: 'Family', value: d.family },
            { label: 'Relative Abundance', value: `${d.rel_abund.toFixed(2)}%` },
            { label: 'Total Reads', value: d.reads.toLocaleString() },
            { label: 'Curated ASVs', value: d.n_asvs.toLocaleString() },
            { label: 'Click bar', value: d.genus === selectedGenus ? 'Clear filter' : 'Filter dashboard' },
          ],
        });
      })
      .on('mouseleave', () => onTooltip(null))
      .transition()
      .duration(400)
      .attr('width', (d) => x(d[metric]));

    g.selectAll('text.genus-val')
      .data(topData)
      .join('text')
      .attr('class', 'genus-val')
      .attr('x', (d) => x(d[metric]) + 6)
      .attr('y', (d) => y(d.genus) + y.bandwidth() / 2 + 4)
      .style('font-size', '10.5px')
      .style('font-weight', '600')
      .style('fill', '#334155')
      .text((d) =>
        metric === 'rel_abund' ? `${d.rel_abund.toFixed(1)}%` : `${d.n_asvs} ASVs`,
      );
  }, [genusSummary, marker, metric, width, selectedGenus, onSelectGenus, onTooltip]);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Top Coral Genera ({marker})</h2>
          <p className="chart-subtitle">Click any bar to cross-filter sample composition &amp; ASV table</p>
        </div>
        <div className="control-group" role="group" aria-label="Genus chart metric">
          <button
            type="button"
            className={`pill-btn ${metric === 'rel_abund' ? 'active' : ''}`}
            onClick={() => setMetric('rel_abund')}
          >
            % Reads
          </button>
          <button
            type="button"
            className={`pill-btn ${metric === 'n_asvs' ? 'active' : ''}`}
            onClick={() => setMetric('n_asvs')}
          >
            ASV Count
          </button>
        </div>
      </div>
      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label={`Top genera horizontal bar chart for ${marker}`} />
      </div>
    </section>
  );
}
