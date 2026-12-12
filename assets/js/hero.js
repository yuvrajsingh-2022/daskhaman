/* Hero dish scroll banner + preloader — DOCUMENTED EXCEPTION (CLAUDE.md §8.2).
   - Preloader: logo on a red disc, gold ring drawing 0–100% while the 12 dishes appear on an orbit; the disc then fills the screen (gated on the hero images
     loading), then the loader lifts away and the hero fades in.
   - One-fold dish loop: the home page is a single screen (no page scroll). Wheel, swipe, drag
     and arrow keys turn a 3D ring of dishes, gliding freely (no snapping). The front dish is large and
     sharp; dishes towards the sides shrink, rise and soften; the back half is hidden. Fast movement adds a motion blur.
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
    /* 3D ring: dishes sit on a circle seen slightly from above; scrolling turns it */
    const RING_RADIUS = 0.5;       // × hero width — the front arc spans the full screen (never under 1.8 dishes)
    const RING_RISE = 0.38;        // × dish height — how far the back of the ring rises
    const RING_YAW = 38;           // deg each dish turns to face outward at the sides
    const WHEEL_GAIN = 0.75;       // dish-offset px per wheel delta px
    const EASE_RATE = 5;           // smooth follow: higher = snappier, lower = silkier
    const GLIDE = 0.32;            // s of momentum carried after a drag / swipe is released
    const WORD_WIDTH = 0.94;       // fitted name spans this share of the hero width
    const WORD_HEIGHT = 0.38;      // …but stays this share of the stamp tall (fits under the dish row)

    let W = 0, H = 0, S = 0, total = 0, cx = 0, cy = 0, R = 0;
    let target = 0, offset = 0, speed = 0, current = -1;

    const measure = () => {
        W = items[0].offsetWidth;
        H = items[0].offsetHeight || W * 0.78;
        S = W * 1.25;
        total = S * n;
        cx = track.clientWidth / 2;
        cy = track.clientHeight / 2;
        R = Math.max(hero.clientWidth * RING_RADIUS, W * 1.8);
    };

    const render = () => {
        const blur = Math.min(Math.abs(speed) / 900, 5);
        let nearest = 0, best = Infinity;
        for (let i = 0; i < n; i++) {
            const a = ((i * S - offset) / total) * Math.PI * 2;   // angle on the ring, 0 = front
            const sin = Math.sin(a), cos = Math.cos(a);
            const depth = (cos + 1) / 2;                           // 1 front … 0 back
            const scale = (0.32 + 0.68 * depth * depth) * (1 + 0.55 * Math.pow(depth, 14));   // front dish pops, neighbours step back
            const x = cx - W / 2 + R * sin;
            const y = cy - H / 2 - RING_RISE * H * (1 - cos);
            const el = items[i];
            el.style.transform = `translate3d(${x}px, ${y}px, 0) perspective(900px) rotateY(${(-sin * RING_YAW).toFixed(2)}deg) scale(${scale.toFixed(4)})`;
            el.style.zIndex = String(Math.round(depth * 100));
            const show = Math.min(Math.max(cos / 0.3, 0), 1);       // back half of the ring is hidden
            el.style.opacity = show.toFixed(3);
            el.style.visibility = show > 0 ? '' : 'hidden';
            const b = blur + (1 - depth) * 2;                      // motion blur + depth of field
            el.style.filter = b > 0.4 ? `blur(${b.toFixed(1)}px)` : '';
            if (1 - cos < best) { best = 1 - cos; nearest = i; }
        }
        if (nearest !== current) {
            current = nearest;
            const name = items[nearest].dataset.name || '';
            if (nameEl) nameEl.textContent = name;
            const nameGu = items[nearest].dataset.nameGu || name;
            if (progressEl) progressEl.style.transform = `scaleY(${(nearest + 1) / n})`;
            setWord(nameGu, true);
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
        /* Split by WORD, not by letter: Gujarati letters join (conjuncts, vowel signs),
           and wrapping single code points in separate boxes would break that shaping. */
        const parts = name.split(' ');
        words.forEach((w) => {
            w.textContent = '';
            parts.forEach((part, i) => {
                const c = document.createElement('span');
                c.className = 'hero__word-char';
                c.textContent = part;
                w.append(c);
                if (i < parts.length - 1) w.append(' ');
            });
        });
        fitWord();
        if (animate) {
            gsap.fromTo(words.map((w) => [...w.querySelectorAll('.hero__word-char')]).flat(),
                { yPercent: 110, rotate: 4 },
                { yPercent: 0, rotate: 0, duration: 0.8, ease: 'expo.out', stagger: { each: 0.09, grid: [words.length, parts.length] }, overwrite: true });
        }
    }

    measure();
    offset = target - S * 2.5;     // dishes sweep in on load
    render();

    /* ---- Input: one source of truth (target, in dish-offset px); the loop never ends.
       Free scroll: no snapping — the ring rests wherever the visitor leaves it. ---- */
    const nudge = (px) => { target += px; };
    const step = (d) => { target = (Math.round(target / S) + d) * S; };   // keys still move one dish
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
        offset += (target - offset) * (1 - Math.exp(-dt * EASE_RATE));   // frame-rate independent ease-out
        speed = (offset - prev) / Math.max(dt, 0.001);
        if (Math.abs(target - offset) > 0.1 || Math.abs(speed) > 1) render();
    });

    /* ---- Drag / swipe anywhere on the hero (touch: either axis) ---- */
    let dragging = false, lastX = 0, lastY = 0, lastT = 0, vel = 0;   // vel: dish-offset px per s
    hero.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || e.target.closest('button, a')) return;
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        lastT = performance.now();
        vel = 0;
        track.classList.add('is-dragging');
        hero.setPointerCapture(e.pointerId);
    });
    hero.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        const d = e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx) ? dy : dx;
        const now = performance.now();
        const px = -d * 1.4;
        vel = vel * 0.6 + (px / Math.max((now - lastT) / 1000, 0.008)) * 0.4;   // smoothed release speed
        lastT = now;
        nudge(px);
    });
    const release = () => {
        if (!dragging) return;
        dragging = false;
        track.classList.remove('is-dragging');
        if (performance.now() - lastT < 80) nudge(vel * GLIDE);   // flick → momentum glide
    };
    hero.addEventListener('pointerup', release);
    hero.addEventListener('pointercancel', release);

    const onKey = (e) => {
        if (menuOpen() || e.target.closest('input, textarea, select')) return;
        if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) { e.preventDefault(); step(1); }
        if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key))     { e.preventDefault(); step(-1); }
    };
    document.addEventListener('keydown', onKey);

    if (document.fonts) {
        document.fonts.ready.then(fitWord);
        document.fonts.load('600 1em Rasa', 'ખમણ').then(fitWord).catch(() => {});
    }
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
