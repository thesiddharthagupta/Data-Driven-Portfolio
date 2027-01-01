#!/usr/bin/env node
/**
 * Server-side GitHub Sync (Node 20+, ESM)
 * Uses only native fetch and @supabase/supabase-js.
 *
 * - Default: DRY RUN (reads GitHub & Supabase, prints summary, writes nothing).
 * - Pass `--apply` to upsert github_repos, github_stats (id=1), delete stale
 *   github_repos, and apply facts-only whitelisted updates to matched projects.
 * - Fetches PUBLIC repositories only. Never writes private repo data.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const APPLY = process.argv.includes('--apply');
const PROJECT_UPDATE_WHITELIST = new Set(['language', 'stars', 'forks', 'description']);

function loadLocalEnv() {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const envPath = path.resolve(__dirname, '..', '.env');
    if (!fs.existsSync(envPath)) return;

    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
        }
        if (!(key in process.env)) {
            process.env[key] = val;
        }
    }
}

function normalizeUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)www\./, '$1')
        .replace(/\.git\/?$/, '')
        .replace(/\/+$/, '');
}

function sanitizeWhitelistedUpdate(candidate) {
    const out = {};
    for (const [key, val] of Object.entries(candidate)) {
        if (PROJECT_UPDATE_WHITELIST.has(key)) {
            out[key] = val;
        }
    }
    return out;
}

async function githubGraphQL(token, query, variables) {
    const res = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'Data-Driven-Portfolio-Sync'
        },
        body: JSON.stringify({ query, variables })
    });

    if (!res.ok) {
        const hint = res.status === 401
            ? ' The configured GitHub token is missing or invalid.'
            : '';
        throw new Error(`GitHub GraphQL HTTP ${res.status}.${hint}`);
    }

    const json = await res.json();
    if (Array.isArray(json.errors) && json.errors.length > 0) {
        throw new Error('GitHub GraphQL request failed.');
    }
    return json.data;
}

const REPOS_QUERY = `
query PublicRepos($login: String!, $after: String) {
  user(login: $login) {
    repositories(
      first: 50
      after: $after
      privacy: PUBLIC
      ownerAffiliations: OWNER
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        databaseId
        name
        description
        url
        isFork
        isArchived
        isPrivate
        pushedAt
        stargazerCount
        forkCount
        primaryLanguage {
          name
        }
        languages(first: 100, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
            }
          }
        }
        repositoryTopics(first: 20) {
          nodes {
            topic {
              name
            }
          }
        }
      }
    }
  }
}
`;

const CONTRIBUTIONS_QUERY = `
query ContributionCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
            color
          }
        }
      }
    }
  }
}
`;

async function fetchGitHubData(token, username) {
    const repos = [];
    let after = null;
    let totalPublicRepos = 0;

    while (true) {
        const data = await githubGraphQL(token, REPOS_QUERY, { login: username, after });
        const conn = data?.user?.repositories;
        if (!conn) throw new Error(`GitHub user "${username}" not found or inaccessible.`);
        totalPublicRepos = conn.totalCount ?? totalPublicRepos;

        for (const node of conn.nodes || []) {
            if (!node || node.isPrivate || !node.databaseId) continue;
            repos.push(node);
        }

        if (!conn.pageInfo?.hasNextPage) break;
        after = conn.pageInfo.endCursor;
    }

    const toDate = new Date();
    const fromDate = new Date(toDate);
    fromDate.setFullYear(fromDate.getFullYear() - 1);

    const contribData = await githubGraphQL(token, CONTRIBUTIONS_QUERY, {
        login: username,
        from: fromDate.toISOString(),
        to: toDate.toISOString()
    });

    const calendar = contribData?.user?.contributionsCollection?.contributionCalendar;
    if (!calendar) {
        throw new Error('Failed to fetch contributionCalendar from GitHub GraphQL API.');
    }

    return { repos, totalPublicRepos, calendar };
}

function buildLanguageTotals(repoRows) {
    const byteTotals = new Map();
    for (const r of repoRows) {
        for (const [lang, bytes] of Object.entries(r.languages || {})) {
            byteTotals.set(lang, (byteTotals.get(lang) || 0) + Number(bytes || 0));
        }
    }
    const grandTotal = Array.from(byteTotals.values()).reduce((a, b) => a + b, 0);
    return Array.from(byteTotals.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, bytes]) => ({
            name,
            bytes,
            percent: grandTotal > 0 ? Number(((bytes / grandTotal) * 100).toFixed(1)) : 0
        }));
}

async function main() {
    loadLocalEnv();

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const ghToken = process.env.GH_SYNC_TOKEN || process.env.GITHUB_TOKEN;
    const ghUsername = process.env.GITHUB_USERNAME || 'thesiddharthagupta';

    if (!ghToken) {
        console.error('No GitHub token is available. Configure GH_SYNC_TOKEN or run this in GitHub Actions.');
        process.exitCode = 1;
        return;
    }
    if (!supabaseUrl || !serviceRoleKey) {
        console.error('Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
        process.exitCode = 1;
        return;
    }

    console.log(APPLY
        ? '=== APPLY MODE: Syncing GitHub -> Supabase ==='
        : '=== DRY-RUN MODE: No writes will be performed ==='
    );

    let githubData;
    try {
        githubData = await fetchGitHubData(ghToken, ghUsername);
    } catch (error) {
        throw new Error(`GitHub fetch failed; no database writes were performed: ${error.message}`);
    }

    const { repos, totalPublicRepos, calendar } = githubData;
    const nowIso = new Date().toISOString();

    const repoRows = repos.map(node => {
        const langMap = {};
        for (const edge of node.languages?.edges || []) {
            if (edge?.node?.name) langMap[edge.node.name] = edge.size || 0;
        }
        const topics = (node.repositoryTopics?.nodes || [])
            .map(n => n?.topic?.name)
            .filter(Boolean);

        return {
            repo_id: node.databaseId,
            name: node.name,
            description: node.description || null,
            html_url: node.url,
            language: node.primaryLanguage?.name || null,
            languages: langMap,
            stars: node.stargazerCount ?? 0,
            forks: node.forkCount ?? 0,
            topics,
            pushed_at: node.pushedAt || null,
            is_fork: Boolean(node.isFork),
            is_archived: Boolean(node.isArchived),
            synced_at: nowIso
        };
    });

    if (repoRows.length === 0) {
        console.error('GitHub fetch returned zero public repositories; no database writes were performed.');
        process.exitCode = 1;
        return;
    }

    const statsPayload = {
        id: 1,
        public_repos: totalPublicRepos || repoRows.length,
        total_contributions: calendar.totalContributions ?? 0,
        contribution_calendar: {
            totalContributions: calendar.totalContributions ?? 0,
            weeks: calendar.weeks || []
        },
        top_languages: buildLanguageTotals(repoRows),
        synced_at: nowIso
    };

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Load existing projects for URL matching
    const { data: projects, error: projErr } = await supabase
        .from('projects')
        .select('id, title, description, language, stars, forks, repo_url, github_url, link');
    if (projErr) {
        throw new Error(`Failed to read projects from Supabase: ${projErr.message}`);
    }

    const urlToProject = new Map();
    for (const p of projects || []) {
        for (const rawUrl of [p.repo_url, p.github_url, p.link]) {
            const norm = normalizeUrl(rawUrl);
            if (norm) urlToProject.set(norm, p);
        }
    }

    const projectUpdates = [];
    const unmatchedRepos = [];

    for (const repo of repoRows) {
        const matched = urlToProject.get(normalizeUrl(repo.html_url));
        if (!matched) {
            unmatchedRepos.push(repo);
            continue;
        }

        const candidate = {};
        if (repo.language !== matched.language) candidate.language = repo.language;
        if (repo.stars !== (matched.stars ?? 0)) candidate.stars = repo.stars;
        if (repo.forks !== (matched.forks ?? 0)) candidate.forks = repo.forks;
        if ((!matched.description || !matched.description.trim()) && repo.description) {
            candidate.description = repo.description;
        }

        const safeUpdate = sanitizeWhitelistedUpdate(candidate);
        if (Object.keys(safeUpdate).length > 0) {
            projectUpdates.push({
                projectId: matched.id,
                projectTitle: matched.title,
                oldValues: {
                    language: matched.language,
                    stars: matched.stars ?? 0,
                    forks: matched.forks ?? 0,
                    description: matched.description
                },
                update: safeUpdate
            });
        }
    }

    // Print summary
    console.log(`\nCounts:`);
    console.log(`  Public repos fetched: ${repoRows.length}`);
    console.log(`  Total contributions (12m): ${statsPayload.total_contributions}`);
    console.log(`  Matched projects with updates: ${projectUpdates.length}`);
    console.log(`  Unmatched public repos (github_repos only): ${unmatchedRepos.length}`);

    console.log(`\ngithub_repos rows (${repoRows.length}):`);
    console.table(repoRows);

    console.log(`\nProject updates (${projectUpdates.length}):`);
    for (const item of projectUpdates) {
        for (const [field, newVal] of Object.entries(item.update)) {
            console.log(`  - ${item.projectTitle} | ${field}: ${JSON.stringify(item.oldValues[field])} -> ${JSON.stringify(newVal)}`);
        }
    }

    console.log(`\nUnmatched repos (${unmatchedRepos.length}):`);
    for (const r of unmatchedRepos) {
        console.log(`  - ${r.name} (${r.html_url})`);
    }

    const existingRepoRows = [];
    let existingRepoCount = null;
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
        const { data, error, count } = await supabase
            .from('github_repos')
            .select('repo_id, name', { count: 'exact' })
            .range(offset, offset + pageSize - 1);
        if (error) throw new Error(`github_repos read failed: ${error.message}`);
        if (existingRepoCount === null) {
            if (count === null) throw new Error('Could not determine existing github_repos row count.');
            existingRepoCount = count;
        }
        existingRepoRows.push(...(data || []));
        if (existingRepoRows.length >= existingRepoCount) break;
        if (!data || data.length === 0) {
            throw new Error('Could not read all existing github_repos rows for the deletion safety check.');
        }
    }

    const activeIds = new Set(repoRows.map(r => r.repo_id));
    const staleRepos = existingRepoRows.filter(r => !activeIds.has(r.repo_id));
    const staleIds = staleRepos.map(r => r.repo_id);
    const withinDeletionLimit = staleIds.length <= existingRepoCount / 2;

    console.log(`  Rows to upsert: ${repoRows.length}`);
    console.log(`  Rows to delete: ${staleRepos.length}`);
    for (const repo of staleRepos) {
        console.log(`    - ${repo.name} (repo_id: ${repo.repo_id})`);
    }
    console.log(`  Half-rows check: ${withinDeletionLimit ? 'PASS' : 'FAIL'} (${staleRepos.length} stale of ${existingRepoCount}; maximum ${Math.floor(existingRepoCount / 2)}).`);

    if (!APPLY) {
        console.log('\nDry run complete. Re-run with `--apply` to write to Supabase.');
        return;
    }

    // Apply writes to Supabase; stale deletion is considered only after success.
    const { error: upsertErr } = await supabase
        .from('github_repos')
        .upsert(repoRows, { onConflict: 'repo_id' });
    if (upsertErr) throw new Error(`github_repos upsert failed: ${upsertErr.message}`);

    if (!withinDeletionLimit) {
        console.error(`Stale-repo deletion aborted: ${staleRepos.length} of ${existingRepoCount} existing rows exceeds the half-rows limit of ${Math.floor(existingRepoCount / 2)}. No rows were deleted.`);
        throw new Error('Stale-repo deletion safety check failed.');
    }

    if (staleIds.length > 0) {
        const { error: delErr } = await supabase
            .from('github_repos')
            .delete()
            .in('repo_id', staleIds);
        if (delErr) throw new Error(`github_repos stale delete failed: ${delErr.message}`);
        console.log(`Deleted ${staleIds.length} stale github_repos row(s).`);
    }

    const { error: statsErr } = await supabase
        .from('github_stats')
        .upsert(statsPayload, { onConflict: 'id' });
    if (statsErr) throw new Error(`github_stats upsert failed: ${statsErr.message}`);

    for (const item of projectUpdates) {
        const { error: updErr } = await supabase
            .from('projects')
            .update(item.update)
            .eq('id', item.projectId);
        if (updErr) {
            throw new Error(`projects update failed for "${item.projectTitle}": ${updErr.message}`);
        }
    }

    console.log('\nApply complete.');
}

main().catch(err => {
    console.error('Sync failed:', err.message);
    process.exitCode = 1;
});
