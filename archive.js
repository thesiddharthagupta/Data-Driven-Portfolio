function escapeHTML(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function cleanText(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    return /^(?:TODO\b|TBD\b|N\/A\b|PLACEHOLDER\b|NO DESCRIPTION PROVIDED\b)/i.test(text) ? '' : text;
}

function hasCaseStudyContent(project) {
    return typeof project?.slug === 'string' &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug) &&
        ['overview', 'problem', 'solution', 'architecture', 'challenges', 'outcome']
            .some(field => cleanText(project[field]));
}

function safeHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
        const url = new URL(value.trim());
        return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname ? url.href : '';
    } catch (_) {
        return '';
    }
}

function normalizeRepoUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)www\./, '$1')
        .replace(/\.git\/?$/, '')
        .replace(/\/+$/, '');
}

function getProjectTerms(project) {
    const techStack = Array.isArray(project.tech_stack) ? project.tech_stack.map(cleanText).filter(Boolean) : [];
    const language = cleanText(project.language);
    return { language, techStack };
}

function renderProjectCard(project) {
    const title = cleanText(project.title);
    const { language, techStack } = getProjectTerms(project);
    const description = cleanText(project.description);
    const shortDescription = description.length > 180
        ? `${description.slice(0, 177).trimEnd()}...`
        : description;
    const summary = cleanText(project.summary) || shortDescription;
    const status = cleanText(project.status);
    const thumbnailUrl = safeHttpUrl(project.thumbnail_url);
    const repositoryUrl = safeHttpUrl(project.repo_url || project.github_url);
    const demoUrl = safeHttpUrl(project.demo_url || project.homepage_url);

    return `
        <article class="project-card">
            ${thumbnailUrl ? `<div class="project-thumbnail"><img src="${escapeHTML(thumbnailUrl)}" alt="${escapeHTML(title)}" loading="lazy" decoding="async" width="640" height="400"></div>` : ''}
            <div class="project-info">
                <div class="project-header-row">
                    <h3>${escapeHTML(title)}</h3>
                    ${status ? `<span class="status-badge">${escapeHTML(status)}</span>` : ''}
                </div>
                ${summary ? `<p class="project-summary">${escapeHTML(summary)}</p>` : ''}
                ${techStack.length ? `<div class="project-tags">${techStack.slice(0, 5).map(tag => `<span class="tag">${escapeHTML(tag)}</span>`).join('')}</div>` : ''}
                <div class="project-actions">
                    ${repositoryUrl ? `<a class="view-link" href="${escapeHTML(repositoryUrl)}" target="_blank" rel="noopener noreferrer">Repository</a>` : ''}
                    ${demoUrl ? `<a class="view-link" href="${escapeHTML(demoUrl)}" target="_blank" rel="noopener noreferrer">Live demo</a>` : ''}
                    ${hasCaseStudyContent(project) ? `<a class="view-link" href="project.html?slug=${encodeURIComponent(project.slug)}">Read case study</a>` : ''}
                </div>
            </div>
        </article>
    `;
}

