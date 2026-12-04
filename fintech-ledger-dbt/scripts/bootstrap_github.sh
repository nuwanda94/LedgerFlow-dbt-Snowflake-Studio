#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="${1:-fintech_ledger_dbt}"
VISIBILITY="${2:---private}"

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
echo "  gh secret set SNOWFLAKE_ROLE --body 'DBT_CI_ROLE'"
echo "  gh secret set SNOWFLAKE_WAREHOUSE --body 'TRANSFORMER_WH'"
echo "  gh secret set SNOWFLAKE_DATABASE --body 'FINTECH_DW'"
echo "  gh secret set SNOWFLAKE_PRIVATE_KEY < ~/.ssh/snowflake/dbt_rsa_key.p8"
echo "  gh secret set SNOWFLAKE_PRIVATE_KEY_PASSPHRASE"
