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

function parseCSV(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  const lines = raw.split(/\r?\n/);
  const parseLine = (line) =>
    line.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const headers = parseLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = parseLine(line);
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = cols[i] ?? '';
    });
    return obj;
  });
}

function loadReadTracking() {
  const tracking = {};
  for (const marker of ['12S_Scle', 'CoralITS2', 'CoralITS2_acro']) {
    const fp = path.join(DADA2_DIR, marker, `${marker}_read_tracking.csv`);
    if (!fs.existsSync(fp)) continue;
    const rows = parseCSV(fp).map((r) => ({
      sample: r.sample,
      input: toNum(r.input) || 0,
      filtered: toNum(r.filtered) || 0,
      denoisedF: toNum(r.denoisedF) || 0,
      denoisedR: toNum(r.denoisedR) || 0,
      merged: toNum(r.merged) || 0,
      nonchim: toNum(r.nonchim) || 0,
      retained_pct: toNum(r.retained_pct) || 0,
    }));
    const totals = rows.reduce(
      (acc, r) => {
        acc.input += r.input;
        acc.filtered += r.filtered;
        acc.denoisedF += r.denoisedF;
        acc.denoisedR += r.denoisedR;
        acc.merged += r.merged;
        acc.nonchim += r.nonchim;
        return acc;
      },
      { input: 0, filtered: 0, denoisedF: 0, denoisedR: 0, merged: 0, nonchim: 0 },
    );
    totals.retained_pct =
      totals.input > 0 ? Number(((100 * totals.nonchim) / totals.input).toFixed(2)) : 0;
    tracking[marker] = {
      marker,
      n_samples: rows.length,
      totals,
      samples: rows,
    };
  }
  return tracking;
}

const REQUIRED_FILES = [
  path.join(DADA2_DIR, 'LULU_curation_summary.tsv'),
  path.join(DADA2_DIR, 'vsearch_sintax_assignment_rates.tsv'),
  path.join(DADA2_DIR, 'CoralITS2', 'CoralITS2_LULU_curated_counts_with_tax.tsv'),
  path.join(DADA2_DIR, 'CoralITS2_acro', 'CoralITS2_acro_LULU_curated_counts_with_tax.tsv'),
  path.join(DADA2_DIR, '12S_Scle', '12S_Scle_LULU_curated_counts_with_tax.tsv'),
];

const readTracking = loadReadTracking();

const missing = REQUIRED_FILES.filter((f) => !fs.existsSync(f));
if (missing.length > 0) {
  if (fs.existsSync(OUT_FILE)) {
    const existing = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    if (Object.keys(readTracking).length > 0) {
      existing.read_tracking = readTracking;
      existing.generated_at = new Date().toISOString();
      fs.writeFileSync(OUT_FILE, JSON.stringify(existing));
      console.log(
        `Updated read_tracking in existing ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB).`,
      );
    } else {
      console.log(
        `Using existing ${OUT_FILE} (some source TSVs in dada2_output/ are not present).`,
      );
    }
    process.exit(0);
  }
  console.error('Missing required TSV files:\n' + missing.join('\n'));
  process.exit(1);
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
  'global_acc', 'pident', 'alnlen', 'qcov', 'tcov',
  'global_order', 'global_family', 'global_genus', 'global_species',
  'Final_Order', 'Final_Family', 'Final_Genus', 'Final_Species',
  'Genus_display', 'Family_display', 'Order_display', 'Tax_Source',
]);

const markers = {};

