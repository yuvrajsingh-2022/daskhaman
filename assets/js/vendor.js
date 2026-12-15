/* Global UI — nav overlay + header scroll progress. Every init is guarded. */
    /* ---- Lenis smooth scroll (lenis 1.1.13, CDN). Off with reduced motion or if the script fails to load.
       ScrollTrigger hears the native scroll events Lenis produces; it is paused while the loader,
       the nav overlay or the lightbox is open (window.lenis.stop / start). ---- */
    if (window.Lenis && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const lenis = new Lenis({ lerp: 0.09, anchors: { offset: -80 } });
        window.lenis = lenis;
        const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
        requestAnimationFrame(raf);
        if (window.ScrollTrigger) lenis.on('scroll', () => ScrollTrigger.update());
        // the preloader holds the page still: pause until hero.js removes it
        if (document.querySelector('[data-loader]')) {
            lenis.stop();
            const mo = new MutationObserver(() => { if (!document.querySelector('[data-loader]')) { lenis.start(); mo.disconnect(); } });
            mo.observe(document.body, { childList: true });
        }
    }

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
            if (window.lenis) window.lenis.stop();
            const first = nav.querySelector('a[href]');
            if (first) first.focus();
        };

        const close = (returnFocus = true) => {
            nav.classList.remove('is-open');
            toggle.setAttribute('aria-expanded', 'false');
            document.documentElement.style.overflow = '';
            if (window.lenis) window.lenis.start();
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
            // thin bar along the header: how far along the journey the visitor is
            if (progress) progress.style.transform = `scaleX(${max > 0 ? Math.min(window.scrollY / max, 1) : 0})`;
            if (header) {
                // While the hero is pinned (its bottom still below the screen) the header stays transparent;
                // once the hero starts moving up under the header, go solid.
                const scrolledAway = hero
                    ? hero.getBoundingClientRect().bottom < window.innerHeight - 2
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

    /* ---- Lightbox: <a data-lightbox href="large.webp"> opens the large image in a <dialog> ---- */
    const lightboxLinks = document.querySelectorAll('[data-lightbox]');
    if (lightboxLinks.length && window.HTMLDialogElement) {
        const dialog = document.createElement('dialog');
        dialog.className = 'lightbox';
        dialog.setAttribute('aria-label', 'Enlarged image');
        dialog.innerHTML = '<button class="lightbox__close" type="button" aria-label="Close">'
            + '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
            + '</button><img class="lightbox__img" alt="">';
        document.body.append(dialog);
        const img = dialog.querySelector('.lightbox__img');
        lightboxLinks.forEach((a) => a.addEventListener('click', (e) => {
            e.preventDefault();
            img.src = a.href;
            img.alt = a.querySelector('img')?.alt || '';
            dialog.showModal();
            if (window.lenis) window.lenis.stop();
            document.documentElement.style.overflow = 'hidden';
            if (window.lenis) window.lenis.stop();
        }));
        dialog.querySelector('.lightbox__close').addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });   // click the backdrop
        dialog.addEventListener('close', () => { document.documentElement.style.overflow = ''; img.removeAttribute('src'); if (window.lenis) window.lenis.start(); });
    }

    /* ---- Outlet search: [data-outlet-search] filters [data-outlet] items by their text ---- */
    const search = document.querySelector('[data-outlet-search]');
    if (search) {
        const count = document.querySelector('[data-outlet-count]');
        const empty = document.querySelector('[data-outlet-empty]');
        const filter = () => {
            const outlets = [...document.querySelectorAll('[data-outlet]')];   // live: order/menu.js adds shops from the database
            const q = search.value.trim().toLowerCase();
            let shown = 0;
            outlets.forEach((li) => {
                const hit = !q || li.textContent.toLowerCase().includes(q);
                li.hidden = !hit;
                if (hit) shown++;
            });
            if (count) count.textContent = `Showing ${shown} of ${outlets.length} outlets`;
            if (empty) empty.hidden = shown > 0;
        };
        search.addEventListener('input', filter);
        document.addEventListener('outlets:changed', filter);
        filter();
    }
});
