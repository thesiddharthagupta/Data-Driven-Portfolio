const ORIGIN = new URL(process.env.CHECK_LINKS_ORIGIN || 'http://127.0.0.1:8765');
const START_PAGES = ['index.html', 'my-projects.html', 'project.html'];
const TIMEOUT_MS = 10_000;
const MAX_EXTERNAL_REQUESTS = 8;

const pendingPages = START_PAGES.map(page => new URL(page, ORIGIN).href);
const checkedPages = new Map();
const pendingExternal = new Map();
const anchorChecks = new Map();
const results = [];

function isSkippableUrl(url) {
    return ['data:', 'blob:', 'mailto:', 'tel:', 'javascript:'].includes(url.protocol);
}

function stripHash(url) {
    const copy = new URL(url);
    copy.hash = '';
    return copy.href;
}

function addExternal(url, source) {
    const target = new URL(url);
    target.hash = '';
    if (!pendingExternal.has(target.href)) {
        pendingExternal.set(target.href, source);
    }
}

function parseAttributes(html) {
    const attributes = [];
    const tagPattern = /<([a-z][a-z0-9-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
    for (const tagMatch of html.matchAll(tagPattern)) {
        const tagName = tagMatch[1].toLowerCase();
        const tag = tagMatch[0];
        const rel = tag.match(/(?:^|\s)rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        if (tagName === 'link' && /\b(?:preconnect|dns-prefetch)\b/i.test(rel?.[1] ?? rel?.[2] ?? rel?.[3] ?? '')) {
            continue;
        }

        const attributePattern = /(?:^|\s)(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
        for (const match of tag.matchAll(attributePattern)) {
            attributes.push({
                name: match[1].toLowerCase(),
                value: match[2] ?? match[3] ?? match[4] ?? ''
            });
        }
    }
    return attributes;
}

function hasAnchor(html, fragment) {
    let target;
    try {
        target = decodeURIComponent(fragment);
    } catch (_) {
        target = fragment;
    }
    if (!target) return false;
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b(?:id|name)\\s*=\\s*(?:"${escaped}"|'${escaped}')`, 'i').test(html);
}

async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        return await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
    } finally {
        clearTimeout(timeout);
    }
}

while (pendingPages.length) {
    const target = pendingPages.shift();
    if (checkedPages.has(target)) continue;

    try {
        const response = await fetchWithTimeout(target);
        const responseUrl = response.url || target;
        const body = await response.text();
        const isHtml = (response.headers.get('content-type') || '').toLowerCase().includes('text/html');
        checkedPages.set(target, { status: response.status, body: isHtml ? body : '' });
        results.push({
            source: 'start/page',
            target,
            method: 'GET',
            status: response.status,
            result: response.ok ? 'OK' : 'BROKEN INTERNAL'
        });
        if (!response.ok || !isHtml) continue;

        for (const attribute of parseAttributes(body)) {
            if (!attribute.value.trim()) continue;
            let resolved;
            try {
                resolved = new URL(attribute.value.trim(), responseUrl);
            } catch (_) {
                results.push({
                    source: target,
                    target: attribute.value,
                    method: attribute.name.toUpperCase(),
                    status: 'INVALID URL',
                    result: 'BROKEN INTERNAL'
                });
                continue;
            }
            if (isSkippableUrl(resolved)) continue;
            if (resolved.origin !== ORIGIN.origin) {
                addExternal(resolved.href, target);
                continue;
            }

            if (attribute.name === 'href' && resolved.hash) {
                const documentUrl = stripHash(resolved.href);
                const key = `${documentUrl}#${resolved.hash.slice(1)}`;
                if (!anchorChecks.has(key)) {
                    anchorChecks.set(key, { documentUrl, fragment: resolved.hash.slice(1), source: target });
                }
            }

            const internalTarget = stripHash(resolved.href);
            if (!checkedPages.has(internalTarget) && !pendingPages.includes(internalTarget)) {
                pendingPages.push(internalTarget);
            }
        }
    } catch (error) {
        checkedPages.set(target, { status: 'ERROR', body: '' });
        results.push({
            source: 'start/page',
            target,
            method: 'GET',
            status: error.name === 'AbortError' ? 'TIMEOUT' : 'ERROR',
            result: 'BROKEN INTERNAL'
        });
    }
}

for (const { documentUrl, fragment, source } of anchorChecks.values()) {
    const document = checkedPages.get(documentUrl);
    const exists = Boolean(document?.body && hasAnchor(document.body, fragment));
    results.push({
        source,
        target: `${documentUrl}#${fragment}`,
        method: 'ANCHOR',
        status: exists ? 'FOUND' : 'MISSING',
        result: exists ? 'OK' : 'BROKEN INTERNAL'
    });
}

const externalEntries = Array.from(pendingExternal.entries());
let externalIndex = 0;
async function checkExternalLinks() {
    while (externalIndex < externalEntries.length) {
        const [target, source] = externalEntries[externalIndex++];
        try {
            const response = await fetchWithTimeout(target, { method: 'HEAD' });
            results.push({
                source,
                target,
                method: 'HEAD',
                status: response.status,
                result: response.ok ? 'OK' : 'EXTERNAL ISSUE'
            });
        } catch (error) {
            results.push({
                source,
                target,
                method: 'HEAD',
                status: error.name === 'AbortError' ? 'TIMEOUT' : 'ERROR',
                result: 'EXTERNAL ISSUE'
            });
        }
    }
}

await Promise.all(Array.from(
    { length: Math.min(MAX_EXTERNAL_REQUESTS, externalEntries.length) },
    checkExternalLinks
));

console.table(results);
const internalFailures = results.filter(result => result.result === 'BROKEN INTERNAL');
console.log(`Checked ${results.length} links/targets; ${internalFailures.length} broken internal target(s).`);
if (internalFailures.length) process.exitCode = 1;
