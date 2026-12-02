# ==============================================================================
# EggSlick_DADA2_pipeline.R
#
# Clean, step-by-step DADA2 pipeline for the EggSlick 3-marker eDNA dataset
# (already demultiplexed and primer-trimmed with cutadapt).
#
# Markers processed (each in its own output folder):
#   1. CoralITS2       (trimmed/CoralITS2/eDNA_ITSCoral)
#   2. CoralITS2_acro  (trimmed/CoralITS2_acro/eDNA_ITSAcro)
#   3. 12S_Scle        (trimmed/12S_Scle/eDNA_12S)
#
# Tip: In RStudio, open the Document Outline (Ctrl+Shift+O) to jump between
# steps, and run Step 1 first to inspect quality profiles before running Step 3.
# ==============================================================================


# ---- Step 0: Packages & Configuration ----------------------------------------

# Uncomment to install missing packages (run once):
# if (!requireNamespace("BiocManager", quietly = TRUE)) install.packages("BiocManager")
# BiocManager::install(c("dada2", "ShortRead", "Biostrings", "phyloseq"))
# install.packages(c("tidyverse", "here"))

suppressPackageStartupMessages({
  library(here)
  library(dada2)
  library(ShortRead)
  library(Biostrings)
  library(tidyverse)
  library(lulu)
})

# Anchor project root to EggSlick/ (works regardless of working directory or OS)
here::i_am("scripts/EggSlick_DADA2_pipeline.R")

PROJECT_DIR <- here::here()
TRIMMED_DIR <- here::here("trimmed")
OUTPUT_DIR  <- here::here("dada2_output")

message("Project root: ", PROJECT_DIR)

# Multithreading: Windows filterAndTrim does not support fork-based multithreading
USE_MULTITHREAD <- (.Platform$OS.type != "windows")

# Marker configuration table
# Edit maxEE_F/R, truncLen_F/R, or minLen per marker after inspecting Step 1 plots.
# Note: truncLen = 0 disables fixed-length truncation (recommended for variable-length ITS2).
# Note: trimLeft is not needed because cutadapt already removed all primers.
MARKERS <- tibble::tribble(
  ~marker,          ~input_subdir,                   ~maxEE_F, ~maxEE_R, ~truncLen_F, ~truncLen_R, ~minLen,
  "CoralITS2",      "CoralITS2/eDNA_ITSCoral",       1,        1,        0,           0,           50,
  "CoralITS2_acro", "CoralITS2_acro/eDNA_ITSAcro",   1,        1,        0,           0,           50,
  "12S_Scle",       "12S_Scle/eDNA_12S",             1,        1,        0,           0,           50
)

dir.create(OUTPUT_DIR, showWarnings = FALSE, recursive = TRUE)


# ---- Helper: List matched R1/R2 trimmed FASTQ files --------------------------

get_marker_files <- function(marker_dir) {
  fnFs <- sort(list.files(marker_dir, pattern = "_R1\\.trimmed\\.fastq\\.gz$", full.names = TRUE))
  fnRs <- sort(list.files(marker_dir, pattern = "_R2\\.trimmed\\.fastq\\.gz$", full.names = TRUE))

  if (length(fnFs) == 0) stop("No *_R1.trimmed.fastq.gz files found in: ", marker_dir)
  if (length(fnFs) != length(fnRs)) stop("Mismatched R1/R2 file counts in: ", marker_dir)

  # Extract short sample ID (everything before the first underscore, e.g., aCXB1, sZH)
  sample_names_F <- sub("_.*$", "", basename(fnFs))
  sample_names_R <- sub("_.*$", "", basename(fnRs))
  if (!identical(sample_names_F, sample_names_R)) {
    stop("R1 and R2 sample names do not match in: ", marker_dir)
  }

  list(fnFs = fnFs, fnRs = fnRs, sample_names = sample_names_F)
}


# ---- Step 1: Inspect Quality Profiles (run before filtering) -----------------

plot_marker_qc <- function(marker_name, n_samples = 4) {
  row <- MARKERS %>% filter(marker == marker_name)
  files <- get_marker_files(file.path(TRIMMED_DIR, row$input_subdir))
  idx <- seq_len(min(n_samples, length(files$fnFs)))

  out_dir <- file.path(OUTPUT_DIR, marker_name)
  dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)

  pdf(file.path(out_dir, paste0(marker_name, "_quality_profiles.pdf")), width = 10, height = 6)
  print(plotQualityProfile(files$fnFs[idx]) + ggtitle(paste(marker_name, "- Forward (R1)")))
  print(plotQualityProfile(files$fnRs[idx]) + ggtitle(paste(marker_name, "- Reverse (R2)")))
  dev.off()

  message("Saved quality profile PDF for ", marker_name, " -> ", out_dir)
}

