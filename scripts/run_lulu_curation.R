# ==============================================================================
# run_lulu_curation.R
#
# Post-clustering LULU curation for the 3-marker EggSlick coral eDNA dataset
# (12S_Scle, CoralITS2, CoralITS2_acro).
#
# Inputs (per marker, in dada2_output/<marker>/):
#   - <marker>_ASV_counts.tsv   (ASVs as rows, samples as columns)
#   - <marker>_ASVs.fa          (ASV representative sequences)
#   - match_list.txt            (BLAST+ all-vs-all match list from WSL)
#
# Outputs (per marker, in dada2_output/<marker>/):
#   - <marker>_LULU_curated_counts.csv   (curated ASV count table, CSV)
#   - <marker>_LULU_curated_counts.tsv   (curated ASV count table, TSV)
#   - <marker>_LULU_curated_ASVs.fa      (curated ASV FASTA sequences)
#   - <marker>_LULU_otu_map.csv          (parent-daughter merge mapping)
#   - <marker>_LULU_result.rds           (full LULU R object)
#   - lulu.log_*                         (LULU curation log)
#
# Summary across all markers:
#   - dada2_output/LULU_curation_summary.tsv
# ==============================================================================

suppressPackageStartupMessages({
  library(here)
  library(lulu)
  library(Biostrings)
})

here::i_am("scripts/run_lulu_curation.R")
OUTPUT_DIR <- here::here("dada2_output")

# ---- LULU Parameters (Frøslev et al. 2017 defaults) --------------------------
# Review or adjust these parameters before running:
#   minimum_ratio_type           : "min" (default, stricter) or "avg"
#   minimum_ratio                : 1 (default; parent abundance >= ratio * daughter)
#   minimum_match                : 84 (default % identity; matches blastn -perc_identity 84;
#                                  for stricter ASV curation, 95-97% is sometimes used)
#   minimum_relative_cooccurence : 0.95 (default; daughter co-occurs with parent in >=95% of samples)

LULU_PARAMS <- list(
  minimum_ratio_type           = "min",
  minimum_ratio                = 1,
  minimum_match                = 84,
  minimum_relative_cooccurence = 0.95
)

MARKERS <- c("12S_Scle", "CoralITS2", "CoralITS2_acro")

# ---- Curation Function -------------------------------------------------------
run_lulu_marker <- function(marker_name, params = LULU_PARAMS) {
  out_dir <- file.path(OUTPUT_DIR, marker_name)

  counts_path <- file.path(out_dir, paste0(marker_name, "_ASV_counts.tsv"))
  fasta_path  <- file.path(out_dir, paste0(marker_name, "_ASVs.fa"))
  match_path  <- file.path(out_dir, "match_list.txt")

  for (f in c(counts_path, fasta_path, match_path)) {
    if (!file.exists(f)) stop("Missing required file: ", f)
  }

  message("\n============================================================")
  message("Running LULU for marker: ", marker_name)
  message("============================================================")

  otutab <- read.table(
    counts_path,
    sep = "\t",
    header = TRUE,
    row.names = 1,
    check.names = FALSE
  )

  matchlist <- read.table(
    match_path,
    header = FALSE,
    as.is = TRUE,
    stringsAsFactors = FALSE
  )

  # Run lulu inside out_dir so lulu.log_* is saved alongside marker outputs
  old_wd <- getwd()
  setwd(out_dir)
  on.exit(setwd(old_wd), add = TRUE)

  curated <- lulu(
    otutable                     = otutab,
    matchlist                    = matchlist,
    minimum_ratio_type           = params$minimum_ratio_type,
    minimum_ratio                = params$minimum_ratio,
    minimum_match                = params$minimum_match,
    minimum_relative_cooccurence = params$minimum_relative_cooccurence
  )

  # Save curated ASV count tables (both CSV and TSV)
  write.csv(
    curated$curated_table,
    file = file.path(out_dir, paste0(marker_name, "_LULU_curated_counts.csv")),
    quote = FALSE
  )
  write.table(
    curated$curated_table,
    file = file.path(out_dir, paste0(marker_name, "_LULU_curated_counts.tsv")),
    sep = "\t",
    quote = FALSE,
    col.names = NA
  )

  # Save parent-daughter merge map and full RDS object
  write.csv(
    curated$otu_map,
    file = file.path(out_dir, paste0(marker_name, "_LULU_otu_map.csv")),
    quote = FALSE
  )
  saveRDS(
    curated,
    file = file.path(out_dir, paste0(marker_name, "_LULU_result.rds"))
  )

  # Save curated FASTA subsetted to retained ASVs
  asv_seqs <- Biostrings::readDNAStringSet(fasta_path)
  curated_seqs <- asv_seqs[curated$curated_otus]
  Biostrings::writeXStringSet(
    curated_seqs,
    filepath = file.path(out_dir, paste0(marker_name, "_LULU_curated_ASVs.fa"))
  )

  n_in      <- nrow(otutab)
  n_kept    <- curated$curated_count
  n_merged  <- curated$discarded_count
  reads_in  <- sum(otutab)
  reads_out <- sum(curated$curated_table)

  message(sprintf(
    "%s: %d ASVs -> %d curated ASVs (%d merged, %.1f%% retained) | Reads: %d -> %d",
    marker_name, n_in, n_kept, n_merged, 100 * n_kept / n_in, reads_in, reads_out
  ))

  data.frame(
    marker            = marker_name,
    input_ASVs        = n_in,
    curated_ASVs      = n_kept,
    merged_ASVs       = n_merged,
    pct_ASVs_retained = round(100 * n_kept / n_in, 2),
    input_reads       = reads_in,
    curated_reads     = reads_out,
    minimum_ratio_type           = params$minimum_ratio_type,
    minimum_ratio                = params$minimum_ratio,
    minimum_match                = params$minimum_match,
    minimum_relative_cooccurence = params$minimum_relative_cooccurence,
    stringsAsFactors  = FALSE
  )
}

# ---- Run Across All Markers --------------------------------------------------
summary_list <- lapply(MARKERS, run_lulu_marker)
summary_df   <- do.call(rbind, summary_list)

summary_path <- file.path(OUTPUT_DIR, "LULU_curation_summary.tsv")
write.table(
  summary_df,
  file = summary_path,
  sep = "\t",
  quote = FALSE,
  row.names = FALSE
)

message("\n=== LULU Curation Summary ===")
print(summary_df)
message("Saved summary to: ", summary_path)
