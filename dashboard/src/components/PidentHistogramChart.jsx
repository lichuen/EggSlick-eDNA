import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

export function PidentHistogramChart({ asvs, marker, selectedGenus, onTooltip }) {
  const [wrapRef, width] = useContainerWidth(560);
  const svgRef = useRef(null);

  useEffect(() => {
    if (!asvs?.length || width < 120) return;

    const matched = asvs.filter((a) => {
      if (a.pident == null) return false;
      if (selectedGenus) {
        const g = a.genus || 'Unassigned (<0.8)';
        return g === selectedGenus;
      }
      return true;
    });

    const height = 280;
    const margin = { top: 20, right: 20, bottom: 42, left: 48 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scaleLinear().domain([80, 101]).range([0, innerW]);
    const thresholds = d3.range(80, 101, 1);

    const bins = thresholds.slice(0, -1).map((x0, i) => {
      const x1 = thresholds[i + 1];
      const inBin = matched.filter((a) => a.pident >= x0 && (i === thresholds.length - 2 ? a.pident <= x1 : a.pident < x1));
      const assigned = inBin.filter((a) => a.genus != null);
      const unassigned = inBin.filter((a) => a.genus == null);
      return {
        x0,
        x1,
        assigned: assigned.length,
        unassigned: unassigned.length,
        total: inBin.length,
        reads: d3.sum(inBin, (d) => d.total_reads),
      };
    });

    const yMax = d3.max(bins, (b) => b.total) || 1;
    const y = d3.scaleLinear().domain([0, yMax * 1.12]).nice().range([innerH, 0]);

    g.append('g')
      .attr('stroke', '#e2e8f0')
      .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
      .select('.domain')
      .remove();

    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x).ticks(6).tickFormat((d) => `${d}%`))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    g.append('g')
      .call(d3.axisLeft(y).ticks(5))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    const stacked = d3.stack().keys(['assigned', 'unassigned'])(bins);
    const colors = { assigned: '#0d9488', unassigned: '#f59e0b' };

    g.selectAll('g.hist-layer')
      .data(stacked)
      .join('g')
      .attr('fill', (d) => colors[d.key])
      .selectAll('rect')
      .data((layer) => layer.map((seg) => ({ key: layer.key, seg })))
      .join('rect')
      .attr('x', (d) => x(d.seg.data.x0) + 1)
      .attr('y', (d) => y(d.seg[1]))
      .attr('width', (d) => Math.max(1, x(d.seg.data.x1) - x(d.seg.data.x0) - 2))
      .attr('height', (d) => Math.max(0, y(d.seg[0]) - y(d.seg[1])))
      .attr('rx', 2)
      .style('cursor', 'pointer')
      .on('mousemove', (event, d) => {
        const b = d.seg.data;
        onTooltip({
          x: event.clientX,
          y: event.clientY,
          title: `Identity ${b.x0}% – ${b.x1}%`,
          lines: [
            { label: 'SINTAX Genus ≥ 0.8', value: b.assigned.toLocaleString() },
            { label: 'No SINTAX Genus', value: b.unassigned.toLocaleString() },
            { label: 'Total ASVs in bin', value: b.total.toLocaleString() },
            { label: 'Total Reads', value: b.reads.toLocaleString() },
          ],
        });
      })
      .on('mouseleave', () => onTooltip(null));

    // 97% reference line
    g.append('line')
      .attr('x1', x(97))
      .attr('x2', x(97))
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', '#dc2626')
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '4,4');

    g.append('text')
      .attr('x', x(97) - 5)
      .attr('y', 12)
      .attr('text-anchor', 'end')
      .style('font-size', '10.5px')
      .style('font-weight', '700')
      .style('fill', '#dc2626')
      .text('97% id');
  }, [asvs, marker, width, selectedGenus, onTooltip]);

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Global Alignment % Identity ({marker})</h2>
          <p className="chart-subtitle">
            vsearch --usearch_global top-hit % identity (≥ 80%), colored by SINTAX genus assignment
          </p>
        </div>
      </div>
      <div ref={wrapRef}>
        <svg ref={svgRef} aria-label={`Global alignment identity histogram for ${marker}`} />
      </div>
      <div className="legend-row">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#0d9488' }} />
          SINTAX Genus ≥ 0.8
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#f59e0b' }} />
          No SINTAX Genus
        </span>
      </div>
    </section>
  );
}
