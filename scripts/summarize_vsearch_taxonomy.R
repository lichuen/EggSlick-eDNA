# ==============================================================================
# summarize_vsearch_taxonomy.R
#
# Merges LULU-curated ASV count tables with vsearch SINTAX (cutoff >= 0.8) and
# usearch_global (>= 80% id) taxonomy outputs for CoralITS2 and CoralITS2_acro,
# writes merged tables, computes ASV- and read-level summaries, and generates
# publication-ready ggplot2 figures in dada2_output/plots/.
# ==============================================================================

suppressPackageStartupMessages({
  library(here)
  library(dplyr)
  library(tidyr)
  library(stringr)
  library(ggplot2)
  library(scales)
})

here::i_am("scripts/summarize_vsearch_taxonomy.R")
OUTPUT_DIR <- here::here("dada2_output")
PLOT_DIR   <- file.path(OUTPUT_DIR, "plots")
dir.create(PLOT_DIR, showWarnings = FALSE, recursive = TRUE)

MARKERS <- c("12S_Scle", "CoralITS2", "CoralITS2_acro")

# ---- Helper: Parse SINTAX rank string (e.g. "d:NA,p:Cnidaria,...") -----------
extract_rank <- function(tax_vec, prefix) {
  pat <- paste0("(^|,)", prefix, ":([^,]+)")
  m <- stringr::str_match(tax_vec, pat)[, 3]
  m[is.na(m) | m == "" | m == "NA"] <- NA_character_
  m
}

load_marker_data <- function(marker) {
  mdir <- file.path(OUTPUT_DIR, marker)
  counts <- read.table(
    file.path(mdir, paste0(marker, "_LULU_curated_counts.tsv")),
    sep = "\t", header = TRUE, row.names = 1, check.names = FALSE
  )
  counts_df <- counts %>%
    mutate(ASV = rownames(counts), total_reads = rowSums(.)) %>%
    select(ASV, total_reads, everything())

  # SINTAX tabbedout has 4 columns (no header): query, full_tax, strand, cutoff_tax
  sintax_raw <- read.delim(
    file.path(mdir, paste0(marker, "_vsearch_sintax.tsv")),
    header = FALSE, stringsAsFactors = FALSE, quote = "",
    col.names = c("ASV", "sintax_full", "strand", "sintax_cutoff")
  )
  sintax_raw$sintax_cutoff[is.na(sintax_raw$sintax_cutoff)] <- ""

  sintax_df <- sintax_raw %>%
    mutate(
      Phylum  = extract_rank(sintax_cutoff, "p"),
      Class   = extract_rank(sintax_cutoff, "c"),
      Order   = extract_rank(sintax_cutoff, "o"),
      Family  = extract_rank(sintax_cutoff, "f"),
      Genus   = extract_rank(sintax_cutoff, "g"),
      Species = extract_rank(sintax_cutoff, "s")
    )

  # usearch_global output (with header)
  global_df <- read.delim(
    file.path(mdir, paste0(marker, "_vsearch_usearch_global.tsv")),
    header = TRUE, stringsAsFactors = FALSE, quote = ""
  ) %>%
    mutate(
      global_acc     = sub(";.*", "", target),
      global_tax     = sub(".*;tax=", "", target),
      global_order   = extract_rank(global_tax, "o"),
      global_family  = extract_rank(global_tax, "f"),
      global_genus   = extract_rank(global_tax, "g"),
      global_species = extract_rank(global_tax, "s")
    ) %>%
    rename(ASV = query) %>%
    select(ASV, global_acc, pident, alnlen, qcov, tcov,
           global_order, global_family, global_genus, global_species)

  # Hybrid consensus:
  #   1. SINTAX >= 0.8 (primary)
  #   2. Rescue from usearch_global when pident >= 97% and SINTAX Genus is NA
  #   3. Otherwise label by lowest assigned SINTAX rank (e.g. "Merulinidae (unassigned genus)")
  merged <- counts_df %>%
    left_join(sintax_df, by = "ASV") %>%
    left_join(global_df, by = "ASV") %>%
    mutate(
      rescued_global = is.na(Genus) & !is.na(pident) & pident >= 97 & !is.na(global_genus),
      Final_Order    = ifelse(!is.na(Order), Order, ifelse(rescued_global, global_order, NA_character_)),
      Final_Family   = ifelse(!is.na(Family), Family, ifelse(rescued_global, global_family, NA_character_)),
      Final_Genus    = ifelse(!is.na(Genus), Genus, ifelse(rescued_global, global_genus, NA_character_)),
      Final_Species  = ifelse(!is.na(Species), Species, ifelse(rescued_global, global_species, NA_character_)),
      Genus_display  = case_when(
        !is.na(Final_Genus)  ~ Final_Genus,
        !is.na(Final_Family) ~ paste0(Final_Family, " (unassigned genus)"),
        !is.na(Final_Order)  ~ paste0(Final_Order, " (unassigned family)"),
        TRUE                 ~ "Unassigned (<0.8)"
      ),
      Family_display = case_when(
        !is.na(Final_Family) ~ Final_Family,
        !is.na(Final_Order)  ~ paste0(Final_Order, " (unassigned family)"),
        TRUE                 ~ "Unassigned (<0.8)"
      ),
      Order_display  = ifelse(!is.na(Final_Order), Final_Order, "Unassigned (<0.8)"),
      Tax_Source     = case_when(
        !is.na(Genus)        ~ "SINTAX (>=0.8)",
        rescued_global       ~ "usearch_global (>=97%)",
        !is.na(Final_Family) ~ "SINTAX Family only",
        !is.na(Final_Order)  ~ "SINTAX Order only",
        TRUE                 ~ "Unassigned"
      )
    ) %>%
    select(-rescued_global) %>%
    arrange(desc(total_reads))

  # Save merged ASV count + taxonomy table
  out_merged <- file.path(mdir, paste0(marker, "_LULU_curated_counts_with_tax.tsv"))
  write.table(merged, out_merged, sep = "\t", quote = FALSE, row.names = FALSE)

  list(marker = marker, merged = merged, sample_cols = colnames(counts))
}

