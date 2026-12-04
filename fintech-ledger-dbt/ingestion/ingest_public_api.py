"""Public API ingestion loader for Snowflake RAW tables.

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
        headers={"Accept": "application/vnd.github+json", "User-Agent": "fintech_ledger_dbt"},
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
