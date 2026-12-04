select
    transaction_id,
    reconciliation_variance_usd
from {{ ref('fct_ledger_reconciliation') }}
where reconciliation_status != 'UNRECONCILED'
  and abs(reconciliation_variance_usd) > 25.00
