with expected_tx as (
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
