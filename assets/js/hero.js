/* Hero dish scroll banner + preloader — DOCUMENTED EXCEPTION (CLAUDE.md §8.2).
   - Preloader (bowl drop): an empty wooden bowl pops in, khaman pieces fall into it (gravity, tumble,
     bounce) and pile up; once the hero images load, the full bowl glides into the ring's front slot.
   - Pinned dish loop (chapter 1 of the journey): the hero is tall and its .hero__sticky stays on screen;
     scrolling through the hero turns a 3D ring of dishes one full lap, then the page moves on to the
     story. Sideways drag / swipe and the left/right arrow keys also turn it, gliding freely (no snapping). The front dish is large and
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
    const sticky = hero.querySelector('.hero__sticky');
    const cue = hero.querySelector('[data-hero-cue]');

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

    /* ================= DISH SCENE: light tone per dish ================= */
    function setScene(li) {
        const tone = getComputedStyle(hero).getPropertyValue('--tone-' + (li.dataset.tone || '')).trim();
        if (tone) gsap.to(hero, { backgroundColor: tone, duration: 0.7, ease: 'power1.inOut', overwrite: 'auto' });
    }

    /* ================= ACTIVE DISH NAME ================= */
    /* Split halves: the name is drawn twice, one copy clipped to its top half, one to its bottom half.
       On each change the old name's halves slide apart (top → left, bottom → right) and the new
       name's halves slide in from opposite sides and join. The whole name moves as one piece, so
       Gujarati shaping (conjuncts, vowel signs) is never broken. Clip insets reach past the box (-40%)
       so vowel signs above and below are never cut. */
    const HALF_TOP = 'inset(-40% 0% 50% 0%)';
    const HALF_BOT = 'inset(50% 0% -40% 0%)';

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

        /* Exit: a copy of the old line splits apart and fades (one copy at a time during fast scrolling) */
        if (animate) {
            hero.querySelectorAll('.hero__word-line--out').forEach((o) => { gsap.killTweensOf(o.querySelectorAll('.hero__word-half')); o.remove(); });
            words.forEach((w) => {
                const [top, bot] = w.querySelectorAll('.hero__word-half');
                if (!top || !bot) return;
                const out = w.cloneNode(true);
                out.removeAttribute('data-hero-word');
                out.classList.add('hero__word-line--out');
                w.after(out);
                const [oTop, oBot] = out.querySelectorAll('.hero__word-half');
                gsap.to(oTop, { xPercent: -45, opacity: 0, duration: 0.3, ease: 'power3.in' });
                gsap.to(oBot, { xPercent: 45, opacity: 0, duration: 0.3, ease: 'power3.in', onComplete: () => out.remove() });
            });
        }

        words.forEach((w) => {
            w.textContent = '';
            const top = document.createElement('span');
            top.className = 'hero__word-half hero__word-half--top';
            top.textContent = name;
            const bot = document.createElement('span');
            bot.className = 'hero__word-half hero__word-half--bottom';
            bot.textContent = name;
            w.append(top, bot);
        });
        fitWord();

        const tops = hero.querySelectorAll('[data-hero-word] .hero__word-half--top');
        const bots = hero.querySelectorAll('[data-hero-word] .hero__word-half--bottom');
        gsap.set(tops, { clipPath: HALF_TOP });
        gsap.set(bots, { clipPath: HALF_BOT });
        if (animate) {
            gsap.fromTo(tops, { xPercent: -70, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.7, ease: 'expo.out', delay: 0.08 });
            gsap.fromTo(bots, { xPercent: 70, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.7, ease: 'expo.out', delay: 0.08 });
        }
    }

    measure();
    offset = target - S * 2.5;     // dishes sweep in on load
    render();

    /* ---- Input: one source of truth (target, in dish-offset px); the loop never ends.
       Free scroll: no snapping — the ring rests wherever the visitor leaves it. ---- */
    /* target = base (drag / keys) + pin progress × one lap (page scroll through the hero) */
    let base = target;
    const pinProgress = () => {
        const run = hero.offsetHeight - sticky.offsetHeight;
        return run > 0 ? Math.min(Math.max(-hero.getBoundingClientRect().top / run, 0), 1) : 0;
    };
    const nudge = (px) => { base += px; };
    const step = (d) => { base = (Math.round(target / S) + d) * S - pinProgress() * total; };   // keys move one dish
    const menuOpen = () => nav && !nav.hidden;
    const heroOnScreen = () => hero.getBoundingClientRect().bottom > window.innerHeight * 0.5;

    /* ---- Smooth follow + blur ---- */
    gsap.ticker.add((time, deltaMs) => {
        const p = pinProgress();
        target = base + p * total;
        if (cue) cue.style.opacity = String(Math.max(1 - p * 12, 0));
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
        const now = performance.now();
        const px = -dx * 1.4;   // sideways only: vertical swipes scroll the page (touch-action: pan-y)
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
        // left / right turn the ring while the hero is on screen; up / down / Page keys scroll the page as usual
        if (menuOpen() || !heroOnScreen() || e.target.closest('input, textarea, select')) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
        if (e.key === 'ArrowLeft')  { e.preventDefault(); step(-1); }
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

    // the loader hands the bowl to the hero's front slot, so start at the top of the page (unless a #link was opened)
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    if (!location.hash) window.scrollTo(0, 0);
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
    offset = target = base = 0;
    render();
    gsap.set(stage, { opacity: 0 });
    gsap.set(words, { opacity: 0 });

    /* Bowl drop: an empty wooden bowl pops in, then khaman pieces fall into it one by one and pile up.
       Pieces sit between the bowl and its front lip, so each one drops inside the bowl. */
    const pieceBox = loader.querySelector('[data-loader-pieces]');
    const bowl = loader.querySelectorAll('[data-loader-bowl]');
    // Landing spots (% of the 485×380 dish box, centre of each piece) + tilt + size, scattered at random
    // into a mound: wide at the rim, narrower towards the top. Seeded, so every load lands the same way as
    // the captured first-dish image (dish-sada-khaman-bowl.webp); pieces land bottom first.
    let seed = 1922;
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const PILE = [];
    for (let n = 0; PILE.length < 18 && n < 2000; n++) {
        const y = 37 + rnd() * 27;                                        // 37 (top of mound) … 64 (deep in the bowl)
        const half = y >= 50 ? 23 - (y - 50) * 0.25 : 7 + (y - 37) / 13 * 12;   // widest at the rim: fills the bowl side to side
        const x = 50 + (rnd() * 2 - 1) * half;
        if (PILE.every((p) => Math.hypot((p[0] - x) * 1.25, p[1] - y) > 8.2))
            PILE.push([x, y, Math.round((rnd() * 2 - 1) * 75), 0.9 + rnd() * 0.2, y + rnd() * 6, rnd() < 0.5 ? -1 : 1]);
    }
    PILE.sort((p, q) => q[4] - p[4]);                                      // mostly bottom first, a little shuffled (fixed key)
    const pieces = PILE.map(([x, y]) => {
        const p = document.createElement('img');
        p.className = 'loader__piece';
        p.src = 'assets/images/khaman-piece.webp';
        p.alt = '';
        p.width = 181; p.height = 183;
        p.style.left = x + '%';
        p.style.top = y + '%';
        pieceBox.append(p);
        return p;
    });

    const tl = gsap.timeline();
    tl.fromTo(logo, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power2.out' }, 0);
    tl.fromTo(bowl, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power1.out' }, 0.1);   // the bowl stays still
    const box = dishBox.getBoundingClientRect();
    let at = 0.75;
    pieces.forEach((p, i) => {
        const [, , r, k, , f] = PILE[i];                                     // tilt, size, mirror
        const fall = box.top + box.height * (PILE[i][1] / 100) + 120;    // start fully above the screen
        const drift = gsap.utils.random(-25, 25);                         // a little sideways drift
        const spin = gsap.utils.random(140, 260) * (i % 2 ? 1 : -1);      // tumbles while falling
        const T = 0.58;
        tl.set(p, { xPercent: -50, yPercent: -50, opacity: 1 }, at);
        // gravity: slow at the top, fast at the bottom
        tl.fromTo(p, { y: -fall, x: drift, rotate: r + spin, scaleX: f * k * 1.08, scaleY: k * 1.08 },
            { y: 0, x: 0, rotate: r, scaleX: f * k, scaleY: k, duration: T, ease: 'power2.in' }, at);
        // impact: squash, a small bounce and settle, with a slight rock
        tl.to(p, { scaleY: k * 0.86, scaleX: f * k * 1.08, duration: 0.06, ease: 'power1.out' }, at + T);
        tl.to(p, { scaleY: k, scaleX: f * k, y: -14, rotate: r + (i % 2 ? -6 : 6), duration: 0.13, ease: 'power2.out' }, at + T + 0.06);
        tl.to(p, { y: 0, rotate: r, duration: 0.16, ease: 'bounce.out' }, at + T + 0.19);
        at += 0.12 + (i % 3) * 0.03;                                      // uneven rhythm, pieces overlap in the air
    });
    at += 0.9;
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
