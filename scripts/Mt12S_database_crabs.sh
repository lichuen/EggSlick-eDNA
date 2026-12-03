#!/usr/bin/env bash
# ============================================================
# Build a scleractinian coral mitochondrial 12S reference DB
# Using CRABS (v1.14.0)
#
# Reference sources:
#   1. Hisata et al. (2025) specimen-derived coral accessions
#   2. NCBI mitochondrial Scleractinia records
#
# Note: MIDORI2 download via CRABS is skipped because
# reference-midori.info migrated downloads to Zenodo (404 on
# legacy URLs), and NCBI GenBank mitochondrial Scleractinia
# already provides the upstream records.
#
# Excludes environmental eDNA-derived reference records.
# Retains unique haplotypes within each species.
# ============================================================

set -Eeuo pipefail

# ----------------------------
# USER SETTINGS
# ----------------------------

PROJECT="Coral12S"
THREADS=4
NCBI_EMAIL="lichuen1992@as.edu.tw"

# Output working directory and final SINTAX copy
DB_ROOT="/home/leechuen/coral_project/crabs_database"
WORKDIR="${DB_ROOT}/coral_12s_crabs_work"
FINAL_SINTAX_COPY="${DB_ROOT}/scleractinia_12s.sintax.fasta"

# Reuse existing NCBI taxonomy dump if available (saves ~14 GB download)
EXISTING_TAX_DIR="${DB_ROOT}/cnidaria_its2_crabs_work"

# Primers (12S_Scle), both written 5' -> 3'
FORWARD="CCAGCMGACGCGGTRANACTTA"
REVERSE="AAWTTGACGACGGCCATGC"

# Maximum primer mismatches
MISMATCH=4

# Broad provisional amplicon length range.
# Adjust after checking the actual amplified region.
MIN_LENGTH=250
MAX_LENGTH=600

# Taxonomic ranks
RANKS="superkingdom;phylum;class;order;family;genus;species"

# ----------------------------
# ACTIVATE CONDA ENVIRONMENT
# ----------------------------

if ! command -v crabs >/dev/null 2>&1; then
    if [[ -f "$HOME/miniforge3/etc/profile.d/conda.sh" ]]; then
        # shellcheck disable=SC1091
        source "$HOME/miniforge3/etc/profile.d/conda.sh"
        conda activate crabs_git
    fi
fi

# ----------------------------
# DIRECTORIES & LOGGING
# ----------------------------

mkdir -p "$WORKDIR"
cd "$WORKDIR"

mkdir -p \
    raw \
    taxonomy \
    imported \
    processed \
    final \
    logs \
    figures

LOG="logs/${PROJECT}_build_$(date +%Y%m%d_%H%M%S).log"

exec > >(tee -a "$LOG") 2>&1

echo "=================================================="
echo "Starting ${PROJECT} reference database workflow"
echo "Date:    $(date)"
echo "Workdir: ${WORKDIR}"
echo "=================================================="

# ----------------------------
# CHECK DEPENDENCIES
# ----------------------------

for cmd in crabs efetch esearch makeblastdb awk sed grep sort wc; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "ERROR: Required command not found: $cmd"
        exit 1
    fi
done

if [[ -z "$NCBI_EMAIL" || "$NCBI_EMAIL" == "YOUR_EMAIL@example.com" ]]; then
    echo "ERROR: Please set NCBI_EMAIL in the script."
    exit 1
fi

# ----------------------------
# HISATA ET AL. (2025)
# SPECIMEN-DERIVED ACCESSIONS
# ----------------------------

cat > raw/hisata_accessions.txt <<'EOF'
LC792538
LC792539
LC863351
LC863352
LC863355
LC851791
LC849181
LC836041
LC851788
LC851786
LC836046
LC851787
LC836047
LC818211
LC818212
LC818213
LC818214
LC851790
LC836049
LC836048
LC836042
LC851061
LC818210
LC863350
LC863353
LC863354
LC863349
LC851062
LC863348
LC851063
LC836045
LC836043
LC851064
LC836044
LC851789
EOF

echo "Downloading Hisata specimen-derived sequences..."

: > raw/hisata_specimen.fasta

while read -r accession; do
    [[ -z "$accession" ]] && continue

    echo "Downloading ${accession}"

    efetch \
        -db nucleotide \
        -id "$accession" \
        -format fasta \
        >> raw/hisata_specimen.fasta

    sleep 0.4