data_list <- lapply(MARKERS, load_marker_data)
names(data_list) <- MARKERS

# ---- Theme -------------------------------------------------------------------
theme_clean <- theme_minimal(base_size = 12) +
  theme(
    plot.title       = element_text(face = "bold", size = 13),
    plot.subtitle    = element_text(color = "grey35", size = 10),
    panel.grid.minor = element_blank(),
    strip.text       = element_text(face = "bold", size = 11),
    legend.position  = "bottom"
  )

# ==============================================================================
# Plot 1: LULU Curation Summary (all 3 markers)
# ==============================================================================
lulu_sum <- read.delim(file.path(OUTPUT_DIR, "LULU_curation_summary.tsv"), stringsAsFactors = FALSE)

lulu_long <- lulu_sum %>%
  select(marker, input_ASVs, curated_ASVs) %>%
  pivot_longer(cols = c(input_ASVs, curated_ASVs), names_to = "stage", values_to = "n_asvs") %>%
  mutate(
    stage  = factor(stage, levels = c("input_ASVs", "curated_ASVs"),
                    labels = c("Pre-LULU (DADA2)", "Post-LULU (Curated)")),
    marker = factor(marker, levels = c("12S_Scle", "CoralITS2", "CoralITS2_acro"))
  )

p1 <- ggplot(lulu_long, aes(x = marker, y = n_asvs, fill = stage)) +
  geom_col(position = position_dodge(width = 0.72), width = 0.65) +
  geom_text(aes(label = comma(n_asvs)),
            position = position_dodge(width = 0.72), vjust = -0.4, size = 3.6, fontface = "bold") +
  scale_fill_manual(values = c("Pre-LULU (DADA2)" = "#94a3b8", "Post-LULU (Curated)" = "#0284c7")) +
  scale_y_continuous(expand = expansion(mult = c(0, 0.14)), labels = comma) +
  labs(
    title = "LULU Post-Clustering Curation Across Markers",
    subtitle = "ASV richness before and after LULU (min ratio = 1, match >= 84%, co-occurrence >= 95%; 100% reads retained)",
    x = NULL, y = "Number of ASVs", fill = NULL
  ) +
  theme_clean

