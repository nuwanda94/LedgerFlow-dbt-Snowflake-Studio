with source_tx as (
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
