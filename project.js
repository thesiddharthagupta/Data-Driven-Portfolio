const PROJECT_COLUMNS = 'id, title, slug, summary, description, overview, contribution, problem, solution, architecture, algorithms, challenges, outcome, tech_stack, language, repo_url, github_url, demo_url, homepage_url, status, featured, is_featured, visible, sort_order, screenshots';
const VALID_PROJECT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROJECT_SECTIONS = [
    ['overview', 'Overview'],
    ['contribution', 'My contribution'],
    ['problem', 'Problem'],
    ['solution', 'Solution'],
    ['architecture', 'Architecture'],
    ['algorithms', 'Algorithms and key logic'],
    ['challenges', 'Challenges'],
    ['outcome', 'Outcome']
];

function projectText(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    return /^(?:TODO\b|TBD\b|N\/A\b|PLACEHOLDER\b|NO DESCRIPTION PROVIDED\b)/i.test(text) ? '' : text;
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

function appendProjectText(parent, value) {
    const blocks = value.replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/).filter(Boolean);
    for (const block of blocks) {
        let paragraphLines = [];
        let list = null;
        const flushParagraph = () => {
            if (!paragraphLines.length) return;
            const paragraph = document.createElement('p');
            paragraph.textContent = paragraphLines.join('\n');
            parent.appendChild(paragraph);
            paragraphLines = [];
        };
        for (const line of block.split('\n')) {
            if (line.startsWith('- ')) {
                flushParagraph();
                if (!list) {
                    list = document.createElement('ul');
                    parent.appendChild(list);
                }
                const item = document.createElement('li');
                item.textContent = line.slice(2).trim();
                list.appendChild(item);
            } else {
                list = null;
                paragraphLines.push(line);
            }
        }
        flushParagraph();
    }
}

function createProjectLink(label, rawUrl) {
    const url = safeHttpUrl(rawUrl);
    if (!url) return null;
    const link = document.createElement('a');
    link.className = 'view-link';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    return link;
}

function renderProjectSection(project, field) {
    const text = projectText(project[field]);
    const section = document.getElementById(`section-${field}`);
    const content = document.getElementById(`content-${field}`);
    section.hidden = !text;
    if (text) appendProjectText(content, text);
}

function renderScreenshots(project, title) {
    const grid = document.getElementById('project-screenshots');
    const items = Array.isArray(project.screenshots) ? project.screenshots : [];
    let number = 0;
    for (const item of items) {
        const url = safeHttpUrl(item);
        if (!url) continue;
        number += 1;
        const image = document.createElement('img');
        image.src = url;
        image.alt = `Screenshot ${number} of ${title}`;
        image.loading = 'lazy';
        image.decoding = 'async';
        image.width = 640;
        image.height = 400;
        grid.appendChild(image);
    }
    document.getElementById('section-screenshots').hidden = number === 0;
}

function renderProject(project, slug) {
    const title = projectText(project.title) || 'Project';
    document.getElementById('project-loading').hidden = true;
    document.getElementById('project-detail').hidden = false;
    document.getElementById('project-title').textContent = title;
    document.getElementById('breadcrumb-project-title').textContent = title;

    const summary = projectText(project.summary);
    const summaryElement = document.getElementById('project-summary');
    summaryElement.textContent = summary;
    summaryElement.hidden = !summary;

    const status = projectText(project.status);
    const statusElement = document.getElementById('project-status');
    statusElement.textContent = status;
    statusElement.hidden = !status;

    const actions = document.getElementById('project-actions');
    [createProjectLink('Repository', project.repo_url || project.github_url),
        createProjectLink('Live demo', project.demo_url || project.homepage_url)]
        .filter(Boolean)
        .forEach(link => actions.appendChild(link));

    const tags = document.getElementById('project-tags');
    const techStack = Array.isArray(project.tech_stack) ? project.tech_stack : [];
    for (const value of techStack) {
        const text = projectText(value);
        if (!text) continue;
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = text;
        tags.appendChild(tag);
    }
    const language = projectText(project.language);
    const languageElement = document.getElementById('project-language');
    languageElement.textContent = language ? `Language: ${language}` : '';
    languageElement.hidden = !language;

    PROJECT_SECTIONS.forEach(([field]) => renderProjectSection(project, field));
    renderScreenshots(project, title);
    updateProjectMetadata(project, title, slug);
}

function updateProjectMetadata(project, title, slug) {
    const description = projectText(project.summary) ||
        projectText(project.overview) ||
        projectText(project.description) ||
        `${title} — project case study by Siddharth Gupta.`;
    const canonical = new URL('https://siddharthgupta.com.np/project.html');
    canonical.searchParams.set('slug', slug);
    document.title = `${title} | Siddharth Gupta`;
    document.querySelector('meta[name="description"]').content = description;
    // Link-preview crawlers do not run JS, so social previews show the generic static tags.
    document.querySelector('meta[property="og:title"]').content = document.title;
    document.querySelector('meta[property="og:description"]').content = description;
    document.querySelector('meta[property="og:url"]').content = canonical.href;
    document.querySelector('link[rel="canonical"]').href = canonical.href;
}

