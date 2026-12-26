(function () {
    const revealSelector = '.reveal-on-scroll, .stagger-item, .section-header-editorial, .project-card, .skill-group, .timeline-item, .case-study-section, .case-study-page-link';
    let revealObserver;

    function prefersReducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function initMotionReveals(root) {
        if (prefersReducedMotion() || !('IntersectionObserver' in window)) return;

        const scope = root || document;
        const targets = scope.querySelectorAll(revealSelector);
        if (!targets.length) return;

        if (!revealObserver) {
            revealObserver = new IntersectionObserver((entries, observer) => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.remove('motion-pending');
                    entry.target.classList.add('motion-visible');
                    observer.unobserve(entry.target);
                });
            }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });
        }

        targets.forEach(target => {
            if (target.dataset.motionRevealInitialized === 'true' || target.closest('[hidden]')) return;
            target.dataset.motionRevealInitialized = 'true';
            const siblings = Array.from(target.parentElement.children)
                .filter(sibling => sibling.matches(revealSelector));
            const index = Math.max(0, siblings.indexOf(target));
            target.style.setProperty('--motion-stagger-delay', `${Math.min(index, 3) * 35}ms`);
            target.classList.add('motion-pending');
            revealObserver.observe(target);
        });
    }

    function startHeroReveal() {
        if (prefersReducedMotion()) return;
        const hero = document.querySelector('.hero');
        if (!hero) return;
        window.requestAnimationFrame(() => hero.classList.add('hero-motion-active'));
    }

    function initNavigationMotion() {
        const navbar = document.getElementById('navbar');
        if (!navbar) return;
        const updateScrolledState = () => navbar.classList.toggle('scrolled', window.scrollY > 80);
        window.addEventListener('scroll', updateScrolledState, { passive: true });
        updateScrolledState();
    }

    window.initMotionReveals = initMotionReveals;
    window.startHeroReveal = startHeroReveal;
    document.addEventListener('DOMContentLoaded', () => {
        initNavigationMotion();
        initMotionReveals();
    });
})();
