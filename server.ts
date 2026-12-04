import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import {
  buildRepoFiles,
  DEFAULT_REPO_CONFIG,
  type RepoConfig,
} from './src/shared/repoTemplate.ts';

dotenv.config();

const PORT = 3000;
const SESSION_KEY = crypto
  .createHash('sha256')
  .update(process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'))
  .digest();

interface GitHubUserSession {
  accessToken: string;
  user: {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  };
}

interface CacheEntry<T> {
  fetchedAt: number;
  data: T;
}

const CACHE_TTL_MS = 120_000;
let githubCache: CacheEntry<Record<string, unknown>> | null = null;
const fxCache = new Map<string, CacheEntry<Record<string, unknown>>>();

function encryptPayload(obj: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SESSION_KEY, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptPayload<T>(token: string | undefined): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', SESSION_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function setPartitionedCookie(res: Response, name: string, value: string, maxAgeMs: number): void {
  res.cookie(name, value, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: maxAgeMs,
    path: '/',
  });
}

function clearPartitionedCookie(res: Response, name: string): void {
  res.clearCookie(name, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

function classifyRepoFile(filePath: string): { topDir: string; language: string } {
  const topDir = filePath.includes('/') ? filePath.split('/')[0] : '(root)';
  if (filePath.endsWith('.py')) return { topDir, language: 'Python' };
  if (filePath.endsWith('.tsx') || filePath.endsWith('.ts')) return { topDir, language: 'TypeScript' };
  if (filePath.endsWith('.astro')) return { topDir, language: 'Astro' };
  if (filePath.endsWith('.sql')) return { topDir, language: 'SQL' };
  if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) return { topDir, language: 'YAML' };
  if (filePath.endsWith('.md') || filePath.endsWith('.mdx')) return { topDir, language: 'Markdown' };
  if (filePath.endsWith('.json')) return { topDir, language: 'JSON' };
  return { topDir, language: 'Other' };
}

async function fetchGitHubJson<T>(url: string): Promise<T> {
  const resp = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'LedgerFlow-dbt-Snowflake-Studio',
    },
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`GitHub API ${resp.status}: ${text.slice(0, 200)}`);
  }
  return (await resp.json()) as T;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  // 1. Live Public API Ingestion: https://github.com/hugues31/duckpad
  app.get('/api/ingestion/github', async (req: Request, res: Response) => {
    try {
      const forceRefresh = req.query.refresh === '1';
      if (!forceRefresh && githubCache && Date.now() - githubCache.fetchedAt < CACHE_TTL_MS) {
        return res.json({ ...githubCache.data, cached: true });
      }

      const baseApi = 'https://api.github.com/repos/hugues31/duckpad';
      const [repoMeta, languages, commits] = await Promise.all([
        fetchGitHubJson<Record<string, unknown>>(baseApi),
        fetchGitHubJson<Record<string, number>>(`${baseApi}/languages`),
        fetchGitHubJson<Array<Record<string, unknown>>>(`${baseApi}/commits?per_page=25`),
      ]);

      const defaultBranch =
        typeof repoMeta.default_branch === 'string' ? repoMeta.default_branch : 'main';
      const treeResp = await fetchGitHubJson<{
        sha: string;
        truncated: boolean;
        tree: Array<{ path: string; type: string; sha: string; size?: number }>;
      }>(`${baseApi}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`);

      const ingestedAt = new Date().toISOString();
      const blobs = (treeResp.tree || [])
        .filter((item) => item.type === 'blob')
        .map((item) => {
          const { topDir, language } = classifyRepoFile(item.path);
          return {
            repo_full_name: 'hugues31/duckpad',
            file_path: item.path,
            blob_sha: item.sha.slice(0, 10),
            size_bytes: Number(item.size || 0),
            top_level_directory: topDir,
            file_language: language,
            ingested_at_utc: ingestedAt,
          };
        });

      const normalizedCommits = commits.map((c) => {
        const commitObj = (c.commit as Record<string, unknown>) || {};
        const authorObj = (commitObj.author as Record<string, unknown>) || {};
        const message = typeof commitObj.message === 'string' ? commitObj.message : '';
        return {
          sha: typeof c.sha === 'string' ? c.sha.slice(0, 7) : '',
          author_name: typeof authorObj.name === 'string' ? authorObj.name : 'unknown',
          committed_at: typeof authorObj.date === 'string' ? authorObj.date : ingestedAt,
          message_summary: message.split('\n')[0],
          html_url: typeof c.html_url === 'string' ? c.html_url : '',
        };
      });

      const totalLangBytes = Object.values(languages).reduce((acc, v) => acc + v, 0);
      const languageStats = Object.entries(languages).map(([name, bytes]) => ({
        language: name,
        bytes,
        share_pct: totalLangBytes > 0 ? Number(((bytes / totalLangBytes) * 100).toFixed(1)) : 0,
      }));

      // Aggregate mart view (mirrors models/marts/fct_duckpad_repo_metrics.sql)
      const dirMap = new Map<string, { directory: string; file_count: number; total_bytes: number }>();
      for (const b of blobs) {
        const current = dirMap.get(b.top_level_directory) || {
          directory: b.top_level_directory,
          file_count: 0,
          total_bytes: 0,
        };
        current.file_count += 1;
        current.total_bytes += b.size_bytes;
        dirMap.set(b.top_level_directory, current);
      }
      const directoryMart = Array.from(dirMap.values()).sort(
        (a, b) => b.total_bytes - a.total_bytes,
      );

      const payload = {
        source: 'https://api.github.com/repos/hugues31/duckpad',
        ingestedAt,
        repo: {
          full_name: repoMeta.full_name,
          description: repoMeta.description,
          html_url: repoMeta.html_url,
          default_branch: defaultBranch,
          stargazers_count: repoMeta.stargazers_count,
          forks_count: repoMeta.forks_count,
          open_issues_count: repoMeta.open_issues_count,
          pushed_at: repoMeta.pushed_at,
          license: (repoMeta.license as Record<string, unknown> | null)?.spdx_id || 'Open Source',
        },
        languageStats,
        blobs,
        commits: normalizedCommits,
        directoryMart,
        counts: {
          rawBlobs: blobs.length,
          rawCommits: normalizedCommits.length,
          stagedBlobs: blobs.length,
          martDirectories: directoryMart.length,
        },
      };

      githubCache = { fetchedAt: Date.now(), data: payload };
      return res.json({ ...payload, cached: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to ingest GitHub repository API';
      return res.status(502).json({ error: message });
    }
  });

  // 2. Live Public API Ingestion: Frankfurter v2 Central Bank FX Rates
  app.get('/api/ingestion/fx', async (req: Request, res: Response) => {
    try {
      const rawBase = typeof req.query.base === 'string' ? req.query.base.toUpperCase().trim() : 'USD';
      if (!/^[A-Z]{3}$/.test(rawBase)) {
        return res.status(400).json({ error: 'Invalid base currency code' });
      }
      const forceRefresh = req.query.refresh === '1';
      const existing = fxCache.get(rawBase);
      if (!forceRefresh && existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
        return res.json({ ...existing.data, cached: true });
      }

      const targetQuotes = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'CHF', 'AUD', 'SGD'].filter(
        (c) => c !== rawBase,
      );
      const url = `https://api.frankfurter.dev/v2/rates?base=${encodeURIComponent(rawBase)}&quotes=${encodeURIComponent(targetQuotes.join(','))}`;

      const resp = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'LedgerFlow-dbt-Snowflake-Studio' },
      });
      if (!resp.ok) {
        throw new Error(`Frankfurter API ${resp.status}`);
      }
      const json = (await resp.json()) as
        | Array<{ date: string; base: string; quote: string; rate: number }>
        | { rates?: Array<{ date: string; base: string; quote: string; rate: number }> };

      const ingestedAt = new Date().toISOString();
      const rawList = Array.isArray(json) ? json : json.rates || [];
      const rates = rawList.map((r) => ({
        rate_date: r.date,
        base_currency: r.base,
        quote_currency: r.quote,
        exchange_rate: Number(r.rate),
        ingested_at_utc: ingestedAt,
      }));

      // Join live USD rates against sample fintech transactions to mirror fct_ledger_reconciliation.sql
      const rateLookup = new Map<string, number>();
      rateLookup.set(rawBase, 1);
      for (const r of rates) {
        rateLookup.set(r.quote_currency, r.exchange_rate);
      }

      const sampleTransactions = [
        { transaction_id: 'TXN-9001', currency_code: 'USD', net_amount: 1213.75, settled_usd: 1213.75 },
        { transaction_id: 'TXN-9002', currency_code: 'EUR', net_amount: 912.74, settled_usd: 987.45 },
        { transaction_id: 'TXN-9003', currency_code: 'GBP', net_amount: 757.38, settled_usd: 961.18 },
        { transaction_id: 'TXN-9004', currency_code: 'CAD', net_amount: 1553.6, settled_usd: 1112.4 },
        { transaction_id: 'TXN-9005', currency_code: 'JPY', net_amount: 179635.0, settled_usd: 0 },
      ];

      const reconciledLedger = sampleTransactions.map((tx) => {
        const quoteRate = rateLookup.get(tx.currency_code) ?? 1;
        const expectedUsd =
          rawBase === 'USD'
            ? Number((tx.net_amount / quoteRate).toFixed(2))
            : Number((tx.net_amount * quoteRate).toFixed(2));
        const varianceUsd = Number((tx.settled_usd - expectedUsd).toFixed(2));
        const status =
          tx.settled_usd === 0
            ? 'UNRECONCILED'
            : Math.abs(varianceUsd) <= 0.05
              ? 'MATCHED'
              : 'FX_VARIANCE';
        return {
          transaction_id: tx.transaction_id,
          currency_code: tx.currency_code,
          net_native_amount: tx.net_amount,
          fx_rate_used: quoteRate,
          expected_net_usd: expectedUsd,
          settled_usd_amount: tx.settled_usd,
          reconciliation_variance_usd: varianceUsd,
          reconciliation_status: status,
        };
      });

      const payload = {
        source: 'https://api.frankfurter.dev/v2/rates',
        baseCurrency: rawBase,
        ingestedAt,
        rates,
        reconciledLedger,
        counts: {
          rawRates: rates.length,
          stagedRates: rates.length,
          reconciledTransactions: reconciledLedger.length,
        },
      };

      fxCache.set(rawBase, { fetchedAt: Date.now(), data: payload });
      return res.json({ ...payload, cached: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to ingest Frankfurter FX API';
      return res.status(502).json({ error: message });
    }
  });

  // 3. GitHub OAuth & Upstream Repository Publishing
  app.get('/api/github/status', (req: Request, res: Response) => {
    const appUrl = getAppBaseUrl(req);
    const configured = Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
    const session = decryptPayload<GitHubUserSession>(req.cookies?.gh_session);
    res.json({
      configured,
      authenticated: Boolean(session?.accessToken),
      user: session?.user || null,
      appUrl,
      callbackUrl: `${appUrl}/auth/callback`,
    });
  });

  app.get('/api/auth/github/url', (req: Request, res: Response) => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    if (!clientId || !process.env.GITHUB_CLIENT_SECRET) {
      return res.status(400).json({
        error: 'GitHub OAuth is not configured on the server (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).',
      });
    }
    const appUrl = getAppBaseUrl(req);
    const redirectUri = `${appUrl}/auth/callback`;
    const state = crypto.randomBytes(24).toString('base64url');
    setPartitionedCookie(res, 'gh_oauth_state', encryptPayload({ state }), 600_000);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'repo read:user',
      state,
    });
    return res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  const handleOAuthCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const savedState = decryptPayload<{ state: string }>(req.cookies?.gh_oauth_state);
    clearPartitionedCookie(res, 'gh_oauth_state');

    if (!code || !state || !savedState || savedState.state !== state) {
      return res.status(400).send(`
        <html><body style="font-family:sans-serif;padding:24px;">
          <h3>GitHub Authentication Verification Failed</h3>
          <p>Invalid or expired OAuth state. Close this window and retry.</p>
        </body></html>
      `);
    }

    try {
      const appUrl = getAppBaseUrl(req);
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: `${appUrl}/auth/callback`,
        }),
      });
      const tokenJson = (await tokenResp.json()) as { access_token?: string; error?: string };
      if (!tokenJson.access_token) {
        throw new Error(tokenJson.error || 'OAuth token exchange failed');
      }

      const userResp = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'LedgerFlow-dbt-Snowflake-Studio',
        },
      });
      if (!userResp.ok) {
        throw new Error('Failed to load authenticated GitHub profile');
      }
      const userJson = (await userResp.json()) as {
        login: string;
        name: string | null;
        avatar_url: string;
        html_url: string;
      };

      const sessionPayload: GitHubUserSession = {
        accessToken: tokenJson.access_token,
        user: {
          login: userJson.login,
          name: userJson.name,
          avatar_url: userJson.avatar_url,
          html_url: userJson.html_url,
        },
      };
      setPartitionedCookie(res, 'gh_session', encryptPayload(sessionPayload), 3_600_000);

      return res.send(`
        <html>
          <body style="font-family:sans-serif;padding:24px;color:#0f172a;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
            <p>Connected to GitHub. This window will close automatically.</p>
          </body>
        </html>
      `);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub authentication failed';
      return res.status(500).send(`
        <html><body style="font-family:sans-serif;padding:24px;">
          <h3>GitHub OAuth Error</h3>
          <p>${msg.replace(/[<>&]/g, '')}</p>
        </body></html>
      `);
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], handleOAuthCallback);

  app.post('/api/auth/github/logout', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
    clearPartitionedCookie(res, 'gh_session');
    return res.json({ ok: true });
  });

  app.post('/api/github/repos', async (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
    const session = decryptPayload<GitHubUserSession>(req.cookies?.gh_session);
    if (!session?.accessToken) {
      return res.status(401).json({ error: 'Connect your GitHub account before creating a repository.' });
    }

    const body = (req.body || {}) as {
      repoName?: string;
      description?: string;
      isPrivate?: boolean;
      config?: Partial<RepoConfig>;
    };
    const repoName = (body.repoName || '').trim();
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(repoName)) {
      return res.status(400).json({ error: 'Repository name must use letters, numbers, dots, hyphens, or underscores.' });
    }

    const description =
      typeof body.description === 'string' && body.description.trim().length > 0
        ? body.description.trim().slice(0, 240)
        : 'dbt Core + Snowflake fintech ledger reconciliation with SQLFluff & GitHub Actions CI/CD';
    const isPrivate = Boolean(body.isPrivate);
    const repoConfig: RepoConfig = {
      ...DEFAULT_REPO_CONFIG,
      ...(body.config || {}),
      projectName: repoName,
    };

    const ghHeaders = {
      Authorization: `Bearer ${session.accessToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'LedgerFlow-dbt-Snowflake-Studio',
    };

    try {
      // 1. Create repository with initial main branch commit
      const createResp = await fetch('https://api.github.com/user/repos', {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          name: repoName,
          description,
          private: isPrivate,
          auto_init: true,
        }),
      });
      const createJson = (await createResp.json()) as {
        full_name?: string;
        html_url?: string;
        default_branch?: string;
        message?: string;
      };
      if (!createResp.ok || !createJson.full_name) {
        throw new Error(createJson.message || 'GitHub rejected repository creation');
      }

      const fullName = createJson.full_name;
      const defaultBranch = createJson.default_branch || 'main';

      // 2. Fetch head commit on default branch
      const refResp = await fetch(
        `https://api.github.com/repos/${fullName}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
        { headers: ghHeaders },
      );
      if (!refResp.ok) {
        throw new Error('Could not resolve initial branch head on new repository');
      }
      const refJson = (await refResp.json()) as { object: { sha: string } };
      const parentSha = refJson.object.sha;

      const parentCommitResp = await fetch(
        `https://api.github.com/repos/${fullName}/git/commits/${parentSha}`,
        { headers: ghHeaders },
      );
      const parentCommitJson = (await parentCommitResp.json()) as { tree: { sha: string } };

      // 3. Create blobs and full Git tree for all generated repo files
      const files = buildRepoFiles(repoConfig);
      const treeEntries: Array<{ path: string; mode: string; type: string; sha: string }> = [];

      for (const file of files) {
        const blobResp = await fetch(`https://api.github.com/repos/${fullName}/git/blobs`, {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            content: file.content,
            encoding: 'utf-8',
          }),
        });
        if (!blobResp.ok) {
          throw new Error(`Failed creating blob for ${file.path}`);
        }
        const blobJson = (await blobResp.json()) as { sha: string };
        treeEntries.push({
          path: file.path,
          mode: file.path.endsWith('.sh') ? '100755' : '100644',
          type: 'blob',
          sha: blobJson.sha,
        });
      }

      const treeResp = await fetch(`https://api.github.com/repos/${fullName}/git/trees`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          base_tree: parentCommitJson.tree.sha,
          tree: treeEntries,
        }),
      });
      if (!treeResp.ok) {
        throw new Error('Failed creating Git tree in upstream repository');
      }
      const treeJson = (await treeResp.json()) as { sha: string };

      const commitResp = await fetch(`https://api.github.com/repos/${fullName}/git/commits`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          message: 'feat: initialize dbt Snowflake fintech ledger, SQLFluff, and GitHub Actions CI/CD',
          tree: treeJson.sha,
          parents: [parentSha],
        }),
      });
      if (!commitResp.ok) {
        throw new Error('Failed committing files to upstream repository');
      }
      const commitJson = (await commitResp.json()) as { sha: string };

      const updateRefResp = await fetch(
        `https://api.github.com/repos/${fullName}/git/refs/heads/${encodeURIComponent(defaultBranch)}`,
        {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ sha: commitJson.sha, force: true }),
        },
      );
      if (!updateRefResp.ok) {
        throw new Error('Failed updating main branch ref');
      }

      return res.json({
        full_name: fullName,
        html_url: createJson.html_url,
        default_branch: defaultBranch,
        files_committed: files.length,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish repository to GitHub';
      return res.status(502).json({ error: msg });
    }
  });

  // Vite dev middleware or static production build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
