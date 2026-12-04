with tree as (
    select *
    from {{ ref('stg_duckpad_repo_tree') }}
)

select
    top_level_directory,
    file_language,
    count(*) as file_count,
    sum(size_bytes) as total_bytes,
    max(ingested_at_utc) as last_ingested_at_utc
from tree
group by 1, 2