function showProjectNotFound(message) {
    document.getElementById('project-loading').hidden = true;
    document.getElementById('project-detail').hidden = true;
    const state = document.getElementById('project-not-found');
    document.getElementById('project-not-found-title').textContent = 'Project not found';
    document.getElementById('project-not-found-message').textContent = message;
    state.hidden = false;
    const noIndex = document.createElement('meta');
    noIndex.name = 'robots';
    noIndex.content = 'noindex, nofollow';
    document.head.appendChild(noIndex);
}

function hasCaseStudyContent(project) {
    return typeof project?.slug === 'string' &&
        VALID_PROJECT_SLUG.test(project.slug) &&
        ['overview', 'problem', 'solution', 'architecture', 'challenges', 'outcome']
            .some(field => projectText(project[field]));
}

function renderProjectPagination(project, projects) {
    const eligible = projects
        .filter(item => item && item.visible === true &&
            (item.featured === true || item.is_featured === true) &&
            hasCaseStudyContent(item))
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
    const currentIndex = eligible.findIndex(item => item.slug === project.slug);
    if (currentIndex < 0) return;
    const pagination = document.getElementById('project-pagination');
    const previous = eligible[currentIndex - 1];
    const next = eligible[currentIndex + 1];
    for (const [item, label, side] of [
        [previous, 'Previous project', 'previous'],
        [next, 'Next project', 'next']
    ]) {
        if (!item) continue;
        const link = document.createElement('a');
        link.className = `case-study-page-link case-study-page-link-${side}`;
        link.href = `project.html?slug=${encodeURIComponent(item.slug)}`;
        const direction = document.createElement('span');
        direction.className = 'case-study-page-direction';
        direction.textContent = label;
        const title = document.createElement('span');
        title.className = 'case-study-page-title';
        title.textContent = projectText(item.title) || 'Project';
        link.append(direction, title);
        pagination.appendChild(link);
    }
    pagination.hidden = pagination.childElementCount === 0;
}

async function renderProjectFooter() {
    const data = await getData();
    const footerText = projectText(data?.footer?.copyrightText) ||
        `© ${new Date().getFullYear()} Siddharth Gupta`;
    document.getElementById('footer-text-display').textContent = footerText;
    const socials = data?.socials || {};
    const labels = {
        github: { label: 'GH - GitHub', text: 'GH' },
        linkedin: { label: 'in - LinkedIn', text: 'in' },
        twitter: { label: 'X - Twitter/X', text: 'X' },
        instagram: { label: 'IG - Instagram', text: 'IG' }
    };
    const container = document.getElementById('footer-socials');
    for (const [platform, entry] of Object.entries(labels)) {
        const url = safeHttpUrl(socials[platform]);
        if (!url) continue;
        const link = document.createElement('a');
        link.className = 'social-icon';
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', entry.label);
        link.textContent = entry.text;
        container.appendChild(link);
    }
}

function setupProjectNavigation() {
    const themeToggle = document.getElementById('theme-toggle');
    themeToggle.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try {
            localStorage.setItem('portfolio_theme', next);
        } catch (_) {}
    });

    const hamburger = document.getElementById('hamburger');
    const navLinks = document.getElementById('nav-links');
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
        if (navLinks.classList.contains('open') &&
            !hamburger.contains(event.target) &&
            !navLinks.contains(event.target)) closeMenu();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && navLinks.classList.contains('open')) {
            closeMenu();
            hamburger.focus();
        }
    });
}

async function loadProjectCaseStudy() {
    await renderProjectFooter();
    const slug = new URLSearchParams(window.location.search).get('slug');
    if (!slug || !VALID_PROJECT_SLUG.test(slug)) {
        showProjectNotFound('This project could not be found.');
        return;
    }

    let project;
    try {
        const supabase = getSupabase();
        const { data: matchingProject, error: matchError } = await supabase
            .from('projects')
            .select('id, slug, visible')
            .eq('slug', slug)
            .eq('visible', true)
            .maybeSingle();
        if (matchError) throw matchError;
        if (!matchingProject || matchingProject.visible !== true || matchingProject.slug !== slug) {
            showProjectNotFound('This project could not be found.');
            return;
        }

        const { data, error } = await supabase
            .from('projects')
            .select(PROJECT_COLUMNS)
            .eq('slug', slug)
            .eq('visible', true)
            .maybeSingle();
        if (error) throw error;
        project = data;
    } catch (error) {
        console.warn('Could not load this project case study.', error);
        showProjectNotFound('This project could not be loaded right now.');
        return;
    }
    if (!project || project.visible !== true || project.slug !== slug) {
        showProjectNotFound('This project could not be found.');
        return;
    }
    renderProject(project, slug);
    window.initMotionReveals?.();

    try {
        const supabase = getSupabase();
        const { data: featuredProjects, error } = await supabase
            .from('projects')
            .select(PROJECT_COLUMNS)
            .eq('visible', true)
            .or('featured.eq.true,is_featured.eq.true')
            .order('sort_order', { ascending: true });
        if (error) throw error;
        renderProjectPagination(project, Array.isArray(featuredProjects) ? featuredProjects : []);
        window.initMotionReveals?.();
    } catch (error) {
        console.warn('Could not load featured project navigation.', error);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    setupProjectNavigation();
    loadProjectCaseStudy();
});
