/* =====================================================================
   Order — live menu section (#menu) + outlets from the database
   Flow doc §3 steps 2–5: pick / locate the nearest shop, see its live
   menu (time windows, stock), add to a cart that belongs to one shop.
   The cart lives in cart-store.js; the drawer + checkout in cart.js.
   ===================================================================== */
import { sb, h, rupees, sizePrices, unitLabel, photoUrl } from '../admin/supabase.js';
import { cart, addLine, saveCart } from './cart-store.js';
import { cx, currentCustomer, icon } from './customer.js';

const FAV = '__fav';   // the "Favourites" category tab

const root = document.querySelector('[data-menu]');

const LIMIT = Number(root?.dataset.menuLimit) || 0;   // home page: show only a few dishes
const $in = sel => root.querySelector(sel);
const state = { shops: [], shopId: null, items: [], cat: '', user: null, favs: new Set() };

/* ---------------------------------------------------------------- favourites (Phase 3) */
async function loadFavs() {
    state.user = await currentCustomer().catch(() => null);
    if (!state.user) { state.favs = new Set(); return; }
    const { data } = await cx.from('favourites').select('item_id');
    state.favs = new Set((data || []).map(r => r.item_id));
}

async function toggleFav(item, btn) {
    if (!state.user) {
        if (confirm('Sign in to save favourites. Go to your account page now?')) location.href = 'account.html';
        return;
    }
    const on = !state.favs.has(item.item_id);
    on ? state.favs.add(item.item_id) : state.favs.delete(item.item_id);
    paintFav(btn, item, on);
    const { error } = on
        ? await cx.from('favourites').insert({ item_id: item.item_id })
        : await cx.from('favourites').delete().eq('item_id', item.item_id);
    if (error && error.code !== '23505') {
        on ? state.favs.delete(item.item_id) : state.favs.add(item.item_id);
        paintFav(btn, item, !on);
        alert('Could not save your favourite. Please try again.');
    }
    if (state.cat === FAV || (on && state.favs.size === 1) || (!on && !state.favs.size)) { renderCats(); if (state.cat === FAV) renderGrid(); }
}

function paintFav(btn, item, on) {
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', (on ? 'Remove from favourites: ' : 'Add to favourites: ') + item.name_en);
}

/* ---------------------------------------------------------------- cart (one shop) */
function addToCart(item, pack, label, price) {
    return addLine(state.shopId, { item_id: item.item_id, name: item.name_en, unit: item.unit, pack, label, price },
        state.shops.find(s => s.id === cart.shopId)?.area);
}

/* ---------------------------------------------------------------- shops */
const distKm = (a, b) => {
    const R = 6371, r = x => x * Math.PI / 180;
    const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    return 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2));
};

async function loadShops() {
    const { data, error } = await sb.from('shops_public').select('*').order('sort');
    if (error) throw error;
    state.shops = data;
    renderShopSelect();
    renderOutlets();
}

function renderShopSelect(distances) {
    const sel = $in('[data-menu-shop]');
    if (!sel) return;
    const shops = distances ? [...state.shops].sort((a, b) => (distances[a.id] ?? 1e9) - (distances[b.id] ?? 1e9)) : state.shops;
    sel.replaceChildren(...shops.map(s => h('option', {
        value: s.id,
        text: s.area + (distances?.[s.id] !== undefined ? ` · ${distances[s.id].toFixed(1)} km` : '') + (s.can_order_now || s.can_deliver_now ? '' : ' (not taking orders now)'),
    })));
    if (state.shopId) sel.value = state.shopId;
}

function shopStatus(s) {
    const ways = [s.can_order_now ? 'pickup' : null, s.can_deliver_now ? 'delivery' : null].filter(Boolean);
    if (ways.length) {
        const fee = Number(s.delivery_fee || 0);
        return `Open now · ${ways.join(' and ')} · ready in about ${s.prep_minutes} min`
            + (s.can_deliver_now ? ` · delivery up to ${Number(s.delivery_radius_km)} km${fee ? ', ' + rupees(fee) : ', free'}` : '');
    }
    if (!s.is_open) return 'Closed today. You can still browse the menu.';
    if (!s.open_now) return 'Closed right now. You can still browse the menu.';
    return 'Open, but not taking online pickup orders right now.';
}

