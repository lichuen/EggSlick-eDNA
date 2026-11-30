#!/usr/bin/env bash
# ==============================================================================
# run_cutadapt_single_marker_v2.sh
#
# Batch primer trimming for SEPARATE libraries, each already isolated in its
# own raw-data folder, each using ONE known primer set. Every library's output
# goes in its own subfolder so two libraries sharing a primer set
# (CoralITS2_acro here) never overwrite or mix with each other.
#
# CHANGES vs v1
#   1. LINKED ADAPTERS. v1 passed -g/-G (5' primers) and -a/-A (3' read-through)
#      as separate adapters. Cutadapt removes only ONE adapter per read in that
#      case, so every read kept either its 5' primer or its 3' primer-complement
#      (e.g. ~8-12% of ITSCoral R1 reads kept the forward primer; R2 reads kept
#      the reverse-primer-complement + Illumina adapter junk). v2 uses linked
#      adapters:  5' primer REQUIRED ... 3' primer-complement OPTIONAL, so both
#      ends are cleaned in one pass. "Optional" matters: amplicons longer than
#      the read length have no 3' primer in the read and must still be kept.
#   2. Reads lacking the 5' primer are now untrimmed (v1 also kept reads that
#      only had a 3' match).
#   3. Too-short pairs (primer-dimer / very short products) are saved to
#      <library>/too_short/ so you can inspect or BLAST them (SAVE_TOO_SHORT).
#   4. Summary counts are read from the cutadapt report instead of re-reading
#      every fastq with zcat (faster), and now include too-short and untrimmed
#      pair counts. New columns are appended, so the old columns keep their
#      positions.
#   5. BUG FIX: library_summary.tsv header used to be sorted to the BOTTOM of
#      the file (lowercase "library" sorts after the capitalised names). The
#      header is now written first and only the body is sorted.
#
# Primer sets (from primerset.txt):
#   CoralITS2       F: GARTCTTTGAACGCAAATGGC       R: GCTTATTAATATGCTTAAATTCAGCG
#   CoralITS2_acro  F: GARTCTTTGAACGCAAATGGC       R: TCGCCGTTACTGAGGGAATC
#   12S_Scle        F: CCAGCMGACGCGGTRANACTTA      R: AAWTTGACGACGGCCATGC
#
# Requirements:
#   - cutadapt installed and on PATH (tested with 5.2)
#   - Paired-end reads named <sample>_R1.fastq.gz / <sample>_R2.fastq.gz
#     inside each library's raw folder (edit the pattern below if different)
#
# Usage:
#   1. Edit the LIBRARIES array below
#   2. chmod +x run_cutadapt_single_marker_v2.sh
#   3. ./run_cutadapt_single_marker_v2.sh
# ==============================================================================

set -euo pipefail
trap 'echo "ERROR: script failed at line $LINENO running: $BASH_COMMAND" >&2' ERR

# ---------------------------- PRIMER SETS -------------------------------------
declare -A FWD=(
  [CoralITS2]="GARTCTTTGAACGCAAATGGC"
  [CoralITS2_acro]="GARTCTTTGAACGCAAATGGC"
  [12S_Scle]="CCAGCMGACGCGGTRANACTTA"
)
declare -A REV=(
  [CoralITS2]="GCTTATTAATATGCTTAAATTCAGCG"
  [CoralITS2_acro]="TCGCCGTTACTGAGGGAATC"
  [12S_Scle]="AAWTTGACGACGGCCATGC"
)

# ---------------------------- USER CONFIG -------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

RAW_DIR="$PROJECT_DIR/raw data"
OUT_DIR="$PROJECT_DIR/trimmed"
LOG_DIR="$PROJECT_DIR/logs"

