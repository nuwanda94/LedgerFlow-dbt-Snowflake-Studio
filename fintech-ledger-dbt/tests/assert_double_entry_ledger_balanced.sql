select
    settlement_batch_id,
    sum(debit_usd) as total_debits_usd,
    sum(credit_usd) as total_credits_usd,
    abs(sum(debit_usd) - sum(credit_usd)) as imbalance_usd
from {{ ref('int_ledger_double_entry_postings') }}
group by 1
having abs(sum(debit_usd) - sum(credit_usd)) > 0.01
