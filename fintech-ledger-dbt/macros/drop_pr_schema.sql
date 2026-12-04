{% macro drop_pr_schema(schema_name) %}
    {% if schema_name and schema_name.startswith('CI_PR_') %}
        {% set drop_sql %}
            DROP SCHEMA IF EXISTS {{ target.database }}.{{ schema_name }} CASCADE;
        {% endset %}
        {% do log("Dropping ephemeral schema: " ~ target.database ~ "." ~ schema_name, info=True) %}
        {% do run_query(drop_sql) %}
    {% else %}
        {% do exceptions.raise_compiler_error("Refusing to drop non-PR schema: " ~ schema_name) %}
    {% endif %}
{% endmacro %}
