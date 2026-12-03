#!/usr/bin/env bash
# ==============================================================================
# run_vsearch_taxonomy.sh
#
# Assigns taxonomy to LULU-curated ASV datasets (CoralITS2, CoralITS2_acro,
# 12S_Scle) in WSL using vsearch from the crabs_git conda environment against
# their respective CRABS-built SINTAX databases:
#   - CoralITS2, CoralITS2_acro -> cnidaria_its2.sintax.fasta
#   - 12S_Scle                  -> scleractinia_12s.sintax.fasta
#
# Usage:
#   ./run_vsearch_taxonomy.sh                     # runs all 3 markers
#   ./run_vsearch_taxonomy.sh 12S_Scle            # runs specific marker(s)
#
# Runs both:
#   1. vsearch --sintax         (bootstrap k-mer classifier, cutoff 0.8)
#   2. vsearch --usearch_global (global pairwise alignment top-hit, >=80% id)
#
# Then rsyncs both output tables back to Windows dada2_output/<marker>/.
# ==============================================================================

set -euo pipefail
trap 'echo "ERROR: script failed at line $LINENO running: $BASH_COMMAND" >&2' ERR

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WSL_PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
WSL_DADA2_DIR="$WSL_PROJECT_DIR/dada2_output"
WIN_DADA2_DIR="/mnt/c/Users/Allenchen/Desktop/Chuen items/eDNA project(desktop)/Analysis/EggSlick/dada2_output"

declare -A DB_MAP=(
  [CoralITS2]="/home/leechuen/coral_project/crabs_database/cnidaria_its2.sintax.fasta"
  [CoralITS2_acro]="/home/leechuen/coral_project/crabs_database/cnidaria_its2.sintax.fasta"
  [12S_Scle]="/home/leechuen/coral_project/crabs_database/scleractinia_12s.sintax.fasta"
)

VSEARCH_BIN="/home/leechuen/miniforge3/envs/crabs_git/bin/vsearch"

if [ $# -gt 0 ]; then
  MARKERS=("$@")
else
  MARKERS=("CoralITS2" "CoralITS2_acro" "12S_Scle")
fi

THREADS=4
SINTAX_CUTOFF=0.8
GLOBAL_MIN_ID=0.80

if [ ! -x "$VSEARCH_BIN" ]; then
  if [ -f "$HOME/miniforge3/etc/profile.d/conda.sh" ]; then
    # shellcheck disable=SC1091
    source "$HOME/miniforge3/etc/profile.d/conda.sh"
    conda activate crabs_git
    VSEARCH_BIN="$(command -v vsearch)"
  else
    echo "ERROR: vsearch not found in crabs_git environment." >&2
    exit 1
  fi
fi

echo "Using vsearch: $VSEARCH_BIN"
"$VSEARCH_BIN" --version | head -n 1

for marker in "${MARKERS[@]}"; do
  DB_FASTA="${DB_MAP[$marker]:-}"
  if [ -z "$DB_FASTA" ] || [ ! -f "$DB_FASTA" ]; then
    echo "ERROR: Reference database not found for $marker: $DB_FASTA" >&2
    exit 1
  fi

  win_marker_dir="$WIN_DADA2_DIR/$marker"
  wsl_marker_dir="$WSL_DADA2_DIR/$marker"
  fasta_name="${marker}_LULU_curated_ASVs.fa"

  if [ ! -f "$win_marker_dir/$fasta_name" ]; then
    echo "ERROR: Missing curated FASTA: $win_marker_dir/$fasta_name" >&2
    exit 1
  fi

  mkdir -p "$wsl_marker_dir"

  echo ""
  echo "============================================================"
  echo "Marker:   $marker"
  echo "Database: $DB_FASTA ($(grep -c '^>' "$DB_FASTA") reference sequences)"
  echo "============================================================"

  echo "[1/4] Copying $fasta_name from Windows to WSL..."
  rsync -av "$win_marker_dir/$fasta_name" "$wsl_marker_dir/$fasta_name"
  sed -i 's/\r$//' "$wsl_marker_dir/$fasta_name"

  sintax_out="$wsl_marker_dir/${marker}_vsearch_sintax.tsv"
  global_out="$wsl_marker_dir/${marker}_vsearch_usearch_global.tsv"
  global_raw="$wsl_marker_dir/.${marker}_vsearch_usearch_global.raw.tsv"

  echo "[2/4] Running vsearch --sintax (cutoff=$SINTAX_CUTOFF, strand=both)..."
  "$VSEARCH_BIN" --sintax "$wsl_marker_dir/$fasta_name" \
                 --db "$DB_FASTA" \
                 --tabbedout "$sintax_out" \
                 --sintax_cutoff "$SINTAX_CUTOFF" \
                 --strand both \
                 --threads "$THREADS"

  echo "[3/4] Running vsearch --usearch_global (id>=$GLOBAL_MIN_ID, strand=both, top hit)..."
  "$VSEARCH_BIN" --usearch_global "$wsl_marker_dir/$fasta_name" \
                 --db "$DB_FASTA" \
                 --id "$GLOBAL_MIN_ID" \
                 --strand both \
                 --maxaccepts 1 \
                 --maxrejects 32 \
                 --userout "$global_raw" \
                 --userfields query+target+id+alnlen+mism+gaps+qcov+tcov \
                 --threads "$THREADS"

  # Add clean TSV header to usearch_global output
  {
    printf "query\ttarget\tpident\talnlen\tmism\tgaps\tqcov\ttcov\n"
    cat "$global_raw"
  } > "$global_out"
  rm -f "$global_raw"

  n_asvs=$(grep -c '^>' "$wsl_marker_dir/$fasta_name")
  n_sintax_assigned=$(awk -F'\t' '$4 != "" {c++} END {print c+0}' "$sintax_out")
  n_global_hits=$(($(wc -l < "$global_out") - 1))

  echo "Summary for $marker ($n_asvs curated ASVs):"
  echo "  - SINTAX assigned (>= ${SINTAX_CUTOFF} at >=1 rank): $n_sintax_assigned / $n_asvs"
  echo "  - usearch_global hits (>= ${GLOBAL_MIN_ID} id):      $n_global_hits / $n_asvs"

  echo "[4/4] Rsyncing taxonomy results back to Windows..."
  rsync -av "$sintax_out" "$global_out" "$win_marker_dir/"
done

echo ""
echo "All vsearch taxonomy assignments completed and synced to Windows!"