ggsave(file.path(PLOT_DIR, "plot1_lulu_curation_summary.png"), p1, width = 8, height = 5, dpi = 300, bg = "white")

# ==============================================================================
# Plot 2: Hybrid Taxonomy Assignment Rates (% of ASVs vs % of Reads)
# ==============================================================================
rank_cols <- c(
  Class   = "Class",
  Order   = "Final_Order",
  Family  = "Final_Family",
  Genus   = "Final_Genus",
  Species = "Final_Species"
)
ranks <- names(rank_cols)

rate_df <- bind_rows(lapply(MARKERS, function(m) {
  df <- data_list[[m]]$merged
  tot_asvs  <- nrow(df)
  tot_reads <- sum(df$total_reads)
  bind_rows(lapply(ranks, function(rk) {
    col_name <- rank_cols[[rk]]
    assigned <- !is.na(df[[col_name]])
    tibble(
      marker     = m,
      rank       = rk,
      pct_asvs   = 100 * sum(assigned) / tot_asvs,
      pct_reads  = 100 * sum(df$total_reads[assigned]) / tot_reads,
      n_asvs     = sum(assigned),
      n_reads    = sum(df$total_reads[assigned])
    )
  }))
}))

write.table(rate_df, file.path(OUTPUT_DIR, "vsearch_sintax_assignment_rates.tsv"),
            sep = "\t", quote = FALSE, row.names = FALSE)

rate_long <- rate_df %>%
  pivot_longer(cols = c(pct_asvs, pct_reads), names_to = "metric", values_to = "pct") %>%
  mutate(
    rank   = factor(rank, levels = ranks),
    metric = factor(metric, levels = c("pct_asvs", "pct_reads"),
                    labels = c("% of Curated ASVs", "% of Total Reads"))
  )

p2 <- ggplot(rate_long, aes(x = rank, y = pct, fill = metric)) +
  geom_col(position = position_dodge(width = 0.72), width = 0.65) +
  geom_text(aes(label = sprintf("%.1f%%", pct)),
            position = position_dodge(width = 0.72), vjust = -0.35, size = 3.1) +
  facet_wrap(~ marker) +
  scale_fill_manual(values = c("% of Curated ASVs" = "#64748b", "% of Total Reads" = "#0d9488")) +
  scale_y_continuous(limits = c(0, 112), breaks = seq(0, 100, 20), labels = function(x) paste0(x, "%")) +
  labs(
    title = "Taxonomic Assignment Depth (SINTAX >= 0.8 + usearch_global >= 97% rescue)",
    subtitle = "Comparison of assignment rate by unique ASV count vs. total read abundance (CRABS ITS2 & 12S DBs)",
    x = "Taxonomic Rank", y = "Assigned (%)", fill = NULL
  ) +
  theme_clean

ggsave(file.path(PLOT_DIR, "plot2_taxonomy_assignment_rates.png"), p2, width = 13, height = 5, dpi = 300, bg = "white")

# ==============================================================================
# Plot 3: Top 15 Coral Genera by Relative Read Abundance (Hybrid Consensus)
# ==============================================================================
genus_sum <- bind_rows(lapply(MARKERS, function(m) {
  df <- data_list[[m]]$merged
  tot_reads <- sum(df$total_reads)
  df %>%
    mutate(Genus_label = Genus_display) %>%
    group_by(Genus_label) %>%
    summarise(
      reads = sum(total_reads),
      n_asvs = n(),
      rel_abund = 100 * sum(total_reads) / tot_reads,
      .groups = "drop"
    ) %>%
    mutate(marker = m)
}))

