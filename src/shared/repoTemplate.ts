export interface RepoConfig {
  projectName: string;
  snowflakeDatabasePrefix: string;
  snowflakeWarehouse: string;
  snowflakeRole: string;
  pythonVersion: string;
}

export type RepoFileCategory =
  | 'Docs'
  | 'GitHub Actions'
  | 'SQLFluff'
  | 'Ingestion'
  | 'dbt Core'
  | 'Models & Tests'
  | 'Scripts & Seeds';

export interface RepoFile {
  path: string;
  category: RepoFileCategory;
  language: 'markdown' | 'yaml' | 'sql' | 'python' | 'bash' | 'csv' | 'ini' | 'text';
  description: string;
  content: string;
}

export const DEFAULT_REPO_CONFIG: RepoConfig = {
  projectName: 'fintech_ledger_dbt',
  snowflakeDatabasePrefix: 'FINTECH_DW',
  snowflakeWarehouse: 'TRANSFORMER_WH',
  snowflakeRole: 'DBT_CI_ROLE',
  pythonVersion: '3.11',
};

export function sanitizeIdentifier(input: string, fallback: string): string {
  const cleaned = input.trim().replace(/[^a-zA-Z0-9_]/g, '_');
  return cleaned.length > 0 ? cleaned : fallback;
}