for (const marker of ['CoralITS2', 'CoralITS2_acro', '12S_Scle']) {
  const filePath = path.join(DADA2_DIR, marker, `${marker}_LULU_curated_counts_with_tax.tsv`);
  const rows = parseTSV(filePath);
  const sampleCols = Object.keys(rows[0]).filter((k) => !META_COLS.has(k)).sort();

  const totalReads = rows.reduce((acc, r) => acc + (toNum(r.total_reads) || 0), 0);

  // Compact ASV records (using hybrid consensus Final_* columns)
  const asvs = rows.map((r) => {
    const reads = toNum(r.total_reads) || 0;
    const nSamples = sampleCols.reduce((acc, s) => acc + ((toNum(r[s]) || 0) > 0 ? 1 : 0), 0);
    return {
      asv: r.ASV,
      total_reads: reads,
      rel_abund: totalReads > 0 ? Number(((100 * reads) / totalReads).toFixed(4)) : 0,
      n_samples: nSamples,
      class: cleanStr(r.Class),
      order: cleanStr(r.Final_Order),
      family: cleanStr(r.Final_Family),
      genus: cleanStr(r.Final_Genus),
      species: cleanStr(r.Final_Species),
      genus_display: cleanStr(r.Genus_display) || 'Unassigned (<0.8)',
      family_display: cleanStr(r.Family_display) || 'Unassigned (<0.8)',
      order_display: cleanStr(r.Order_display) || 'Unassigned (<0.8)',
      tax_source: cleanStr(r.Tax_Source) || 'Unassigned',
      global_acc: cleanStr(r.global_acc),
      pident: toNum(r.pident),
      qcov: toNum(r.qcov),
      global_genus: cleanStr(r.global_genus),
      global_species: cleanStr(r.global_species),
    };
  });

  // Helper to aggregate ASVs by display taxonomic rank
  function buildRankSummary(displayKey, parentKey = null) {
    const map = new Map();
    for (const a of asvs) {
      const label = a[displayKey] || 'Unassigned (<0.8)';
      if (!map.has(label)) {
        map.set(label, {
          taxon: label,
          reads: 0,
          n_asvs: 0,
          parent: parentKey ? (a[parentKey] || 'Unassigned') : null,
        });
      }
      const entry = map.get(label);
      entry.reads += a.total_reads;
      entry.n_asvs += 1;
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        rel_abund: totalReads > 0 ? Number(((100 * item.reads) / totalReads).toFixed(3)) : 0,
      }))
      .sort((a, b) => b.reads - a.reads);
  }

  const orderSummary = buildRankSummary('order_display', 'class');
  const familySummary = buildRankSummary('family_display', 'order');
  const genusSummary = buildRankSummary('genus_display', 'family').map((g) => ({
    genus: g.taxon,
    reads: g.reads,
    n_asvs: g.n_asvs,
    family: g.parent,
    rel_abund: g.rel_abund,
  }));

  // Sample-level counts by Order, Family, and Genus (hybrid display labels)
  const sampleComposition = sampleCols.map((sample) => {
    const countsByOrder = {};
    const countsByFamily = {};
    const countsByGenus = {};
    let sampleTotal = 0;
    for (const r of rows) {
      const c = toNum(r[sample]) || 0;
      if (c > 0) {
        const o = cleanStr(r.Order_display) || 'Unassigned (<0.8)';
        const f = cleanStr(r.Family_display) || 'Unassigned (<0.8)';
        const g = cleanStr(r.Genus_display) || 'Unassigned (<0.8)';
        countsByOrder[o] = (countsByOrder[o] || 0) + c;
        countsByFamily[f] = (countsByFamily[f] || 0) + c;
        countsByGenus[g] = (countsByGenus[g] || 0) + c;
        sampleTotal += c;
      }
    }
    return {
      sample,
      total_reads: sampleTotal,
      orders: countsByOrder,
      families: countsByFamily,
      genera: countsByGenus,
    };
  });

  markers[marker] = {
    marker,
    n_asvs: asvs.length,
    total_reads: totalReads,
    samples: sampleCols,
    order_summary: orderSummary,
    family_summary: familySummary,
    genus_summary: genusSummary,
    sample_composition: sampleComposition,
    asvs,
  };
}

const payload = {
  generated_at: new Date().toISOString(),
  read_tracking: readTracking,
  lulu_summary: luluSummary,
  assignment_rates: assignmentRates,
  markers,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(payload));
console.log(`Wrote ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB)`);