write.table(genus_sum %>% arrange(marker, desc(reads)),
            file.path(OUTPUT_DIR, "vsearch_genus_summary.tsv"),
            sep = "\t", quote = FALSE, row.names = FALSE)

top_genera_df <- genus_sum %>%
  group_by(marker) %>%
  slice_max(order_by = rel_abund, n = 15, with_ties = FALSE) %>%
  ungroup() %>%
  mutate(
    is_unassigned = grepl("unassigned|Unassigned", Genus_label),
    Genus_ord = paste0(Genus_label, "___", marker)
  )

# Order within each facet
top_genera_df <- top_genera_df %>%
  group_by(marker) %>%
  arrange(rel_abund) %>%
  mutate(Genus_ord = factor(Genus_ord, levels = Genus_ord)) %>%
  ungroup()

p3 <- ggplot(top_genera_df, aes(x = Genus_ord, y = rel_abund, fill = is_unassigned)) +
  geom_col(width = 0.72) +
  geom_text(aes(label = sprintf("%.1f%% (%d ASVs)", rel_abund, n_asvs)),
            hjust = -0.06, size = 3.0) +
  coord_flip() +
  facet_wrap(~ marker, scales = "free_y") +
  scale_x_discrete(labels = function(x) sub("___.*$", "", x)) +
  scale_fill_manual(values = c("FALSE" = "#2563eb", "TRUE" = "#cbd5e1"), guide = "none") +
  scale_y_continuous(expand = expansion(mult = c(0, 0.34)), labels = function(x) paste0(x, "%")) +
  labs(
    title = "Top 15 Coral Genera by Relative Read Abundance (Hybrid Consensus)",
    subtitle = "SINTAX >= 0.8 + usearch_global >= 97% rescue; remaining labeled by lowest assigned rank",
    x = NULL, y = "Relative Read Abundance (%)"
  ) +
  theme_clean +
  theme(axis.text.y = element_text(size = 9.5))

ggsave(file.path(PLOT_DIR, "plot3_top_genera_abundance.png"), p3, width = 12, height = 6.5, dpi = 300, bg = "white")

# ==============================================================================
# Plots 4 & 5: Sample-Level Genus Composition Stacked Barplots
# ==============================================================================
palette_12 <- c(
  "#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b",
  "#e377c2", "#17becf", "#bcbd22", "#393b79", "#e6550d", "#31a354"
)

