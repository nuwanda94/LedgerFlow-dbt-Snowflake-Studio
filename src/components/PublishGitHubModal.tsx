import { CheckCircle2, Download, ExternalLink, LogOut, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { RepoConfig } from '../shared/repoTemplate';
import type { GitHubAuthStatus } from '../types';

interface PublishGitHubModalProps {
  open: boolean;
  onClose: () => void;
  config: RepoConfig;
  onDownloadZip: () => void;
}

export function PublishGitHubModal({
  open,
  onClose,
  config,
  onDownloadZip,
}: PublishGitHubModalProps) {
  const [status, setStatus] = useState<GitHubAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [repoName, setRepoName] = useState(config.projectName);
  const [description, setDescription] = useState(
    'dbt Core + Snowflake fintech ledger reconciliation with SQLFluff, public API ingestion, and GitHub Actions CI/CD',
  );
  const [isPrivate, setIsPrivate] = useState(true);

  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedRepo, setPublishedRepo] = useState<{
    full_name: string;
    html_url: string;
    files_committed: number;
  } | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const resp = await fetch('/api/github/status');
      if (resp.ok) {
        const data = (await resp.json()) as GitHubAuthStatus;
        setStatus(data);
      }
    } catch {
      // Ignore transient status fetch failure
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setRepoName(config.projectName);
      setError(null);
      setPublishedRepo(null);
      fetchStatus();
    }
  }, [open, config.projectName, fetchStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.endsWith('.run.app') &&
        !event.origin.includes('localhost') &&
        !event.origin.includes('127.0.0.1')
      ) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        fetchStatus();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [fetchStatus]);

  if (!open) return null;

  const handleConnectGitHub = async () => {
    setError(null);
    try {
      const resp = await fetch('/api/auth/github/url');
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Could not start GitHub OAuth flow');
      }
      const popup = window.open(data.url, 'github_oauth_popup', 'width=620,height=740');
      if (!popup) {
        setError('Popup was blocked by the browser. Allow popups for this site and retry.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GitHub OAuth error');
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/auth/github/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    fetchStatus();
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishing(true);
    setError(null);
    try {
      const resp = await fetch('/api/github/repos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          repoName,
          description,
          isPrivate,
          config,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to publish upstream repository');
      }
      setPublishedRepo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish repository');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden shadow-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="publish-modal-title" className="text-base font-bold text-slate-900">
            Create Upstream GitHub Repository
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {error}
            </div>
          )}

          {loadingStatus && !status ? (
            <div className="py-6 text-xs text-slate-500 text-center">
              Checking GitHub OAuth configuration...
            </div>
          ) : publishedRepo ? (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Repository created &amp; pushed to main
                </div>
                <p className="text-xs text-emerald-800 tabular-nums">
                  Committed {publishedRepo.files_committed} files to{' '}
                  <span className="font-mono font-semibold">{publishedRepo.full_name}</span>.
                </p>
              </div>

              <div className="text-xs text-slate-600 space-y-1">
                <p>Next step: add your 7 Snowflake secrets in GitHub Settings -&gt; Secrets -&gt; Actions.</p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <a
                  href={publishedRepo.html_url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Open on GitHub
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : status && !status.configured ? (
            <div className="space-y-4 text-xs text-slate-700">
              <p className="leading-relaxed">
                Direct browser publishing requires a GitHub OAuth App configured in AI Studio
                Secrets (<span className="font-mono">GITHUB_CLIENT_ID</span> and{' '}
                <span className="font-mono">GITHUB_CLIENT_SECRET</span>) with callback URL:
              </p>
              <pre className="p-2.5 bg-slate-950 text-slate-100 rounded-md font-mono text-[11px] overflow-x-auto">
                {status.callbackUrl}
              </pre>
              <p className="leading-relaxed text-slate-600">
                Or push immediately without OAuth by downloading the repository ZIP or running{' '}
                <span className="font-mono">bash scripts/bootstrap_github.sh</span> inside the
                local <span className="font-mono">fintech-ledger-dbt/</span> folder.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={onDownloadZip}
                  className="px-4 py-2 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download ZIP Archive
                </button>
              </div>
            </div>
          ) : status && !status.authenticated ? (
            <div className="space-y-4 text-xs text-slate-700">
              <p className="leading-relaxed">
                Connect your GitHub account to create a brand-new upstream repository and commit all
                dbt, Snowflake, SQLFluff, and GitHub Actions files directly to{' '}
                <span className="font-mono">main</span>.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConnectGitHub}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  Connect GitHub Account
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePublish} className="space-y-4">
              {status?.user && (
                <div className="flex items-center justify-between py-2 px-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="flex items-center gap-2.5 text-xs">
                    <img
                      src={status.user.avatar_url}
                      alt={status.user.login}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full"
                    />
                    <span className="font-medium text-slate-900 font-mono">
                      @{status.user.login}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              )}

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Repository Name
                </span>
                <input
                  type="text"
                  required
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Description</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <div className="flex items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={isPrivate}
                    onChange={() => setIsPrivate(true)}
                    className="text-blue-600"
                  />
                  <span>Private Repository</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={!isPrivate}
                    onChange={() => setIsPrivate(false)}
                    className="text-blue-600"
                  />
                  <span>Public Repository</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={publishing}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {publishing ? 'Creating & Pushing...' : 'Create & Push Repository'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
