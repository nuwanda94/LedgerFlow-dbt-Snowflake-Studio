with tx as (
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
