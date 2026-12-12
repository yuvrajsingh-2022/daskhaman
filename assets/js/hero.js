/* Hero dish scroll banner + preloader — DOCUMENTED EXCEPTION (CLAUDE.md §8.2).
   - Preloader: logo on a red disc, gold ring drawing 0–100% while the 12 dishes appear on an orbit; the disc then fills the screen (gated on the hero images
     loading), then the loader lifts away and the hero fades in.
   - One-fold dish loop: the home page is a single screen (no page scroll). Wheel, swipe, drag
     and arrow keys move the endless dish loop, snapping to each dish. Centre dish is larger and
     upright; the others tilt and lift. Fast movement adds a motion blur.
   - "Stamp lens" name [data-hero-word] (×2): the active dish name, fitted to the screen width,
     outlined behind the stamp and solid cream inside it. Letters rise in on each change.
   - The text ring rotates slowly; [data-hero-pause] stops it (WCAG 2.2.2).
   - No GSAP / ScrollTrigger, or reduced motion: loader removed, hero becomes .hero--static.
   This is the ONLY file outside animations.js allowed to call gsap. */
document.addEventListener('DOMContentLoaded', () => {
    const hero = document.querySelector('[data-hero]');
    const loader = document.querySelector('[data-loader]');
    const html = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const removeLoader = () => {
        if (loader) loader.remove();
        html.style.overflow = '';
        if (window.ScrollTrigger) ScrollTrigger.refresh();
    };

    if (!hero) { removeLoader(); return; }

    const track = hero.querySelector('[data-hero-track]');
    const items = track ? [...track.children] : [];
    const n = items.length;
    const nameEl = hero.querySelector('[data-hero-name]');
    const indexEl = hero.querySelector('[data-hero-index]');
    const progressEl = hero.querySelector('[data-hero-progress]');
    const pauseBtn = hero.querySelector('[data-hero-pause]');
    const words = [...hero.querySelectorAll('[data-hero-word]')];
    const shape = hero.querySelector('.hero__shape');
    const nav = document.querySelector('.site-header__nav');

    if (!window.gsap || reduce || n < 3) {
        hero.classList.add('hero--static');
        removeLoader();
        return;
    }

    /* ================= DISH ROW ================= */
    const TILT = [-8, 6, -4, 9, -7, 4, -9, 7, -3, 8, -6, 3];   // per-dish wobble on top of the band tilt
    const LIFT = [-0.22, 0.12, -0.08, 0.2, -0.16, 0.06, -0.24, 0.16, -0.02, -0.12, 0.18, -0.06];
    const WHEEL_GAIN = 0.9;        // dish-offset px per wheel delta px
    const SNAP_DELAY = 140;        // ms of quiet input before snapping to the nearest dish
    const WORD_WIDTH = 0.94;       // fitted name spans this share of the hero width
    const WORD_HEIGHT = 0.27;      // …but stays this share of the stamp tall (fits under the dish row)

    let W = 0, H = 0, S = 0, total = 0, cx = 0, cy = 0;
    let target = 0, offset = 0, speed = 0, current = -1;

    const measure = () => {
        W = items[0].offsetWidth;
        H = items[0].offsetHeight || W * 0.78;
        S = W * 1.25;
        total = S * n;
        cx = track.clientWidth / 2;
        cy = track.clientHeight / 2;
    };

    const render = () => {
        const blur = Math.min(Math.abs(speed) / 900, 5);
        let nearest = 0, best = Infinity;
        for (let i = 0; i < n; i++) {
            let x = ((i * S - offset) % total + total) % total;
            if (x > total / 2) x -= total;
            const d = Math.min(Math.abs(x) / (S * 1.1), 1);
            const scale = 1 + 0.42 * (1 - d) * (1 - d);
            const el = items[i];
            el.style.transform = `translate3d(${cx + x - W / 2}px, ${cy - H / 2 + LIFT[i] * H * d}px, 0) rotate(${TILT[i] * d}deg) scale(${scale})`;
            el.style.zIndex = String(100 - Math.round(d * 50));
            el.style.filter = blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : '';
            if (Math.abs(x) < best) { best = Math.abs(x); nearest = i; }
        }
        if (nearest !== current) {
            current = nearest;
            const name = items[nearest].dataset.name || '';
            if (nameEl) nameEl.textContent = name;
            if (indexEl) indexEl.textContent = String(nearest + 1).padStart(2, '0');
            if (progressEl) progressEl.style.transform = `scaleY(${(nearest + 1) / n})`;
            setWord(name, true);
        }
    };

    /* ================= STAMP-LENS NAME ================= */
    let wordName = '';

    /* Fit: scale the line (transform only) so the word fills the width without outgrowing the stamp */
    const fitWord = () => {
        if (!words.length) return;
        const line = words[0];
        const k = Math.min(
            (hero.clientWidth * WORD_WIDTH) / Math.max(line.offsetWidth, 1),
            ((shape ? shape.offsetWidth : hero.clientHeight * 0.6) * WORD_HEIGHT) / Math.max(line.offsetHeight, 1)
        );
        words.forEach((w) => { w.style.transform = `translate(-50%, -50%) scale(${k.toFixed(4)})`; });
    };

    function setWord(name, animate) {
        if (!words.length) return;
        wordName = name;
        words.forEach((w) => {
            w.textContent = '';
            [...name].forEach((ch) => {
                const c = document.createElement('span');
                c.className = 'hero__word-char';
                c.textContent = ch === ' ' ? '\u00A0' : ch;
                w.append(c);
            });
        });
        fitWord();
        if (animate) {
            gsap.fromTo(words.map((w) => [...w.children]).flat(),
                { yPercent: 105, rotate: 6 },
                { yPercent: 0, rotate: 0, duration: 0.7, ease: 'expo.out', stagger: { each: 0.028, grid: [words.length, name.length] }, overwrite: true });
        }
    }

    measure();
    offset = target - S * 2.5;     // dishes sweep in on load
    render();

    /* ---- Input: one source of truth (target, in dish-offset px); the loop never ends ---- */
    let snapTimer = 0;
    const snap = () => { target = Math.round(target / S) * S; };
    const nudge = (px) => {
        target += px;
        clearTimeout(snapTimer);
        snapTimer = setTimeout(snap, SNAP_DELAY);
    };
    const step = (d) => { clearTimeout(snapTimer); target = (Math.round(target / S) + d) * S; };
    const menuOpen = () => nav && !nav.hidden;

    window.addEventListener('wheel', (e) => {
        if (menuOpen()) return;
        e.preventDefault();
        const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        nudge(d * (e.deltaMode === 1 ? 40 : 1) * WHEEL_GAIN);
    }, { passive: false });

    /* ---- Smooth follow + blur ---- */
    gsap.ticker.add((time, deltaMs) => {
        const dt = Math.min(deltaMs, 50) / 1000;
        const prev = offset;
        offset += (target - offset) * Math.min(1, dt * 7);
        speed = (offset - prev) / Math.max(dt, 0.001);
        if (Math.abs(target - offset) > 0.1 || Math.abs(speed) > 1) render();
    });

    /* ---- Drag / swipe anywhere on the hero (touch: either axis) ---- */
    let dragging = false, lastX = 0, lastY = 0;
    hero.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || e.target.closest('button, a')) return;
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        track.classList.add('is-dragging');
        hero.setPointerCapture(e.pointerId);
    });
    hero.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        const d = e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx) ? dy : dx;
        nudge(-d * 1.4);
    });
    const release = () => {
        if (!dragging) return;
        dragging = false;
        track.classList.remove('is-dragging');
    };
    hero.addEventListener('pointerup', release);
    hero.addEventListener('pointercancel', release);

    const onKey = (e) => {
        if (menuOpen() || e.target.closest('input, textarea, select')) return;
        if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) { e.preventDefault(); step(1); }
        if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key))     { e.preventDefault(); step(-1); }
    };
    document.addEventListener('keydown', onKey);

    if (document.fonts) document.fonts.ready.then(fitWord);
    window.addEventListener('resize', () => { measure(); render(); fitWord(); });

    /* ---- Rotating text ring + pause ---- */
    const ring = hero.querySelector('[data-hero-ring]');
    const spin = ring ? gsap.to(ring, { rotation: 360, transformOrigin: '50% 50%', duration: 50, ease: 'none', repeat: -1 }) : null;
    if (pauseBtn && spin) {
        pauseBtn.addEventListener('click', () => {
            const paused = !spin.paused();
            spin.paused(paused);
            pauseBtn.setAttribute('aria-pressed', String(paused));
            pauseBtn.setAttribute('aria-label', paused ? 'Play rotating text' : 'Pause rotating text');
        });
    }

    /* ================= PRELOADER ================= */
    const stage = hero.querySelector('[data-hero-stage]');
    const backdrop = hero.querySelector('[data-hero-backdrop]');
    const intro = () => {
        const tl = gsap.timeline();
        if (backdrop) tl.from(backdrop, { scale: 0.85, opacity: 0, duration: 1.1, ease: 'power3.out', transformOrigin: '50% 55%' }, 0);
        if (stage) tl.from(stage, { opacity: 0, duration: 0.8, ease: 'power2.out' }, 0.15);
        offset = target - S * 2.5;
    };

    if (!loader) { intro(); return; }

    html.style.overflow = 'hidden';
    const countEl = loader.querySelector('[data-loader-count]');
    const ringEl = loader.querySelector('[data-loader-ring]');
    const disc = loader.querySelector('[data-loader-disc]');
    const orbit = loader.querySelector('[data-loader-orbit]');
    const dishes = [...loader.querySelectorAll('[data-loader-dish]')];

    const imgs = items.map((li) => li.querySelector('img')).filter(Boolean);
    const loaded = Promise.race([
        Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; })))),
        new Promise((r) => setTimeout(r, 4000)),
    ]);

    // Dishes evenly spaced on a circle; the orbit turns slowly while each dish stays upright
    dishes.forEach((d, i) => {
        const a = (i / dishes.length) * Math.PI * 2 - Math.PI / 2;
        gsap.set(d, { left: 50 + Math.cos(a) * 38 + '%', top: 50 + Math.sin(a) * 38 + '%', xPercent: -50, yPercent: -50, scale: 0 });
    });
    const spinOrbit = gsap.to(orbit, { rotation: 360, duration: 24, ease: 'none', repeat: -1 });
    const spinDishes = gsap.to(dishes, { rotation: -360, duration: 24, ease: 'none', repeat: -1 });
    gsap.from(disc, { scale: 0, duration: 0.8, ease: 'back.out(1.6)' });

    const counter = { v: 0 };
    let shown = 0;
    const show = () => {
        const v = Math.round(counter.v);
        if (countEl) countEl.textContent = v;
        if (ringEl) ringEl.style.strokeDashoffset = String(100 - counter.v);
        const due = Math.min(dishes.length, Math.floor((counter.v / 100) * dishes.length + 0.5));
        while (shown < due) gsap.to(dishes[shown++], { scale: 1, duration: 0.5, ease: 'back.out(2)' });
    };

    const tl = gsap.timeline();
    tl.to(counter, { v: 86, duration: 2, ease: 'power1.inOut', onUpdate: show });
    tl.add(() => { tl.pause(); loaded.then(() => tl.resume()); });
    tl.to(counter, { v: 100, duration: 0.45, ease: 'power1.out', onUpdate: show });
    tl.to(dishes, { scale: 0, duration: 0.35, ease: 'back.in(2)', stagger: 0.03 }, '+=0.2');
    tl.to([countEl && countEl.parentElement, loader.querySelector('.loader__ring')], { opacity: 0, duration: 0.3 }, '<');
    tl.to(disc, { scale: () => (Math.hypot(window.innerWidth, window.innerHeight) / disc.offsetWidth) * 1.1, duration: 0.8, ease: 'power3.in' }, '-=0.1');
    tl.to(loader, { opacity: 0, duration: 0.5, ease: 'power1.out' });
    tl.add(intro, '-=0.45');
    tl.add(() => { spinOrbit.kill(); spinDishes.kill(); removeLoader(); });
});