done < raw/hisata_accessions.txt

HISATA_COUNT=$(grep -c '^>' raw/hisata_specimen.fasta || true)
echo "Downloaded ${HISATA_COUNT} Hisata specimen sequences."

# ----------------------------
# NCBI TAXONOMY (REUSE OR DOWNLOAD)
# ----------------------------

if [[ -f "${EXISTING_TAX_DIR}/names.dmp" && -f "${EXISTING_TAX_DIR}/nodes.dmp" && -f "${EXISTING_TAX_DIR}/nucl_gb.accession2taxid" ]]; then
    echo "Reusing existing NCBI taxonomy files from ${EXISTING_TAX_DIR}..."
    ln -sf "${EXISTING_TAX_DIR}/names.dmp" taxonomy/names.dmp
    ln -sf "${EXISTING_TAX_DIR}/nodes.dmp" taxonomy/nodes.dmp
    ln -sf "${EXISTING_TAX_DIR}/nucl_gb.accession2taxid" taxonomy/nucl_gb.accession2taxid
elif [[ -f "taxonomy/names.dmp" && -f "taxonomy/nodes.dmp" && -f "taxonomy/nucl_gb.accession2taxid" ]]; then
    echo "Found existing taxonomy files in taxonomy/; skipping download."
else
    echo "Downloading NCBI taxonomy files..."
    crabs --download-taxonomy \
        --output taxonomy/
fi

# ----------------------------
# DOWNLOAD NCBI MITOCHONDRIAL
# SCLERACTINIA REFERENCES
# ----------------------------

echo "Downloading NCBI mitochondrial Scleractinia records..."

crabs --download-ncbi \
    --query 'Scleractinia[Organism] AND mitochondrion[filter] AND ("100"[SLEN] : "25000"[SLEN])' \
    --database nucleotide \
    --email "$NCBI_EMAIL" \
    --output raw/ncbi_scleractinia.fasta

# ----------------------------
# IMPORT HISATA ACCESSIONS
# ----------------------------

echo "Importing Hisata specimen-derived sequences..."

crabs --import \
    --import-format ncbi \
    --input raw/hisata_specimen.fasta \
    --names taxonomy/names.dmp \
    --nodes taxonomy/nodes.dmp \
    --acc2tax taxonomy/nucl_gb.accession2taxid \
    --ranks "$RANKS" \
    --output imported/hisata.txt

# ----------------------------
# IMPORT NCBI
# ----------------------------

echo "Importing NCBI records..."

crabs --import \
    --import-format ncbi \
    --input raw/ncbi_scleractinia.fasta \
    --names taxonomy/names.dmp \
    --nodes taxonomy/nodes.dmp \
    --acc2tax taxonomy/nucl_gb.accession2taxid \
    --ranks "$RANKS" \
    --output imported/ncbi.txt

# ----------------------------
# MERGE DATABASES
# ----------------------------

echo "Merging reference databases..."

crabs --merge \
    --input "imported/hisata.txt;imported/ncbi.txt" \
    --uniq \
    --output processed/merged.txt

# ----------------------------
# SUBSET SCLERACTINIA
# ----------------------------

echo "Selecting Scleractinia..."

crabs --subset \
    --input processed/merged.txt \
    --include 'Scleractinia' \
    --output processed/scleractinia.txt

# ----------------------------
# FILTER ENVIRONMENTAL RECORDS
# ----------------------------

echo "Filtering records annotated as environmental..."

crabs --filter \
    --input processed/scleractinia.txt \
    --output processed/scleractinia_no_environmental.txt \
    --environmental

# ----------------------------
# DEREPLICATE BEFORE PCR
# ----------------------------

echo "Removing redundant records while retaining species-level variants..."

crabs --dereplicate \
    --input processed/scleractinia_no_environmental.txt \
    --dereplication-method unique_species \
    --output processed/scleractinia_dereplicated.txt

# ----------------------------
# CALCULATE BUFFER SIZE
# ----------------------------

echo "Calculating sequence buffer size..."

