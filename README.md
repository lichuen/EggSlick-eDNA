# EggSlick eDNA Pipeline

Scripts and interactive dashboard for primer trimming, DADA2 ASV inference, LULU post-clustering curation, and `vsearch` Cnidaria ITS2 taxonomic assignment across the 3-marker EggSlick coral eDNA dataset (`CoralITS2`, `CoralITS2_acro`, `12S_Scle`).

## Scripts
- `scripts/run_cutadapt_eDNA_3markers.sh` — 2-pass mixed-orientation `cutadapt` primer trimming (WSL/Linux).
- `scripts/EggSlick_DADA2_pipeline.R` — Step-by-step DADA2 filtering, error modeling, denoising, merging, and chimera removal (RStudio, using `here`).
- `scripts/make_lulu_matchlists.sh` — Copies per-marker ASV FASTAs to WSL, runs BLAST+ (`makeblastdb` + `blastn`) to generate LULU `match_list.txt`, and `rsync`s back to Windows.
- `scripts/run_lulu_curation.R` — Runs LULU curation in R across all 3 markers and exports curated ASV count tables, curated FASTAs, merge maps, and summary stats.
- `scripts/run_vsearch_taxonomy.sh` — Runs `vsearch --sintax` (cutoff 0.8) and `vsearch --usearch_global` (≥ 80% id) against the CRABS Cnidaria ITS2 database in WSL and `rsync`s results back to Windows.
- `scripts/summarize_vsearch_taxonomy.R` — Merges LULU-curated ASV counts with `vsearch` taxonomy and generates summary tables and ggplot2 figures.

## Interactive Dashboard (`dashboard/`)
React + Vite + D3 v7 dashboard visualizing LULU curation, SINTAX taxonomic depth, top coral genera, sample-level community composition, `% identity` distributions, and a searchable ASV explorer:
```bash
cd dashboard
npm install
npm run dev
```

## Notes
- Raw/trimmed FASTQ files, logs, and DADA2 outputs are excluded via `.gitignore`.
- Both the WSL preprocessing folder and the Windows RStudio analysis folder are connected to this repository so script updates stay in sync via `git pull` / `git push`.
