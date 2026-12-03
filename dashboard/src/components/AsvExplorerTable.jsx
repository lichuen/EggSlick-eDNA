import React, { useMemo, useState } from 'react';

export function AsvExplorerTable({ asvs, marker, selectedGenus, onSelectGenus }) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'assigned' | 'unassigned'
  const [sortBy, setSortBy] = useState('total_reads');
  const [sortDir, setSortDir] = useState('desc');

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'genus' || col === 'family' ? 'asc' : 'desc');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (asvs || [])
      .filter((a) => {
        if (selectedGenus) {
          const g = a.genus_display || a.genus || 'Unassigned (<0.8)';
          if (g !== selectedGenus) return false;
        }
        if (statusFilter === 'assigned' && !a.genus) return false;
        if (statusFilter === 'unassigned' && a.genus) return false;
        if (statusFilter === 'rescued' && a.tax_source !== 'usearch_global (>=97%)') return false;
        if (q) {
          const hay = [
            a.asv,
            a.family,
            a.genus,
            a.species,
            a.global_acc,
            a.global_species,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv));
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [asvs, selectedGenus, statusFilter, query, sortBy, sortDir]);

  const displayed = filtered.slice(0, 150);
  const arrow = (col) => (sortBy === col ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '');

  const handleExportCsv = () => {
    const cols = ['asv', 'total_reads', 'rel_abund', 'n_samples', 'order', 'family', 'genus', 'species', 'tax_source', 'pident', 'qcov', 'global_acc'];
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const csv = [cols.join(','), ...filtered.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${marker}${selectedGenus ? `_${selectedGenus}` : ''}_asvs.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="chart-card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title" id="asv-table-heading">
            Curated ASV Taxonomy Explorer ({marker})
          </h2>
          <p className="chart-subtitle">
            Searchable, sortable table combining LULU-curated read counts, SINTAX (≥ 0.8), and usearch_global hits
          </p>
        </div>
        <button type="button" className="export-btn" onClick={handleExportCsv}>
          Export CSV ({filtered.length.toLocaleString()})
        </button>
      </div>

      <div className="table-controls">
        <input
          type="search"
          className="search-input"
          placeholder="Search ASV, family, genus, species, or accession..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search ASVs"
        />
        <select
          className="select-input"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by SINTAX genus assignment"
        >
          <option value="all">All ASVs</option>
          <option value="assigned">Assigned Genus (Hybrid)</option>
          <option value="rescued">Rescued via usearch_global (≥97%)</option>
          <option value="unassigned">Unassigned at Genus</option>
        </select>
        {selectedGenus && (
          <button
            type="button"
            className="clear-filter-btn"
            onClick={() => onSelectGenus(null)}
          >
            Genus: {selectedGenus} ✕
          </button>
        )}
        <span className="table-count">
          Showing {displayed.length.toLocaleString()} of {filtered.length.toLocaleString()} matching ASVs
        </span>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="asv-table-heading"
        className="table-wrapper"
      >
        <table className="asv-table">
          <caption>Curated ASV count and taxonomy table for {marker}</caption>
          <thead>
            <tr>
              <th scope="col">ASV</th>
              <th scope="col" className="num-col">
                <button type="button" onClick={() => handleSort('total_reads')}>
                  Total Reads{arrow('total_reads')}
                </button>
              </th>
              <th scope="col" className="num-col">
                <button type="button" onClick={() => handleSort('rel_abund')}>
                  % Reads{arrow('rel_abund')}
                </button>
              </th>
              <th scope="col" className="num-col">
                <button type="button" onClick={() => handleSort('n_samples')}>
                  Samples{arrow('n_samples')}
                </button>
              </th>
              <th scope="col">
                <button type="button" onClick={() => handleSort('family')}>
                  Family{arrow('family')}
                </button>
              </th>
              <th scope="col">
                <button type="button" onClick={() => handleSort('genus')}>
                  SINTAX Genus{arrow('genus')}
                </button>
              </th>
              <th scope="col">SINTAX Species</th>
              <th scope="col" className="num-col">
                <button type="button" onClick={() => handleSort('pident')}>
                  Global %ID{arrow('pident')}
                </button>
              </th>
              <th scope="col">Top Ref Accession</th>
            </tr>
          </thead>
          <tbody>
            {displayed.map((row) => (
              <tr key={row.asv}>
                <th scope="row">{row.asv}</th>
                <td className="num-col">{row.total_reads.toLocaleString()}</td>
                <td className="num-col">{row.rel_abund.toFixed(2)}%</td>
                <td className="num-col">{row.n_samples}</td>
                <td>{row.family || <span className="badge badge-none">—</span>}</td>
                <td>
                  {row.genus ? (
                    <span className="taxon-italic">{row.genus}</span>
                  ) : (
                    <span className="badge badge-none">Unassigned</span>
                  )}
                </td>
                <td>
                  {row.species ? (
                    <span className="taxon-italic">{row.species.replaceAll('_', ' ')}</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="num-col">
                  {row.pident != null ? (
                    <span className={`badge ${row.pident >= 97 ? 'badge-high' : 'badge-mid'}`}>
                      {row.pident.toFixed(1)}%
                    </span>
                  ) : (
                    <span className="badge badge-none">&lt;80%</span>
                  )}
                </td>
                <td>{row.global_acc || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