# One line per library: "raw_folder_path|r1_glob_pattern|marker_name|library_label"
# library_label just names the output subfolder -- keep it short & unique.
# Prefixes in raw data/: c* = CoralITS2, a* = CoralITS2_acro, s* = 12S_Scle
LIBRARIES=(
  "$RAW_DIR|c*_R1.fastq.gz|CoralITS2|eDNA_ITSCoral"
  "$RAW_DIR|a*_R1.fastq.gz|CoralITS2_acro|eDNA_ITSAcro"
  "$RAW_DIR|s*_R1.fastq.gz|12S_Scle|eDNA_12S"
)

THREADS=4
ERROR_RATE=0.15
MIN_LEN=50

# Save pairs that lack the 5' primer into <library>/unmatched/ (true) or
# discard them (false).
SAVE_UNTRIMMED=true

# Save pairs removed by --minimum-length into <library>/too_short/ (true) or
# discard them (false). In the v1 logs these were ~97-99% of all lost pairs and
# looked like primer-dimer / very short products; keeping them lets you confirm.
SAVE_TOO_SHORT=true

# Handle mixed-orientation pairs (true) or single orientation only (false).
# When true, pairs that fail Pass 1 (R1=FWD, R2=REV) are run through Pass 2
# with R1/R2 swapped (so R2=FWD, R1=REV pairs are trimmed and re-oriented into
# canonical R1=FWD, R2=REV orientation) and merged into the final trimmed files.
MIXED_ORIENTATION=true
# -------------------------------------------------------------------------------

command -v cutadapt >/dev/null 2>&1 || {
  echo "ERROR: cutadapt not found on PATH. Activate your conda env first, e.g.:"
  echo "  conda activate cutadapt-env"
  exit 1
}

mkdir -p "$OUT_DIR" "$LOG_DIR"

reverse_complement () {
  echo "$1" | rev | tr 'ACGTMRWSYKVHDBNacgtmrwsykvhdbn' 'TGCAKYWSRMBDHVNtgcakywsrmbdhvn'
}

# Pull one number out of a cutadapt report line, e.g.
#   "Pairs written (passing filters):       126,459 (96.3%)"  ->  126459
# Prints 0 if the line is absent.
cutadapt_stat () {
  local log="$1" pattern="$2" v
  v=$(grep -m1 -E "$pattern" "$log" \
        | sed -E 's/\([^)]*\)//g; s/^[^:]*:[[:space:]]*//; s/[, ]//g' || true)
  echo "${v:-0}"
}

SUMMARY="$OUT_DIR/trim_summary.tsv"
echo -e "library\tmarker\tsample\tinput_pairs\tpassing_pairs\ttoo_short_pairs\tuntrimmed_pairs\tpassing_fwd_pairs\tpassing_rev_pairs" > "$SUMMARY"

WORK_TMP=$(mktemp -d)
trap 'rm -rf "$WORK_TMP"' EXIT

