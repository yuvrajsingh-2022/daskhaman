/* Hero dish scroll banner + preloader — DOCUMENTED EXCEPTION (CLAUDE.md §8.2).
   - Preloader (flip-book): the 12 hero dish photos flash through the centre, fast then slowing,
     with the logo; once the hero images load, the last (Sada Khaman) glides into the ring's front slot.
   - One-fold dish loop: the home page is a single screen (no page scroll). Wheel, swipe, drag
     and arrow keys turn a 3D ring of dishes, gliding freely (no snapping). The front dish is large and
     sharp; dishes towards the sides shrink, rise and soften; the back half is hidden. Fast movement adds a motion blur.
   - Active dish name [data-hero-word]: shown in Gujarati, solid logo red, fitted under the ring.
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
    const words = [...hero.querySelectorAll('[data-hero-word]')];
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
    const WORD_HEIGHT = 0.38;      // …but stays this share of the band tall (fits under the dish row)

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
            const scale = (0.32 + 0.68 * depth * depth) * (1 + 0.62 * Math.pow(depth, 14));   // front dish pops (1.62×), neighbours step back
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
            setWord(nameGu, true);
            setScene(items[nearest]);
        }
    };

    /* ================= DISH SCENE: light tone + floating ingredients ================= */
    const ingLayer = hero.querySelector('[data-hero-ingredients]');
    // Candidate spots (% of the hero) in the free zones only: the top band (between header and dish row,
    // clear of the logo and menu) and the bottom corners beside the name, never over the bowls or the name.
    // Each slide picks a random, well-spaced subset, so placement differs on every dish.
    const SPOTS = [
        [10, 31], [12, 24], [18, 23], [25, 22], [30, 24], [36, 24], [40, 25],
        [61, 24], [64, 22], [69, 24], [75, 21], [80, 22], [86, 26], [89, 31],
        [11, 72], [17, 74], [23, 71], [14, 66],
        [83, 71], [88, 65], [86, 76], [91, 70],
    ];
    const MIN_GAP = 11;                                   // min distance between two ingredients (% units)
    const rand = (min, max) => min + Math.random() * (max - min);
    const shuffle = (arr) => {
        for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
        return arr;
    };
    let lastSpots = [];
    function pickSpots(count) {
        // prefer spots the previous slide did not use, then keep picks apart from each other
        const pool = shuffle(SPOTS.slice()).sort((p, q) => lastSpots.includes(p) - lastSpots.includes(q));
        const picked = [];
        for (const s of pool) {
            if (picked.length === count) break;
            if (picked.every((p) => Math.hypot(p[0] - s[0], p[1] - s[1]) >= MIN_GAP)) picked.push(s);
        }
        lastSpots = picked;
        return picked;
    }
    let sceneTimer = 0;
    function setScene(li) {
        const tone = getComputedStyle(hero).getPropertyValue('--tone-' + (li.dataset.tone || '')).trim();
        if (tone) gsap.to(hero, { backgroundColor: tone, duration: 0.7, ease: 'power1.inOut', overwrite: 'auto' });
        if (!ingLayer) return;
        clearTimeout(sceneTimer);
        // debounce: while the ring is spinning fast, only the dish it settles on gets ingredients
        sceneTimer = setTimeout(() => {
            [...ingLayer.children].forEach((el) => {
                gsap.killTweensOf(el);
                gsap.to(el, { opacity: 0, scale: 0.6, duration: 0.3, ease: 'power1.in', onComplete: () => el.remove() });
            });
            const list = (li.dataset.ingredients || '').split(' ').filter(Boolean);
            // each ingredient appears once per dish, at a random free spot with a random tilt
            const unique = [...new Set(list)];
            const spots = pickSpots(unique.length);
            unique.forEach((name, i) => {
                if (!spots[i]) return;
                const x = spots[i][0] + rand(-1.5, 1.5);
                const y = spots[i][1] + rand(-1.5, 1.5);
                const r = Math.round(rand(-24, 24));
                const el = document.createElement('img');
                el.className = 'hero__ing';
                el.src = 'assets/images/ing-' + name + '.webp';
                el.alt = '';
                el.width = 100; el.height = 100;
                el.style.left = x + '%';
                el.style.top = y + '%';
                ingLayer.append(el);
                gsap.fromTo(el, { xPercent: -50, yPercent: -50, opacity: 0, scale: 0.4, rotate: r - 40, y: 30 },
                    { opacity: 1, scale: 1, rotate: r, y: 0, duration: 0.7, delay: 0.08 * i, ease: 'back.out(1.8)' });
                gsap.to(el, { y: '-=10', rotate: r + 6, duration: 2.4 + i * 0.3, delay: 0.8, ease: 'sine.inOut', yoyo: true, repeat: -1 });
            });
        }, 220);
    }

    /* ================= ACTIVE DISH NAME ================= */
    let wordName = '';

    /* Fit: scale the line (transform only) so the word fills the width without crowding the dish row */
    const fitWord = () => {
        if (!words.length) return;
        const line = words[0];
        const k = Math.min(
            (hero.clientWidth * WORD_WIDTH) / Math.max(line.offsetWidth, 1),
            ((track.clientHeight / 0.7) * WORD_HEIGHT) / Math.max(line.offsetHeight, 1)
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

    /* ================= PRELOADER ================= */
    const stage = hero.querySelector('[data-hero-stage]');
    const intro = () => {
        const tl = gsap.timeline();
        if (stage) tl.from(stage, { opacity: 0, duration: 0.8, ease: 'power2.out' }, 0.15);
        offset = target - S * 2.5;
    };

    if (!loader) { intro(); return; }

    html.style.overflow = 'hidden';
    const dishBox = loader.querySelector('[data-loader-dish]');
    const logo = loader.querySelector('[data-loader-logo]');

    const imgs = items.map((li) => li.querySelector('img')).filter(Boolean);
    const loaded = Promise.race([
        Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; })))),
        new Promise((r) => setTimeout(r, 4000)),
    ]);

    /* Hand-off target: the hero's front dish is Sada Khaman (items[0]) — settle the ring there */
    const first = items[0];
    offset = target = 0;
    render();
    gsap.set(stage, { opacity: 0 });
    gsap.set(words, { opacity: 0 });

    /* Flip-book frames = the hero's own dish photos (already loading), Sada Khaman last */
    const frames = [...imgs.slice(1), imgs[0]].map((src) => {
        const f = document.createElement('img');
        f.className = 'loader__frame';
        f.src = src.currentSrc || src.src;
        f.alt = '';
        f.width = 485; f.height = 380;
        dishBox.append(f);
        return f;
    });

    /* Each frame pops in over the last; the gaps start quick and stretch out (ease-out rhythm) */
    const tl = gsap.timeline();
    tl.fromTo(logo, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power2.out' }, 0);
    let at = 0.15;
    frames.forEach((f, i) => {
        const k = i / (frames.length - 1);                       // 0 … 1
        const last = i === frames.length - 1;
        tl.set(frames, { opacity: 0 }, at);
        tl.fromTo(f, { opacity: 1, scale: 0.82, rotate: (i % 2 ? 4 : -4) * (1 - k) },
            { scale: 1, rotate: 0, duration: last ? 0.7 : 0.22, ease: last ? 'back.out(2.2)' : 'power3.out' }, at);
        at += 0.09 + 0.22 * k * k;                              // 90 ms … ~310 ms between frames
    });
    // wait for the hero images (capped at 4 s)
    tl.add(() => { tl.pause(); loaded.then(() => tl.resume()); }, at + 0.35);
    // the Sada Khaman frame glides into the hero's front slot and cross-fades into it
    tl.add(() => {
        const to = first.getBoundingClientRect();
        const from = dishBox.getBoundingClientRect();
        first.style.visibility = 'hidden';
        const t2 = gsap.timeline({ onComplete: () => { first.style.visibility = ''; removeLoader(); } });
        t2.to(logo, { opacity: 0, y: -10, duration: 0.3 }, 0);
        t2.to(dishBox, {
            x: to.left + to.width / 2 - (from.left + from.width / 2),
            y: to.top + to.height / 2 - (from.top + from.height / 2),
            scale: to.width / from.width,
            duration: 0.9, ease: 'power3.inOut',
        }, 0.1);
        t2.add(() => { first.style.visibility = ''; }, 0.75);
        t2.to(dishBox, { opacity: 0, duration: 0.3, ease: 'power1.inOut' }, 0.75);
        t2.to(loader, { backgroundColor: 'rgba(251, 246, 236, 0)', duration: 0.6, ease: 'power1.out' }, 0.45);
        t2.to(stage, { opacity: 1, duration: 0.6, ease: 'power1.out' }, 0.5);
        t2.to(words, { opacity: 1, duration: 0.6, ease: 'power1.out' }, 0.7);
    });
});
