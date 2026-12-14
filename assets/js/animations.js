/* Scroll animations — GSAP 3.12.5 + ScrollTrigger, attribute-driven (CLAUDE.md §8). */
document.addEventListener('DOMContentLoaded', () => {
    if (!window.gsap || !window.ScrollTrigger) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.registerPlugin(ScrollTrigger);

    const PRESETS = {
        'fade-up':    { y: 40,  opacity: 0 },
        'fade-down':  { y: -40, opacity: 0 },
        'fade-left':  { x: 40,  opacity: 0 },
        'fade-right': { x: -40, opacity: 0 },
        'fade-in':    { opacity: 0 },
        'zoom-in':    { scale: 0.92, opacity: 0 },
    };
    const sec = (value, fallbackMs) => (parseFloat(value) || fallbackMs) / 1000;
    const onScroll = (el) => ({ trigger: el, start: 'top 85%', once: true });

    /* Cards carry `transition: var(--transition)` (= `all .3s`) for hover. That CSS transition
       fights GSAP's per-frame inline opacity/transform, so the entrance stalls and never shows.
       Switch the CSS transition off while GSAP animates, then clear every inline prop GSAP wrote
       so the stylesheet's hover transition works again. */
    const reveal = (targets, vars) => {
        gsap.set(targets, { transition: 'none' });
        gsap.from(targets, {
            ...vars,
            ease: 'power2.out',
            clearProps: 'transform,opacity,transition',
        });
    };

    document.querySelectorAll('[data-anim]').forEach((el) => {
        const from = PRESETS[el.dataset.anim];
        if (!from) return;
        reveal(el, {
            ...from,
            duration: sec(el.dataset.animDuration, 700),
            delay: sec(el.dataset.animDelay, 0),
            scrollTrigger: onScroll(el),
        });
    });

    document.querySelectorAll('[data-anim-stagger]').forEach((parent) => {
        const from = PRESETS[parent.dataset.animStagger];
        if (!from || !parent.children.length) return;
        reveal(parent.children, {
            ...from,
            duration: sec(parent.dataset.animDuration, 700),
            stagger: sec(parent.dataset.animStaggerGap, 120),
            scrollTrigger: onScroll(parent),
        });
    });

    document.querySelectorAll('[data-anim-counter]').forEach((el) => {
        const end = parseFloat(el.dataset.animCounter);
        if (Number.isNaN(end)) return;
        const state = { value: 0 };
        gsap.to(state, {
            value: end,
            duration: sec(el.dataset.animDuration, 1500),
            ease: 'power1.out',
            scrollTrigger: onScroll(el),
            onUpdate: () => { el.textContent = Math.round(state.value).toLocaleString(); },
        });
    });

    /* ---- Scroll-linked (scrubbed) motion: moves only while the visitor scrolls, so nothing needs a pause control ---- */
    const across = (el) => ({ trigger: el, start: 'top bottom', end: 'bottom top', scrub: true });

    /* data-anim-parallax="0.3" — drifts against the scroll (positive = slower than the page, negative = faster);
       data-anim-rotate="40" — also turns this many degrees on the way through */
    document.querySelectorAll('[data-anim-parallax]').forEach((el) => {
        const k = parseFloat(el.dataset.animParallax) || 0;
        const r = parseFloat(el.dataset.animRotate) || 0;
        gsap.fromTo(el, { y: () => k * -window.innerHeight * 0.4, rotate: -r / 2 },
            { y: () => k * window.innerHeight * 0.4, rotate: r / 2, ease: 'none', scrollTrigger: across(el) });
    });

    /* data-anim-scrub-x="-30" — slides sideways by this % of its own width while it crosses the screen */
    document.querySelectorAll('[data-anim-scrub-x]').forEach((el) => {
        const x = parseFloat(el.dataset.animScrubX) || 0;
        gsap.fromTo(el, { xPercent: 0 }, { xPercent: x, ease: 'none', scrollTrigger: across(el) });
    });

    /* data-anim-draw — a line that grows downward as its parent scrolls past the middle of the screen */
    document.querySelectorAll('[data-anim-draw]').forEach((el) => {
        gsap.fromTo(el, { scaleY: 0, transformOrigin: '50% 0%' }, {
            scaleY: 1, ease: 'none',
            scrollTrigger: { trigger: el.parentElement, start: 'top 60%', end: 'bottom 60%', scrub: true },
        });
    });

    /* data-anim-words — a heading rises in word by word from behind a mask (Latin text only — never Gujarati) */
    document.querySelectorAll('[data-anim-words]').forEach((el) => {
        const words = el.textContent.trim().split(/\s+/);
        el.setAttribute('aria-label', el.textContent.trim());
        el.textContent = '';
        words.forEach((w, i) => {
            const outer = document.createElement('span');
            outer.className = 'anim-word';
            outer.setAttribute('aria-hidden', 'true');
            const inner = document.createElement('span');
            inner.className = 'anim-word__in';
            inner.textContent = w;
            outer.append(inner);
            el.append(outer);
            if (i < words.length - 1) el.append(' ');
        });
        gsap.from(el.querySelectorAll('.anim-word__in'), {
            yPercent: 110, rotate: 4, duration: 0.9, ease: 'power4.out', stagger: 0.06,
            scrollTrigger: onScroll(el),
        });
    });

    /* Trigger positions are measured at DOMContentLoaded, before images and fonts change the
       layout. Re-measure once everything has loaded, or lower sections fire at the wrong spot. */
    window.addEventListener('load', () => ScrollTrigger.refresh());
});