for entry in "${LIBRARIES[@]}"; do
  IFS='|' read -r raw_dir r1_glob marker lib_label <<< "$entry"

  if [ ! -d "$raw_dir" ]; then
    echo "WARNING: folder '$raw_dir' not found -- skipping library '$lib_label'."
    continue
  fi
  if [ -z "${FWD[$marker]+x}" ]; then
    echo "ERROR: unknown marker '$marker' for library '$lib_label' -- check LIBRARIES config."
    exit 1
  fi

  fwd="${FWD[$marker]}"
  rev="${REV[$marker]}"
  rev_rc=$(reverse_complement "$rev")
  fwd_rc=$(reverse_complement "$fwd")

  out_subdir="$OUT_DIR/$marker/$lib_label"
  mkdir -p "$out_subdir"
  unmatched_subdir="$out_subdir/unmatched"
  short_subdir="$out_subdir/too_short"
  [ "$SAVE_UNTRIMMED" = true ] && mkdir -p "$unmatched_subdir"
  [ "$SAVE_TOO_SHORT" = true ] && mkdir -p "$short_subdir"

  echo "=== Library: $lib_label  (marker: $marker, folder: $raw_dir, pattern: $r1_glob) ==="

  shopt -s nullglob
  r1_files=("$raw_dir"/$r1_glob)
  if [ ${#r1_files[@]} -eq 0 ]; then
    echo "  WARNING: no $r1_glob files found in $raw_dir -- skipping."
    continue
  fi

  for r1 in "${r1_files[@]}"; do
    sample=$(basename "$r1" "_R1.fastq.gz")
    r2="$raw_dir/${sample}_R2.fastq.gz"

    if [ ! -f "$r2" ]; then
      echo "  WARNING: missing mate for $sample ($r2 not found) -- skipping."
      continue
    fi

    # Verify both files are intact before handing them to cutadapt -- a
    # corrupted/truncated gzip crashes cutadapt with a Python traceback and
    # would otherwise kill the whole run (set -e). Skip and log instead.
    bad=false
    if ! gzip -t "$r1" 2>/dev/null; then
      echo "  ERROR: $r1 failed gzip integrity check (corrupt/truncated) -- skipping $sample."
      bad=true
    fi
    if ! gzip -t "$r2" 2>/dev/null; then
      echo "  ERROR: $r2 failed gzip integrity check (corrupt/truncated) -- skipping $sample."
      bad=true
    fi
    if [ "$bad" = true ]; then
      echo -e "${lib_label}\t${marker}\t${sample}\tCORRUPT\tCORRUPT\tCORRUPT\tCORRUPT\tCORRUPT\tCORRUPT" >> "$SUMMARY"
      continue
    fi

    out_r1="$out_subdir/${sample}_R1.trimmed.fastq.gz"
    out_r2="$out_subdir/${sample}_R2.trimmed.fastq.gz"
    log="$LOG_DIR/${lib_label}_${sample}.log"

    if [ "$MIXED_ORIENTATION" = true ]; then
      sample_tmp="$WORK_TMP/${lib_label}_${sample}"
      mkdir -p "$sample_tmp"

      p1_r1="$sample_tmp/p1_R1.fastq.gz"
      p1_r2="$sample_tmp/p1_R2.fastq.gz"
      p1_untr_r1="$sample_tmp/p1_untr_R1.fastq.gz"
      p1_untr_r2="$sample_tmp/p1_untr_R2.fastq.gz"
      p1_short_r1="$sample_tmp/p1_short_R1.fastq.gz"
      p1_short_r2="$sample_tmp/p1_short_R2.fastq.gz"
      p1_log="$sample_tmp/p1.log"

      # Pass 1: standard orientation (R1: FWD...revcomp(REV), R2: REV...revcomp(FWD))
      args1=(
        -j "$THREADS" -e "$ERROR_RATE"
        -g "${fwd}...${rev_rc};optional"
        -G "${rev}...${fwd_rc};optional"
        --minimum-length "$MIN_LEN"
        -o "$p1_r1" -p "$p1_r2"
        --untrimmed-output "$p1_untr_r1"
        --untrimmed-paired-output "$p1_untr_r2"
      )
      if [ "$SAVE_TOO_SHORT" = true ]; then
        args1+=( --too-short-output "$p1_short_r1"
                 --too-short-paired-output "$p1_short_r2" )
      fi

      set +e
      cutadapt "${args1[@]}" "$r1" "$r2" > "$p1_log" 2>&1
      rc1=$?
      set -e

      if [ "$rc1" -ne 0 ]; then
        cp "$p1_log" "$log"
        rm -rf "$sample_tmp"
        echo "  ERROR: cutadapt Pass 1 failed on $sample -- see $log -- skipping."
        echo -e "${lib_label}\t${marker}\t${sample}\tFAILED\tFAILED\tFAILED\tFAILED\tFAILED\tFAILED" >> "$SUMMARY"
        continue
      fi

      p2_r1="$sample_tmp/p2_R1.fastq.gz"
      p2_r2="$sample_tmp/p2_R2.fastq.gz"
      p2_short_r1="$sample_tmp/p2_short_R1.fastq.gz"
      p2_short_r2="$sample_tmp/p2_short_R2.fastq.gz"
      p2_log="$sample_tmp/p2.log"

      # Pass 2: swapped orientation on Pass 1 untrimmed pairs (feed R2 as input-1, R1 as input-2)
      # Passing outputs are automatically re-oriented to canonical R1=FWD, R2=REV.
      args2=(
        -j "$THREADS" -e "$ERROR_RATE"
        -g "${fwd}...${rev_rc};optional"
        -G "${rev}...${fwd_rc};optional"
        --minimum-length "$MIN_LEN"
        -o "$p2_r1" -p "$p2_r2"
      )
      if [ "$SAVE_UNTRIMMED" = true ]; then
        # Swap untrimmed outputs back so unmatched_R1/R2 retain original R1/R2 pairing
        args2+=( --untrimmed-output "$unmatched_subdir/${sample}_R2.unmatched.fastq.gz"
                 --untrimmed-paired-output "$unmatched_subdir/${sample}_R1.unmatched.fastq.gz" )
      else
        args2+=( --discard-untrimmed )
      fi
      if [ "$SAVE_TOO_SHORT" = true ]; then
        args2+=( --too-short-output "$p2_short_r1"
                 --too-short-paired-output "$p2_short_r2" )
      fi

      set +e
      cutadapt "${args2[@]}" "$p1_untr_r2" "$p1_untr_r1" > "$p2_log" 2>&1
      rc2=$?
      set -e

      {
        echo "================ PASS 1 (forward orientation: R1=FWD, R2=REV) ================"
        cat "$p1_log"
        echo ""
        echo "================ PASS 2 (reverse orientation: R2=FWD, R1=REV) ================"
        cat "$p2_log"
      } > "$log"

      if [ "$rc2" -ne 0 ]; then
        rm -rf "$sample_tmp"
        echo "  ERROR: cutadapt Pass 2 failed on $sample -- see $log -- skipping."
        echo -e "${lib_label}\t${marker}\t${sample}\tFAILED\tFAILED\tFAILED\tFAILED\tFAILED\tFAILED" >> "$SUMMARY"
        continue
      fi

      cat "$p1_r1" "$p2_r1" > "$out_r1"
      cat "$p1_r2" "$p2_r2" > "$out_r2"
      if [ "$SAVE_TOO_SHORT" = true ]; then
        cat "$p1_short_r1" "$p2_short_r1" > "$short_subdir/${sample}_R1.tooshort.fastq.gz"
        cat "$p1_short_r2" "$p2_short_r2" > "$short_subdir/${sample}_R2.tooshort.fastq.gz"
      fi

      n_in=$(cutadapt_stat "$p1_log" '^Total read pairs processed')
      n_pass_fwd=$(cutadapt_stat "$p1_log" '^Pairs written')
      n_pass_rev=$(cutadapt_stat "$p2_log" '^Pairs written')
      n_short1=$(cutadapt_stat "$p1_log" '^Pairs that were too short')
      n_short2=$(cutadapt_stat "$p2_log" '^Pairs that were too short')
      n_untr=$(cutadapt_stat "$p2_log" '^Pairs discarded as untrimmed')
      n_pass=$((n_pass_fwd + n_pass_rev))
      n_short=$((n_short1 + n_short2))

      rm -rf "$sample_tmp"
    else
      # Single-pass linked adapters: 5' primer (required) ... 3' primer-complement (optional).
      #   R1: FWD ... revcomp(REV)      R2: REV ... revcomp(FWD)
      args=(
        -j "$THREADS" -e "$ERROR_RATE"
        -g "${fwd}...${rev_rc};optional"
        -G "${rev}...${fwd_rc};optional"
        --minimum-length "$MIN_LEN"
        -o "$out_r1" -p "$out_r2"
      )
      if [ "$SAVE_UNTRIMMED" = true ]; then
        args+=( --untrimmed-output "$unmatched_subdir/${sample}_R1.unmatched.fastq.gz"
                --untrimmed-paired-output "$unmatched_subdir/${sample}_R2.unmatched.fastq.gz" )
      else
        args+=( --discard-untrimmed )
      fi
      if [ "$SAVE_TOO_SHORT" = true ]; then
        args+=( --too-short-output "$short_subdir/${sample}_R1.tooshort.fastq.gz"
                --too-short-paired-output "$short_subdir/${sample}_R2.tooshort.fastq.gz" )
      fi

      set +e
      cutadapt "${args[@]}" "$r1" "$r2" > "$log" 2>&1
      cutadapt_rc=$?
      set -e

      if [ "$cutadapt_rc" -ne 0 ]; then
        echo "  ERROR: cutadapt failed on $sample -- see $log -- skipping."
        echo -e "${lib_label}\t${marker}\t${sample}\tFAILED\tFAILED\tFAILED\tFAILED\tFAILED\tFAILED" >> "$SUMMARY"
        continue
      fi

      n_in=$(cutadapt_stat "$log" '^Total read pairs processed')
      n_short=$(cutadapt_stat "$log" '^Pairs that were too short')
      n_untr=$(cutadapt_stat "$log" '^Pairs discarded as untrimmed')
      n_pass=$(cutadapt_stat "$log" '^Pairs written')
      n_pass_fwd="$n_pass"
      n_pass_rev=0
    fi

    echo -e "${lib_label}\t${marker}\t${sample}\t${n_in}\t${n_pass}\t${n_short}\t${n_untr}\t${n_pass_fwd}\t${n_pass_rev}" >> "$SUMMARY"
    echo "  [$sample] input=$n_in  passing=$n_pass (fwd=$n_pass_fwd, rev=$n_pass_rev)  too_short=$n_short  untrimmed=$n_untr"
  done
done

echo ""
echo "Done. Trimmed reads are under: $OUT_DIR/<marker>/<library_label>/"
[ "$SAVE_UNTRIMMED" = true ] && echo "Pairs lacking the 5' primer: $OUT_DIR/<marker>/<library_label>/unmatched/"
[ "$SAVE_TOO_SHORT" = true ] && echo "Pairs under ${MIN_LEN} bp after trimming: $OUT_DIR/<marker>/<library_label>/too_short/"
echo "Per-sample counts: $SUMMARY"
echo "Per-sample cutadapt logs: $LOG_DIR/"

# ---- per-library rollup summary (header first, body sorted) ----
LIB_SUMMARY="$OUT_DIR/library_summary.tsv"
{
  printf 'library\tinput_pairs\tpassing_pairs\tretained_pct\tskipped_samples\ttoo_short_pairs\ttoo_short_pct\tuntrimmed_pairs\trev_oriented_pairs\n'
  awk -F'\t' '
    NR>1 && $4 ~ /^[0-9]+$/ && $5 ~ /^[0-9]+$/ {
      in_r[$1]+=$4; pass[$1]+=$5; short[$1]+=$6; untr[$1]+=$7; rev_p[$1]+=$9; seen[$1]=1
    }
    NR>1 && ($4 !~ /^[0-9]+$/ || $5 !~ /^[0-9]+$/) { skipped[$1]++; seen[$1]=1 }
    END {
      for (l in seen) {
        p  = (in_r[l] > 0) ? pass[l]/in_r[l]*100  : 0
        sp = (in_r[l] > 0) ? short[l]/in_r[l]*100 : 0
        printf "%s\t%d\t%d\t%.1f\t%d\t%d\t%.1f\t%d\t%d\n", l, in_r[l], pass[l], p, skipped[l]+0, short[l], sp, untr[l], rev_p[l]+0
      }
    }' "$SUMMARY" | sort
} > "$LIB_SUMMARY"
echo "Per-library retention summary: $LIB_SUMMARY"