make_sample_plot <- function(marker, out_png) {
  df <- data_list[[marker]]$merged
  sample_cols <- data_list[[marker]]$sample_cols

  # Top 10 assigned genera by total reads (hybrid consensus)
  top10 <- df %>%
    filter(!is.na(Final_Genus)) %>%
    group_by(Final_Genus) %>%
    summarise(r = sum(total_reads), .groups = "drop") %>%
    slice_max(r, n = 10, with_ties = FALSE) %>%
    pull(Final_Genus)

  long_df <- df %>%
    mutate(Genus_grp = case_when(
      !is.na(Final_Genus) & Final_Genus %in% top10 ~ Final_Genus,
      !is.na(Final_Genus)                          ~ "Other assigned genera",
      !is.na(Final_Family)                         ~ paste0(Final_Family, " (unassigned genus)"),
      TRUE                                         ~ "Unassigned (<0.8)"
    )) %>%
    select(Genus_grp, all_of(sample_cols)) %>%
    pivot_longer(cols = all_of(sample_cols), names_to = "sample", values_to = "reads") %>%
    group_by(sample, Genus_grp) %>%
    summarise(reads = sum(reads), .groups = "drop") %>%
    group_by(sample) %>%
    mutate(
      sample_total = sum(reads),
      rel_abund = ifelse(sample_total > 0, 100 * reads / sample_total, 0)
    ) %>%
    ungroup()

  # Collapse minor unassigned-family labels (<1% total reads) into Unassigned (<0.8)
  major_fam_unassigned <- long_df %>%
    filter(grepl("\\(unassigned genus\\)", Genus_grp)) %>%
    group_by(Genus_grp) %>%
    summarise(r = sum(reads), .groups = "drop") %>%
    filter(r / sum(df$total_reads) >= 0.01) %>%
    pull(Genus_grp)

  long_df <- long_df %>%
    mutate(Genus_grp = ifelse(
      grepl("\\(unassigned genus\\)", Genus_grp) & !(Genus_grp %in% major_fam_unassigned),
      "Unassigned (<0.8)",
      Genus_grp
    )) %>%
    group_by(sample, Genus_grp) %>%
    summarise(reads = sum(reads), rel_abund = sum(rel_abund), .groups = "drop")

  # Order samples alphabetically (groups sites together)
  long_df$sample <- factor(long_df$sample, levels = sort(unique(long_df$sample)))

  grp_levels <- c(top10, "Other assigned genera", major_fam_unassigned, "Unassigned (<0.8)")
  long_df$Genus_grp <- factor(long_df$Genus_grp, levels = grp_levels)

  fam_cols <- setNames(rep("#cbd5e1", length(major_fam_unassigned)), major_fam_unassigned)
  cols <- c(
    setNames(palette_12[seq_along(top10)], top10),
    "Other assigned genera" = "#94a3b8",
    fam_cols,
    "Unassigned (<0.8)"     = "#e2e8f0"
  )

  p <- ggplot(long_df, aes(x = sample, y = rel_abund, fill = Genus_grp)) +
    geom_col(width = 0.85, color = "white", linewidth = 0.15) +
    scale_fill_manual(values = cols) +
    scale_y_continuous(expand = c(0, 0), labels = function(x) paste0(x, "%")) +
    labs(
      title = paste0(marker, " — Sample-Level Coral Genus Composition (Hybrid Consensus)"),
      subtitle = "Top 10 genera (SINTAX >= 0.8 + usearch_global >= 97% rescue) across LULU-curated samples",
      x = "Sample", y = "Relative Read Abundance (%)", fill = "Taxon"
    ) +
    theme_clean +
    theme(
      axis.text.x = element_text(angle = 55, hjust = 1, size = 8.5),
      legend.text = element_text(size = 8.5)
    ) +
    guides(fill = guide_legend(nrow = 3))

  ggsave(file.path(PLOT_DIR, out_png), p, width = 12, height = 6, dpi = 300, bg = "white")
}

make_sample_plot("12S_Scle",       "plot5b_sample_composition_12S_Scle.png")
make_sample_plot("CoralITS2",      "plot4_sample_composition_CoralITS2.png")
make_sample_plot("CoralITS2_acro", "plot5_sample_composition_CoralITS2_acro.png")

# ==============================================================================
# Plot 6: usearch_global % Identity Distribution
# ==============================================================================
pident_df <- bind_rows(lapply(MARKERS, function(m) {
  data_list[[m]]$merged %>%
    filter(!is.na(pident)) %>%
    transmute(
      marker = m,
      pident = pident,
      total_reads = total_reads,
      sintax_genus_assigned = ifelse(!is.na(Genus), "SINTAX Genus >= 0.8", "No SINTAX Genus")
    )
}))

p6 <- ggplot(pident_df, aes(x = pident, fill = sintax_genus_assigned)) +
  geom_histogram(binwidth = 1, color = "white", linewidth = 0.2) +
  geom_vline(xintercept = 97, linetype = "dashed", color = "#dc2626", linewidth = 0.7) +
  facet_wrap(~ marker, scales = "free_y") +
  scale_fill_manual(values = c("SINTAX Genus >= 0.8" = "#0d9488", "No SINTAX Genus" = "#f59e0b")) +
  labs(
    title = "Global Alignment % Identity Distribution (vsearch --usearch_global)",
    subtitle = "Matched curated ASVs (>= 80% id) colored by SINTAX genus assignment; dashed red line = 97% identity",
    x = "Percent Identity to Best Reference Sequence (%)",
    y = "Number of Curated ASVs",
    fill = NULL
  ) +
  theme_clean