# Generate quality profile PDFs for all 3 markers:
for (m in MARKERS$marker) {
  plot_marker_qc(m, n_samples = 4)
}


# ---- Step 2: Core DADA2 Pipeline Function ------------------------------------

run_dada2_marker <- function(marker_name) {
  cfg <- MARKERS %>% filter(marker == marker_name)
  if (nrow(cfg) != 1) stop("Unknown marker: ", marker_name)

  in_dir  <- file.path(TRIMMED_DIR, cfg$input_subdir)
  out_dir <- file.path(OUTPUT_DIR, marker_name)
  flt_dir <- file.path(out_dir, "filtered")
  dir.create(flt_dir, showWarnings = FALSE, recursive = TRUE)

  message("\n======================================================================")
  message("Running DADA2 for marker: ", marker_name)
  message("  Input : ", in_dir)
  message("  Output: ", out_dir)
  message("======================================================================")

  # -- 2.1 Match R1 / R2 files -------------------------------------------------
  files <- get_marker_files(in_dir)
  fnFs <- files$fnFs
  fnRs <- files$fnRs
  sample_names <- files$sample_names
  message("Found ", length(sample_names), " paired samples.")

  filtFs <- file.path(flt_dir, paste0(sample_names, "_F_filt.fastq.gz"))
  filtRs <- file.path(flt_dir, paste0(sample_names, "_R_filt.fastq.gz"))
  names(filtFs) <- sample_names
  names(filtRs) <- sample_names

  # -- 2.2 Filter and trim -----------------------------------------------------
  message("[1/7] Filtering and trimming reads...")
  out <- filterAndTrim(
    fwd = fnFs, filt = filtFs,
    rev = fnRs, filt.rev = filtRs,
    truncLen = c(cfg$truncLen_F, cfg$truncLen_R),
    minLen   = cfg$minLen,
    maxN     = 0,
    maxEE    = c(cfg$maxEE_F, cfg$maxEE_R),
    truncQ   = 2,
    rm.phix  = TRUE,
    compress = TRUE,
    multithread = USE_MULTITHREAD
  )
  rownames(out) <- sample_names

  # Keep only samples that retained >= 1 read after filtering (prevents crashes on blanks)
  exists_idx <- file.exists(filtFs) & file.exists(filtRs) & (out[, "reads.out"] > 0)
  if (any(!exists_idx)) {
    dropped <- sample_names[!exists_idx]
    warning("Samples with 0 reads after filtering (excluded from denoising): ",
            paste(dropped, collapse = ", "))
  }
  filtFs_kept <- filtFs[exists_idx]
  filtRs_kept <- filtRs[exists_idx]
  kept_names  <- sample_names[exists_idx]

  # -- 2.3 Learn error rates ---------------------------------------------------
  message("[2/7] Learning error rates...")
  errF <- learnErrors(filtFs_kept, multithread = TRUE)
  errR <- learnErrors(filtRs_kept, multithread = TRUE)

  pdf(file.path(out_dir, paste0(marker_name, "_error_plots.pdf")), width = 9, height = 7)
  print(plotErrors(errF, nominalQ = TRUE) + ggtitle(paste(marker_name, "- Forward Error Model")))
  print(plotErrors(errR, nominalQ = TRUE) + ggtitle(paste(marker_name, "- Reverse Error Model")))
  dev.off()

  # -- 2.4 Dereplicate and denoise (ASV inference) -----------------------------
  message("[3/7] Dereplicating and denoising...")
  derepFs <- derepFastq(filtFs_kept, verbose = FALSE)
  derepRs <- derepFastq(filtRs_kept, verbose = FALSE)
  names(derepFs) <- kept_names
  names(derepRs) <- kept_names

  dadaFs <- dada(derepFs, err = errF, multithread = TRUE)
  dadaRs <- dada(derepRs, err = errR, multithread = TRUE)

  # -- 2.5 Merge paired reads --------------------------------------------------
  message("[4/7] Merging paired reads...")
  mergers <- mergePairs(dadaFs, derepFs, dadaRs, derepRs, verbose = FALSE)

  # -- 2.6 Construct sequence table & check amplicon lengths -------------------
  message("[5/7] Building sequence table...")
  seqtab <- makeSequenceTable(mergers)
  len_dist <- table(nchar(getSequences(seqtab)))
  write.csv(as.data.frame(len_dist),
            file.path(out_dir, paste0(marker_name, "_amplicon_length_dist.csv")),
            row.names = FALSE)

  # -- 2.7 Remove chimeras -----------------------------------------------------
  message("[6/7] Removing chimeras...")
  seqtab_nochim <- removeBimeraDenovo(seqtab, method = "consensus",
                                      multithread = TRUE, verbose = TRUE)
  nonchim_pct <- round(100 * sum(seqtab_nochim) / sum(seqtab), 2)
  message("  ASVs before/after chimera removal: ", ncol(seqtab), " -> ", ncol(seqtab_nochim),
          " (", nonchim_pct, "% of reads retained)")

  # -- 2.8 Track reads through pipeline ----------------------------------------
  message("[7/7] Writing QC tracking table and ASV exports...")
  getN <- function(x) sum(getUniques(x))

  track <- data.frame(
    sample    = sample_names,
    input     = out[, "reads.in"],
    filtered  = out[, "reads.out"],
    denoisedF = 0L,
    denoisedR = 0L,
    merged    = 0L,
    nonchim   = 0L,
    stringsAsFactors = FALSE
  )
  rownames(track) <- sample_names

  if (length(kept_names) == 1) {
    track[kept_names, "denoisedF"] <- getN(dadaFs)
    track[kept_names, "denoisedR"] <- getN(dadaRs)
    track[kept_names, "merged"]    <- getN(mergers)
  } else {
    track[kept_names, "denoisedF"] <- sapply(dadaFs, getN)
    track[kept_names, "denoisedR"] <- sapply(dadaRs, getN)
    track[kept_names, "merged"]    <- sapply(mergers, getN)
  }
  track[rownames(seqtab_nochim), "nonchim"] <- rowSums(seqtab_nochim)
  track$retained_pct <- round(100 * track$nonchim / pmax(track$input, 1), 1)

  write.csv(track, file.path(out_dir, paste0(marker_name, "_read_tracking.csv")), row.names = FALSE)

  # -- 2.9 Export sequence table, FASTA, and ASV count matrix ------------------
  saveRDS(seqtab_nochim, file.path(out_dir, paste0(marker_name, "_seqtab_nochim.rds")))

  asv_seqs    <- colnames(seqtab_nochim)
  asv_ids     <- paste0("ASV_", seq_along(asv_seqs))
  asv_headers <- paste0(">", asv_ids)

  # FASTA of representative ASV sequences (for BLAST / taxonomy / LULU)
  writeLines(c(rbind(asv_headers, asv_seqs)),
             file.path(out_dir, paste0(marker_name, "_ASVs.fa")))

  # ASV count table (rows = ASVs, columns = samples; ready for LULU & downstream R)
  asv_tab <- t(seqtab_nochim)
  rownames(asv_tab) <- asv_ids
  write.table(asv_tab,
              file.path(out_dir, paste0(marker_name, "_ASV_counts.tsv")),
              sep = "\t", quote = FALSE, col.names = NA)

  message("Done with ", marker_name, "! Outputs saved in: ", out_dir)
  invisible(list(seqtab_nochim = seqtab_nochim, track = track))
}


