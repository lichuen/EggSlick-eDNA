import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

export function AssignmentRatesChart({ rates, marker, onTooltip }) {
  const [wrapRef, width] = useContainerWidth(540);
  const svgRef = useRef(null);

  useEffect(() => {
    const filtered = (rates || []).filter((r) => r.marker === marker);
    if (!filtered.length || width < 100) return;

    const height = 280;
    const margin = { top: 20, right: 20, bottom: 42, left: 50 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const subgroups = ['pct_asvs', 'pct_reads'];
    const labels = { pct_asvs: '% of Curated ASVs', pct_reads: '% of Total Reads' };
    const colors = { pct_asvs: '#64748b', pct_reads: '#0d9488' };

    const x0 = d3
      .scaleBand()
      .domain(filtered.map((d) => d.rank))
      .range([0, innerW])
      .paddingInner(0.24)
      .paddingOuter(0.12);

    const x1 = d3.scaleBand().domain(subgroups).range([0, x0.bandwidth()]).padding(0.1);
    const y = d3.scaleLinear().domain([0, 108]).range([innerH, 0]);

    g.append('g')
      .attr('stroke', '#e2e8f0')
      .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
      .select('.domain')
      .remove();

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x0).tickSizeOuter(0))
      .selectAll('text')
      .style('font-size', '12px')
      .style('fill', '#334155');

    g.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat((d) => `${d}%`))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    const groups = g
      .selectAll('.rank-group')
      .data(filtered)
      .join('g')
      .attr('transform', (d) => `translate(${x0(d.rank)},0)`);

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
      .style('cursor', 'pointer')
      .on('mousemove', (event, d) => {
        onTooltip({
          x: event.clientX,
          y: event.clientY,
          title: `${marker} — ${d.row.rank} (${labels[d.key]})`,
          lines: [
            { label: 'Assigned ASVs', value: `${d.row.n_asvs.toLocaleString()} (${d.row.pct_asvs.toFixed(1)}%)` },
            { label: 'Assigned Reads', value: `${d.row.n_reads.toLocaleString()} (${d.row.pct_reads.toFixed(1)}%)` },
          ],
        });
      })
      .on('mouseleave', () => onTooltip(null))
      .transition()
      .duration(450)
      .attr('y', (d) => y(d.value))
      .attr('height', (d) => innerH - y(d.value));

    groups
      .selectAll('text.rate-val')
      .data((d) => subgroups.map((key) => ({ key, value: d[key] })))
      .join('text')
      .attr('class', 'rate-val')
      .attr('x', (d) => x1(d.key) + x1.bandwidth() / 2)
      .attr('y', (d) => y(d.value) - 5)
      .attr('text-anchor', 'middle')
      .style('font-size', '10px')
      .style('font-weight', '600')
      .style('fill', '#334155')
      .text((d) => `${d.value.toFixed(1)}%`);
  }, [rates, marker, width, onTooltip]);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">SINTAX Assignment Depth ({marker})</h2>
          <p className="chart-subtitle">
            Bootstrap ≥ 0.8 against {marker === '12S_Scle' ? 'Scleractinia 12S DB' : 'Cnidaria ITS2 DB'} — unique ASVs vs. read abundance
          </p>
        </div>
      </div>
      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label={`SINTAX assignment rates for ${marker}`} />
      </div>
      <div className="legend-row">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#64748b' }} />
          % of Curated ASVs
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#0d9488' }} />
          % of Total Reads
        </span>
      </div>
    </section>
  );
}