ggsave(file.path(PLOT_DIR, "plot6_pident_distribution.png"), p6, width = 13, height = 4.8, dpi = 300, bg = "white")

# ==============================================================================
# Plots 7 & 8: Order and Family Relative Read Abundance
# ==============================================================================
make_rank_bar_plot <- function(rank_col, rank_title, fill_hex, top_n, out_tsv, out_png) {
  rk_sum <- bind_rows(lapply(MARKERS, function(m) {
    df <- data_list[[m]]$merged
    tot_reads <- sum(df$total_reads)
    df %>%
      mutate(Taxon_label = ifelse(is.na(.data[[rank_col]]), "Unassigned (<0.8)", .data[[rank_col]])) %>%
      group_by(Taxon_label) %>%
      summarise(
        reads = sum(total_reads),
        n_asvs = n(),
        rel_abund = 100 * sum(total_reads) / tot_reads,
        .groups = "drop"
      ) %>%
      mutate(marker = m)
  }))

  write.table(rk_sum %>% arrange(marker, desc(reads)),
              file.path(OUTPUT_DIR, out_tsv),
              sep = "\t", quote = FALSE, row.names = FALSE)

  top_df <- rk_sum %>%
    group_by(marker) %>%
    slice_max(order_by = rel_abund, n = top_n, with_ties = FALSE) %>%
    ungroup() %>%
    mutate(
      is_unassigned = (Taxon_label == "Unassigned (<0.8)"),
      Taxon_ord = paste0(Taxon_label, "___", marker)
    ) %>%
    group_by(marker) %>%
    arrange(rel_abund) %>%
    mutate(Taxon_ord = factor(Taxon_ord, levels = Taxon_ord)) %>%
    ungroup()

  p <- ggplot(top_df, aes(x = Taxon_ord, y = rel_abund, fill = is_unassigned)) +
    geom_col(width = 0.72) +
    geom_text(aes(label = sprintf("%.1f%% (%d ASVs)", rel_abund, n_asvs)),
              hjust = -0.06, size = 3.0) +
    coord_flip() +
    facet_wrap(~ marker, scales = "free_y") +
    scale_x_discrete(labels = function(x) sub("___.*$", "", x)) +
    scale_fill_manual(values = c("FALSE" = fill_hex, "TRUE" = "#cbd5e1"), guide = "none") +
    scale_y_continuous(expand = expansion(mult = c(0, 0.34)), labels = function(x) paste0(x, "%")) +
    labs(
      title = paste0("Coral ", rank_title, " Relative Read Abundance"),
      subtitle = "SINTAX assignment (bootstrap >= 0.8); bar labels show % of total reads and curated ASV count",
      x = NULL, y = "Relative Read Abundance (%)"
    ) +
    theme_clean +
    theme(axis.text.y = element_text(size = 9.5))

  ggsave(file.path(PLOT_DIR, out_png), p, width = 12, height = 6, dpi = 300, bg = "white")
  rk_sum
}

order_sum  <- make_rank_bar_plot("Order_display",  "Orders",   "#6366f1", 12, "vsearch_order_summary.tsv",  "plot7_top_orders_abundance.png")
family_sum <- make_rank_bar_plot("Family_display", "Families", "#0891b2", 15, "vsearch_family_summary.tsv", "plot8_top_families_abundance.png")

# ---- Print Console Summary ---------------------------------------------------
cat("\n=== TAXONOMIC ASSIGNMENT RATES (SINTAX >= 0.8) ===\n")
print(as.data.frame(rate_df), row.names = FALSE)

for (m in MARKERS) {
  cat("\n=== TOP 10 GENERA:", m, "===\n")
  print(
    genus_sum %>%
      filter(marker == m) %>%
      arrange(desc(reads)) %>%
      slice_head(n = 10) %>%
      mutate(rel_abund = round(rel_abund, 2)) %>%
      as.data.frame(),
    row.names = FALSE
  )
}

cat("\nPlots saved in:", PLOT_DIR, "\n")