# ---- Step 3: Run DADA2 for Each Marker ---------------------------------------
# You can run one marker at a time or all three sequentially:

res_ITSCoral <- run_dada2_marker("CoralITS2")
res_ITSAcro  <- run_dada2_marker("CoralITS2_acro")
res_12S      <- run_dada2_marker("12S_Scle")


# ---- Step 4: Optional LULU Post-Clustering Curation --------------------------
# Run this section AFTER generating match_list.txt with BLAST+ for each marker.
#
# In WSL / terminal, inside dada2_output/<marker>/:
#   makeblastdb -in <marker>_ASVs.fa -parse_seqids -dbtype nucl
#   blastn -db <marker>_ASVs.fa -outfmt '6 qseqid sseqid pident' \
#          -out match_list.txt -qcov_hsp_perc 90 -perc_identity 84 \
#          -query <marker>_ASVs.fa
#
# Uncomment to run LULU in R once match_list.txt is ready:
#
library(lulu) # devtools::install_github("tobiasgf/lulu")
#
# run_lulu_marker <- function(marker_name) {
#   out_dir <- file.path(OUTPUT_DIR, marker_name)
#   otutab <- read.table(file.path(out_dir, paste0(marker_name, "_ASV_counts.tsv")),
#                        sep = "\t", header = TRUE, row.names = 1, check.names = FALSE)
#   matchlist <- read.table(file.path(out_dir, "match_list.txt"),
#                           header = FALSE, stringsAsFactors = FALSE)
#   curated <- lulu(otutab, matchlist)
#   write.csv(curated$curated_table,
#             file.path(out_dir, paste0(marker_name, "_LULU_curated_counts.csv")))
#   saveRDS(curated, file.path(out_dir, paste0(marker_name, "_LULU_result.rds")))
#   message(marker_name, ": ", nrow(otutab), " ASVs -> ", nrow(curated$curated_table), " curated ASVs")
#   invisible(curated)
# }
#
# lulu_ITSCoral <- run_lulu_marker("CoralITS2")
# lulu_ITSAcro  <- run_lulu_marker("CoralITS2_acro")
# lulu_12S      <- run_lulu_marker("12S_Scle")