export function buildRepoFiles(rawConfig: RepoConfig): RepoFile[] {
  const projectName = sanitizeIdentifier(rawConfig.projectName, 'fintech_ledger_dbt').toLowerCase();
  const dbPrefix = sanitizeIdentifier(rawConfig.snowflakeDatabasePrefix, 'FINTECH_DW').toUpperCase();
  const warehouse = sanitizeIdentifier(rawConfig.snowflakeWarehouse, 'TRANSFORMER_WH').toUpperCase();
  const role = sanitizeIdentifier(rawConfig.snowflakeRole, 'DBT_CI_ROLE').toUpperCase();
  const pyVersion = rawConfig.pythonVersion.trim() || '3.11';

  const files: RepoFile[] = [
    {
      path: 'README.md',
      category: 'Docs',
      language: 'markdown',
      description: 'Local setup, Snowflake RSA key-pair configuration, SQLFluff linting, and CI/CD guide.',
      content: `# ${projectName}

Production **dbt Core + Snowflake** analytics repository demonstrating multi-currency **fintech transactions & double-entry ledger reconciliation**, automated **public REST API ingestion** (\`hugues31/duckpad\` repository telemetry & **Frankfurter v2** central bank FX rates), **SQLFluff** code quality enforcement, and **GitHub Actions CI/CD** with ephemeral pull-request schemas.

---

## Architecture Overview

1. **Public API Ingestion (\`ingestion/ingest_public_api.py\`)**
   - Extracts live multi-currency exchange reference rates from \`https://api.frankfurter.dev/v2/rates?base=USD\` (no API key required).
   - Extracts live open-source repository telemetry from \`https://api.github.com/repos/hugues31/duckpad\` (metadata, recursive tree, recent commits).
   - Loads normalized payloads into Snowflake \`${dbPrefix}_PROD.RAW\` via \`snowflake-connector-python\` using RSA key-pair authentication.
2. **dbt Transformation Layers**
   - **Staging (\`models/staging/\`)**: Standardized Snowflake views with explicit casting, UTC timestamp normalization, and source freshness SLAs.
   - **Intermediate (\`models/intermediate/\`)**: Double-entry debit/credit journal postings and FX USD conversion.
   - **Marts (\`models/marts/\`)**: Production tables (\`fct_ledger_reconciliation\`, \`fct_daily_settlement_summary\`, \`fct_duckpad_repo_metrics\`).
3. **Data Integrity & Code Quality Gates**
   - **SQLFluff (\`.sqlfluff\`)**: Snowflake dialect + dbt templater lint gate executed before Snowflake compute is provisioned.
   - **dbt Tests (\`tests/\` + schema YAML)**: Enforces primary keys, referential integrity, accepted reconciliation statuses, and singular accounting assertions (\`SUM(debit_usd) = SUM(credit_usd)\`).
4. **GitHub Actions CI/CD (\`.github/workflows/\`)**
   - **Pull Request CI**: Lints SQL with SQLFluff, provisions an ephemeral \`CI_PR_<number>\` schema in Snowflake, and runs \`dbt seed\`, \`dbt run\`, and \`dbt test\`.
   - **PR Cleanup**: Automatically drops \`CI_PR_<number>\` in Snowflake when the pull request closes or merges.
   - **Main Deployment**: Runs SQLFluff, ingests fresh public API records, checks source freshness, and executes \`dbt build --target prod\`.

---

## Local Setup Instructions

### 1. Prerequisites
- Python ${pyVersion}+ and \`pip\`
- Git & OpenSSL (for Snowflake RSA key-pair setup)
- A Snowflake account with permissions to execute \`scripts/snowflake_setup.sql\`

### 2. Clone & Create Virtual Environment
\`\`\`bash
git clone https://github.com/<your-org>/${projectName}.git
cd ${projectName}

python${pyVersion} -m venv .venv
source .venv/bin/activate  # On Windows: .venv\\Scripts\\activate

pip install --upgrade pip
pip install -r requirements.txt
dbt deps --profiles-dir .
\`\`\`

### 3. Generate Snowflake RSA Key-Pair
Snowflake key-pair authentication replaces static passwords with encrypted PKCS#8 keys:

\`\`\`bash
mkdir -p ~/.ssh/snowflake
openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out ~/.ssh/snowflake/dbt_rsa_key.p8
openssl rsa -in ~/.ssh/snowflake/dbt_rsa_key.p8 -pubout -out ~/.ssh/snowflake/dbt_rsa_key.pub
chmod 600 ~/.ssh/snowflake/dbt_rsa_key.p8
\`\`\`

Extract the single-line public key (removing header/footer lines) and run \`scripts/snowflake_setup.sql\` in a Snowflake worksheet to provision \`${dbPrefix}_PROD\`, \`${dbPrefix}_CI\`, \`${warehouse}\`, and \`${role}\`.

### 4. Configure Local \`profiles.yml\`
Copy the example profile to your home dbt directory:

\`\`\`bash
mkdir -p ~/.dbt
cp profiles.yml.example ~/.dbt/profiles.yml
\`\`\`

Export your local Snowflake environment variables (never commit private keys or \`.env\` files):

\`\`\`bash
export SNOWFLAKE_ACCOUNT="<orgname>-<account_name>"
export SNOWFLAKE_USER="DBT_CI_USER"
export SNOWFLAKE_ROLE="${role}"
export SNOWFLAKE_WAREHOUSE="${warehouse}"
export SNOWFLAKE_DATABASE="${dbPrefix}_DEV"
export DBT_SNOWFLAKE_PRIVATE_KEY_PATH="$HOME/.ssh/snowflake/dbt_rsa_key.p8"
export DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE="<your-passphrase>"
\`\`\`

Verify connectivity:
\`\`\`bash
dbt debug
\`\`\`

### 5. Run Local Ingestion, dbt & SQLFluff
\`\`\`bash
# 1. Lint SQL before running transformations
sqlfluff lint models/ tests/

# 2. Ingest live public API datasets into Snowflake RAW (optional if using seeds first)
python ingestion/ingest_public_api.py --target-db ${dbPrefix}_DEV

# 3. Seed sample fintech ledger data & run models + tests
dbt seed
dbt build
\`\`\`

---

## GitHub Secrets Setup (CI/CD)

Add the following secrets under **Settings -> Secrets and variables -> Actions** in your GitHub repository:

| GitHub Secret Name | Description | Example |
| --- | --- | --- |
| \`SNOWFLAKE_ACCOUNT\` | Snowflake account identifier | \`ab12345.us-east-1\` |
| \`SNOWFLAKE_USER\` | Service user configured with RSA public key | \`DBT_CI_USER\` |
| \`SNOWFLAKE_ROLE\` | Least-privilege dbt execution role | \`${role}\` |
| \`SNOWFLAKE_WAREHOUSE\` | Compute warehouse for CI/CD runs | \`${warehouse}\` |
| \`SNOWFLAKE_DATABASE\` | Target database prefix (\`_CI\` / \`_PROD\`) | \`${dbPrefix}\` |
| \`SNOWFLAKE_PRIVATE_KEY\` | Full PEM contents of \`dbt_rsa_key.p8\` | \`-----BEGIN ENCRYPTED PRIVATE KEY-----...\` |
| \`SNOWFLAKE_PRIVATE_KEY_PASSPHRASE\` | Passphrase protecting \`dbt_rsa_key.p8\` | \`(secret passphrase)\` |

---

## Automated CI/CD Workflows

- **\`.github/workflows/dbt_pr_ci.yml\`**: Triggered on every Pull Request to \`main\`. Runs \`sqlfluff lint\` first as a fast-fail gate, then writes the RSA private key to a \`chmod 600\` temporary file, runs \`dbt seed\`, \`dbt run\`, and \`dbt test\` in \`${dbPrefix}_CI.CI_PR_<number>\`, and shreds the key in \`if: always()\`.
- **\`.github/workflows/dbt_pr_cleanup.yml\`**: Triggered when a PR is closed or merged. Drops the ephemeral \`CI_PR_<number>\` schema so Snowflake stays clean.
- **\`.github/workflows/dbt_prod_deploy.yml\`**: Triggered on pushes to \`main\`. Lints SQL, ingests fresh public FX & repository records, checks source freshness, runs \`dbt build --target prod\`, and uploads \`dbt docs\` artifacts.
`,
    },
    {
      path: '.gitignore',
      category: 'Docs',
      language: 'text',
      description: 'Ignore dbt build artifacts, virtualenvs, and private key files.',
      content: `# dbt artifacts
target/
dbt_packages/
logs/
.user.yml

# Python
.venv/
__pycache__/
*.py[cod]
.pytest_cache/

# Secrets & keys (NEVER commit Snowflake keys)
.env
*.pem
*.p8
*.pub
profiles.yml

# OS & editor
.DS_Store
.vscode/
.idea/
`,
    },
    {
      path: 'requirements.txt',
      category: 'Ingestion',
      language: 'text',
      description: 'Pinned dbt-snowflake, SQLFluff dbt templater, and Snowflake connector dependencies.',
      content: `dbt-core>=1.8.0,<1.10.0
dbt-snowflake>=1.8.0,<1.10.0
sqlfluff>=3.2.0,<4.0.0
sqlfluff-templater-dbt>=3.2.0,<4.0.0
snowflake-connector-python>=3.12.0
cryptography>=43.0.0
requests>=2.32.0
`,
    },
    {
      path: '.sqlfluff',
      category: 'SQLFluff',
      language: 'ini',
      description: 'SQLFluff ruleset configured with Snowflake dialect and dbt templater.',
      content: `[sqlfluff]
dialect = snowflake
templater = dbt
max_line_length = 100
sql_file_exts = .sql
exclude_rules = AM04,ST06

[sqlfluff:templater:dbt]
project_dir = .
profiles_dir = ./ci_profiles
profile = ${projectName}
target = ci

[sqlfluff:indentation]
indent_unit = space
tab_space_size = 4
indented_joins = false
indented_ctes = false

[sqlfluff:rules:capitalisation.keywords]
capitalisation_policy = lower

[sqlfluff:rules:capitalisation.identifiers]
extended_capitalisation_policy = lower

[sqlfluff:rules:capitalisation.functions]
extended_capitalisation_policy = lower

[sqlfluff:rules:capitalisation.literals]
capitalisation_policy = lower

[sqlfluff:layout:type:comma]
line_position = trailing
`,
    },
    {
      path: '.sqlfluffignore',
      category: 'SQLFluff',
      language: 'text',
      description: 'Directories excluded from SQLFluff linting.',
      content: `target/
dbt_packages/
logs/
macros/
`,
    },
    {
      path: 'dbt_project.yml',
      category: 'dbt Core',
      language: 'yaml',
      description: 'Core dbt project configuration defining layers, schemas, and materializations.',
      content: `name: '${projectName}'
version: '1.0.0'
config-version: 2

profile: '${projectName}'

model-paths: ['models']
analysis-paths: ['analyses']
test-paths: ['tests']
seed-paths: ['seeds']
macro-paths: ['macros']
snapshot-paths: ['snapshots']

clean-targets:
  - 'target'
  - 'dbt_packages'

vars:
  fx_base_currency: 'USD'
  reconciliation_tolerance_usd: 0.05

models:
  ${projectName}:
    staging:
      +materialized: view
      +schema: staging
    intermediate:
      +materialized: view
      +schema: intermediate
    marts:
      +materialized: table
      +schema: marts

seeds:
  ${projectName}:
    +schema: raw
    +quote_columns: false
`,
    },
    {
      path: 'packages.yml',
      category: 'dbt Core',
      language: 'yaml',
      description: 'dbt package dependencies including dbt_utils.',
      content: `packages:
  - package: dbt-labs/dbt_utils
    version: ['>=1.3.0', '<2.0.0']
`,
    },
    {
      path: 'profiles.yml.example',
      category: 'dbt Core',
      language: 'yaml',
      description: 'Local developer ~/.dbt/profiles.yml template using RSA key-pair auth.',
      content: `${projectName}:
  target: dev
  outputs:
    dev:
      type: snowflake
      account: "{{ env_var('SNOWFLAKE_ACCOUNT') }}"
      user: "{{ env_var('SNOWFLAKE_USER') }}"
      role: "{{ env_var('SNOWFLAKE_ROLE', '${role}') }}"
      warehouse: "{{ env_var('SNOWFLAKE_WAREHOUSE', '${warehouse}') }}"
      database: "{{ env_var('SNOWFLAKE_DATABASE', '${dbPrefix}_DEV') }}"
      schema: "DEV_{{ env_var('USER', 'ANALYTICS') | upper }}"
      private_key_path: "{{ env_var('DBT_SNOWFLAKE_PRIVATE_KEY_PATH') }}"
      private_key_passphrase: "{{ env_var('DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE', '') }}"
      threads: 4
      client_session_keep_alive: false
`,
    },
    {
      path: 'ci_profiles/profiles.yml',
      category: 'dbt Core',
      language: 'yaml',
      description: 'CI/CD profiles.yml reading all credentials securely from environment variables.',
      content: `${projectName}:
  target: ci
  outputs:
    ci:
      type: snowflake
      account: "{{ env_var('SNOWFLAKE_ACCOUNT', 'dummy_account') }}"
      user: "{{ env_var('SNOWFLAKE_USER', 'dummy_user') }}"
      role: "{{ env_var('SNOWFLAKE_ROLE', '${role}') }}"
      warehouse: "{{ env_var('SNOWFLAKE_WAREHOUSE', '${warehouse}') }}"
      database: "{{ env_var('SNOWFLAKE_DATABASE', '${dbPrefix}') }}_CI"
      schema: "{{ env_var('DBT_CI_SCHEMA', 'CI_DEFAULT') }}"
      private_key_path: "{{ env_var('DBT_SNOWFLAKE_PRIVATE_KEY_PATH', '/tmp/dbt_dummy.p8') }}"
      private_key_passphrase: "{{ env_var('DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE', '') }}"
      threads: 4
      client_session_keep_alive: false

    prod:
      type: snowflake
      account: "{{ env_var('SNOWFLAKE_ACCOUNT') }}"
      user: "{{ env_var('SNOWFLAKE_USER') }}"
      role: "{{ env_var('SNOWFLAKE_ROLE', '${role}') }}"
      warehouse: "{{ env_var('SNOWFLAKE_WAREHOUSE', '${warehouse}') }}"
      database: "{{ env_var('SNOWFLAKE_DATABASE', '${dbPrefix}') }}_PROD"
      schema: MARTS
      private_key_path: "{{ env_var('DBT_SNOWFLAKE_PRIVATE_KEY_PATH') }}"
      private_key_passphrase: "{{ env_var('DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE', '') }}"
      threads: 8
      client_session_keep_alive: false
`,
    },
    {
      path: '.github/workflows/dbt_pr_ci.yml',
      category: 'GitHub Actions',
      language: 'yaml',
      description: 'Automated PR workflow: SQLFluff quality gate + ephemeral Snowflake CI schema dbt run & test.',
      content: `name: dbt PR CI & SQLFluff

on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened]

concurrency:
  group: dbt-pr-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  sqlfluff-lint:
    name: SQLFluff Code Quality Gate
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python ${pyVersion}
        uses: actions/setup-python@v5
        with:
          python-version: '${pyVersion}'
          cache: 'pip'

      - name: Install dbt & SQLFluff
        run: |
          python -m pip install --upgrade pip
          pip install -r requirements.txt

      - name: Install dbt packages
        env:
          DBT_PROFILES_DIR: ./ci_profiles
        run: dbt deps

      - name: Run SQLFluff lint on models and tests
        env:
          DBT_PROFILES_DIR: ./ci_profiles
          DBT_CI_SCHEMA: CI_LINT
        run: sqlfluff lint models/ tests/ --processes 2

  dbt-ci-run-and-test:
    name: Snowflake Ephemeral CI (dbt run & test)
    needs: sqlfluff-lint
    runs-on: ubuntu-latest
    env:
      DBT_PROFILES_DIR: ./ci_profiles
      DBT_CI_SCHEMA: CI_PR_\${{ github.event.pull_request.number }}
      SNOWFLAKE_ACCOUNT: \${{ secrets.SNOWFLAKE_ACCOUNT }}
      SNOWFLAKE_USER: \${{ secrets.SNOWFLAKE_USER }}
      SNOWFLAKE_ROLE: \${{ secrets.SNOWFLAKE_ROLE }}
      SNOWFLAKE_WAREHOUSE: \${{ secrets.SNOWFLAKE_WAREHOUSE }}
      SNOWFLAKE_DATABASE: \${{ secrets.SNOWFLAKE_DATABASE }}
      DBT_SNOWFLAKE_PRIVATE_KEY_PATH: /tmp/snowflake_ci_key.p8
      DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE: \${{ secrets.SNOWFLAKE_PRIVATE_KEY_PASSPHRASE }}
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python ${pyVersion}
        uses: actions/setup-python@v5
        with:
          python-version: '${pyVersion}'
          cache: 'pip'

      - name: Install dependencies
        run: |
          python -m pip install --upgrade pip
          pip install -r requirements.txt

      - name: Materialize RSA private key from GitHub Secrets
        run: |
          printf '%s\n' "\${{ secrets.SNOWFLAKE_PRIVATE_KEY }}" > /tmp/snowflake_ci_key.p8
          chmod 600 /tmp/snowflake_ci_key.p8

      - name: Install dbt packages & verify Snowflake connection
        run: |
          dbt deps
          dbt debug --target ci

      - name: Ingest public API data into ephemeral CI schema
        run: |
          python ingestion/ingest_public_api.py \\
            --database "\${SNOWFLAKE_DATABASE}_CI" \\
            --schema "\${DBT_CI_SCHEMA}"

      - name: Run dbt seed, run, and test in ephemeral PR schema
        run: |
          dbt seed --target ci
          dbt run --target ci
          dbt test --target ci

      - name: Shred temporary RSA private key
        if: always()
        run: rm -f /tmp/snowflake_ci_key.p8
`,
    },
    {
      path: '.github/workflows/dbt_pr_cleanup.yml',
      category: 'GitHub Actions',
      language: 'yaml',
      description: 'Drops ephemeral CI_PR_<number> schema from Snowflake when a pull request closes.',
      content: `name: Ephemeral PR Schema Cleanup

on:
  pull_request:
    branches: [main]
    types: [closed]

jobs:
  drop-ephemeral-schema:
    name: Drop CI_PR Schema in Snowflake
    runs-on: ubuntu-latest
    env:
      DBT_PROFILES_DIR: ./ci_profiles
      DBT_CI_SCHEMA: CI_PR_\${{ github.event.pull_request.number }}
      SNOWFLAKE_ACCOUNT: \${{ secrets.SNOWFLAKE_ACCOUNT }}
      SNOWFLAKE_USER: \${{ secrets.SNOWFLAKE_USER }}
      SNOWFLAKE_ROLE: \${{ secrets.SNOWFLAKE_ROLE }}
      SNOWFLAKE_WAREHOUSE: \${{ secrets.SNOWFLAKE_WAREHOUSE }}
      SNOWFLAKE_DATABASE: \${{ secrets.SNOWFLAKE_DATABASE }}
      DBT_SNOWFLAKE_PRIVATE_KEY_PATH: /tmp/snowflake_cleanup_key.p8
      DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE: \${{ secrets.SNOWFLAKE_PRIVATE_KEY_PASSPHRASE }}
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python ${pyVersion}
        uses: actions/setup-python@v5
        with:
          python-version: '${pyVersion}'
          cache: 'pip'

      - name: Install dbt-snowflake
        run: pip install -r requirements.txt

      - name: Materialize RSA private key
        run: |
          printf '%s\n' "\${{ secrets.SNOWFLAKE_PRIVATE_KEY }}" > /tmp/snowflake_cleanup_key.p8
          chmod 600 /tmp/snowflake_cleanup_key.p8

      - name: Drop ephemeral PR schema
        run: |
          dbt deps
          dbt run-operation drop_pr_schema \\
            --target ci \\
            --args "{\\"schema_name\\": \\"\${DBT_CI_SCHEMA}\\"}"

      - name: Shred temporary RSA private key
        if: always()
        run: rm -f /tmp/snowflake_cleanup_key.p8
`,
    },
    {
      path: '.github/workflows/dbt_prod_deploy.yml',
      category: 'GitHub Actions',
      language: 'yaml',
      description: 'Main branch CD pipeline: SQLFluff gate, public API ingestion, source freshness, dbt build --target prod.',
      content: `name: dbt Production Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  sqlfluff-gate:
    name: SQLFluff Verification
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '${pyVersion}'
          cache: 'pip'
      - run: pip install -r requirements.txt
      - env:
          DBT_PROFILES_DIR: ./ci_profiles
          DBT_CI_SCHEMA: CI_LINT
        run: |
          dbt deps
          sqlfluff lint models/ tests/ --processes 2

  deploy-production:
    name: Production Ingestion & dbt Build
    needs: sqlfluff-gate
    runs-on: ubuntu-latest
    environment: production
    env:
      DBT_PROFILES_DIR: ./ci_profiles
      SNOWFLAKE_ACCOUNT: \${{ secrets.SNOWFLAKE_ACCOUNT }}
      SNOWFLAKE_USER: \${{ secrets.SNOWFLAKE_USER }}
      SNOWFLAKE_ROLE: \${{ secrets.SNOWFLAKE_ROLE }}
      SNOWFLAKE_WAREHOUSE: \${{ secrets.SNOWFLAKE_WAREHOUSE }}
      SNOWFLAKE_DATABASE: \${{ secrets.SNOWFLAKE_DATABASE }}
      DBT_SNOWFLAKE_PRIVATE_KEY_PATH: /tmp/snowflake_prod_key.p8
      DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE: \${{ secrets.SNOWFLAKE_PRIVATE_KEY_PASSPHRASE }}
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python ${pyVersion}
        uses: actions/setup-python@v5
        with:
          python-version: '${pyVersion}'
          cache: 'pip'

      - name: Install dependencies
        run: pip install -r requirements.txt

      - name: Materialize RSA private key
        run: |
          printf '%s\n' "\${{ secrets.SNOWFLAKE_PRIVATE_KEY }}" > /tmp/snowflake_prod_key.p8
          chmod 600 /tmp/snowflake_prod_key.p8

      - name: Ingest live public API feeds into Snowflake RAW
        run: |
          python ingestion/ingest_public_api.py \\
            --database "\${SNOWFLAKE_DATABASE}_PROD" \\
            --schema "RAW"

      - name: Run dbt deps, source freshness, and production build
        run: |
          dbt deps
          dbt source freshness --target prod
          dbt build --target prod

      - name: Generate dbt documentation artifact
        run: dbt docs generate --target prod

      - name: Upload dbt catalog & manifest
        uses: actions/upload-artifact@v4
        with:
          name: dbt-prod-docs
          path: |
            target/manifest.json
            target/catalog.json
            target/index.html

      - name: Shred temporary RSA private key
        if: always()
        run: rm -f /tmp/snowflake_prod_key.p8
`,
    },
    {
      path: 'ingestion/ingest_public_api.py',
      category: 'Ingestion',
      language: 'python',
      description: 'Extracts public API datasets (hugues31/duckpad GitHub API + Frankfurter v2 FX rates) into Snowflake RAW.',
      content: `"""Public API ingestion loader for Snowflake RAW tables.

Ingests:
  1. GitHub repository telemetry from https://api.github.com/repos/hugues31/duckpad
  2. Central bank FX reference rates from https://api.frankfurter.dev/v2/rates
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
from pathlib import Path
from typing import Any

import requests
import snowflake.connector
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import serialization


GITHUB_REPO_API = "https://api.github.com/repos/hugues31/duckpad"
FRANKFURTER_FX_API = "https://api.frankfurter.dev/v2/rates"


def load_private_key_bytes(key_path: str, passphrase: str | None) -> bytes:
    pem_bytes = Path(key_path).read_bytes()
    pwd = passphrase.encode("utf-8") if passphrase else None
    private_key = serialization.load_pem_private_key(
        pem_bytes,
        password=pwd,
        backend=default_backend(),
    )
    return private_key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )


def fetch_duckpad_repo_tree() -> list[dict[str, Any]]:
    tree_resp = requests.get(
        f"{GITHUB_REPO_API}/git/trees/main?recursive=1",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "${projectName}"},
        timeout=20,
    )
    tree_resp.raise_for_status()
    payload = tree_resp.json()
    ingested_at = dt.datetime.now(dt.timezone.utc).isoformat()
    rows: list[dict[str, Any]] = []
    for item in payload.get("tree", []):
        if item.get("type") == "blob":
            rows.append(
                {
                    "repo_full_name": "hugues31/duckpad",
                    "file_path": item["path"],
                    "blob_sha": item["sha"],
                    "size_bytes": int(item.get("size", 0)),
                    "ingested_at": ingested_at,
                }
            )
    return rows


def fetch_frankfurter_fx_rates(base: str = "USD") -> list[dict[str, Any]]:
    resp = requests.get(
        FRANKFURTER_FX_API,
        params={"base": base, "quotes": "EUR,GBP,JPY,CAD,CHF,AUD,SGD"},
        timeout=20,
    )
    resp.raise_for_status()
    payload = resp.json()
    ingested_at = dt.datetime.now(dt.timezone.utc).isoformat()
    records = payload if isinstance(payload, list) else payload.get("rates", [])
    rows: list[dict[str, Any]] = []
    for item in records:
        rows.append(
            {
                "rate_date": item["date"],
                "base_currency": item["base"],
                "quote_currency": item["quote"],
                "exchange_rate": float(item["rate"]),
                "ingested_at": ingested_at,
            }
        )
    return rows


def write_to_snowflake(database: str, schema: str) -> None:
    pk_bytes = load_private_key_bytes(
        os.environ["DBT_SNOWFLAKE_PRIVATE_KEY_PATH"],
        os.environ.get("DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE"),
    )
    conn = snowflake.connector.connect(
        account=os.environ["SNOWFLAKE_ACCOUNT"],
        user=os.environ["SNOWFLAKE_USER"],
        role=os.environ["SNOWFLAKE_ROLE"],
        warehouse=os.environ["SNOWFLAKE_WAREHOUSE"],
        database=database,
        schema=schema,
        private_key=pk_bytes,
    )
    tree_rows = fetch_duckpad_repo_tree()
    fx_rows = fetch_frankfurter_fx_rates()

    try:
        with conn.cursor() as cur:
            cur.execute(f"CREATE SCHEMA IF NOT EXISTS {database}.{schema}")
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS {database}.{schema}.RAW_DUCKPAD_REPO_TREE (
                    repo_full_name VARCHAR,
                    file_path VARCHAR,
                    blob_sha VARCHAR,
                    size_bytes NUMBER,
                    ingested_at TIMESTAMP_TZ
                )
                """
            )
            cur.execute(f"TRUNCATE TABLE {database}.{schema}.RAW_DUCKPAD_REPO_TREE")
            cur.executemany(
                f"""
                INSERT INTO {database}.{schema}.RAW_DUCKPAD_REPO_TREE
                (repo_full_name, file_path, blob_sha, size_bytes, ingested_at)
                VALUES (%(repo_full_name)s, %(file_path)s, %(blob_sha)s, %(size_bytes)s, %(ingested_at)s)
                """,
                tree_rows,
            )

            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS {database}.{schema}.RAW_FX_RATES (
                    rate_date DATE,
                    base_currency VARCHAR,
                    quote_currency VARCHAR,
                    exchange_rate NUMBER(18, 6),
                    ingested_at TIMESTAMP_TZ
                )
                """
            )
            cur.executemany(
                f"""
                MERGE INTO {database}.{schema}.RAW_FX_RATES AS tgt
                USING (
                    SELECT
                        %(rate_date)s::DATE AS rate_date,
                        %(base_currency)s AS base_currency,
                        %(quote_currency)s AS quote_currency,
                        %(exchange_rate)s::NUMBER(18, 6) AS exchange_rate,
                        %(ingested_at)s::TIMESTAMP_TZ AS ingested_at
                ) AS src
                ON tgt.rate_date = src.rate_date
                   AND tgt.base_currency = src.base_currency
                   AND tgt.quote_currency = src.quote_currency
                WHEN MATCHED THEN UPDATE SET
                    exchange_rate = src.exchange_rate,
                    ingested_at = src.ingested_at
                WHEN NOT MATCHED THEN INSERT
                    (rate_date, base_currency, quote_currency, exchange_rate, ingested_at)
                VALUES
                    (src.rate_date, src.base_currency, src.quote_currency, src.exchange_rate, src.ingested_at)
                """,
                fx_rows,
            )
        conn.commit()
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Ingest public API data into Snowflake RAW.")
    parser.add_argument("--database", required=True)
    parser.add_argument("--schema", default="RAW")
    args = parser.parse_args()
    write_to_snowflake(args.database, args.schema)
`,
    },
    {
      path: 'macros/generate_schema_name.sql',
      category: 'dbt Core',
      language: 'sql',
      description: 'Routes CI targets into isolated ephemeral PR schemas and prod into explicit custom schemas.',
      content: `{% macro generate_schema_name(custom_schema_name, node) -%}
    {%- set default_schema = target.schema -%}
    {%- if target.name == 'ci' -%}
        {{ default_schema }}
    {%- elif custom_schema_name is none -%}
        {{ default_schema }}
    {%- else -%}
        {{ custom_schema_name | trim | upper }}
    {%- endif -%}
{%- endmacro %}
`,
    },
    {
      path: 'macros/drop_pr_schema.sql',
      category: 'dbt Core',
      language: 'sql',
      description: 'Run-operation macro executed on PR close to drop the ephemeral Snowflake CI schema.',
      content: `{% macro drop_pr_schema(schema_name) %}
    {% if schema_name and schema_name.startswith('CI_PR_') %}
        {% set drop_sql %}
            DROP SCHEMA IF EXISTS {{ target.database }}.{{ schema_name }} CASCADE;
        {% endset %}
        {% do log("Dropping ephemeral schema: " ~ target.database ~ "." ~ schema_name, info=True) %}
        {% do run_query(drop_sql) %}
    {% else %}
        {% do exceptions.raise_compiler_error("Refusing to drop non-PR schema: " ~ schema_name) %}
    {% endif %}
{% endmacro %}
`,
    },
    {
      path: 'models/staging/_sources.yml',
      category: 'Models & Tests',
      language: 'yaml',
      description: 'Snowflake RAW source definitions with source freshness SLAs.',
      content: `version: 2

sources:
  - name: raw_fintech
    database: "{{ target.database }}"
    schema: "{{ 'RAW' if target.name != 'ci' else target.schema }}"
    loader: python_public_api
    loaded_at_field: ingested_at
    freshness:
      warn_after: { count: 24, period: hour }
      error_after: { count: 48, period: hour }
    tables:
      - name: raw_fx_rates
        description: Daily central bank FX reference rates ingested from api.frankfurter.dev/v2.
      - name: raw_duckpad_repo_tree
        description: Recursive repository file inventory ingested from github.com/hugues31/duckpad.
`,
    },
    {
      path: 'models/staging/stg_payment_transactions.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Normalizes raw multi-currency payment transactions from seed/raw source.',
      content: `with source_tx as (
    select
        transaction_id,
        merchant_account_id,
        currency_code,
        gross_amount,
        fee_amount,
        transaction_status,
        created_at_utc,
        settlement_batch_id
    from {{ ref('seed_payment_transactions') }}
)

select
    cast(transaction_id as varchar) as transaction_id,
    cast(merchant_account_id as varchar) as merchant_account_id,
    upper(trim(currency_code)) as currency_code,
    cast(gross_amount as number(18, 2)) as gross_amount,
    cast(fee_amount as number(18, 2)) as fee_amount,
    cast(gross_amount - fee_amount as number(18, 2)) as net_amount,
    lower(trim(transaction_status)) as transaction_status,
    cast(created_at_utc as timestamp_ntz) as created_at_utc,
    cast(settlement_batch_id as varchar) as settlement_batch_id
from source_tx
`,
    },
    {
      path: 'models/staging/stg_bank_settlements.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Standardizes bank clearing settlement batches and settled USD amounts.',
      content: `with source_settlements as (
    select
        settlement_id,
        settlement_batch_id,
        transaction_id,
        settled_currency,
        settled_amount,
        settled_usd_amount,
        settled_at_utc
    from {{ ref('seed_bank_settlements') }}
)

select
    cast(settlement_id as varchar) as settlement_id,
    cast(settlement_batch_id as varchar) as settlement_batch_id,
    cast(transaction_id as varchar) as transaction_id,
    upper(trim(settled_currency)) as settled_currency,
    cast(settled_amount as number(18, 2)) as settled_amount,
    cast(settled_usd_amount as number(18, 2)) as settled_usd_amount,
    cast(settled_at_utc as timestamp_ntz) as settled_at_utc
from source_settlements
`,
    },
    {
      path: 'models/staging/stg_fx_rates.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Stages live Frankfurter FX rates with USD baseline normalization.',
      content: `with raw_rates as (
    select
        rate_date,
        base_currency,
        quote_currency,
        exchange_rate,
        ingested_at
    from {{ source('raw_fintech', 'raw_fx_rates') }}
)

select
    cast(rate_date as date) as rate_date,
    upper(trim(base_currency)) as base_currency,
    upper(trim(quote_currency)) as quote_currency,
    cast(exchange_rate as number(18, 6)) as exchange_rate,
    cast(ingested_at as timestamp_tz) as ingested_at_utc
from raw_rates
where exchange_rate > 0
`,
    },
    {
      path: 'models/staging/stg_duckpad_repo_tree.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Stages ingested hugues31/duckpad repository tree blobs categorized by stack layer.',
      content: `with raw_tree as (
    select
        repo_full_name,
        file_path,
        blob_sha,
        size_bytes,
        ingested_at
    from {{ source('raw_fintech', 'raw_duckpad_repo_tree') }}
)

select
    repo_full_name,
    file_path,
    blob_sha,
    cast(size_bytes as number(18, 0)) as size_bytes,
    split_part(file_path, '/', 1) as top_level_directory,
    case
        when file_path like '%.py' then 'Python'
        when file_path like '%.tsx' or file_path like '%.ts' then 'TypeScript'
        when file_path like '%.astro' then 'Astro'
        when file_path like '%.sql' then 'SQL'
        else 'Other'
    end as file_language,
    cast(ingested_at as timestamp_tz) as ingested_at_utc
from raw_tree
`,
    },
    {
      path: 'models/staging/_staging.yml',
      category: 'Models & Tests',
      language: 'yaml',
      description: 'Schema contract tests for staging views.',
      content: `version: 2

models:
  - name: stg_payment_transactions
    description: Standardized payment authorization and capture events.
    columns:
      - name: transaction_id
        tests:
          - unique
          - not_null
      - name: transaction_status
        tests:
          - accepted_values:
              values: ['captured', 'settled', 'refunded', 'pending']

  - name: stg_bank_settlements
    description: Bank clearinghouse settlement records.
    columns:
      - name: settlement_id
        tests:
          - unique
          - not_null
      - name: transaction_id
        tests:
          - not_null
          - relationships:
              to: ref('stg_payment_transactions')
              field: transaction_id
`,
    },
    {
      path: 'models/intermediate/int_transactions_fx_converted.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Converts multi-currency payment net amounts into USD using ingested Frankfurter FX rates.',
      content: `with tx as (
    select *
    from {{ ref('stg_payment_transactions') }}
),

fx as (
    select
        quote_currency,
        exchange_rate,
        row_number() over (
            partition by quote_currency
            order by rate_date desc
        ) as rn
    from {{ ref('stg_fx_rates') }}
    where base_currency = 'USD'
)

select
    tx.transaction_id,
    tx.merchant_account_id,
    tx.currency_code,
    tx.gross_amount,
    tx.fee_amount,
    tx.net_amount,
    case
        when tx.currency_code = 'USD' then 1.000000
        else coalesce(fx.exchange_rate, 1.000000)
    end as usd_quote_rate,
    round(
        tx.net_amount / case
            when tx.currency_code = 'USD' then 1.000000
            else coalesce(fx.exchange_rate, 1.000000)
        end,
        2
    ) as expected_net_usd,
    tx.transaction_status,
    tx.settlement_batch_id,
    tx.created_at_utc
from tx
left join fx
    on tx.currency_code = fx.quote_currency
    and fx.rn = 1
`,
    },
    {
      path: 'models/intermediate/int_ledger_double_entry_postings.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Generates balanced double-entry debit and credit journal rows per transaction.',
      content: `with tx_usd as (
    select
        transaction_id,
        merchant_account_id,
        expected_net_usd,
        settlement_batch_id,
        created_at_utc
    from {{ ref('int_transactions_fx_converted') }}
    where transaction_status in ('captured', 'settled')
),

debit_legs as (
    select
        transaction_id || '-DR' as journal_entry_id,
        transaction_id,
        settlement_batch_id,
        '1010_CLEARING_ASSET' as gl_account_code,
        'debit' as entry_side,
        expected_net_usd as debit_usd,
        cast(0.00 as number(18, 2)) as credit_usd,
        created_at_utc
    from tx_usd
),

credit_legs as (
    select
        transaction_id || '-CR' as journal_entry_id,
        transaction_id,
        settlement_batch_id,
        '2010_MERCHANT_PAYABLE' as gl_account_code,
        'credit' as entry_side,
        cast(0.00 as number(18, 2)) as debit_usd,
        expected_net_usd as credit_usd,
        created_at_utc
    from tx_usd
)

select * from debit_legs
union all
select * from credit_legs
`,
    },
    {
      path: 'models/marts/fct_ledger_reconciliation.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Reconciles expected FX-converted transaction net USD against bank settlement USD.',
      content: `with expected_tx as (
    select *
    from {{ ref('int_transactions_fx_converted') }}
),

settlements as (
    select
        transaction_id,
        settlement_id,
        settled_currency,
        settled_amount,
        settled_usd_amount,
        settled_at_utc
    from {{ ref('stg_bank_settlements') }}
)

select
    expected_tx.transaction_id,
    expected_tx.merchant_account_id,
    expected_tx.settlement_batch_id,
    expected_tx.currency_code,
    expected_tx.net_amount as expected_native_amount,
    expected_tx.expected_net_usd,
    settlements.settlement_id,
    coalesce(settlements.settled_usd_amount, 0.00) as settled_usd_amount,
    round(
        coalesce(settlements.settled_usd_amount, 0.00) - expected_tx.expected_net_usd,
        2
    ) as reconciliation_variance_usd,
    case
        when settlements.settlement_id is null then 'UNRECONCILED'
        when abs(settlements.settled_usd_amount - expected_tx.expected_net_usd)
            <= {{ var('reconciliation_tolerance_usd') }}
            then 'MATCHED'
        else 'FX_VARIANCE'
    end as reconciliation_status,
    expected_tx.created_at_utc,
    settlements.settled_at_utc
from expected_tx
left join settlements
    on expected_tx.transaction_id = settlements.transaction_id
`,
    },
    {
      path: 'models/marts/fct_daily_settlement_summary.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Daily settlement rollup by currency and reconciliation status.',
      content: `with recon as (
    select *
    from {{ ref('fct_ledger_reconciliation') }}
)

select
    date_trunc('day', created_at_utc)::date as settlement_date,
    currency_code,
    reconciliation_status,
    count(*) as transaction_count,
    sum(expected_net_usd) as total_expected_usd,
    sum(settled_usd_amount) as total_settled_usd,
    sum(reconciliation_variance_usd) as net_variance_usd
from recon
group by 1, 2, 3
`,
    },
    {
      path: 'models/marts/fct_duckpad_repo_metrics.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Directory and language footprint mart from ingested hugues31/duckpad repository.',
      content: `with tree as (
    select *
    from {{ ref('stg_duckpad_repo_tree') }}
)

select
    top_level_directory,
    file_language,
    count(*) as file_count,
    sum(size_bytes) as total_bytes,
    max(ingested_at_utc) as last_ingested_at_utc
from tree
group by 1, 2
`,
    },
    {
      path: 'models/marts/_marts.yml',
      category: 'Models & Tests',
      language: 'yaml',
      description: 'Production mart documentation and contract tests.',
      content: `version: 2

models:
  - name: fct_ledger_reconciliation
    description: Transaction-level fintech reconciliation ledger matching expected USD against bank settlements.
    columns:
      - name: transaction_id
        tests:
          - unique
          - not_null
      - name: reconciliation_status
        tests:
          - not_null
          - accepted_values:
              values: ['MATCHED', 'FX_VARIANCE', 'UNRECONCILED']

  - name: fct_daily_settlement_summary
    description: Daily currency reconciliation aggregates for finance operations.
    columns:
      - name: settlement_date
        tests:
          - not_null
      - name: transaction_count
        tests:
          - not_null
`,
    },
    {
      path: 'tests/assert_double_entry_ledger_balanced.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Singular dbt test asserting debits equal credits within every settlement batch.',
      content: `select
    settlement_batch_id,
    sum(debit_usd) as total_debits_usd,
    sum(credit_usd) as total_credits_usd,
    abs(sum(debit_usd) - sum(credit_usd)) as imbalance_usd
from {{ ref('int_ledger_double_entry_postings') }}
group by 1
having abs(sum(debit_usd) - sum(credit_usd)) > 0.01
`,
    },
    {
      path: 'tests/assert_reconciliation_variance_within_tolerance.sql',
      category: 'Models & Tests',
      language: 'sql',
      description: 'Singular test failing CI if any settled transaction drifts beyond $25.00 USD.',
      content: `select
    transaction_id,
    reconciliation_variance_usd
from {{ ref('fct_ledger_reconciliation') }}
where reconciliation_status != 'UNRECONCILED'
  and abs(reconciliation_variance_usd) > 25.00
`,
    },
    {
      path: 'seeds/seed_payment_transactions.csv',
      category: 'Scripts & Seeds',
      language: 'csv',
      description: 'Sample multi-currency fintech payment captures.',
      content: `transaction_id,merchant_account_id,currency_code,gross_amount,fee_amount,transaction_status,created_at_utc,settlement_batch_id
TXN-9001,MCH-US-01,USD,1250.00,36.25,settled,2026-12-01 08:15:00,BATCH-20261201
TXN-9002,MCH-EU-04,EUR,940.00,27.26,settled,2026-12-01 09:40:00,BATCH-20261201
TXN-9003,MCH-UK-02,GBP,780.00,22.62,settled,2026-12-01 11:05:00,BATCH-20261201
TXN-9004,MCH-CA-07,CAD,1600.00,46.40,settled,2026-12-02 14:22:00,BATCH-20261202
TXN-9005,MCH-JP-03,JPY,185000.00,5365.00,captured,2026-12-02 16:50:00,BATCH-20261202
`,
    },
    {
      path: 'seeds/seed_bank_settlements.csv',
      category: 'Scripts & Seeds',
      language: 'csv',
      description: 'Sample bank clearinghouse settlements for reconciliation tests.',
      content: `settlement_id,settlement_batch_id,transaction_id,settled_currency,settled_amount,settled_usd_amount,settled_at_utc
STL-4401,BATCH-20261201,TXN-9001,USD,1213.75,1213.75,2026-12-02 06:00:00
STL-4402,BATCH-20261201,TXN-9002,EUR,912.74,987.45,2026-12-02 06:00:00
STL-4403,BATCH-20261201,TXN-9003,GBP,757.38,961.18,2026-12-02 06:00:00
STL-4404,BATCH-20261202,TXN-9004,CAD,1553.60,1112.40,2026-12-03 06:00:00
`,
    },
    {
      path: 'scripts/snowflake_setup.sql',
      category: 'Scripts & Seeds',
      language: 'sql',
      description: 'Snowflake worksheet script to provision databases, warehouse, role, and RSA key-pair user.',
      content: `-- Execute as ACCOUNTADMIN / SECURITYADMIN in Snowflake
CREATE WAREHOUSE IF NOT EXISTS ${warehouse}
  WITH WAREHOUSE_SIZE = 'XSMALL'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE;

CREATE DATABASE IF NOT EXISTS ${dbPrefix}_PROD;
CREATE DATABASE IF NOT EXISTS ${dbPrefix}_CI;
CREATE DATABASE IF NOT EXISTS ${dbPrefix}_DEV;

CREATE SCHEMA IF NOT EXISTS ${dbPrefix}_PROD.RAW;
CREATE SCHEMA IF NOT EXISTS ${dbPrefix}_PROD.STAGING;
CREATE SCHEMA IF NOT EXISTS ${dbPrefix}_PROD.MARTS;

CREATE ROLE IF NOT EXISTS ${role};

GRANT USAGE ON WAREHOUSE ${warehouse} TO ROLE ${role};
GRANT ALL PRIVILEGES ON DATABASE ${dbPrefix}_CI TO ROLE ${role};
GRANT ALL PRIVILEGES ON DATABASE ${dbPrefix}_DEV TO ROLE ${role};
GRANT ALL PRIVILEGES ON DATABASE ${dbPrefix}_PROD TO ROLE ${role};
GRANT ALL PRIVILEGES ON ALL SCHEMAS IN DATABASE ${dbPrefix}_PROD TO ROLE ${role};
GRANT ALL PRIVILEGES ON FUTURE SCHEMAS IN DATABASE ${dbPrefix}_PROD TO ROLE ${role};

-- Replace <SINGLE_LINE_PUBLIC_KEY> with the output of dbt_rsa_key.pub
CREATE USER IF NOT EXISTS DBT_CI_USER
  DEFAULT_ROLE = ${role}
  DEFAULT_WAREHOUSE = ${warehouse}
  RSA_PUBLIC_KEY = '<SINGLE_LINE_PUBLIC_KEY>';

GRANT ROLE ${role} TO USER DBT_CI_USER;
`,
    },
    {
      path: 'scripts/bootstrap_github.sh',
      category: 'Scripts & Seeds',
      language: 'bash',
      description: 'Creates the upstream GitHub repo via GitHub CLI and pushes main.',
      content: `#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="\${1:-${projectName}}"
VISIBILITY="\${2:---private}"

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is required: https://cli.github.com/"
  exit 1
fi

git init -b main
git add .
git commit -m "chore: initial dbt Snowflake fintech ledger & CI/CD setup"

gh repo create "$REPO_NAME" "$VISIBILITY" --source=. --remote=origin --push

echo ""
echo "Repository created and pushed! Next, configure Snowflake secrets:"
echo "  gh secret set SNOWFLAKE_ACCOUNT"
echo "  gh secret set SNOWFLAKE_USER"
echo "  gh secret set SNOWFLAKE_ROLE --body '${role}'"
echo "  gh secret set SNOWFLAKE_WAREHOUSE --body '${warehouse}'"
echo "  gh secret set SNOWFLAKE_DATABASE --body '${dbPrefix}'"
echo "  gh secret set SNOWFLAKE_PRIVATE_KEY < ~/.ssh/snowflake/dbt_rsa_key.p8"
echo "  gh secret set SNOWFLAKE_PRIVATE_KEY_PASSPHRASE"
`,
    },
  ];

  return files;
}
