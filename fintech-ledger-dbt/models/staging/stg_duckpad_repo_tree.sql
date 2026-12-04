with raw_tree as (
    select
        repo_full_name,
        file_path,
        blob_sha,
        size_bytes,
        ingested_at
    from {{ source('raw_fintech', 'raw_duckpad_repo_tree') }}
)

select
    repo_full_name,
    file_path,
    blob_sha,
    cast(size_bytes as number(18, 0)) as size_bytes,
    split_part(file_path, '/', 1) as top_level_directory,
    case
        when file_path like '%.py' then 'Python'
        when file_path like '%.tsx' or file_path like '%.ts' then 'TypeScript'
        when file_path like '%.astro' then 'Astro'
        when file_path like '%.sql' then 'SQL'
        else 'Other'
    end as file_language,
    cast(ingested_at as timestamp_tz) as ingested_at_utc
from raw_tree
