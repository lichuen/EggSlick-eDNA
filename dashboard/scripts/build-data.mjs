import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DADA2_DIR = path.resolve(__dirname, '../../dada2_output');
const OUT_FILE = path.resolve(__dirname, '../public/data/eggslick_data.json');

function parseTSV(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  const lines = raw.split(/\r?\n/);
  const headers = lines[0].split('\t');
  return lines.slice(1).map((line) => {
    const cols = line.split('\t');
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = cols[i] ?? '';
    });
    return obj;
  });
}

function toNum(v) {
  if (v === '' || v === 'NA' || v === undefined || v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanStr(v) {
  if (!v || v === 'NA') return null;
  return v;
}

// 1. LULU summary
const luluSummary = parseTSV(path.join(DADA2_DIR, 'LULU_curation_summary.tsv')).map((r) => ({
  marker: r.marker,
  input_ASVs: toNum(r.input_ASVs),
  curated_ASVs: toNum(r.curated_ASVs),
  merged_ASVs: toNum(r.merged_ASVs),
  pct_ASVs_retained: toNum(r.pct_ASVs_retained),
  input_reads: toNum(r.input_reads),
  curated_reads: toNum(r.curated_reads),
}));

// 2. SINTAX assignment rates
const assignmentRates = parseTSV(path.join(DADA2_DIR, 'vsearch_sintax_assignment_rates.tsv')).map((r) => ({
  marker: r.marker,
  rank: r.rank,
  pct_asvs: toNum(r.pct_asvs),
  pct_reads: toNum(r.pct_reads),
  n_asvs: toNum(r.n_asvs),
  n_reads: toNum(r.n_reads),
}));

// 3. Per-marker merged ASV tables
const META_COLS = new Set([
  'ASV', 'total_reads', 'sintax_full', 'strand', 'sintax_cutoff',
  'Phylum', 'Class', 'Order', 'Family', 'Genus', 'Species',
  'global_acc', 'pident', 'alnlen', 'qcov', 'tcov', 'global_genus', 'global_species',
]);

const markers = {};

for (const marker of ['CoralITS2', 'CoralITS2_acro']) {
  const filePath = path.join(DADA2_DIR, marker, `${marker}_LULU_curated_counts_with_tax.tsv`);
  const rows = parseTSV(filePath);
  const sampleCols = Object.keys(rows[0]).filter((k) => !META_COLS.has(k)).sort();

  const totalReads = rows.reduce((acc, r) => acc + (toNum(r.total_reads) || 0), 0);

  // Compact ASV records
  const asvs = rows.map((r) => {
    const reads = toNum(r.total_reads) || 0;
    const nSamples = sampleCols.reduce((acc, s) => acc + ((toNum(r[s]) || 0) > 0 ? 1 : 0), 0);
    return {
      asv: r.ASV,
      total_reads: reads,
      rel_abund: totalReads > 0 ? Number(((100 * reads) / totalReads).toFixed(4)) : 0,
      n_samples: nSamples,
      class: cleanStr(r.Class),
      order: cleanStr(r.Order),
      family: cleanStr(r.Family),
      genus: cleanStr(r.Genus),
      species: cleanStr(r.Species),
      global_acc: cleanStr(r.global_acc),
      pident: toNum(r.pident),
      qcov: toNum(r.qcov),
      global_genus: cleanStr(r.global_genus),
      global_species: cleanStr(r.global_species),
    };
  });

  // Genus summary
  const genusMap = new Map();
  for (const a of asvs) {
    const g = a.genus || 'Unassigned (<0.8)';
    if (!genusMap.has(g)) {
      genusMap.set(g, { genus: g, reads: 0, n_asvs: 0, family: a.family || 'Unassigned' });
    }
    const entry = genusMap.get(g);
    entry.reads += a.total_reads;
    entry.n_asvs += 1;
  }
  const genusSummary = Array.from(genusMap.values())
    .map((g) => ({
      ...g,
      rel_abund: totalReads > 0 ? Number(((100 * g.reads) / totalReads).toFixed(3)) : 0,
    }))
    .sort((a, b) => b.reads - a.reads);

  // Sample-level genus counts (for interactive stacked bar chart)
  const sampleComposition = sampleCols.map((sample) => {
    const countsByGenus = {};
    let sampleTotal = 0;
    for (const r of rows) {
      const c = toNum(r[sample]) || 0;
      if (c > 0) {
        const g = cleanStr(r.Genus) || 'Unassigned (<0.8)';
        countsByGenus[g] = (countsByGenus[g] || 0) + c;
        sampleTotal += c;
      }
    }
    return {
      sample,
      total_reads: sampleTotal,
      genera: countsByGenus,
    };
  });

  markers[marker] = {
    marker,
    n_asvs: asvs.length,
    total_reads: totalReads,
    samples: sampleCols,
    genus_summary: genusSummary,
    sample_composition: sampleComposition,
    asvs,
  };
}

const payload = {
  generated_at: new Date().toISOString(),
  lulu_summary: luluSummary,
  assignment_rates: assignmentRates,
  markers,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(payload));
console.log(`Wrote ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB)`);
