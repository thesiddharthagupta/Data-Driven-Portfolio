#!/usr/bin/env node
/**
 * One-time migration script:
 * Moves base64 `thumbnail` and base64 `screenshots[]` entries from `public.projects`
 * into the `portfolio-assets` Supabase Storage bucket.
 *
 * - Dry-run by default (reads only; uploads/updates nothing).
 * - Pass `--apply` to upload to Storage and update `thumbnail_url` / `screenshots`.
 * - Keeps the existing `thumbnail` base64 column untouched until you confirm.
 * - Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment (.env).
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const APPLY = process.argv.includes('--apply');
const BUCKET = 'portfolio-assets';
const DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i;

function parseDataUri(uri) {
    if (typeof uri !== 'string') return null;
    const match = uri.trim().match(DATA_URI_RE);
    if (!match) return null;
    const subtype = match[1].toLowerCase();
    const ext = subtype === 'jpeg' ? 'jpg' : subtype;
    const contentType = `image/${subtype === 'jpg' ? 'jpeg' : subtype}`;
    const buffer = Buffer.from(match[2], 'base64');
    return { ext, contentType, buffer };
}

function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
}

async function main() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
        console.error('Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment.');
        process.exit(1);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    console.log(APPLY
        ? '=== APPLY MODE: Uploading base64 assets and updating project rows ==='
        : '=== DRY-RUN MODE: No files will be uploaded and no rows will be modified ==='
    );

    const { data: projects, error } = await supabase
        .from('projects')
        .select('id, title, slug, thumbnail, thumbnail_url, screenshots')
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Failed to query projects:', error.message);
        process.exit(1);
    }

    const backupRecords = [];
    let candidateCount = 0;

    for (const proj of projects || []) {
        const thumbParsed = parseDataUri(proj.thumbnail);
        const screenshots = Array.isArray(proj.screenshots) ? proj.screenshots : [];
        const base64Screenshots = screenshots
            .map((entry, idx) => ({ idx, parsed: parseDataUri(entry) }))
            .filter(item => item.parsed !== null);

        if (!thumbParsed && base64Screenshots.length === 0) {
            continue;
        }

        candidateCount++;
        console.log(`\nProject: ${proj.title} (id: ${proj.id}, slug: ${proj.slug || 'none'})`);

        const updatePayload = {};
        const backupEntry = { id: proj.id, title: proj.title };

        if (thumbParsed) {
            const targetPath = `projects/${proj.id}/thumbnail.${thumbParsed.ext}`;
            console.log(`  - thumbnail -> ${BUCKET}/${targetPath} (${formatBytes(thumbParsed.buffer.length)})`);
            backupEntry.thumbnail = proj.thumbnail;

            if (APPLY) {
                const { error: upErr } = await supabase.storage
                    .from(BUCKET)
                    .upload(targetPath, thumbParsed.buffer, {
                        contentType: thumbParsed.contentType,
                        upsert: true
                    });
                if (upErr) {
                    console.error(`    [ERROR] Failed to upload thumbnail: ${upErr.message}`);
                } else {
                    const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(targetPath);
                    updatePayload.thumbnail_url = pub.publicUrl;
                    console.log(`    [OK] Public URL -> ${pub.publicUrl}`);
                }
            }
        }

        if (base64Screenshots.length > 0) {
            backupEntry.screenshots = screenshots;
            const nextScreenshots = [...screenshots];

            for (const { idx, parsed } of base64Screenshots) {
                const targetPath = `projects/${proj.id}/screenshot-${idx}.${parsed.ext}`;
                console.log(`  - screenshots[${idx}] -> ${BUCKET}/${targetPath} (${formatBytes(parsed.buffer.length)})`);

                if (APPLY) {
                    const { error: upErr } = await supabase.storage
                        .from(BUCKET)
                        .upload(targetPath, parsed.buffer, {
                            contentType: parsed.contentType,
                            upsert: true
                        });
                    if (upErr) {
                        console.error(`    [ERROR] Failed to upload screenshots[${idx}]: ${upErr.message}`);
                    } else {
                        const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(targetPath);
                        nextScreenshots[idx] = pub.publicUrl;
                        console.log(`    [OK] Public URL -> ${pub.publicUrl}`);
                    }
                }
            }

            if (APPLY) {
                updatePayload.screenshots = nextScreenshots;
            }
        }

        backupRecords.push(backupEntry);

        if (APPLY && Object.keys(updatePayload).length > 0) {
            updatePayload.updated_at = new Date().toISOString();
            const { error: dbErr } = await supabase
                .from('projects')
                .update(updatePayload)
                .eq('id', proj.id);

            if (dbErr) {
                console.error(`  [ERROR] Failed to update DB row ${proj.id}: ${dbErr.message}`);
            } else {
                console.log(`  [OK] Updated project row (legacy thumbnail column kept untouched).`);
            }
        }
    }

    if (APPLY && backupRecords.length > 0) {
        const backupFile = path.join(__dirname, `.backup-base64-${Date.now()}.json`);
        fs.writeFileSync(backupFile, JSON.stringify(backupRecords, null, 2), 'utf8');
        console.log(`\nLocal backup written to: ${backupFile}`);
    }

    console.log(`\nDone. Projects with base64 images found: ${candidateCount}`);
    if (!APPLY && candidateCount > 0) {
        console.log('Re-run with `node server/migrate-base64-images.js --apply` to perform the upload.');
    }
}

main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
});
