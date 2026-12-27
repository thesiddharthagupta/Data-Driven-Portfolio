// ============================================
// script.js — Public Portfolio Renderer
// ============================================

const SHOW_COVER_LETTER = false;
let coverLetterReturnFocus = null;
let coverLetterPreviousOverflow = '';

function escapeHTML(str) {
    return String(str || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function displayText(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    return /^(?:TODO\b|TBD\b|N\/A\b|PLACEHOLDER\b|NO DESCRIPTION PROVIDED\b)/i.test(text) ? '' : text;
}

function hasCaseStudyContent(project) {
    return typeof project?.slug === 'string' &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug) &&
        ['overview', 'problem', 'solution', 'architecture', 'challenges', 'outcome']
            .some(field => displayText(project[field]));
}

function safeHttpUrl(url) {
    const raw = String(url || '').trim();
    return /^https?:\/\//i.test(raw) ? raw : '#';
}

// TODO: After base64 thumbnail migration is verified, restrict safeImageUrl() to http(s) URLs only and remove the data: branch.
function safeImageUrl(url) {
    const raw = String(url || '').trim();
    return (/^https?:\/\//i.test(raw) || /^data:image\/(png|jpeg|webp);base64,/i.test(raw)) ? raw : '';
}

const LANG_COLORS = {
    'Python': '#3572A5',
    'C': '#555555',
    'C#': '#178600',
    'C++': '#f34b7d',
    'Java': '#b07219',
    'JavaScript': '#f1e05a',
    'CSS': '#563d7c',
    'HTML': '#e34c26',
    'Markdown': '#083fa1',
    'default': '#6366f1'
};

// ── GitHub Live Stats ─────────────────────────
function formatRelativeSyncTime(value) {
    const syncedAt = new Date(value);
    if (Number.isNaN(syncedAt.getTime())) return '';

    const seconds = Math.round((syncedAt.getTime() - Date.now()) / 1000);
    const units = [
        ['year', 31536000],
        ['month', 2592000],
        ['week', 604800],
        ['day', 86400],
        ['hour', 3600],
        ['minute', 60],
        ['second', 1]
    ];
    const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    for (const [unit, size] of units) {
        if (Math.abs(seconds) >= size || unit === 'second') {
            return `Last synced ${formatter.format(Math.round(seconds / size), unit)}`;
        }
    }
    return '';
}

function renderContributionHeatmap(calendar, totalContributions) {
    const heatmap = document.getElementById('github-contribution-heatmap');
    const alternative = document.getElementById('github-contribution-alt');
    if (!heatmap || !alternative) return;

    const weeks = Array.isArray(calendar?.weeks) ? calendar.weeks : [];
    const daysByWeek = weeks.map(week => Array.isArray(week?.contributionDays) ? week.contributionDays : []);
    const validDays = daysByWeek.flat().filter(day =>
        day && /^\d{4}-\d{2}-\d{2}$/.test(day.date) && Number.isFinite(Number(day.contributionCount))
    );
    const monthlyTotals = new Map();
    for (const day of validDays) {
        const month = day.date.slice(0, 7);
        monthlyTotals.set(month, (monthlyTotals.get(month) || 0) + Math.max(0, Number(day.contributionCount)));
    }
    const busiest = Array.from(monthlyTotals.entries()).sort((a, b) => b[1] - a[1])[0];
    const busiestMonth = busiest
        ? new Date(`${busiest[0]}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
        : 'No activity recorded';
    const busiestCount = busiest ? busiest[1] : 0;
    const total = Math.max(0, Number(totalContributions) || 0);
    const maximumDay = Math.max(0, ...validDays.map(day => Number(day.contributionCount)));

    heatmap.innerHTML = daysByWeek.map(week => `
        <span class="contribution-week">${week.map(day => {
            if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(Number(day.contributionCount))) {
                return '';
            }
            const count = Math.max(0, Number(day.contributionCount));
            const weekday = Number.isInteger(Number(day.weekday)) && Number(day.weekday) >= 0 && Number(day.weekday) <= 6
                ? Number(day.weekday)
                : new Date(`${day.date}T00:00:00Z`).getUTCDay();
            const level = count === 0 || maximumDay === 0 ? 0 : Math.min(4, Math.ceil((count / maximumDay) * 4));
            return `<span class="contribution-day" data-level="${level}" style="--day-row:${weekday + 1}" title="${escapeHTML(`${count} contributions on ${day.date}`)}" aria-hidden="true"></span>`;
        }).join('')}</span>
    `).join('');

    const summary = `Contribution activity for the last 12 months: ${total} contributions. Busiest month: ${busiestMonth}, ${busiestCount} contributions.`;
    heatmap.setAttribute('aria-label', summary);
    alternative.textContent = summary;
}

function renderTopLanguages(topLanguages) {
    const bar = document.getElementById('github-language-bar');
    const legend = document.getElementById('github-language-legend');
    if (!bar || !legend) return;

    const languages = (Array.isArray(topLanguages) ? topLanguages : [])
        .filter(language => language && typeof language.name === 'string' && language.name.trim())
        .map(language => ({
            name: language.name.trim(),
            bytes: Math.max(0, Number(language.bytes) || 0),
            percent: Number(language.percent)
        }))
        .filter(language => language.bytes > 0)
        .slice(0, 5);
    const totalBytes = languages.reduce((sum, language) => sum + language.bytes, 0);

    const segments = languages.map(language => {
        const percent = Number.isFinite(language.percent)
            ? Math.max(0, Math.min(100, language.percent))
            : (totalBytes ? (language.bytes / totalBytes) * 100 : 0);
        const color = LANG_COLORS[language.name] || LANG_COLORS.default;
        return { ...language, percent, color };
    });

    const description = segments.map(language => `${language.name} ${language.percent.toFixed(1)}%`).join(', ');
    bar.setAttribute('aria-label', description ? `Top languages by bytes: ${description}` : 'No language data available.');
    bar.innerHTML = segments.map(language =>
        `<span class="github-language-segment" style="width:${language.percent}%;background-color:${language.color}" aria-hidden="true"></span>`
    ).join('');
    legend.innerHTML = segments.map(language =>
        `<li><span class="github-language-swatch" style="background-color:${language.color}" aria-hidden="true"></span><span>${escapeHTML(language.name)}</span><span>${language.percent.toFixed(1)}%</span></li>`
    ).join('');
}

function renderSyncedGitHubStats(stats) {
    const section = document.getElementById('github-activity');
    const details = document.getElementById('github-synced-details');
    const repos = document.getElementById('stat-repos');
    const contributions = document.getElementById('stat-contributions');
    const badge = document.getElementById('stats-live-badge');
    if (!section || !details || !repos || !contributions || !badge) return;

    repos.textContent = Number(stats.public_repos).toLocaleString();
    contributions.textContent = Number(stats.total_contributions).toLocaleString();
    renderContributionHeatmap(stats.contribution_calendar, stats.total_contributions);
    renderTopLanguages(stats.top_languages);
    const lastSynced = document.getElementById('github-last-synced');
    if (lastSynced) lastSynced.textContent = formatRelativeSyncTime(stats.synced_at);
    details.hidden = false;
    badge.hidden = false;
    section.hidden = false;
    const footerGithubLink = document.getElementById('footer-github-link');
    if (footerGithubLink) footerGithubLink.hidden = false;

    document.querySelectorAll('img[src*="github-readme-stats"], img[src*="github-readme-streak-stats"]')
        .forEach(image => { image.hidden = true; });
}

async function fetchGitHubStats() {
    try {
        const supabase = getSupabase();
        const [statsResult, reposResult] = await Promise.all([
            supabase
                .from('github_stats')
                .select('id, public_repos, total_contributions, contribution_calendar, top_languages, synced_at')
                .eq('id', 1)
                .maybeSingle(),
            supabase
                .from('github_repos')
                .select('repo_id, name, language, languages, stars, forks, html_url, is_fork, is_archived, pushed_at')
        ]);

        if (statsResult.error || reposResult.error) {
            console.warn('GitHub activity query failed.', statsResult.error || reposResult.error);
            return;
        }

        const stats = statsResult.data;
        const repos = reposResult.data;
        const syncedAt = stats?.synced_at;
        const validDate = typeof syncedAt === 'string' && !Number.isNaN(new Date(syncedAt).getTime());
        const validCounts = Number.isFinite(Number(stats?.public_repos)) &&
            Number.isFinite(Number(stats?.total_contributions));
        if (!validDate || !validCounts || !Array.isArray(repos) || repos.length === 0) {
            return;
        }

        renderSyncedGitHubStats(stats);
    } catch (error) {
        console.warn('GitHub activity is unavailable.', error);
    }
}


async function fetchPublicSettings() {
    try {
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from('settings')
            .select('*')
            .eq('id', 1)
            .maybeSingle();
        if (error) return null;
        return data;
    } catch (_) {
        return null;
    }
}

function pickNonEmpty(preferred, fallback) {
    if (typeof preferred === 'string') {
        const cleaned = displayText(preferred);
        return cleaned || fallback;
    }
    return preferred ?? fallback;
}

function getAboutParagraphs(about) {
    return [about.bio1, about.bio2, about.bio3]
        .map(displayText);
}

async function renderPortfolio() {
    const [data, siteSettings] = await Promise.all([getData(), fetchPublicSettings()]);

    // ── General & Settings (per-field non-empty override, portfolio_data fallback) ──
    const s = siteSettings || {};
    document.title = pickNonEmpty(s.seo_title, 'Siddharth Gupta | Computer Science Student & Software Developer');
    const metaDescVal = pickNonEmpty(s.seo_description, '');
    if (metaDescVal) {
        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc) metaDesc.setAttribute('content', metaDescVal);
    }
    const heroHeadline = document.getElementById('hero-headline');
    if (heroHeadline) {
        heroHeadline.textContent = pickNonEmpty(s.headline, 'Building software that solves real problems.');
    }
    const heroSubheadline = document.getElementById('hero-subheadline');
    if (heroSubheadline) {
        heroSubheadline.textContent = pickNonEmpty(
            s.subheadline,
            'I build practical applications, explore intelligent systems, and turn ideas into working software.'
        );
    }
    const heroLocation = document.getElementById('hero-location');
    const heroLocationValue = document.getElementById('hero-location-value');
    const location = displayText(s.location);
    if (heroLocation && heroLocationValue) {
        heroLocationValue.textContent = location;
        heroLocation.hidden = !location;
    }
    const heroAvailability = document.getElementById('hero-availability');
    const heroAvailabilityValue = document.getElementById('hero-availability-value');
    const availability = displayText(s.availability_text);
    if (heroAvailability && heroAvailabilityValue) {
        heroAvailabilityValue.textContent = availability;
        heroAvailability.hidden = !availability;
    }

    // ── Footer ───────────────────────────────
    const footerText = document.getElementById('footer-text-display');
    if (footerText) footerText.textContent = displayText(data.footer?.copyrightText) || `© ${new Date().getFullYear()} Siddharth Gupta`;

    const sortVisible = (arr) => (Array.isArray(arr) ? arr : [])
        .filter(item => item && item.visible !== false)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const setSectionLinksVisible = (sectionId, visible) => {
        document.querySelectorAll(`.nav-link[data-section="${sectionId}"], .footer-nav a[href="#${sectionId}"]`)
            .forEach(link => { link.hidden = !visible; });
    };

    // ── About ─────────────────────────────────
    const about = data.about || {};
    const aboutSection = document.getElementById('about');
    const aboutParagraphs = getAboutParagraphs(about);
    const aboutParagraphElements = ['about-bio1', 'about-bio2', 'about-bio3']
        .map(id => document.getElementById(id));
    aboutParagraphElements.forEach((element, index) => {
        if (!element) return;
        const paragraph = aboutParagraphs[index] || '';
        element.textContent = paragraph;
        element.hidden = !paragraph;
    });
    const hasAboutParagraph = aboutParagraphs.some(Boolean);
    if (aboutSection) aboutSection.hidden = !hasAboutParagraph;
    setSectionLinksVisible('about', hasAboutParagraph);

    // ── Skills ────────────────────────────────
    const skillsGrid = document.getElementById('skills-grid');
    const skillsSection = document.getElementById('skills');
    const skillGroups = new Map();
    for (const skill of sortVisible(about.skills)) {
        const category = displayText(skill.category || skill.title);
        if (!category) continue;

        const group = skillGroups.get(category) || { skills: [], learning: false };
        const listedSkills = Array.isArray(skill.skills)
            ? skill.skills
            : (Array.isArray(skill.items) ? skill.items : null);
        const names = listedSkills || (skill.name || skill.skill
            ? [skill.name || skill.skill || skill.title]
            : String(skill.description || '').split(','));
        names.forEach(name => {
            const cleanedName = displayText(name);
            if (cleanedName) group.skills.push(cleanedName);
        });
        group.learning = group.learning || skill.learning === true || skill.is_learning === true;
        skillGroups.set(category, group);
    }
    if (skillsGrid) {
        skillsGrid.innerHTML = Array.from(skillGroups.entries()).map(([category, group]) => `
            <section class="skill-group">
                <h3>${escapeHTML(category)}${group.learning ? ' <span class="learning-tag">Learning</span>' : ''}</h3>
                <div class="skill-tags">${group.skills.map(name => `<span class="skill-tag">${escapeHTML(name)}</span>`).join('')}</div>
            </section>
        `).join('');
    }
    if (skillsSection) skillsSection.hidden = skillGroups.size === 0;
    setSectionLinksVisible('skills', skillGroups.size > 0);

    // ── Education, experience, and achievements ──
    const resumeSection = document.getElementById('resume');
    const timelineGroups = [
        { id: 'education-group', list: 'education-list', entries: sortVisible(data.education), title: item => item.degree, organization: item => item.school },
        { id: 'experience-group', list: 'experience-list', entries: sortVisible(data.experience), title: item => item.role || item.title, organization: item => item.company || item.organization },
        {
            id: 'achievements-group',
            list: 'certifications-list',
            entries: sortVisible([...(Array.isArray(data.achievements) ? data.achievements : []), ...(Array.isArray(data.certifications) ? data.certifications : [])]),
            title: item => item.title || item.name,
            organization: item => item.organization || item.issuer || item.company
        }
    ];
    let timelineItemCount = 0;
    for (const group of timelineGroups) {
        const groupElement = document.getElementById(group.id);
        const listElement = document.getElementById(group.list);
        const items = group.entries.filter(item => {
            return Boolean(displayText(group.title(item)));
        });
        if (listElement) {
            listElement.innerHTML = items.map(item => {
                const title = displayText(group.title(item));
                const organization = displayText(group.organization(item));
                const date = displayText(item.duration || item.date || item.dates);
                const description = displayText(item.description || item.summary);
                const certificateUrl = safeHttpUrl(item.link);
                const imageUrl = safeHttpUrl(item.image);
                return `
                    <article class="timeline-item">
                        <div class="timeline-dot" aria-hidden="true"></div>
                        <div class="timeline-content">
                            ${date ? `<span class="duration">${escapeHTML(date)}</span>` : ''}
                            ${imageUrl !== '#' ? `<img src="${escapeHTML(imageUrl)}" alt="${escapeHTML(title)}" class="achievement-image" loading="lazy" decoding="async" width="320" height="200">` : ''}
                            <h4>${escapeHTML(title)}</h4>
                            ${organization ? `<span class="company">${escapeHTML(organization)}</span>` : ''}
                            ${description ? `<p class="description">${escapeHTML(description)}</p>` : ''}
                            ${certificateUrl !== '#' ? `<a href="${escapeHTML(certificateUrl)}" target="_blank" rel="noopener noreferrer" class="cert-link">View certificate</a>` : ''}
                        </div>
                    </article>
                `;
            }).join('');
        }
        if (groupElement) groupElement.hidden = items.length === 0;
        timelineItemCount += items.length;
    }
    if (resumeSection) resumeSection.hidden = timelineItemCount === 0;
    setSectionLinksVisible('resume', timelineItemCount > 0);

    // ── Contact links ─────────────────────────
    const contactEmail = document.getElementById('contact-email-display');
    const contactEmailItem = document.getElementById('contact-email-item');
    const email = typeof data.contact?.email === 'string' ? data.contact.email.trim() : '';
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (contactEmail && contactEmailItem && validEmail) {
        contactEmail.href = `mailto:${email}`;
        contactEmail.textContent = email;
        contactEmailItem.hidden = false;
    }
    const contactDetails = document.getElementById('contact-details');
    if (contactDetails) contactDetails.hidden = !validEmail;
    const socials = data.socials || {};
    const profile = data.profile || {};
    const configureContactLink = (id, value) => {
        const element = document.getElementById(id);
        if (!element) return;
        const url = safeHttpUrl(value);
        if (url === '#') {
            element.hidden = true;
            element.removeAttribute('href');
            return;
        }
        element.href = url;
        element.target = '_blank';
        element.rel = 'noopener noreferrer';
        element.hidden = false;
    };
    configureContactLink('contact-linkedin', socials.linkedin);
    configureContactLink('contact-github', socials.github);
    const settingResumeUrl = safeHttpUrl(s.resume_url);
    const profileResumeUrl = safeHttpUrl(profile.resumeUrl);
    configureContactLink('contact-resume', settingResumeUrl !== '#' ? settingResumeUrl : profileResumeUrl);
    const contactSocialsWrap = document.getElementById('contact-socials-wrap');
    const profileLinks = ['contact-linkedin', 'contact-github', 'contact-resume']
        .map(id => document.getElementById(id))
        .filter(Boolean);
    if (contactSocialsWrap) contactSocialsWrap.hidden = profileLinks.every(link => link.hidden);
    const contactSidebar = document.getElementById('contact-sidebar');
    const contactWrapper = document.getElementById('contact-wrapper');
    const hasContactDetails = validEmail || profileLinks.some(link => !link.hidden);
    if (contactSidebar) contactSidebar.hidden = !hasContactDetails;
    if (contactWrapper) contactWrapper.classList.toggle('contact-form-only', !hasContactDetails);

    // ── Socials ──────────────────────────────
    const footerSocials = document.getElementById('footer-socials');
    if (footerSocials) {
        const platforms = {
            github: { icon: `<svg viewBox="0 0 24 24"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.041-1.416-4.041-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>`, label: 'GitHub' },
            linkedin: { icon: `<svg viewBox="0 0 24 24"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg>`, label: 'LinkedIn' },
            twitter: { icon: `<svg viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.736-8.853L1.254 2.25H8.08l4.259 5.631L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>`, label: 'Twitter/X' },
            instagram: { icon: `<svg viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4s1.791-4 4-4 4 1.791 4 4-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>`, label: 'Instagram' }
        };

        const socialHTML = Object.entries(socials)
            .map(([platform, url]) => {
                const p = platforms[platform];
                if (!p) return '';
                const safeUrl = safeHttpUrl(url);
                if (safeUrl === '#') return '';
                return `<a href="${escapeHTML(safeUrl)}" class="social-icon" target="_blank" rel="noopener noreferrer" aria-label="${p.label}">${p.icon}</a>`;
            }).join('');
        if (footerSocials) footerSocials.innerHTML = socialHTML;
    }

    // ── Profile Photo ─────────────────────────
    const heroProfilePhoto = document.getElementById('hero-profile-photo');
    const heroPhotoUrl = safeHttpUrl(profile.photo);
    if (heroProfilePhoto && !profile.photoHidden && heroPhotoUrl !== '#') {
        heroProfilePhoto.src = heroPhotoUrl;
        heroProfilePhoto.alt = `${data.general?.name || 'Profile'} profile photo`;
        heroProfilePhoto.hidden = false;
    } else if (heroProfilePhoto) {
        heroProfilePhoto.removeAttribute('src');
        heroProfilePhoto.hidden = true;
    }

    // ── Resume Button ─────────────────────────
    const resumeBtn = document.getElementById('resume-btn');
    if (resumeBtn) {
        const resumeUrl = settingResumeUrl !== '#' ? settingResumeUrl : profileResumeUrl;
        if (resumeUrl !== '#') {
            resumeBtn.href = resumeUrl;
            resumeBtn.setAttribute('target', '_blank');
            resumeBtn.setAttribute('rel', 'noopener noreferrer');
            resumeBtn.hidden = false;
        } else {
            resumeBtn.hidden = true;
            resumeBtn.removeAttribute('href');
        }
    }
    const navResumeBtn = document.getElementById('nav-resume-btn');
    if (navResumeBtn) {
        const navResumeUrl = settingResumeUrl !== '#' ? settingResumeUrl : profileResumeUrl;
        if (navResumeUrl !== '#') {
            navResumeBtn.href = navResumeUrl;
            navResumeBtn.hidden = false;
        } else {
            navResumeBtn.hidden = true;
            navResumeBtn.removeAttribute('href');
        }
    }
    const githubButton = document.getElementById('hero-github-link');
    if (githubButton) {
        const githubUrl = safeHttpUrl((data.socials || {}).github || 'https://github.com/thesiddharthagupta');
        if (githubUrl !== '#') {
            githubButton.href = githubUrl;
        } else {
            githubButton.hidden = true;
            githubButton.removeAttribute('href');
        }
    }

    // ── About ─────────────────────────────────
    // ── Projects ──────────────────────────────
    const projectGrid = document.getElementById('project-grid');
    if (projectGrid) {
        let projects = [];
        try {
            const supabase = getSupabase();
            const { data: dbProjects, error } = await supabase
                .from('projects')
                .select('id, title, slug, summary, description, overview, contribution, problem, solution, architecture, algorithms, challenges, outcome, tech_stack, language, repo_url, github_url, demo_url, link, homepage_url, status, featured, is_featured, visible, sort_order, display_order, gradient, thumbnail_url, screenshots, updated_at')
                .eq('visible', true)
                .order('featured', { ascending: false })
                .order('sort_order', { ascending: true })
                .order('updated_at', { ascending: false });
            if (error) throw error;
            projects = Array.isArray(dbProjects) && dbProjects.length > 0
                ? dbProjects
                : (Array.isArray(data.projects) ? data.projects : []);
        } catch (e) {
            console.warn('Project query failed; using available portfolio data.', e);
            projects = Array.isArray(data.projects) ? data.projects : [];
        }

        const visibleProjects = projects
            .filter(project => project && project.visible === true && displayText(project.title))
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        const featuredProjects = visibleProjects.filter(project => project.featured === true || project.is_featured === true);
        const selectedProjects = (featuredProjects.length ? featuredProjects : visibleProjects).slice(0, 4);
        const projectSection = document.getElementById('projects');
        if (projectSection) projectSection.hidden = selectedProjects.length === 0;
        setSectionLinksVisible('projects', selectedProjects.length > 0);

        const projectCards = selectedProjects.map(project => {
            const title = displayText(project.title);
            const techStack = Array.isArray(project.tech_stack)
                ? project.tech_stack.map(displayText).filter(Boolean).slice(0, 5)
                : [];
            const description = displayText(project.description);
            const descriptionSummary = description;
            const truncatedDescription = descriptionSummary.length > 180
                ? `${descriptionSummary.slice(0, 177).trimEnd()}...`
                : descriptionSummary;
            const summary = displayText(project.summary) || truncatedDescription;
            const repoUrl = safeHttpUrl(project.repo_url || project.github_url);
            const demoUrl = safeHttpUrl(project.demo_url || project.homepage_url);
            const thumbnailUrl = safeHttpUrl(project.thumbnail_url);
            const status = displayText(project.status);
            const mainLanguage = displayText(project.language)
                ? displayText(project.language)
                : (techStack[0] || '');

            return `
                <article class="project-card">
                    ${thumbnailUrl !== '#' ? `<div class="project-thumbnail"><img src="${escapeHTML(thumbnailUrl)}" alt="${escapeHTML(title)}" loading="lazy" decoding="async" width="640" height="400"></div>` : ''}
                    <div class="project-info">
                        <div class="project-header-row">
                            <h3>${escapeHTML(title)}</h3>
                            ${status ? `<span class="status-badge">${escapeHTML(status)}</span>` : ''}
                        </div>
                        ${summary ? `<p class="project-summary">${escapeHTML(summary)}</p>` : ''}
                        ${techStack.length ? `<div class="project-tags">${techStack.map(tag => `<span class="tag">${escapeHTML(tag)}</span>`).join('')}</div>` : ''}
                        <div class="project-actions">
                            ${repoUrl !== '#' ? `<a class="view-link" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">Repository</a>` : ''}
                            ${demoUrl !== '#' ? `<a class="view-link" href="${escapeHTML(demoUrl)}" target="_blank" rel="noopener noreferrer">Live demo</a>` : ''}
                            ${hasCaseStudyContent(project) ? `<a class="view-link" href="project.html?slug=${encodeURIComponent(project.slug)}">Read case study</a>` : ''}
                            ${SHOW_COVER_LETTER ? `<button type="button" class="btn-cover-letter" data-cover-title="${escapeHTML(title)}" data-cover-description="${escapeHTML(summary || description)}" data-cover-tech="${escapeHTML(techStack.join(', '))}" data-cover-language="${escapeHTML(mainLanguage)}">Cover letter</button>` : ''}
                        </div>
                    </div>
                </article>
            `;
        }).join('');
        projectGrid.innerHTML = projectCards;
        window.initMotionReveals?.();
        const projectsFooter = document.querySelector('.projects-footer-actions');
        if (projectsFooter) projectsFooter.hidden = selectedProjects.length === 0;

        projectGrid.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : null;
            const coverButton = target?.closest('.btn-cover-letter');
            if (!coverButton) return;
            openCoverLetter(
                coverButton.dataset.coverTitle,
                coverButton.dataset.coverDescription,
                coverButton.dataset.coverTech,
                coverButton.dataset.coverLanguage
            );
        });
    }

    // ── Typing Effect ─────────────────────────
}

// ── Cover Letter Logic ──────────────────────
function openCoverLetter(title, desc, tech, lang) {
    const modal = document.getElementById('cover-letter-modal');
    const titleEl = document.getElementById('modal-project-title');
    const contentEl = document.getElementById('cover-letter-content');
    const langEl = document.getElementById('modal-project-lang');

    if (!modal || !contentEl) return;

    titleEl.textContent = title;
    langEl.textContent = lang;
    langEl.style.background = (LANG_COLORS[lang] || LANG_COLORS.default) + '22';
    langEl.style.color = LANG_COLORS[lang] || LANG_COLORS.default;

    const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    const letter = `Date: ${today}

To Whom It May Concern,

I am writing to present my technical project, "${title}", as a testament to my skills and experience as a developer.

In this project, I focused on building a robust solution to ${desc}. By leveraging a modern tech stack including ${tech || lang || 'various technologies'}, I was able to implement ${lang ? 'efficient ' + lang + '-based logic' : 'scalable architecture'} and ensure high performance.

Key Highlights of the Project:
- Purpose: ${desc}
- Technologies Used: ${tech || lang}
- Role: Lead Developer / Architect

This project accurately reflects my problem-solving abilities and my commitment to writing clean, maintainable code. I am confident that the expertise gained through this build makes me a strong candidate for roles requiring ${tech || lang} proficiency.

Thank you for your time and consideration.

Sincerely,
Siddharth Gupta
Computer Science Student & Software Developer`;

    contentEl.textContent = letter;
    coverLetterReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    coverLetterPreviousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.setAttribute('aria-hidden', 'false');
    modal.style.display = 'block';
    document.getElementById('close-cover-modal')?.focus();
}

function closeCoverLetter() {
    const modal = document.getElementById('cover-letter-modal');
    if (!modal || modal.style.display === 'none') return;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = coverLetterPreviousOverflow;
    if (coverLetterReturnFocus?.isConnected) coverLetterReturnFocus.focus();
}

function initCoverLetterModal() {
    const modal = document.getElementById('cover-letter-modal');
    if (!modal) return;

    document.getElementById('close-cover-modal')?.addEventListener('click', closeCoverLetter);
    document.getElementById('copy-cover-letter')?.addEventListener('click', copyCoverLetter);
    document.getElementById('download-cover-letter')?.addEventListener('click', downloadCoverLetter);
    modal.addEventListener('click', event => {
        if (event.target === modal) closeCoverLetter();
    });
    document.addEventListener('keydown', event => {
        if (modal.getAttribute('aria-hidden') !== 'false' || getComputedStyle(modal).display === 'none') return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeCoverLetter();
            return;
        }
        if (event.key !== 'Tab') return;

        const focusable = Array.from(modal.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(element => element.getClientRects().length > 0);
        if (!focusable.length) {
            event.preventDefault();
            modal.querySelector('.modal-content')?.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
            event.preventDefault();
            first.focus();
        }
    });
}

function copyCoverLetter() {
    const text = document.getElementById('cover-letter-content').textContent;
    navigator.clipboard.writeText(text).then(() => {
        alert('Cover letter copied to clipboard.');
    });
}

function downloadCoverLetter() {
    const text = document.getElementById('cover-letter-content').textContent;
    const title = document.getElementById('modal-project-title').textContent;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/\s+/g, '_')}_Cover_Letter.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// ── Scroll behaviors ──────────────────────────
function initScrollBehaviors() {
    const scrollTopBtn = document.getElementById('scroll-top');
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.nav-link[data-section]');

    window.addEventListener('scroll', () => {
        const scrollY = window.scrollY;

        // Scroll-to-top visibility
        if (scrollTopBtn) scrollTopBtn.classList.toggle('visible', scrollY > 400);

        // Active nav link
        let current = '';
        sections.forEach(section => {
            if (section.hidden) return;
            const sectionTop = section.offsetTop - 120;
            if (scrollY >= sectionTop) current = section.getAttribute('id');
        });
        navLinks.forEach(link => {
            link.classList.toggle('active', link.getAttribute('data-section') === current);
        });
    });
}

// ── Hamburger Menu ────────────────────────────
function initHamburger() {
    const hamburger = document.getElementById('hamburger');
    const navLinks = document.getElementById('nav-links');
    if (!hamburger || !navLinks) return;
    const closeMenu = () => {
        hamburger.classList.remove('open');
        navLinks.classList.remove('open');
        hamburger.setAttribute('aria-expanded', 'false');
        hamburger.setAttribute('aria-label', 'Open menu');
        document.body.classList.remove('menu-open');
    };

    hamburger.addEventListener('click', () => {
        const isOpen = navLinks.classList.toggle('open');
        hamburger.classList.toggle('open', isOpen);
        hamburger.setAttribute('aria-expanded', String(isOpen));
        hamburger.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
        document.body.classList.toggle('menu-open', isOpen);
        if (isOpen) navLinks.querySelector('a')?.focus();
    });
    // Close on nav link click
    navLinks.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => {
            closeMenu();
            hamburger.focus();
        });
    });
    // Close on outside click
    document.addEventListener('click', (e) => {
        if (navLinks.classList.contains('open') && !hamburger.contains(e.target) && !navLinks.contains(e.target)) {
            closeMenu();
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && navLinks.classList.contains('open')) {
            closeMenu();
            hamburger.focus();
        }
    });
}

// ── Contact Form ──────────────────────────────
function initContactForm() {
    const form = document.getElementById('dynamic-contact-form');
    if (!form) return;
    const submitBtn = document.getElementById('submit-btn');
    const formMsg = document.getElementById('form-msg');
    const nameInput = document.getElementById('contact-name');
    const emailInput = document.getElementById('contact-email');
    const messageInput = document.getElementById('contact-message');
    const honeypot = document.getElementById('contact-website');
    const fields = [
        [nameInput, document.getElementById('contact-name-error')],
        [emailInput, document.getElementById('contact-email-error')],
        [messageInput, document.getElementById('contact-message-error')]
    ];
    const formStartedAt = Date.now();
    const minimumSubmitTime = 3000;
    const cooldownDuration = 30000;
    let lastRequestAt = 0;
    let messageTimeout;

    fields.forEach(([input, errorElement]) => {
        input.addEventListener('input', () => setFieldError(input, errorElement, ''));
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submitBtn.disabled) return;

        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        const message = messageInput.value.trim();

        if (honeypot.value.trim() || Date.now() - formStartedAt < minimumSubmitTime) {
            completeSuccessfully(name);
            return;
        }

        const firstInvalidField = validateFields(name, email, message);
        if (firstInvalidField) {
            showFormMsg('Please correct the highlighted fields.', 'error');
            firstInvalidField.focus();
            return;
        }

        if (lastRequestAt && Date.now() - lastRequestAt < cooldownDuration) {
            showFormMsg('Please wait before sending another message.', 'error');
            return;
        }

        clearTimeout(messageTimeout);
        formMsg.textContent = '';
        setLoading(true);
        lastRequestAt = Date.now();

        try {
            const supabase = getSupabase();
            const { error } = await supabase
                .from('contact_messages')
                .insert([{ name, email, message }]);

            if (error) {
                showFormMsg('Failed to send message. Please try again.', 'error');
            } else {
                // Send email using EmailJS only if DB insert succeeds and SDK is loaded
                if (typeof emailjs !== 'undefined') {
                    try {
                        await emailjs.send("service_j0wbcon", "template_kpujbj8", {
                            name: name,
                            email: email,
                            message: message,
                            title: "Portfolio Contact Form",
                            time: new Date().toLocaleString()
                        });
                    } catch (_) {
                        console.warn('EmailJS notification failed.');
                    }
                } else {
                    console.warn('EmailJS SDK not loaded, skipping email notification.');
                }

                completeSuccessfully(name);
            }
        } catch (_) {
            showFormMsg('Network error. Please email me directly.', 'error');
        } finally {
            setLoading(false);
        }
    });

    function validateFields(name, email, message) {
        let firstInvalidField = null;
        const setError = (input, errorElement, error) => {
            setFieldError(input, errorElement, error);
            if (error && !firstInvalidField) firstInvalidField = input;
        };

        setError(nameInput, fields[0][1],
            !name ? 'Enter your name.' :
                name.length > 100 ? 'Name must be 100 characters or fewer.' : '');
        setError(emailInput, fields[1][1],
            !email ? 'Enter your email address.' :
                email.length > 254 ? 'Email must be 254 characters or fewer.' :
                    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter a valid email address.' : '');
        setError(messageInput, fields[2][1],
            message.length < 10 ? 'Message must be at least 10 characters.' :
                message.length > 2000 ? 'Message must be 2,000 characters or fewer.' : '');
        return firstInvalidField;
    }

    function setFieldError(input, errorElement, message) {
        errorElement.textContent = message;
        if (message) {
            input.setAttribute('aria-invalid', 'true');
        } else {
            input.removeAttribute('aria-invalid');
        }
    }

    function completeSuccessfully(name) {
        fields.forEach(([input, errorElement]) => setFieldError(input, errorElement, ''));
        const suffix = name ? `, ${name}` : '';
        showFormMsg(`Message sent. I will get back to you soon${suffix}.`, 'success');
        form.reset();
    }

    function setLoading(on) {
        submitBtn.classList.toggle('loading', on);
        submitBtn.disabled = on;
    }

    function showFormMsg(text, type) {
        formMsg.textContent = text;
        formMsg.className = `form-message ${type === 'success' ? 'msg-success' : 'msg-error'}`;
        clearTimeout(messageTimeout);
        messageTimeout = setTimeout(() => {
            formMsg.textContent = '';
            formMsg.className = 'form-message';
        }, 7000);
    }
}


// ── Theme Toggle & Search Shortcut ────────────
function initThemeToggle() {
    const toggle = document.getElementById('theme-toggle');
    if (!toggle) return;
    toggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('portfolio_theme', next); } catch (_) {}
    });

}

// ── Init ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    if (window.NeuralGrid && document.getElementById('neural-grid-canvas') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        window.portfolioNeuralGrid = new window.NeuralGrid('neural-grid-canvas', { showGlobe: true });
    }
    initThemeToggle();
    initCoverLetterModal();
    await renderPortfolio();
    window.startHeroReveal?.();
    window.initMotionReveals?.();
    initScrollBehaviors();
    initHamburger();
    initContactForm();

    // Fetch live GitHub stats (non-blocking)
    fetchGitHubStats();
});