/* Outlets section: shops added by head office appear here too */
function renderOutlets() {
    const list = document.querySelector('.outlets__list');
    if (!list || !state.shops.length) return;
    const have = new Set([...list.querySelectorAll('.outlets__area')].map(el => el.textContent.trim().toLowerCase()));
    let n = list.children.length;
    for (const s of state.shops) {
        if (have.has(s.area.trim().toLowerCase())) continue;
        n++;
        const num = String(n).padStart(2, '0');
        const tel = s.phone ? s.phone.replace(/[^\d+]/g, '') : null;
        const maps = s.lat !== null && s.lng !== null
            ? `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Das Khaman ' + s.area + ' Ahmedabad')}`;
        list.append(h('li', { class: 'outlets__card', id: 'outlet-' + num, 'data-outlet': '' },
            h('span', { class: 'outlets__num', 'aria-hidden': 'true', text: num }),
            h('h3', { class: 'outlets__area', text: s.area }),
            h('address', { class: 'outlets__address', text: s.address }),
            h('div', { class: 'outlets__actions' },
                tel ? h('a', { class: 'btn btn-outline outlets__call', href: 'tel:' + tel, text: 'Call ' + s.phone }) : null,
                h('a', { class: 'btn-link btn-accent', href: maps, target: '_blank', rel: 'noopener' }, 'Directions',
                    h('span', { class: 'sr-only', text: ` to ${s.area} (opens Google Maps)` })))));
    }
    document.dispatchEvent(new CustomEvent('outlets:changed'));
}

/* ---------------------------------------------------------------- menu */
async function openShop(id) {
    state.shopId = Number(id);
    localStorage.setItem('dk-shop', state.shopId);
    const s = state.shops.find(x => x.id === state.shopId);
    const st = $in('[data-menu-status]');
    if (st) st.textContent = s ? shopStatus(s) : '';
    const grid = root.querySelector('[data-menu-grid]');
    grid.setAttribute('aria-busy', 'true');
    const { data, error } = await sb.from('shop_menu_live').select('*').eq('shop_id', state.shopId).order('sort');
    grid.setAttribute('aria-busy', 'false');
    if (error) { grid.replaceChildren(h('li', { class: 'menu__empty', text: 'Could not load the menu. Please try again.' })); return; }
    state.items = data;
    if (state.cat !== FAV && !data.some(i => i.category === state.cat)) state.cat = '';
    renderCats();
    renderGrid();
}

function renderCats() {
    const box = $in('[data-menu-cats]');
    if (!box) return;
    const cats = ['', ...(state.favs.size ? [FAV] : []), ...new Set(state.items.map(i => i.category))];
    if (state.cat === FAV && !state.favs.size) state.cat = '';
    box.replaceChildren(...cats.map(c => h('button', {
        class: 'menu__cat', type: 'button', role: 'tab', 'aria-selected': String(c === state.cat), text: c === FAV ? '♥ Favourites' : c || 'All',
        onclick: () => { state.cat = c; renderCats(); renderGrid(); },
    })));
}

function renderGrid() {
    const shop = state.shops.find(s => s.id === state.shopId);
    let items = state.items.filter(i => !state.cat || (state.cat === FAV ? state.favs.has(i.item_id) : i.category === state.cat));
    // home: favourites with a photo, orderable ones first
    if (LIMIT) items = [...items].filter(i => i.photo).sort((a, b) => b.orderable_now - a.orderable_now || a.sort - b.sort).slice(0, LIMIT);
    const grid = root.querySelector('[data-menu-grid]');
    if (!items.length) { grid.replaceChildren(h('li', { class: 'menu__empty', text: 'Nothing on the menu here right now.' })); return; }
    grid.replaceChildren(...items.map(i => card(i, shop)));
}

