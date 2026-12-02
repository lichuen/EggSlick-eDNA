import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

export function LuluCurationChart({ data, activeMarker, onTooltip }) {
  const [wrapRef, width] = useContainerWidth(540);
  const svgRef = useRef(null);

  useEffect(() => {
    if (!data?.length || width < 100) return;

    const height = 280;
    const margin = { top: 20, right: 20, bottom: 42, left: 58 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const subgroups = ['input_ASVs', 'curated_ASVs'];
    const labels = { input_ASVs: 'Pre-LULU (DADA2)', curated_ASVs: 'Post-LULU (Curated)' };
    const colors = { input_ASVs: '#94a3b8', curated_ASVs: '#0284c7' };

    const x0 = d3
      .scaleBand()
      .domain(data.map((d) => d.marker))
      .range([0, innerW])
      .paddingInner(0.28)
      .paddingOuter(0.15);

    const x1 = d3
      .scaleBand()
      .domain(subgroups)
      .range([0, x0.bandwidth()])
      .padding(0.12);

    const yMax = d3.max(data, (d) => d.input_ASVs) || 1;
    const y = d3.scaleLinear().domain([0, yMax * 1.15]).nice().range([innerH, 0]);

    // Gridlines
    g.append('g')
      .attr('stroke', '#e2e8f0')
      .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
      .select('.domain')
      .remove();

    // Axes
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x0).tickSizeOuter(0))
      .selectAll('text')
      .style('font-size', '12px')
      .style('font-weight', (d) => (d === activeMarker ? '700' : '500'))
      .style('fill', (d) => (d === activeMarker ? '#0284c7' : '#334155'));

    g.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(',')))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    // Bars
    const groups = g
      .selectAll('.marker-group')
      .data(data)
      .join('g')
      .attr('transform', (d) => `translate(${x0(d.marker)},0)`);

    groups
      .selectAll('rect')
      .data((d) => subgroups.map((key) => ({ key, value: d[key], row: d })))
      .join('rect')
      .attr('x', (d) => x1(d.key))
      .attr('y', innerH)
      .attr('width', x1.bandwidth())
      .attr('height', 0)
      .attr('rx', 4)
      .attr('fill', (d) => colors[d.key])
      .attr('opacity', (d) => (d.row.marker === activeMarker || activeMarker === 'ALL' ? 1 : 0.55))
      .style('cursor', 'pointer')
      .on('mousemove', (event, d) => {
        onTooltip({
          x: event.clientX,
          y: event.clientY,
          title: `${d.row.marker} — ${labels[d.key]}`,
          lines: [
            { label: 'Pre-LULU ASVs', value: d.row.input_ASVs.toLocaleString() },
            { label: 'Curated ASVs', value: d.row.curated_ASVs.toLocaleString() },
            { label: 'Merged ASVs', value: d.row.merged_ASVs.toLocaleString() },
            { label: 'Retained', value: `${d.row.pct_ASVs_retained}%` },
            { label: 'Total Reads', value: d.row.curated_reads.toLocaleString() },
          ],
        });
      })
      .on('mouseleave', () => onTooltip(null))
      .transition()
      .duration(450)
      .attr('y', (d) => y(d.value))
      .attr('height', (d) => innerH - y(d.value));

    // Value labels
    groups
      .selectAll('text.bar-val')
      .data((d) => subgroups.map((key) => ({ key, value: d[key] })))
      .join('text')
      .attr('class', 'bar-val')
      .attr('x', (d) => x1(d.key) + x1.bandwidth() / 2)
      .attr('y', (d) => y(d.value) - 5)
      .attr('text-anchor', 'middle')
      .style('font-size', '10.5px')
      .style('font-weight', '600')
      .style('fill', '#334155')
      .text((d) => d.value.toLocaleString());
  }, [data, width, activeMarker, onTooltip]);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">LULU Post-Clustering Curation</h2>
          <p className="chart-subtitle">Pre- vs. post-LULU ASV counts across all 3 markers (100% reads conserved)</p>
        </div>
      </div>
      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label="LULU curation grouped bar chart" />
      </div>
      <div className="legend-row">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#94a3b8' }} />
          Pre-LULU (DADA2)
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#0284c7' }} />
          Post-LULU (Curated)
        </span>
      </div>
    </section>
  );
}
