#!/usr/bin/env bash
# ==============================================================================
# make_lulu_matchlists.sh
#
# Copies per-marker ASV FASTA files from the Windows DADA2 output folder into
# WSL, builds BLAST+ nucleotide databases, runs all-vs-all blastn to create
# LULU match_list.txt files for each marker, and rsyncs match_list.txt back
# to the Windows dada2_output/<marker>/ directories.
#
# Parameters match scripts/EggSlick_DADA2_pipeline.R Step 4:
#   makeblastdb -in <marker>_ASVs.fa -parse_seqids -dbtype nucl
#   blastn -db <marker>_ASVs.fa -outfmt '6 qseqid sseqid pident' \
#          -out match_list.txt -qcov_hsp_perc 90 -perc_identity 84 \
#          -query <marker>_ASVs.fa
# ==============================================================================

set -euo pipefail
trap 'echo "ERROR: script failed at line $LINENO running: $BASH_COMMAND" >&2' ERR

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WSL_PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
WSL_DADA2_DIR="$WSL_PROJECT_DIR/dada2_output"
WIN_DADA2_DIR="/mnt/c/Users/Allenchen/Desktop/Chuen items/eDNA project(desktop)/Analysis/EggSlick/dada2_output"

MARKERS=("12S_Scle" "CoralITS2" "CoralITS2_acro")
THREADS=4

# Activate blast conda env if makeblastdb/blastn are not already on PATH
if ! command -v blastn >/dev/null 2>&1 || ! command -v makeblastdb >/dev/null 2>&1; then
  if [ -f "$HOME/miniforge3/etc/profile.d/conda.sh" ]; then
    # shellcheck disable=SC1091
    source "$HOME/miniforge3/etc/profile.d/conda.sh"
    conda activate blast
  fi
fi

for cmd in makeblastdb blastn rsync; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "ERROR: '$cmd' not found on PATH." >&2
    exit 1
  }
done

echo "Using blastn: $(command -v blastn)"
blastn -version | head -n 1

for marker in "${MARKERS[@]}"; do
  win_marker_dir="$WIN_DADA2_DIR/$marker"
  wsl_marker_dir="$WSL_DADA2_DIR/$marker"
  fasta_name="${marker}_ASVs.fa"

  if [ ! -f "$win_marker_dir/$fasta_name" ]; then
    echo "ERROR: Missing FASTA: $win_marker_dir/$fasta_name" >&2
    exit 1
  fi

  mkdir -p "$wsl_marker_dir"

  echo ""
  echo "============================================================"
  echo "Marker: $marker"
  echo "============================================================"

  echo "[1/4] Copying $fasta_name from Windows to WSL..."
  rsync -av "$win_marker_dir/$fasta_name" "$wsl_marker_dir/$fasta_name"

  # Ensure Unix LF line endings (in case R wrote CRLF)
  sed -i 's/\r$//' "$wsl_marker_dir/$fasta_name"

  echo "[2/4] Building BLAST database & running blastn (qcov_hsp_perc=90, perc_identity=84, threads=$THREADS)..."
  # BLAST+ cannot handle spaces in directory paths (e.g. "eggslick data"),
  # so run makeblastdb and blastn inside a space-free temporary directory.
  tmp_dir="$(mktemp -d "/tmp/lulu_${marker}.XXXXXX")"
  cp "$wsl_marker_dir/$fasta_name" "$tmp_dir/$fasta_name"
  (
    cd "$tmp_dir"
    makeblastdb -in "$fasta_name" -parse_seqids -dbtype nucl

    echo "[3/4] Running blastn..."
    blastn -db "$fasta_name" \
           -outfmt '6 qseqid sseqid pident' \
           -out match_list.txt \
           -qcov_hsp_perc 90 \
           -perc_identity 84 \
           -num_threads "$THREADS" \
           -query "$fasta_name"
  )
  cp "$tmp_dir/match_list.txt" "$wsl_marker_dir/match_list.txt"
  rm -rf "$tmp_dir"
  # Remove any leftover BLAST index files in $wsl_marker_dir from earlier runs
  rm -f "$wsl_marker_dir/${fasta_name}".n*

  n_asvs=$(grep -c '^>' "$wsl_marker_dir/$fasta_name")
  n_lines=$(wc -l < "$wsl_marker_dir/match_list.txt")
  echo "Generated $wsl_marker_dir/match_list.txt ($n_lines hits across $n_asvs ASVs)"

  echo "[4/4] Rsyncing match_list.txt back to Windows..."
  rsync -av "$wsl_marker_dir/match_list.txt" "$win_marker_dir/match_list.txt"
done

echo ""
echo "All LULU match lists generated and synced to Windows!"