function card(i, shop) {
    const sizes = sizePrices(i, Number(i.price));
    const select = sizes.length > 1
        ? h('select', { class: 'menu__size', 'aria-label': `Size for ${i.name_en}` }, ...sizes.map(([label, p], n) => h('option', { value: n, text: `${label} · ${rupees(p)}` })))
        : null;
    const priceText = sizes.length === 1 ? `${sizes[0][0]} · ${rupees(sizes[0][1])}` : sizes.length ? `${rupees(sizes[0][1])} onwards` : rupees(i.price) + (i.serving ? ` · ${i.serving}` : '');
    let reason = null;
    if (!i.in_stock) reason = 'Out of stock';
    else if (!i.in_time_window) reason = `Available ${String(i.available_from).slice(0, 5)}–${String(i.available_to).slice(0, 5)}`;
    const open = shop?.can_order_now || shop?.can_deliver_now;
    const canAdd = !reason && open;

    const btn = h('button', {
        class: 'btn btn-primary menu__add', type: 'button', disabled: !canAdd,
        text: reason || (open ? 'Add' : 'Ordering closed'),
        'aria-label': canAdd ? `Add ${i.name_en} to cart` : null,
    });
    btn.addEventListener('click', () => {
        const [label, p, pack] = sizes.length ? sizes[select ? Number(select.value) : 0] : [i.serving || unitLabel(i.unit).replace('per ', '1 '), Number(i.price), null];
        if (addToCart(i, pack, label, p)) {
            btn.textContent = 'Added ✓';
            setTimeout(() => { btn.textContent = 'Add'; }, 1200);
        }
    });

    const fav = h('button', { class: 'menu__fav', type: 'button' }, icon('M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z'));
    paintFav(fav, i, state.favs.has(i.item_id));
    fav.addEventListener('click', () => toggleFav(i, fav));

    return h('li', { class: 'menu__card' + (reason ? ' menu__card--off' : '') },
        i.photo
            ? h('img', { class: 'menu__photo', src: photoUrl(i.photo), alt: i.name_en, width: 800, height: 533, loading: 'lazy' })
            : h('span', { class: 'menu__photo menu__photo--empty', 'aria-hidden': 'true' }),
        fav,
        h('div', { class: 'menu__body' },
            h('h3', { class: 'menu__name', text: i.name_en }),
            i.name_gu ? h('p', { class: 'menu__gu', lang: 'gu', text: i.name_gu }) : null,
            h('p', { class: 'menu__price', text: priceText }),
            h('div', { class: 'menu__buy' }, select, btn)));
}

/* ---------------------------------------------------------------- boot */
async function boot() {
    if (!root) return;
    saveCart();
    await Promise.all([loadShops(), loadFavs()]);
    const saved = Number(localStorage.getItem('dk-shop'));
    const first = state.shops.find(s => s.id === saved) || state.shops.find(s => s.can_order_now || s.can_deliver_now) || state.shops[0];
    if (first) { state.shopId = first.id; renderShopSelect(); await openShop(first.id); }

    $in('[data-menu-shop]')?.addEventListener('change', e => openShop(e.target.value));
    $in('[data-menu-locate]')?.addEventListener('click', () => {
        const status = $in('[data-menu-status]');
        if (!navigator.geolocation) { status.textContent = 'Location is not available in this browser. Please pick a shop.'; return; }
        status.textContent = 'Finding the nearest shop…';
        navigator.geolocation.getCurrentPosition(async pos => {
            const me = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            const d = {};
            state.shops.filter(s => s.lat !== null && s.lng !== null).forEach(s => { d[s.id] = distKm(me, s); });
            const nearest = Object.entries(d).sort((a, b) => a[1] - b[1]).map(([id]) => Number(id))
                .find(id => { const s = state.shops.find(x => x.id === id); return s?.can_order_now || s?.can_deliver_now; }) ?? Number(Object.entries(d).sort((a, b) => a[1] - b[1])[0]?.[0]);
            state.shopId = nearest || state.shopId;
            renderShopSelect(d);
            await openShop(state.shopId);
        }, () => { status.textContent = 'Could not get your location. Please pick a shop from the list.'; }, { timeout: 10000 });
    });

    // live: a shop admin turns an item off → it disappears from ordering at once (§4.3)
    sb.channel('menu-live')
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shop_items' }, ({ new: row }) => { if (row.shop_id === state.shopId) openShop(state.shopId); })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'shops' }, () => loadShops().then(() => openShop(state.shopId)))
        .subscribe();
}

boot().catch(err => {
    console.error(err);
    const grid = root?.querySelector('[data-menu-grid]');
    if (grid) grid.replaceChildren(h('li', { class: 'menu__empty' }, 'The live menu could not load. ', h('a', { class: 'btn-link btn-accent', href: 'assets/files/das-khaman-menu.pdf', text: 'Download the menu (PDF)' })));
});
