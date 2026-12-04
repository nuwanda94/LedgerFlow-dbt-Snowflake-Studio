with tx_usd as (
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
