/* Sliders — Slick 1.8.1 + jQuery 3.7.1, attribute-driven (CLAUDE.md §8.1). */
document.addEventListener('DOMContentLoaded', () => {
    const tracks = document.querySelectorAll('[data-slider]');
    if (!tracks.length || !window.jQuery || !jQuery.fn.slick) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* Slick breakpoints apply when the window is NARROWER than the number, so 1200 here
       == `max-width: 1199.98px` in CSS. Keep these in step with the CSS --per-view values. */
    const PRESETS = {
        cards: {
            slidesToShow: 3,
            responsive: [
                { breakpoint: 1200, settings: { slidesToShow: 2 } },
                { breakpoint: 768,  settings: { slidesToShow: 1 } },
            ],
        },
        logos: {
            slidesToShow: 6,
            autoplay: true,
            autoplaySpeed: 3000,
            responsive: [
                { breakpoint: 1200, settings: { slidesToShow: 5 } },
                { breakpoint: 992,  settings: { slidesToShow: 4 } },
                { breakpoint: 768,  settings: { slidesToShow: 3 } },
                { breakpoint: 576,  settings: { slidesToShow: 2 } },
            ],
        },
        single: {
            slidesToShow: 1,
            dots: true,
            adaptiveHeight: true,
        },
    };

    const BASE = {
        slidesToScroll: 1,
        speed: 500,
        infinite: true,
        swipeToSlide: true,
        pauseOnHover: true,
        pauseOnFocus: true,
        accessibility: true,
        rows: 0, // stops Slick 1.8.1 wrapping every slide in two extra <div>s, which breaks BEM selectors
    };

    tracks.forEach((track) => {
        const preset = PRESETS[track.dataset.slider];
        if (!preset) return;

        const d = track.dataset;
        const wrap = track.closest('[data-slider-wrap]') || track.parentElement;
        const prev = wrap.querySelector('[data-slider-prev]');
        const next = wrap.querySelector('[data-slider-next]');
        const dotsBox = wrap.querySelector('[data-slider-pagination]');
        const options = { ...BASE, ...preset };

        // Arrows only when the markup has both buttons (inline SVG, never Slick's default arrows).
        options.arrows = Boolean(prev && next);
        if (options.arrows) { options.prevArrow = prev; options.nextArrow = next; }

        if (d.sliderDots) options.dots = d.sliderDots === 'true';
        if (dotsBox) options.appendDots = dotsBox;
        if (d.sliderLoop === 'false') options.infinite = false;
        if (d.sliderFade === 'true' && options.slidesToShow === 1) options.fade = true;

        const autoplay = parseInt(d.sliderAutoplay, 10);
        if (autoplay > 0) { options.autoplay = true; options.autoplaySpeed = autoplay; }
        if (d.sliderAutoplay === 'false') options.autoplay = false;

        if (reduceMotion) { options.autoplay = false; options.speed = 0; }

        jQuery(track).slick(options);
    });
});
