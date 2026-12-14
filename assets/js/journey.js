/* Journey scenes — DOCUMENTED EXCEPTION (CLAUDE.md §8.3), GSAP 3.12.5 + ScrollTrigger.
   Four creative pieces of the home page journey, each guarded so a page without it is untouched:
   1. [data-thela]   — the cart's journey: pinned; DasKaka's thela rolls along a road while the year
                       counts 1922 → 2026 and the story's milestones appear along the way (scrubbed).
   2. [data-making]  — khaman comes together: pinned; ingredients fly in from the edges into one plate,
                       then fresh khaman appears with rising steam (scrubbed).
   3. [data-map]     — Ahmedabad map: outlet pins drop in one by one when the map comes into view.
   4. Fun touches (mouse / trackpad only): a khaman piece follows the cursor, a click scatters mustard
      seeds, and khaman pieces tumble into a pile at the top of the footer that the cursor can push.
   Scrubbed scenes move only while the visitor scrolls. Reduced motion or no GSAP: everything is static. */
document.addEventListener('DOMContentLoaded', () => {
    if (!window.gsap || !window.ScrollTrigger) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.registerPlugin(ScrollTrigger);
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    /* ================= 1. THELA: 1922 → TODAY ================= */
    const road = document.querySelector('[data-thela]');
    if (road) {
        road.classList.add('is-live');
        const cart = road.querySelector('[data-thela-cart]');
        const year = road.querySelector('[data-thela-year]');
        const wheels = road.querySelectorAll('[data-thela-wheel]');
        const stops = [...road.querySelectorAll('[data-thela-stop]')];
        const count = { y: 1922 };
        const tl = gsap.timeline({
            scrollTrigger: { trigger: road, start: 'top top', end: '+=180%', pin: true, scrub: 0.6, invalidateOnRefresh: true },
        });
        tl.fromTo(cart, { x: 0 }, { x: () => road.clientWidth - cart.getBoundingClientRect().width - 2 * parseFloat(getComputedStyle(cart).left), ease: 'none', duration: 1 }, 0)
          .add(() => {}, 0);
        wheels.forEach((w) => {   // spin each wheel round its own centre (SVG user units)
            const c = w.querySelector('circle');
            tl.to(w, { rotation: 1080, svgOrigin: c.getAttribute('cx') + ' ' + c.getAttribute('cy'), ease: 'none', duration: 1 }, 0);
        });
        tl
          .to(cart, { y: -6, duration: 0.05, yoyo: true, repeat: 19, ease: 'sine.inOut' }, 0)   // bumps on the road
          .to(count, { y: 2026, ease: 'none', duration: 1, onUpdate: () => { year.textContent = Math.round(count.y); } }, 0);
        stops.forEach((s, i) => {
            const at = (parseFloat(s.dataset.thelaStop) || (i + 1) / (stops.length + 1) * 100) / 100;   // % along the road
            tl.fromTo(s, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.08, ease: 'power2.out' }, Math.max(at - 0.12, 0));
        });
    }

    /* ================= 2. KHAMAN COMES TOGETHER ================= */
    const making = document.querySelector('[data-making]');
    if (making) {
        making.classList.add('is-live');
        const bits = [...making.querySelectorAll('[data-making-bit]')];
        const plate = making.querySelector('[data-making-plate]');
        const steam = making.querySelectorAll('[data-making-steam]');
        const done = making.querySelector('[data-making-done]');
        const tl = gsap.timeline({
            scrollTrigger: { trigger: making, start: 'top top', end: '+=220%', pin: true, scrub: 0.8 },
        });
        bits.forEach((b, i) => {
            const t = i * 0.12;
            tl.from(b, { opacity: 0, scale: 0.6, duration: 0.08 }, t);
            // fly into the bowl at the centre, spinning and shrinking
            tl.to(b, {
                left: '50%', top: '52%', xPercent: -50, yPercent: -50, scale: 0.15, rotate: gsap.utils.random(-220, 220), opacity: 0,
                duration: 0.3, ease: 'power2.in',
            }, t + 0.3);
        });
        const end = bits.length * 0.12 + 0.35;
        tl.fromTo(plate, { scale: 0.3, opacity: 0, rotate: -25 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.25, ease: 'back.out(1.8)' }, end)
          .fromTo(steam, { opacity: 0, y: 40 }, { opacity: 0.85, y: -20, duration: 0.3, stagger: 0.05, ease: 'sine.out' }, end + 0.15)
          .fromTo(done, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.15 }, end + 0.2)
          .to(steam, { y: -70, opacity: 0, duration: 0.3, stagger: 0.05, ease: 'sine.in' }, end + 0.5);
    }

    /* ================= 3. AHMEDABAD MAP: pins drop in ================= */
    const map = document.querySelector('[data-map]');
    if (map) {
        gsap.from(map.querySelectorAll('[data-map-pin]'), {
            y: -60, opacity: 0, scale: 0.4, duration: 0.6, ease: 'bounce.out', stagger: 0.09,
            scrollTrigger: { trigger: map, start: 'top 70%', once: true },
        });
        gsap.from(map.querySelector('[data-map-river]'), {
            strokeDashoffset: 1600, duration: 2, ease: 'power2.out',
            scrollTrigger: { trigger: map, start: 'top 75%', once: true },
        });
    }

    if (!finePointer) return;

    /* ================= 4a. CURSOR KHAMAN + MUSTARD-SEED CLICKS ================= */
    const follower = document.createElement('img');
    follower.className = 'fun-cursor';
    follower.src = 'assets/images/khaman-piece.webp';
    follower.alt = '';
    follower.setAttribute('aria-hidden', 'true');
    document.body.append(follower);
    const fx = gsap.quickTo(follower, 'x', { duration: 0.45, ease: 'power3.out' });
    const fy = gsap.quickTo(follower, 'y', { duration: 0.45, ease: 'power3.out' });
    window.addEventListener('pointermove', (e) => {
        fx(e.clientX + 14);
        fy(e.clientY + 16);
        follower.classList.toggle('is-big', !!e.target.closest('a, button, [data-map-pin]'));
        follower.classList.add('is-on');
    }, { passive: true });
    document.addEventListener('pointerleave', () => follower.classList.remove('is-on'));

    window.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.hero__track, input, textarea')) return;   // the hero uses drag
        for (let i = 0; i < 12; i++) {
            const s = document.createElement('span');
            s.className = 'fun-seed';
            s.setAttribute('aria-hidden', 'true');
            document.body.append(s);
            const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 70;
            gsap.fromTo(s, { x: e.clientX, y: e.clientY, scale: 0.6 + Math.random() * 0.8 }, {
                x: e.clientX + Math.cos(a) * d, y: e.clientY + Math.sin(a) * d + 30, opacity: 0,
                duration: 0.7 + Math.random() * 0.3, ease: 'power2.out', onComplete: () => s.remove(),
            });
        }
    });

    /* ================= 4b. FOOTER KHAMAN PILE (tiny physics; the cursor pushes pieces) ================= */
    const pile = document.querySelector('[data-pile]');
    if (pile && pile.getContext) {
        const ctx = pile.getContext('2d');
        const img = new Image();
        img.src = 'assets/images/khaman-piece.webp';
        let W = 0, H = 0, dpr = 1, bodies = [], mouse = null, running = false;
        const size = () => {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = pile.clientWidth; H = pile.clientHeight;
            pile.width = W * dpr; pile.height = H * dpr;
        };
        const drop = () => {
            bodies = [];
            const n = Math.max(10, Math.min(26, Math.round(W / 60)));
            for (let i = 0; i < n; i++) {
                const r = 22 + Math.random() * 12;
                bodies.push({ x: r + Math.random() * (W - 2 * r), y: -r - i * 45, vx: 0, vy: 0, r, a: Math.random() * 6, va: 0 });
            }
        };
        const step = () => {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, W, H);
            for (const b of bodies) {
                b.vy += 0.5; b.vx *= 0.99; b.vy *= 0.99; b.va *= 0.96;
                if (mouse) {   // push away from the cursor
                    const dx = b.x - mouse.x, dy = b.y - mouse.y, d = Math.hypot(dx, dy);
                    if (d < b.r + 40 && d > 0) { const f = (b.r + 40 - d) * 0.08; b.vx += dx / d * f; b.vy += dy / d * f; b.va += dx / d * 0.02; }
                }
                b.x += b.vx; b.y += b.vy; b.a += b.va + b.vx * 0.01;
                if (b.y > H - b.r) { b.y = H - b.r; b.vy *= -0.3; b.vx *= 0.9; }
                if (b.x < b.r) { b.x = b.r; b.vx *= -0.5; }
                if (b.x > W - b.r) { b.x = W - b.r; b.vx *= -0.5; }
            }
            for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {   // circle collisions
                const p = bodies[i], q = bodies[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), min = (p.r + q.r) * 0.9;
                if (d < min && d > 0) {
                    const o = (min - d) / 2, nx = dx / d, ny = dy / d;
                    p.x -= nx * o; p.y -= ny * o; q.x += nx * o; q.y += ny * o;
                    const rv = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
                    if (rv < 0) { const k = rv * 0.5; p.vx += nx * k; p.vy += ny * k; q.vx -= nx * k; q.vy -= ny * k; }
                }
            }
            for (const b of bodies) {
                ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
                ctx.drawImage(img, -b.r * 1.1, -b.r * 1.1, b.r * 2.2, b.r * 2.2);
                ctx.restore();
            }
            if (running) requestAnimationFrame(step);
        };
        pile.parentElement.addEventListener('pointermove', (e) => {
            const r = pile.getBoundingClientRect();
            mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
        });
        pile.parentElement.addEventListener('pointerleave', () => { mouse = null; });
        ScrollTrigger.create({
            trigger: pile, start: 'top 90%', end: 'bottom top',
            onEnter: () => { size(); drop(); if (!running) { running = true; step(); } },
            onEnterBack: () => { if (!running) { running = true; step(); } },
            onLeave: () => { running = false; },
            onLeaveBack: () => { running = false; },
        });
        window.addEventListener('resize', () => { if (running) size(); });
    }
});
