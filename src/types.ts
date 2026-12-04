export type ActiveTab = 'ingestion' | 'explorer' | 'simulator' | 'setup';

export interface GitHubBlobRow {
  repo_full_name: string;
  file_path: string;
  blob_sha: string;
  size_bytes: number;
  top_level_directory: string;
  file_language: string;
  ingested_at_utc: string;
}

export interface GitHubCommitRow {
  sha: string;
  author_name: string;
  committed_at: string;
  message_summary: string;
  html_url: string;
}

export interface GitHubDirectoryMartRow {
  directory: string;
  file_count: number;
  total_bytes: number;
}

export interface GitHubLanguageStat {
  language: string;
  bytes: number;
  share_pct: number;
}

export interface GitHubIngestionPayload {
  source: string;
  ingestedAt: string;
  cached?: boolean;
  repo: {
    full_name: string;
    description: string | null;
    html_url: string;
    default_branch: string;
    stargazers_count: number;
    forks_count: number;
    open_issues_count: number;
    pushed_at: string;
    license: string;
  };
  languageStats: GitHubLanguageStat[];
  blobs: GitHubBlobRow[];
  commits: GitHubCommitRow[];
  directoryMart: GitHubDirectoryMartRow[];
  counts: {
    rawBlobs: number;
    rawCommits: number;
    stagedBlobs: number;
    martDirectories: number;
  };
}

export interface FxRateRow {
  rate_date: string;
  base_currency: string;
  quote_currency: string;
  exchange_rate: number;
  ingested_at_utc: string;
}

export interface ReconciledLedgerRow {
  transaction_id: string;
  currency_code: string;
  net_native_amount: number;
  fx_rate_used: number;
  expected_net_usd: number;
  settled_usd_amount: number;
  reconciliation_variance_usd: number;
  reconciliation_status: 'MATCHED' | 'FX_VARIANCE' | 'UNRECONCILED';
}

export interface FxIngestionPayload {
  source: string;
  baseCurrency: string;
  ingestedAt: string;
  cached?: boolean;
  rates: FxRateRow[];
  reconciledLedger: ReconciledLedgerRow[];
  counts: {
    rawRates: number;
    stagedRates: number;
    reconciledTransactions: number;
  };
}

export interface GitHubAuthStatus {
  configured: boolean;
  authenticated: boolean;
  user: {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  } | null;
  appUrl: string;
  callbackUrl: string;
}
