import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { sanitizeIdentifier, type RepoConfig } from '../shared/repoTemplate';

interface SetupGuideViewProps {
  config: RepoConfig;
}

function CommandBlock({ title, command }: { title: string; command: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-900">{title}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-100 bg-slate-950 overflow-x-auto leading-relaxed">
        {command}
      </pre>
    </div>
  );
}

export function SetupGuideView({ config }: SetupGuideViewProps) {
  const projectName = sanitizeIdentifier(config.projectName, 'fintech_ledger_dbt').toLowerCase();
  const dbPrefix = sanitizeIdentifier(config.snowflakeDatabasePrefix, 'FINTECH_DW').toUpperCase();
  const warehouse = sanitizeIdentifier(config.snowflakeWarehouse, 'TRANSFORMER_WH').toUpperCase();
  const role = sanitizeIdentifier(config.snowflakeRole, 'DBT_CI_ROLE').toUpperCase();

  return (
    <div className="p-6 max-w-[980px] mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Local Setup, RSA Key-Pair &amp; GitHub Secrets Guide
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Follow these steps to initialize your upstream GitHub repository, provision Snowflake
          key-pair authentication, and run dbt and SQLFluff locally.
        </p>
      </div>

      <CommandBlock
        title="01. Local Git Repository & Upstream Creation (GitHub CLI)"
        command={`cd ${projectName}
bash scripts/bootstrap_github.sh ${projectName} --private`}
      />

      <CommandBlock
        title="02. Python Virtual Environment & Dependencies"
        command={`python${config.pythonVersion} -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
dbt deps --profiles-dir .`}
      />

      <CommandBlock
        title="03. Generate Encrypted Snowflake RSA Key-Pair"
        command={`mkdir -p ~/.ssh/snowflake
openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out ~/.ssh/snowflake/dbt_rsa_key.p8
openssl rsa -in ~/.ssh/snowflake/dbt_rsa_key.p8 -pubout -out ~/.ssh/snowflake/dbt_rsa_key.pub
chmod 600 ~/.ssh/snowflake/dbt_rsa_key.p8
grep -v "BEGIN\\|END" ~/.ssh/snowflake/dbt_rsa_key.pub | tr -d '\\n'`}
      />

      <CommandBlock
        title="04. Run Local Ingestion, SQLFluff & dbt Build"
        command={`export SNOWFLAKE_ACCOUNT="<orgname>-<account>"
export SNOWFLAKE_USER="DBT_CI_USER"
export SNOWFLAKE_ROLE="${role}"
export SNOWFLAKE_WAREHOUSE="${warehouse}"
export SNOWFLAKE_DATABASE="${dbPrefix}_DEV"
export DBT_SNOWFLAKE_PRIVATE_KEY_PATH="$HOME/.ssh/snowflake/dbt_rsa_key.p8"
export DBT_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE="<your-passphrase>"

sqlfluff lint models/ tests/
python ingestion/ingest_public_api.py --database ${dbPrefix}_DEV --schema RAW
dbt seed && dbt build`}
      />

      {/* GitHub Secrets Reference Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            05. Required GitHub Repository Secrets
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold text-slate-700">Secret Name</th>
                <th className="px-4 py-2.5 font-semibold text-slate-700">Purpose</th>
                <th className="px-4 py-2.5 font-semibold text-slate-700">Configured Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">SNOWFLAKE_ACCOUNT</td>
                <td className="px-4 py-2.5 text-slate-600">Account locator / org-account</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">orgname-account</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">SNOWFLAKE_USER</td>
                <td className="px-4 py-2.5 text-slate-600">Service user with RSA_PUBLIC_KEY</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">DBT_CI_USER</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">SNOWFLAKE_ROLE</td>
                <td className="px-4 py-2.5 text-slate-600">Least-privilege execution role</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">{role}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">SNOWFLAKE_WAREHOUSE</td>
                <td className="px-4 py-2.5 text-slate-600">Compute warehouse</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">{warehouse}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">SNOWFLAKE_DATABASE</td>
                <td className="px-4 py-2.5 text-slate-600">Database prefix (_CI / _PROD)</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">{dbPrefix}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">SNOWFLAKE_PRIVATE_KEY</td>
                <td className="px-4 py-2.5 text-slate-600">Full PEM body of dbt_rsa_key.p8</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">
                  -----BEGIN ENCRYPTED PRIVATE KEY-----...
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-slate-900">
                  SNOWFLAKE_PRIVATE_KEY_PASSPHRASE
                </td>
                <td className="px-4 py-2.5 text-slate-600">PKCS#8 passphrase</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">(secret passphrase)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