LONGEST=$(awk '
    /^>/ {
        if (length(seq) > max) max = length(seq)
        seq = ""
        next
    }
    {
        seq = seq $0
    }
    END {
        if (length(seq) > max) max = length(seq)
        print max
    }
' raw/ncbi_scleractinia.fasta)

if [[ -z "$LONGEST" || "$LONGEST" -lt 1 ]]; then
    LONGEST=25000
fi

BUFFER_SIZE=$((LONGEST * 2))

echo "Longest sequence: ${LONGEST} bp"
echo "Buffer size: ${BUFFER_SIZE}"

# ----------------------------
# IN-SILICO PCR
# ----------------------------

echo "Running in-silico PCR..."

crabs --in-silico-pcr \
    --input processed/scleractinia_dereplicated.txt \
    --output processed/insilico_pcr.txt \
    --untrimmed processed/untrimmed.txt \
    --forward "$FORWARD" \
    --reverse "$REVERSE" \
    --mismatch "$MISMATCH" \
    --threads "$THREADS" \
    --buffer-size "$BUFFER_SIZE"

# ----------------------------
# PAIRWISE GLOBAL ALIGNMENT
# ----------------------------

echo "Running pairwise global alignment..."

crabs --pairwise-global-alignment \
    --input processed/scleractinia_dereplicated.txt \
    --amplicons processed/insilico_pcr.txt \
    --output processed/pairwise_aligned.txt \
    --forward "$FORWARD" \
    --reverse "$REVERSE" \
    --size-select 25000 \
    --percent-identity 0.95 \
    --coverage 95 \
    --threads "$THREADS"

# ----------------------------
# MERGE AMPLICON CANDIDATES
# ----------------------------

echo "Merging in-silico PCR and alignment results..."

crabs --merge \
    --input "processed/insilico_pcr.txt;processed/pairwise_aligned.txt" \
    --uniq \
    --output processed/combined_amplicons.txt

# ----------------------------
# FINAL FILTERING
# ----------------------------

echo "Filtering final amplicon database..."

crabs --filter \
    --input processed/combined_amplicons.txt \
    --output processed/filtered_amplicons.txt \
    --minimum-length "$MIN_LENGTH" \
    --maximum-length "$MAX_LENGTH" \
    --maximum-n 1 \
    --environmental

# ----------------------------
# FINAL DEREPLICATION
# ----------------------------

echo "Retaining unique haplotypes within species..."

crabs --dereplicate \
    --input processed/filtered_amplicons.txt \
    --dereplication-method unique_species \
    --output final/scleractinia_12S_reference.txt

# ----------------------------
# EXPORT SINTAX FASTA
# ----------------------------

echo "Exporting SINTAX FASTA..."

crabs --export \
    --input final/scleractinia_12S_reference.txt \
    --output final/scleractinia_12S_sintax.fasta \
    --export-format sintax

cp -f final/scleractinia_12S_sintax.fasta "$FINAL_SINTAX_COPY"

# ----------------------------
# EXPORT BLAST DATABASE FILES
# ----------------------------

echo "Exporting BLAST taxonomy database..."

crabs --export \
    --input final/scleractinia_12S_reference.txt \
    --output final/BLAST_DB \
    --export-format blast-tax

# ----------------------------
# FIGURES (family-level grouping: --tax-level 4)
# ----------------------------

echo "Generating taxonomic diversity figure..."

crabs --diversity-figure \
    --input final/scleractinia_12S_reference.txt \
    --output figures/taxonomic_diversity.png \
    --tax-level 4

echo "Generating amplicon length figure..."

crabs --amplicon-length-figure \
    --input final/scleractinia_12S_reference.txt \
    --output figures/amplicon_length.png \
    --tax-level 4

echo "Generating amplification efficiency figure..."

crabs --amplification-efficiency-figure \
    --input processed/scleractinia_dereplicated.txt \
    --amplicons final/scleractinia_12S_reference.txt \
    --forward "$FORWARD" \
    --reverse "$REVERSE" \
    --output figures/amplification_efficiency.png \
    --tax-group Scleractinia

# ----------------------------
# SUMMARY
# ----------------------------

echo
echo "=================================================="
echo "WORKFLOW COMPLETED"
echo "=================================================="
echo "Final CRABS database: ${WORKDIR}/final/scleractinia_12S_reference.txt"
echo "SINTAX FASTA:         ${WORKDIR}/final/scleractinia_12S_sintax.fasta"
echo "SINTAX FASTA (root):  ${FINAL_SINTAX_COPY}"
echo "BLAST output:         ${WORKDIR}/final/BLAST_DB"
echo "Figures:              ${WORKDIR}/figures/"
echo "Log:                  ${WORKDIR}/${LOG}"
echo "Finished: $(date)"
