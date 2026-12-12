/* Global UI — nav overlay + header scroll progress. Every init is guarded. */
document.addEventListener('DOMContentLoaded', () => {
    /* ---- Full-screen nav overlay ---- */
    const nav = document.getElementById('primary-nav');
    const toggle = document.querySelector('[data-nav-toggle]');
    if (nav && toggle) {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const focusables = () => [toggle, ...nav.querySelectorAll('a[href], button')];

        const open = () => {
            nav.hidden = false;
            requestAnimationFrame(() => nav.classList.add('is-open'));
            toggle.setAttribute('aria-expanded', 'true');
            document.documentElement.style.overflow = 'hidden';
            const first = nav.querySelector('a[href]');
            if (first) first.focus();
        };

        const close = (returnFocus = true) => {
            nav.classList.remove('is-open');
            toggle.setAttribute('aria-expanded', 'false');
            document.documentElement.style.overflow = '';
            const hide = () => { if (!nav.classList.contains('is-open')) nav.hidden = true; };
            if (reduceMotion) hide(); else nav.addEventListener('transitionend', hide, { once: true });
            if (returnFocus) toggle.focus();
        };

        toggle.addEventListener('click', () => (nav.hidden ? open() : close()));
        nav.addEventListener('click', (e) => { if (e.target.closest('a[href]')) close(false); });

        document.addEventListener('keydown', (e) => {
            if (nav.hidden) return;
            if (e.key === 'Escape') { close(); return; }
            if (e.key !== 'Tab') return;
            const items = focusables();
            const first = items[0];
            const last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        });
    }

    /* ---- Header: scroll % indicator + solid background once past the hero ---- */
    const header = document.getElementById('header');
    const progress = document.querySelector('[data-scroll-progress]');
    const hero = document.getElementById('hero');
    if (header || progress) {
        let ticking = false;
        const update = () => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            if (progress) progress.textContent = max > 0 ? Math.round((window.scrollY / max) * 100) : 0;
            if (header) {
                // While the hero is pinned its top stays at 0, so the header stays transparent;
                // once the hero (or the page) starts moving up under the header, go solid.
                const scrolledAway = hero
                    ? hero.getBoundingClientRect().top < -2
                    : window.scrollY > header.offsetHeight;
                header.classList.toggle('is-solid', scrolledAway);
            }
            ticking = false;
        };
        window.addEventListener('scroll', () => {
            if (!ticking) { requestAnimationFrame(update); ticking = true; }
        }, { passive: true });
        update();
    }
});
