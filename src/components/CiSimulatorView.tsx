import { CheckCircle2, Circle, Play, RotateCcw, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { sanitizeIdentifier, type RepoConfig } from '../shared/repoTemplate';

type WorkflowTrigger = 'pr_opened' | 'main_push' | 'pr_closed';
type StepStatus = 'pending' | 'running' | 'passed' | 'failed';

interface SimStep {
  id: string;
  name: string;
  durationMs: number;
  status: StepStatus;
  logs: string[];
}

interface CiSimulatorViewProps {
  config: RepoConfig;
}

export function CiSimulatorView({ config }: CiSimulatorViewProps) {
  const [trigger, setTrigger] = useState<WorkflowTrigger>('pr_opened');
  const [prNumber, setPrNumber] = useState(42);
  const [injectLintError, setInjectLintError] = useState(false);
  const [injectBalanceError, setInjectBalanceError] = useState(false);

  const [steps, setSteps] = useState<SimStep[]>([]);
  const [running, setRunning] = useState(false);
  const timerRef = useRef<number | null>(null);

  const dbPrefix = sanitizeIdentifier(config.snowflakeDatabasePrefix, 'FINTECH_DW').toUpperCase();
  const warehouse = sanitizeIdentifier(config.snowflakeWarehouse, 'TRANSFORMER_WH').toUpperCase();
  const role = sanitizeIdentifier(config.snowflakeRole, 'DBT_CI_ROLE').toUpperCase();

  const buildPlan = (): SimStep[] => {
    const schema = `CI_PR_${prNumber}`;
    if (trigger === 'pr_closed') {
      return [
        {
          id: 'checkout',
          name: 'Checkout & Python Setup',
          durationMs: 450,
          status: 'pending',
          logs: [
            'actions/checkout@v4 -> checked out ref refs/heads/main',
            `actions/setup-python@v5 -> Python ${config.pythonVersion} ready`,
          ],
        },
        {
          id: 'keypair',
          name: 'Materialize RSA Private Key',
          durationMs: 350,
          status: 'pending',
          logs: [
            'Reading secrets.SNOWFLAKE_PRIVATE_KEY into /tmp/snowflake_cleanup_key.p8',
            'chmod 600 /tmp/snowflake_cleanup_key.p8',
          ],
        },
        {
          id: 'drop',
          name: `Drop Ephemeral Schema (${schema})`,
          durationMs: 650,
          status: 'pending',
          logs: [
            `dbt run-operation drop_pr_schema --target ci --args '{"schema_name": "${schema}"}'`,
            `Executing: DROP SCHEMA IF EXISTS ${dbPrefix}_CI.${schema} CASCADE;`,
            `Dropped ephemeral schema ${dbPrefix}_CI.${schema}.`,
          ],
        },
        {
          id: 'shred',
          name: 'Shred Temporary RSA Key',
          durationMs: 250,
          status: 'pending',
          logs: ['rm -f /tmp/snowflake_cleanup_key.p8 (if: always())'],
        },
      ];
    }

    const isProd = trigger === 'main_push';
    const targetName = isProd ? 'prod' : 'ci';
    const targetDb = isProd ? `${dbPrefix}_PROD` : `${dbPrefix}_CI`;
    const targetSchema = isProd ? 'MARTS' : schema;

    return [
      {
        id: 'checkout',
        name: 'Checkout & Install dbt + SQLFluff',
        durationMs: 500,
        status: 'pending',
        logs: [
          `actions/setup-python@v5 -> Python ${config.pythonVersion}`,
          'pip install -r requirements.txt (dbt-snowflake, sqlfluff-templater-dbt, snowflake-connector-python)',
          'dbt deps -> installed dbt-labs/dbt_utils',
        ],
      },
      {
        id: 'sqlfluff',
        name: 'SQLFluff Code Quality Gate',
        durationMs: 700,
        status: 'pending',
        logs: injectLintError
          ? [
              'Running: sqlfluff lint models/ tests/ --processes 2',
              '== [models/marts/fct_ledger_reconciliation.sql] FAIL',
              'L: 12 | P: 5 | CP01 | Keywords must be consistently lower case. [capitalisation.keywords] ("SELECT" -> "select")',
              'Error: SQLFluff found 1 style violation. Aborting before Snowflake provisioning.',
            ]
          : [
              'Running: sqlfluff lint models/ tests/ --processes 2',
              'Dialect: snowflake · Templater: dbt',
              'All 11 SQL files passed SQLFluff style checks (0 violations).',
            ],
      },
      {
        id: 'auth',
        name: 'Snowflake Key-Pair Auth & Public API Ingest',
        durationMs: 600,
        status: 'pending',
        logs: [
          'Writing secrets.SNOWFLAKE_PRIVATE_KEY -> /tmp/snowflake_ci_key.p8 (chmod 600)',
          `dbt debug --target ${targetName} -> Connection OK (Role: ${role}, WH: ${warehouse}, DB: ${targetDb})`,
          `python ingestion/ingest_public_api.py --database ${targetDb} --schema ${isProd ? 'RAW' : targetSchema}`,
          'Ingested hugues31/duckpad git tree + api.frankfurter.dev/v2 FX rates.',
        ],
      },
      {
        id: 'run',
        name: `dbt seed & dbt run (--target ${targetName})`,
        durationMs: 750,
        status: 'pending',
        logs: [
          `Target: ${targetDb}.${targetSchema}`,
          '1 of 2 START seed file raw.seed_payment_transactions .............. [RUN]',
          '2 of 2 START seed file raw.seed_bank_settlements ................ [RUN]',
          '1 of 9 START sql view stg_payment_transactions .................. [OK]',
          '4 of 9 START sql view stg_duckpad_repo_tree ..................... [OK]',
          '7 of 9 START sql table fct_ledger_reconciliation ................ [OK]',
          '9 of 9 START sql table fct_duckpad_repo_metrics ................. [OK]',
          'Completed successfully: 9 models, 2 seeds built.',
        ],
      },
      {
        id: 'test',
        name: `dbt test — Data & Ledger Integrity (--target ${targetName})`,
        durationMs: 700,
        status: 'pending',
        logs: injectBalanceError
          ? [
              'Running 10 data tests...',
              '1 of 10 PASS unique_stg_payment_transactions_transaction_id ...... [PASS]',
              '2 of 10 PASS accepted_values_fct_ledger_reconciliation_status .... [PASS]',
              '3 of 10 FAIL assert_double_entry_ledger_balanced ................. [FAIL 1]',
              'Failure in test assert_double_entry_ledger_balanced (tests/assert_double_entry_ledger_balanced.sql)',
              'Got 1 result: settlement_batch_id=BATCH-20261201, imbalance_usd=14.50',
              'CI gate blocked merge: double-entry ledger debits do not equal credits.',
            ]
          : [
              'Running 10 data tests...',
              'PASS unique & not_null contracts across staging and marts',
              'PASS relationships: stg_bank_settlements -> stg_payment_transactions',
              'PASS assert_double_entry_ledger_balanced (0.00 imbalance)',
              'PASS assert_reconciliation_variance_within_tolerance',
              'Done. PASS=10 WARN=0 ERROR=0 SKIP=0 TOTAL=10',
            ],
      },
      {
        id: 'cleanup',
        name: isProd ? 'Generate dbt Docs & Shred Key' : 'Shred Temporary RSA Key',
        durationMs: 350,
        status: 'pending',
        logs: isProd
          ? [
              'dbt docs generate --target prod -> target/manifest.json, target/catalog.json',
              'actions/upload-artifact@v4 -> uploaded dbt-prod-docs',
              'rm -f /tmp/snowflake_prod_key.p8 (if: always())',
            ]
          : ['rm -f /tmp/snowflake_ci_key.p8 (if: always())'],
      },
    ];
  };

  useEffect(() => {
    setSteps(buildPlan());
    setRunning(false);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, prNumber, injectLintError, injectBalanceError, dbPrefix, warehouse, role]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const runSimulation = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const freshPlan = buildPlan();
    setSteps(freshPlan);
    setRunning(true);

    const advance = (idx: number, current: SimStep[]) => {
      if (idx >= current.length) {
        setRunning(false);
        return;
      }

      const markedRunning = current.map((s, i) =>
        i === idx ? { ...s, status: 'running' as const } : s,
      );
      setSteps(markedRunning);

      timerRef.current = window.setTimeout(() => {
        const step = markedRunning[idx];
        const fails =
          (step.id === 'sqlfluff' && injectLintError) ||
          (step.id === 'test' && injectBalanceError);

        const updated = markedRunning.map((s, i) =>
          i === idx ? { ...s, status: fails ? ('failed' as const) : ('passed' as const) } : s,
        );
        setSteps(updated);

        if (fails) {
          // Ensure key shred cleanup step runs even when earlier job fails
          const cleanupIdx = updated.findIndex((s) => s.id === 'cleanup');
          if (cleanupIdx !== -1 && idx !== cleanupIdx) {
            const afterCleanup = updated.map((s, i) =>
              i === cleanupIdx ? { ...s, status: 'passed' as const } : s,
            );
            setSteps(afterCleanup);
          }
          setRunning(false);
          return;
        }

        advance(idx + 1, updated);
      }, freshPlan[idx].durationMs);
    };

    advance(0, freshPlan);
  };

  const resetSimulation = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setRunning(false);
    setSteps(buildPlan());
  };

  const hasFailure = steps.some((s) => s.status === 'failed');
  const allPassed = steps.length > 0 && steps.every((s) => s.status === 'passed');

  return (
    <div className="p-6 max-w-[1160px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">GitHub Actions CI/CD Simulator</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>SQLFluff quality gate</span>
            <span aria-hidden="true">·</span>
            <span>RSA key-pair Snowflake auth</span>
            <span aria-hidden="true">·</span>
            <span>Ephemeral schema CI_PR_{prNumber}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetSimulation}
            className="px-3 py-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
          <button
            type="button"
            onClick={runSimulation}
            disabled={running}
            className="px-4 py-2 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {running ? 'Running Pipeline...' : 'Run Workflow'}
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'pr_opened', label: 'Pull Request Opened' },
                { id: 'main_push', label: 'Merge to Main' },
                { id: 'pr_closed', label: 'Pull Request Closed' },
              ] as Array<{ id: WorkflowTrigger; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTrigger(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  trigger === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {trigger !== 'main_push' && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <span>PR #</span>
              <input
                type="number"
                min={1}
                max={9999}
                value={prNumber}
                onChange={(e) => setPrNumber(Math.max(1, Number(e.target.value) || 1))}
                className="w-20 px-2 py-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md tabular-nums"
              />
            </label>
          )}
        </div>

        {trigger !== 'pr_closed' && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={injectLintError}
                onChange={(e) => setInjectLintError(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Inject SQLFluff violation</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={injectBalanceError}
                onChange={(e) => setInjectBalanceError(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Inject ledger imbalance test failure</span>
            </label>
          </div>
        )}
      </div>

      {/* Outcome Banner */}
      {hasFailure && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2.5 text-xs text-red-800">
          <XCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>
            Pipeline blocked merge: fix the failing quality gate below and push a new commit.
          </span>
        </div>
      )}
      {allPassed && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>
            All checks passed. RSA private key was safely shredded after execution.
          </span>
        </div>
      )}

      {/* Steps List */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {steps.map((step, index) => (
          <div key={step.id} className="p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {step.status === 'passed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : step.status === 'failed' ? (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                ) : step.status === 'running' ? (
                  <Circle className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                )}
                <span className="text-sm font-medium text-slate-900">
                  {String(index + 1).padStart(2, '0')}. {step.name}
                </span>
              </div>

              <span
                className={`text-xs font-medium capitalize ${
                  step.status === 'passed'
                    ? 'text-emerald-700'
                    : step.status === 'failed'
                      ? 'text-red-700'
                      : step.status === 'running'
                        ? 'text-blue-700'
                        : 'text-slate-400'
                }`}
              >
                {step.status}
              </span>
            </div>

            {step.status !== 'pending' && (
              <pre
                className={`mt-3 p-3 rounded-md font-mono text-[11px] leading-relaxed overflow-x-auto ${
                  step.status === 'failed'
                    ? 'bg-red-950 text-red-100'
                    : 'bg-slate-950 text-slate-100'
                }`}
              >
                {step.logs.join('\n')}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
