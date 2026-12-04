# fintech_ledger_dbt

Production **dbt Core + Snowflake** analytics repository demonstrating multi-currency **fintech transactions & double-entry ledger reconciliation**, automated **public REST API ingestion** (`hugues31/duckpad` repository telemetry & **Frankfurter v2** central bank FX rates), **SQLFluff** code quality enforcement, and **GitHub Actions CI/CD** with ephemeral pull-request schemas.

---

## Architecture Overview

1. **Public API Ingestion (`ingestion/ingest_public_api.py`)**
   - Extracts live multi-currency exchange reference rates from `https://api.frankfurter.dev/v2/rates?base=USD` (no API key required).
   - Extracts live open-source repository telemetry from `https://api.github.com/repos/hugues31/duckpad` (metadata, recursive tree, recent commits).
   - Loads normalized payloads into Snowflake `FINTECH_DW_PROD.RAW` via `snowflake-connector-python` using RSA key-pair authentication.
2. **dbt Transformation Layers**
   - **Staging (`models/staging/`)**: Standardized Snowflake views with explicit casting, UTC timestamp normalization, and source freshness SLAs.
   - **Intermediate (`models/intermediate/`)**: Double-entry debit/credit journal postings and FX USD conversion.
   - **Marts (`models/marts/`)**: Production tables (`fct_ledger_reconciliation`, `fct_daily_settlement_summary`, `fct_duckpad_repo_metrics`).
3. **Data Integrity & Code Quality Gates**
   - **SQLFluff (`.sqlfluff`)**: Snowflake dialect + dbt templater lint gate executed before Snowflake compute is provisioned.
   - **dbt Tests (`tests/` + schema YAML)**: Enforces primary keys, referential integrity, accepted reconciliation statuses, and singular accounting assertions (`SUM(debit_usd) = SUM(credit_usd)`).
4. **GitHub Actions CI/CD (`.github/workflows/`)**
   - **Pull Request CI**: Lints SQL with SQLFluff, provisions an ephemeral `CI_PR_<number>` schema in Snowflake, and runs `dbt seed`, `dbt run`, and `dbt test`.
   - **PR Cleanup**: Automatically drops `CI_PR_<number>` in Snowflake when the pull request closes or merges.
   - **Main Deployment**: Runs SQLFluff, ingests fresh public API records, checks source freshness, and executes `dbt build --target prod`.

---

## Local Setup Instructions

### 1. Prerequisites
- Python 3.11+ and `pip`
- Git & OpenSSL (for Snowflake RSA key-pair setup)
- A Snowflake account with permissions to execute `scripts/snowflake_setup.sql`

### 2. Clone & Create Virtual Environment
```bash
git clone https://github.com/<your-org>/fintech_ledger_dbt.git
cd fintech_ledger_dbt

python3.11 -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

pip install --upgrade pip
pip install -r requirements.txt
dbt deps --profiles-dir .
```

### 3. Generate Snowflake RSA Key-Pair
Snowflake key-pair authentication replaces static passwords with encrypted PKCS#8 keys:

```bash
mkdir -p ~/.ssh/snowflake
openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out ~/.ssh/snowflake/dbt_rsa_key.p8
openssl rsa -in ~/.ssh/snowflake/dbt_rsa_key.p8 -pubout -out ~/.ssh/snowflake/dbt_rsa_key.pub
chmod 600 ~/.ssh/snowflake/dbt_rsa_key.p8
```

Extract the single-line public key (removing header/footer lines) and run `scripts/snowflake_setup.sql` in a Snowflake worksheet to provision `FINTECH_DW_PROD`, `FINTECH_DW_CI`, `TRANSFORMER_WH`, and `DBT_CI_ROLE`.

### 4. Configure Local `profiles.yml`
Copy the example profile to your home dbt directory:

```bash
mkdir -p ~/.dbt
cp profiles.yml.example ~/.dbt/profiles.yml
```

Export your local Snowflake environment variables (never commit private keys or `.env` files):

```bash
export SNOWFLAKE_ACCOUNT="<orgname>-<account_name>"
export SNOWFLAKE_USER="DBT_CI_USER"
export SNOWFLAKE_ROLE="DBT_CI_ROLE"
export SNOWFLAKE_WAREHOUSE="TRANSFORMER_WH"
export SNOWFLAKE_DATABASE="FINTECH_DW_DEV"
export DBT_SNOWFLAKE_PRIVATE_KEY_PATH="$HOME/.ssh/snowflake/dbt_rsa_key.p8"
export DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE="<your-passphrase>"
```

Verify connectivity:
```bash
dbt debug
```

### 5. Run Local Ingestion, dbt & SQLFluff
```bash
# 1. Lint SQL before running transformations
sqlfluff lint models/ tests/

# 2. Ingest live public API datasets into Snowflake RAW (optional if using seeds first)
python ingestion/ingest_public_api.py --target-db FINTECH_DW_DEV

# 3. Seed sample fintech ledger data & run models + tests
dbt seed
dbt build
```

---

## GitHub Secrets Setup (CI/CD)

Add the following secrets under **Settings -> Secrets and variables -> Actions** in your GitHub repository:

| GitHub Secret Name | Description | Example |
| --- | --- | --- |
| `SNOWFLAKE_ACCOUNT` | Snowflake account identifier | `ab12345.us-east-1` |
| `SNOWFLAKE_USER` | Service user configured with RSA public key | `DBT_CI_USER` |
| `SNOWFLAKE_ROLE` | Least-privilege dbt execution role | `DBT_CI_ROLE` |
| `SNOWFLAKE_WAREHOUSE` | Compute warehouse for CI/CD runs | `TRANSFORMER_WH` |
| `SNOWFLAKE_DATABASE` | Target database prefix (`_CI` / `_PROD`) | `FINTECH_DW` |
| `SNOWFLAKE_PRIVATE_KEY` | Full PEM contents of `dbt_rsa_key.p8` | `-----BEGIN ENCRYPTED PRIVATE KEY-----...` |
| `SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` | Passphrase protecting `dbt_rsa_key.p8` | `(secret passphrase)` |

---

## Automated CI/CD Workflows

- **`.github/workflows/dbt_pr_ci.yml`**: Triggered on every Pull Request to `main`. Runs `sqlfluff lint` first as a fast-fail gate, then writes the RSA private key to a `chmod 600` temporary file, runs `dbt seed`, `dbt run`, and `dbt test` in `FINTECH_DW_CI.CI_PR_<number>`, and shreds the key in `if: always()`.
- **`.github/workflows/dbt_pr_cleanup.yml`**: Triggered when a PR is closed or merged. Drops the ephemeral `CI_PR_<number>` schema so Snowflake stays clean.
- **`.github/workflows/dbt_prod_deploy.yml`**: Triggered on pushes to `main`. Lints SQL, ingests fresh public FX & repository records, checks source freshness, runs `dbt build --target prod`, and uploads `dbt docs` artifacts.
