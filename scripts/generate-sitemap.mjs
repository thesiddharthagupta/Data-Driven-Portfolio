import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const SITE_ORIGIN = 'https://siddharthgupta.com.np';
const PROJECT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CASE_STUDY_FIELDS = ['overview', 'problem', 'solution', 'architecture', 'challenges', 'outcome'];
const PLACEHOLDER_TEXT = /^(?:TODO\b|TBD\b|N\/A\b|PLACEHOLDER\b|NO DESCRIPTION PROVIDED\b)/i;
const WRITE = process.argv.includes('--write');
const unknownArguments = process.argv.slice(2).filter(argument => argument !== '--write');

if (unknownArguments.length) {
    throw new Error(`Unknown argument: ${unknownArguments[0]}`);
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set.');
}

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
    }
});

const { data, error } = await supabase
    .from('projects')
    .select('slug, overview, problem, solution, architecture, challenges, outcome')
    .eq('visible', true);

if (error) {
    throw new Error(`Could not read public project slugs: ${error.message}`);
}

const urls = [
    `${SITE_ORIGIN}/`,
    `${SITE_ORIGIN}/my-projects.html`
];

for (const project of Array.isArray(data) ? data : []) {
    if (typeof project?.slug !== 'string' || !PROJECT_SLUG.test(project.slug)) continue;
    const hasContent = CASE_STUDY_FIELDS.some(field => {
        const text = typeof project[field] === 'string' ? project[field].trim() : '';
        return Boolean(text) && !PLACEHOLDER_TEXT.test(text);
    });
    if (!hasContent) continue;

    const projectUrl = new URL('/project.html', SITE_ORIGIN);
    projectUrl.searchParams.set('slug', project.slug);
    urls.push(projectUrl.href);
}

const escapeXml = value => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(url => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n') +
    '\n</urlset>\n';

if (WRITE) {
    const outputPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'sitemap.xml');
    await writeFile(outputPath, sitemap, 'utf8');
}

process.stdout.write(sitemap);
