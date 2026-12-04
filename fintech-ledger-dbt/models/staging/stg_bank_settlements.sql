with source_settlements as (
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
