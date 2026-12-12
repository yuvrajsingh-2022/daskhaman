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

    /* Trigger positions are measured at DOMContentLoaded, before images and fonts change the
       layout. Re-measure once everything has loaded, or lower sections fire at the wrong spot. */
    window.addEventListener('load', () => ScrollTrigger.refresh());
});
