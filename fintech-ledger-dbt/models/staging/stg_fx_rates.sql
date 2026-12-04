with raw_rates as (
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
