with recon as (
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
