# EggSlick eDNA Pipeline

Scripts for primer trimming and DADA2 ASV inference across the 3-marker EggSlick coral eDNA dataset (`CoralITS2`, `CoralITS2_acro`, `12S_Scle`).

## Scripts
- `scripts/run_cutadapt_eDNA_3markers.sh` — 2-pass mixed-orientation `cutadapt` primer trimming (WSL/Linux).
- `scripts/EggSlick_DADA2_pipeline.R` — Step-by-step DADA2 filtering, error modeling, denoising, merging, chimera removal, and optional LULU curation (RStudio, using `here`).

## Notes
- Raw/trimmed FASTQ files, logs, and DADA2 outputs are excluded via `.gitignore`.
- Both the WSL preprocessing folder and the Windows RStudio analysis folder are connected to this repository so script updates stay in sync via `git pull` / `git push`.