function renderRepositoryCard(repo) {
    const name = cleanText(repo.name);
    if (!name) return '';
    const description = cleanText(repo.description);
    const language = cleanText(repo.language);
    const pushedDate = typeof repo.pushed_at === 'string' && !Number.isNaN(Date.parse(repo.pushed_at))
        ? new Date(repo.pushed_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
        : 'Unknown';
    const stars = Number.isFinite(Number(repo.stars)) ? Math.max(0, Number(repo.stars)).toLocaleString() : '0';
    const url = safeHttpUrl(repo.html_url);
    if (!url) return '';

    return `
        <article class="other-repository-card">
            <h3><a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(name)}</a></h3>
            ${description ? `<p>${escapeHTML(description)}</p>` : ''}
            <ul class="other-repository-meta">
                ${language ? `<li>${escapeHTML(language)}</li>` : ''}
                <li>${stars} stars</li>
                <li>Last pushed ${escapeHTML(pushedDate)}</li>
            </ul>
        </article>
    `;
}

document.addEventListener('DOMContentLoaded', () => {
    const grid = document.getElementById('all-projects-grid');
    const projectCount = document.getElementById('project-count');
    const searchInput = document.getElementById('project-search');
    const technologyFilters = document.getElementById('technology-filters');
    const statusFilterSection = document.getElementById('status-filter-section');
    const statusFilters = document.getElementById('status-filters');
    const otherRepositories = document.getElementById('other-repositories');
    const otherRepositoryGrid = document.getElementById('other-repository-grid');
    const themeToggle = document.getElementById('theme-toggle');
    const hamburger = document.getElementById('hamburger');
    const navLinks = document.getElementById('nav-links');

    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', next);
            try { localStorage.setItem('portfolio_theme', next); } catch (_) {}
        });
    }
    if (hamburger && navLinks) {
        const closeMenu = () => {
            hamburger.classList.remove('open');
            navLinks.classList.remove('open');
            hamburger.setAttribute('aria-expanded', 'false');
            hamburger.setAttribute('aria-label', 'Open menu');
            document.body.classList.remove('menu-open');
        };
        hamburger.addEventListener('click', () => {
            const open = navLinks.classList.toggle('open');
            hamburger.classList.toggle('open', open);
            hamburger.setAttribute('aria-expanded', String(open));
            hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
            document.body.classList.toggle('menu-open', open);
            if (open) navLinks.querySelector('a')?.focus();
        });
        navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
        document.addEventListener('click', event => {
            if (navLinks.classList.contains('open') && !hamburger.contains(event.target) && !navLinks.contains(event.target)) {
                closeMenu();
            }
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && navLinks.classList.contains('open')) {
                closeMenu();
                hamburger.focus();
            }
        });
    }
    if (searchInput) {
        searchInput.addEventListener('input', renderFilteredProjects);
    }

    let projects = [];
    let projectsReadSuccessfully = false;
    let selectedTerm = '';
    let selectedStatus = '';

    function renderFilteredProjects() {
        const searchTerm = cleanText(searchInput?.value).toLowerCase();
        const filtered = projects.filter(project => {
            const { language, techStack } = getProjectTerms(project);
            const status = cleanText(project.status);
            const searchable = [
                project.title,
                project.description,
                project.summary,
                language,
                ...techStack
            ].map(cleanText).join(' ').toLowerCase();
            const termMatch = !selectedTerm || [language, ...techStack]
                .some(term => term.toLowerCase() === selectedTerm);
            const statusMatch = !selectedStatus || status.toLowerCase() === selectedStatus;
            return termMatch && statusMatch && searchable.includes(searchTerm);
        });
        grid.innerHTML = filtered.length
            ? filtered.map(renderProjectCard).join('')
            : '<p class="no-projects">No projects found matching your filters.</p>';
        window.initMotionReveals?.();
        projectCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'project' : 'projects'}`;
    }

    function renderFilterButtons(container, entries, selectedValue, onSelect, allLabel) {
        const uniqueEntries = Array.from(new Map(entries.map(value => [value.toLowerCase(), value])).values());
        const buttons = [['', allLabel], ...uniqueEntries.map(value => [value.toLowerCase(), value])];
        container.innerHTML = buttons.map(([value, label]) => `
            <button type="button" class="project-filter-chip" data-filter-value="${escapeHTML(value)}" aria-pressed="${value === selectedValue}">
                ${escapeHTML(label)}
            </button>
        `).join('');
        container.querySelectorAll('button').forEach(button => {
            button.addEventListener('click', () => onSelect(button.dataset.filterValue || ''));
        });
    }

    function renderFilters() {
        const terms = [];
        const statuses = [];
        projects.forEach(project => {
            const { language, techStack } = getProjectTerms(project);
            if (language) terms.push(language);
            terms.push(...techStack);
            const status = cleanText(project.status);
            if (status) statuses.push(status);
        });

        renderFilterButtons(technologyFilters, terms, selectedTerm, value => {
            selectedTerm = value;
            renderFilters();
            renderFilteredProjects();
        }, 'All');

        const distinctStatuses = Array.from(new Set(statuses.map(value => value.toLowerCase())));
        statusFilterSection.hidden = distinctStatuses.length < 2;
        if (distinctStatuses.length >= 2) {
            renderFilterButtons(statusFilters, statuses, selectedStatus, value => {
                selectedStatus = value;
                renderFilters();
                renderFilteredProjects();
            }, 'All statuses');
        } else {
            selectedStatus = '';
        }
    }

    async function loadIntroAndFooter() {
        try {
            const supabase = getSupabase();
            const [settingsResult, portfolioData] = await Promise.all([
                supabase.from('settings').select('subheadline').eq('id', 1).maybeSingle(),
                getData()
            ]);
            if (settingsResult.error) throw settingsResult.error;
            const intro = cleanText(settingsResult.data?.subheadline);
            const introElement = document.getElementById('projects-intro');
            introElement.textContent = intro;
            introElement.hidden = !intro;
            const footerText = document.getElementById('footer-text-display');
            footerText.textContent = cleanText(portfolioData?.footer?.copyrightText) || `© ${new Date().getFullYear()} Siddharth Gupta`;
            renderFooterSocials(portfolioData?.socials || {});
        } catch (error) {
            console.warn('Archive introduction or footer settings are unavailable.', error);
        }
    }

    function renderFooterSocials(socials) {
        const platforms = {
            github: {
                label: 'GitHub',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.041-1.416-4.041-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>'
            },
            linkedin: {
                label: 'LinkedIn',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg>'
            },
            twitter: {
                label: 'Twitter/X',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.736-8.853L1.254 2.25H8.08l4.259 5.631L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>'
            },
            instagram: {
                label: 'Instagram',
                icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4s1.791-4 4-4 4 1.791 4 4-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>'
            }
        };
        const links = Object.entries(socials)
            .map(([platform, value]) => {
                const definition = platforms[platform];
                const url = safeHttpUrl(value);
                if (!url || !definition) return '';
                return `<a href="${escapeHTML(url)}" class="social-icon" target="_blank" rel="noopener noreferrer" aria-label="${definition.label}">${definition.icon}</a>`;
            })
            .join('');
        document.getElementById('footer-socials').innerHTML = links;
    }

    async function loadProjects() {
        try {
            const supabase = getSupabase();
            const { data, error } = await supabase
                .from('projects')
                .select('id, title, slug, summary, description, overview, contribution, problem, solution, architecture, algorithms, challenges, outcome, tech_stack, language, repo_url, github_url, demo_url, link, homepage_url, status, featured, is_featured, visible, sort_order, display_order, gradient, thumbnail_url, screenshots, updated_at')
                .eq('visible', true)
                .order('sort_order', { ascending: true });
            if (error) throw error;
            projects = (Array.isArray(data) ? data : [])
                .filter(project => project && project.visible === true && cleanText(project.title))
                .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
            projectsReadSuccessfully = true;
            renderFilters();
            renderFilteredProjects();
        } catch (error) {
            console.error('Could not load archive projects.', error);
            grid.innerHTML = '<p class="no-projects">Projects are unavailable right now.</p>';
            projectCount.textContent = 'Projects are unavailable';
        }
    }

    async function loadOtherRepositories() {
        if (!projectsReadSuccessfully) return;
        try {
            const supabase = getSupabase();
            const { data, error } = await supabase
                .from('github_repos')
                .select('repo_id, name, description, language, stars, html_url, is_fork, is_archived, pushed_at');
            if (error) throw error;
            if (!Array.isArray(data) || data.length === 0) return;

            const projectUrls = new Set();
            projects.forEach(project => {
                [project.repo_url, project.github_url, project.link]
                    .map(normalizeRepoUrl)
                    .filter(Boolean)
                    .forEach(url => projectUrls.add(url));
            });
            const unmatched = data.filter(repo =>
                repo && repo.is_fork !== true && repo.is_archived !== true &&
                !projectUrls.has(normalizeRepoUrl(repo.html_url))
            );
            const cards = unmatched.map(renderRepositoryCard).filter(Boolean);
            if (cards.length) {
                otherRepositoryGrid.innerHTML = cards.join('');
                otherRepositories.hidden = false;
            }
        } catch (error) {
            console.warn('Other public repositories could not be loaded.', error);
            otherRepositories.hidden = true;
        }
    }

    Promise.all([loadIntroAndFooter(), loadProjects()]).then(() => loadOtherRepositories());
});
