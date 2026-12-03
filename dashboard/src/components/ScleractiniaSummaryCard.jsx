import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useContainerWidth } from '../hooks/useContainerWidth.js';

export function ScleractiniaSummaryCard({ markers, selectedGenus, onSelectGenus, onTooltip }) {
  const [wrapRef, width] = useContainerWidth(560);
  const svgRef = useRef(null);
  const [tab, setTab] = useState('genera'); // 'genera' | 'species'
  const [filterScope, setFilterScope] = useState('all'); // 'all' | 'all3' | 'shared' | 'its2' | 'acro' | 's12'

  const summary = useMemo(() => {
    const its2Asvs = (markers?.CoralITS2?.asvs || []).filter((a) => a.order === 'Scleractinia');
    const acroAsvs = (markers?.CoralITS2_acro?.asvs || []).filter((a) => a.order === 'Scleractinia');
    const s12Asvs = (markers?.['12S_Scle']?.asvs || []).filter((a) => a.order === 'Scleractinia');

    const its2Tot = markers?.CoralITS2?.total_reads || 1;
    const acroTot = markers?.CoralITS2_acro?.total_reads || 1;
    const s12Tot = markers?.['12S_Scle']?.total_reads || 1;

    const its2Reads = its2Asvs.reduce((s, a) => s + a.total_reads, 0);
    const acroReads = acroAsvs.reduce((s, a) => s + a.total_reads, 0);
    const s12Reads = s12Asvs.reduce((s, a) => s + a.total_reads, 0);

    const buildMap = (asvs, key) => {
      const m = new Map();
      for (const a of asvs) {
        const name = a[key];
        if (!name) continue;
        if (!m.has(name)) {
          m.set(name, { name, family: a.family || '—', genus: a.genus || '—', reads: 0, asvs: 0 });
        }
        const e = m.get(name);
        e.reads += a.total_reads;
        e.asvs += 1;
      }
      return m;
    };

    const its2Fam = buildMap(its2Asvs, 'family');
    const acroFam = buildMap(acroAsvs, 'family');
    const s12Fam = buildMap(s12Asvs, 'family');

    const its2Gen = buildMap(its2Asvs, 'genus');
    const acroGen = buildMap(acroAsvs, 'genus');
    const s12Gen = buildMap(s12Asvs, 'genus');

    const its2Sp = buildMap(its2Asvs, 'species');
    const acroSp = buildMap(acroAsvs, 'species');
    const s12Sp = buildMap(s12Asvs, 'species');

    const mergeMaps = (m1, m2, m3) => {
      const names = new Set([...m1.keys(), ...m2.keys(), ...m3.keys()]);
      return Array.from(names)
        .map((name) => {
          const a = m1.get(name);
          const b = m2.get(name);
          const c = m3.get(name);
          const nDetected = (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0);
          let status;
          if (nDetected === 3) {
            status = 'All 3';
          } else if (nDetected === 2) {
            status = '2 markers';
          } else if (a) {
            status = 'CoralITS2 only';
          } else if (b) {
            status = 'CoralITS2_acro only';
          } else {
            status = '12S_Scle only';
          }
          return {
            name,
            displayName: name.replaceAll('_', ' '),
            family: a?.family || b?.family || c?.family || '—',
            genus: a?.genus || b?.genus || c?.genus || '—',
            its2Reads: a?.reads || 0,
            acroReads: b?.reads || 0,
            s12Reads: c?.reads || 0,
            its2Asvs: a?.asvs || 0,
            acroAsvs: b?.asvs || 0,
            s12Asvs: c?.asvs || 0,
            nDetected,
            totalReads: (a?.reads || 0) + (b?.reads || 0) + (c?.reads || 0),
            status,
          };
        })
        .sort((x, y) => y.totalReads - x.totalReads);
    };

    const families = mergeMaps(its2Fam, acroFam, s12Fam);
    const genera = mergeMaps(its2Gen, acroGen, s12Gen);
    const species = mergeMaps(its2Sp, acroSp, s12Sp);

    return {
      its2: {
        asvs: its2Asvs.length,
        reads: its2Reads,
        pctReads: (100 * its2Reads) / its2Tot,
        families: its2Fam.size,
        genera: its2Gen.size,
        species: its2Sp.size,
      },
      acro: {
        asvs: acroAsvs.length,
        reads: acroReads,
        pctReads: (100 * acroReads) / acroTot,
        families: acroFam.size,
        genera: acroGen.size,
        species: acroSp.size,
      },
      s12: {
        asvs: s12Asvs.length,
        reads: s12Reads,
        pctReads: (100 * s12Reads) / s12Tot,
        families: s12Fam.size,
        genera: s12Gen.size,
        species: s12Sp.size,
      },
      combined: {
        families: families.length,
        genera: genera.length,
        species: species.length,
        all3Genera: genera.filter((g) => g.nDetected === 3).length,
        sharedGenera: genera.filter((g) => g.nDetected >= 2).length,
        sharedSpecies: species.filter((s) => s.nDetected >= 2).length,
      },
      genera,
      species,
    };
  }, [markers]);

  useEffect(() => {
    if (width < 120) return;

    const chartRows = [
      {
        rank: 'Families',
        CoralITS2: summary.its2.families,
        CoralITS2_acro: summary.acro.families,
        '12S_Scle': summary.s12.families,
        Combined: summary.combined.families,
      },
      {
        rank: 'Genera',
        CoralITS2: summary.its2.genera,
        CoralITS2_acro: summary.acro.genera,
        '12S_Scle': summary.s12.genera,
        Combined: summary.combined.genera,
      },
      {
        rank: 'Species',
        CoralITS2: summary.its2.species,
        CoralITS2_acro: summary.acro.species,
        '12S_Scle': summary.s12.species,
        Combined: summary.combined.species,
      },
    ];

    const height = 250;
    const margin = { top: 20, right: 20, bottom: 38, left: 44 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const keys = ['CoralITS2', 'CoralITS2_acro', '12S_Scle', 'Combined'];
    const colors = {
      CoralITS2: '#0284c7',
      CoralITS2_acro: '#0d9488',
      '12S_Scle': '#f59e0b',
      Combined: '#6366f1',
    };

    const x0 = d3
      .scaleBand()
      .domain(chartRows.map((d) => d.rank))
      .range([0, innerW])
      .paddingInner(0.24)
      .paddingOuter(0.1);

    const x1 = d3.scaleBand().domain(keys).range([0, x0.bandwidth()]).padding(0.1);
    const yMax = d3.max(chartRows, (d) => d.Combined) || 1;
    const y = d3.scaleLinear().domain([0, yMax * 1.15]).nice().range([innerH, 0]);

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
      .style('font-weight', '600')
      .style('fill', '#334155');

    g.append('g')
      .call(d3.axisLeft(y).ticks(5))
      .selectAll('text')
      .style('font-size', '11px')
      .style('fill', '#475569');

    const groups = g
      .selectAll('.scle-group')
      .data(chartRows)
      .join('g')
      .attr('transform', (d) => `translate(${x0(d.rank)},0)`);

    groups
      .selectAll('rect')
      .data((d) => keys.map((k) => ({ key: k, value: d[k], row: d })))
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
          title: `Scleractinia ${d.row.rank}`,
          lines: [
            { label: 'CoralITS2', value: String(d.row.CoralITS2) },
            { label: 'CoralITS2_acro', value: String(d.row.CoralITS2_acro) },
            { label: '12S_Scle', value: String(d.row['12S_Scle']) },
            { label: 'Combined Unique', value: String(d.row.Combined) },
          ],
        });
      })
      .on('mouseleave', () => onTooltip(null))
      .transition()
      .duration(400)
      .attr('y', (d) => y(d.value))
      .attr('height', (d) => innerH - y(d.value));

    groups
      .selectAll('text.scle-val')
      .data((d) => keys.map((k) => ({ key: k, value: d[k] })))
      .join('text')
      .attr('x', (d) => x1(d.key) + x1.bandwidth() / 2)
      .attr('y', (d) => y(d.value) - 5)
      .attr('text-anchor', 'middle')
      .style('font-size', '10.5px')
      .style('font-weight', '700')
      .style('fill', '#1e293b')
      .text((d) => d.value);
  }, [summary, width, onTooltip]);

  const activeList = (tab === 'genera' ? summary.genera : summary.species).filter((item) => {
    if (filterScope === 'all3') return item.nDetected === 3;
    if (filterScope === 'shared') return item.nDetected >= 2;
    if (filterScope === 'its2') return item.status === 'CoralITS2 only';
    if (filterScope === 'acro') return item.status === 'CoralITS2_acro only';
    if (filterScope === 's12') return item.status === '12S_Scle only';
    return true;
  });

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Scleractinian Coral Diversity Summary (Order: Scleractinia)</h2>
          <p className="chart-subtitle">
            Stony coral richness across CoralITS2 ({summary.its2.pctReads.toFixed(1)}% reads), CoralITS2_acro ({summary.acro.pctReads.toFixed(1)}% reads), and 12S_Scle ({summary.s12.pctReads.toFixed(1)}% reads) — Hybrid Consensus
          </p>
        </div>
      </div>

      <div className="kpi-grid" style={{ marginBlockEnd: '1rem' }}>
        <div className="kpi-card" style={{ background: '#f8fafc', boxShadow: 'none' }}>
          <span className="kpi-label">CoralITS2 (Scleractinia)</span>
          <span className="kpi-value">
            {summary.its2.genera} genera · {summary.its2.species} species
          </span>
          <span className="kpi-sub">
            {summary.its2.families} families · {summary.its2.asvs} ASVs · {summary.its2.reads.toLocaleString()} reads
          </span>
        </div>
        <div className="kpi-card" style={{ background: '#f8fafc', boxShadow: 'none' }}>
          <span className="kpi-label">CoralITS2_acro (Scleractinia)</span>
          <span className="kpi-value">
            {summary.acro.genera} genera · {summary.acro.species} species
          </span>
          <span className="kpi-sub">
            {summary.acro.families} families · {summary.acro.asvs} ASVs · {summary.acro.reads.toLocaleString()} reads
          </span>
        </div>
        <div className="kpi-card" style={{ background: '#fffbeb', borderColor: '#fde68a', boxShadow: 'none' }}>
          <span className="kpi-label" style={{ color: '#b45309' }}>12S_Scle (Scleractinia)</span>
          <span className="kpi-value" style={{ color: '#78350f' }}>
            {summary.s12.genera} genera · {summary.s12.species} species
          </span>
          <span className="kpi-sub" style={{ color: '#92400e' }}>
            {summary.s12.families} families · {summary.s12.asvs} ASVs · {summary.s12.reads.toLocaleString()} reads
          </span>
        </div>
        <div className="kpi-card" style={{ background: '#eef2ff', borderColor: '#c7d2fe', boxShadow: 'none' }}>
          <span className="kpi-label" style={{ color: '#4338ca' }}>Combined Unique Scleractinia</span>
          <span className="kpi-value" style={{ color: '#312e81' }}>
            {summary.combined.genera} genera · {summary.combined.species} species
          </span>
          <span className="kpi-sub" style={{ color: '#3730a3' }}>
            {summary.combined.families} families · {summary.combined.all3Genera} in all 3 · {summary.combined.sharedGenera} in ≥2 markers
          </span>
        </div>
      </div>

      <div className="chart-grid-2">
        <div>
          <div ref={wrapRef}>
            <svg ref={svgRef} aria-label="Scleractinian families, genera, and species comparison chart" />
          </div>
          <div className="legend-row">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#0284c7' }} />
              CoralITS2
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#0d9488' }} />
              CoralITS2_acro
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#f59e0b' }} />
              12S_Scle
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#6366f1' }} />
              Combined Unique
            </span>
          </div>
        </div>

        <div style={{ minInlineSize: 0 }}>
          <div className="table-controls" style={{ marginBlockEnd: '0.5rem' }}>
            <div className="control-group" role="group" aria-label="Scleractinia rank list">
              <button
                type="button"
                className={`pill-btn ${tab === 'genera' ? 'active' : ''}`}
                onClick={() => setTab('genera')}
              >
                Genera ({summary.combined.genera})
              </button>
              <button
                type="button"
                className={`pill-btn ${tab === 'species' ? 'active' : ''}`}
                onClick={() => setTab('species')}
              >
                Species ({summary.combined.species})
              </button>
            </div>
            <select
              className="select-input"
              value={filterScope}
              onChange={(e) => setFilterScope(e.target.value)}
              aria-label="Filter by marker overlap"
            >
              <option value="all">All ({tab === 'genera' ? summary.combined.genera : summary.combined.species})</option>
              <option value="all3">Detected in all 3 markers</option>
              <option value="shared">Shared (2+ markers)</option>
              <option value="its2">CoralITS2 only</option>
              <option value="acro">CoralITS2_acro only</option>
              <option value="s12">12S_Scle only</option>
            </select>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Scleractinian taxa detected"
            className="table-wrapper"
            style={{ maxBlockSize: '255px' }}
          >
            <table className="asv-table">
              <caption>Scleractinian {tab} detected across CoralITS2, CoralITS2_acro, and 12S_Scle</caption>
              <thead>
                <tr>
                  <th scope="col">{tab === 'genera' ? 'Genus' : 'Species'}</th>
                  <th scope="col">Family</th>
                  <th scope="col" className="num-col">CoralITS2</th>
                  <th scope="col" className="num-col">ITS2_acro</th>
                  <th scope="col" className="num-col">12S_Scle</th>
                  <th scope="col">Detection</th>
                </tr>
              </thead>
              <tbody>
                {activeList.map((item) => {
                  const isSelected = tab === 'genera' && selectedGenus === item.name;
                  return (
                    <tr
                      key={item.name}
                      style={{
                        cursor: tab === 'genera' ? 'pointer' : 'default',
                        background: isSelected ? '#ecfeff' : undefined,
                      }}
                      onClick={() =>
                        tab === 'genera' && onSelectGenus(selectedGenus === item.name ? null : item.name)
                      }
                    >
                      <th scope="row" className="taxon-italic">
                        {item.displayName}
                      </th>
                      <td>{item.family}</td>
                      <td className="num-col">{item.its2Reads > 0 ? item.its2Reads.toLocaleString() : '—'}</td>
                      <td className="num-col">{item.acroReads > 0 ? item.acroReads.toLocaleString() : '—'}</td>
                      <td className="num-col">{item.s12Reads > 0 ? item.s12Reads.toLocaleString() : '—'}</td>
                      <td>
                        <span
                          className={`badge ${
                            item.nDetected === 3
                              ? 'badge-high'
                              : item.nDetected === 2
                                ? 'badge-mid'
                                : 'badge-none'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
