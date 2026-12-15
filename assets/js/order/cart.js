/* =====================================================================
   Order — cart drawer + checkout (flow doc §3 steps 5–7)
   <dialog data-cart> on order.html, opened by [data-cart-open] or #cart.
   1. Cart: lines re-priced from the shop's live menu; out-of-stock or
      out-of-hours lines block checkout.
   2. Checkout: name, mobile verified by OTP, a pickup slot
      (public.pickup_slots), then public.place_order(), which re-checks
      everything on the server and returns the order code.
   3. → order-status.html?code=DK-XXXX-0001 (UPI QR + UTR + live status)
   ===================================================================== */
import { h, rupees, packPrice } from '../admin/supabase.js';
import { cart, cartTotal, cartCount, setQty, clearCart, saveCart } from './cart-store.js';
import { cx, otpBlock, errorText, icon, OTP_CHANNEL, cleanMobile, takeResume } from './customer.js';

const dlg = document.querySelector('[data-cart]');
const $d = sel => dlg.querySelector(sel);
const NAME_KEY = 'dk-name';
const MOBILE_KEY = 'dk-mobile';
const ASK_MOBILE = OTP_CHANNEL === 'email';   // email sign-in: the shop still needs a number to call
const FUL_KEY = 'dk-fulfilment';
const st = {
    view: 'cart', shop: null, problems: new Map(), user: null, slots: null, slot: '', busy: false,
    ful: localStorage.getItem(FUL_KEY) === 'delivery' ? 'delivery' : 'pickup',
    addresses: [], pin: null, addrId: '',
};

/* Phase 3 delivery: which ways this shop can take an order now, and the charge
   (must match place_order(): free above free_delivery_above, else delivery_fee) */
const canPickup = () => !!st.shop?.can_order_now;
const canDeliver = () => !!st.shop?.can_deliver_now;
function pickFul() {
    if (st.ful === 'delivery' && !canDeliver() && canPickup()) st.ful = 'pickup';
    if (st.ful === 'pickup' && !canPickup() && canDeliver()) st.ful = 'delivery';
}
function deliveryFee(subtotal) {
    if (st.ful !== 'delivery' || !st.shop) return 0;
    const free = st.shop.free_delivery_above;
    return free !== null && free !== undefined && subtotal >= Number(free) ? 0 : Number(st.shop.delivery_fee || 0);
}
const orderTotal = () => Math.round((cartTotal() + deliveryFee(cartTotal())) * 100) / 100;
const belowMin = () => st.ful === 'delivery' && st.shop && cartTotal() < Number(st.shop.delivery_min_order || 0);
const kmTo = (a, b) => {
    const r = x => x * Math.PI / 180;
    return 2 * 6371 * Math.asin(Math.sqrt(Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2));
};

const hhmm = t => String(t || '').slice(0, 5);
const slotLabel = iso => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

/* ---------------------------------------------------------------- live check */
async function refreshLive() {
    st.shop = null;
    st.problems = new Map();
    if (!cart.shopId || !cart.lines.length) return;
    const [shopRes, menuRes] = await Promise.all([
        cx.from('shops_public').select('*').eq('id', cart.shopId).maybeSingle(),
        cx.from('shop_menu_live').select('*').eq('shop_id', cart.shopId),
    ]);
    if (shopRes.error || menuRes.error) throw shopRes.error || menuRes.error;
    st.shop = shopRes.data;
    const live = new Map(menuRes.data.map(m => [m.item_id, m]));
    let changed = false;
    for (const l of cart.lines) {
        const m = live.get(l.item_id);
        if (!m) { st.problems.set(l.key, 'No longer sold at this shop'); continue; }
        if (l.pack !== null && !m.pack_sizes.includes(l.pack)) { st.problems.set(l.key, 'This size is no longer sold'); continue; }
        if (!m.in_stock) st.problems.set(l.key, 'Out of stock');
        else if (!m.in_time_window) st.problems.set(l.key, `Sold ${hhmm(m.available_from)}–${hhmm(m.available_to)} only`);
        const p = l.pack === null ? Number(m.price) : packPrice(m.unit, Number(m.price), l.pack);
        if (p !== l.price) { l.price = p; l.repriced = true; changed = true; }
    }
    if (changed) saveCart();
}

/* ---------------------------------------------------------------- render */
function setMsg(text, kind = 'error') {
    const el = $d('[data-cart-msg]');
    if (!el) return;
    el.textContent = text;
    el.dataset.kind = kind;
}

function render() {
    $d('[data-cart-title]').textContent = st.view === 'checkout' ? 'Checkout' : 'Your order';
    if (st.view === 'checkout') renderCheckout(); else renderCart();
}

function renderCart() {
    const body = $d('[data-cart-body]');
    const foot = $d('[data-cart-foot]');
    for (const k of [...st.problems.keys()]) if (!cart.lines.some(l => l.key === k)) st.problems.delete(k);   // removed lines
    if (!cart.lines.length) {
        body.replaceChildren(h('div', { class: 'cart__empty' },
            h('p', { class: 'cart__empty-title', text: 'Your cart is empty' }),
            h('p', { text: 'Pick a shop and add something tasty from its live menu.' })));
        foot.replaceChildren(h('a', { class: 'btn btn-primary cart__cta', href: '#menu', text: 'Browse the menu', onclick: () => dlg.close() }));
        return;
    }
    const shop = st.shop;
    const anyRepriced = cart.lines.some(l => l.repriced);
    body.replaceChildren(
        shop ? h('p', { class: 'cart__shop' },
            h('span', { class: 'cart__shop-label', text: 'From' }),
            h('strong', { class: 'cart__shop-name', text: shop.area }),
            h('span', { class: 'cart__shop-ways', text: [canPickup() ? 'Pickup' : null, canDeliver() ? 'Delivery' : null].filter(Boolean).join(' or ') }),
            canPickup() || canDeliver() ? null : h('span', { class: 'cart__shop-off', text: 'Not taking orders right now' })) : null,
        anyRepriced ? h('p', { class: 'cart__note', text: 'Some prices changed since you added them. The cart shows today\'s prices.' }) : null,
        h('ul', { class: 'cart__lines' }, ...cart.lines.map(line)));
    cart.lines.forEach(l => { delete l.repriced; });

    const open = canPickup() || canDeliver();
    const blocked = !open || st.problems.size > 0;
    foot.replaceChildren(
        h('p', { class: 'cart__total' }, h('span', { text: `Total (${cartCount()} item${cartCount() > 1 ? 's' : ''})` }), h('strong', { text: rupees(cartTotal()) })),
        h('p', { class: 'cart__msg', 'data-cart-msg': '', role: 'alert' }),
        h('button', {
            class: 'btn btn-primary cart__cta', type: 'button', disabled: blocked,
            text: st.problems.size ? 'Remove unavailable items to continue' : !open ? 'This shop is not taking orders now' : 'Checkout',
            onclick: () => { st.view = 'checkout'; render(); },
        }));
}

function line(l) {
    const problem = st.problems.get(l.key);
    const step = (delta, label, d) => h('button', {
        class: 'cart__step', type: 'button', 'aria-label': `${label} ${l.name} ${l.label}`,
        onclick: () => setQty(l.key, l.qty + delta),
    }, icon(d));
    return h('li', { class: 'cart__line' + (problem ? ' cart__line--off' : '') },
        h('div', { class: 'cart__line-text' },
            h('p', { class: 'cart__line-name', text: l.name }),
            h('p', { class: 'cart__line-meta', text: `${l.label} · ${rupees(l.price)} each` }),
            problem ? h('p', { class: 'cart__line-problem', text: problem }) : null),
        h('div', { class: 'cart__qty' },
            step(-1, l.qty === 1 ? 'Remove' : 'One less', l.qty === 1 ? 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3' : 'M5 12h14'),
            h('span', { class: 'cart__qty-num', 'aria-live': 'polite', 'aria-label': `${l.qty} of ${l.name}`, text: l.qty }),
            step(1, 'One more', 'M12 5v14M5 12h14')),
        h('p', { class: 'cart__line-total', text: rupees(l.price * l.qty) }));
}

/* ---------------------------------------------------------------- checkout */
async function loadSlots() {
    st.slots = null;
    renderSlots();
    const { data, error } = await cx.rpc('order_slots', { p_shop_id: cart.shopId, p_fulfilment: st.ful });
    st.slots = error ? [] : data;
    if (!st.slots.some(s => s.slot_at === st.slot)) st.slot = st.slots[0]?.slot_at || '';
    renderSlots(error);
    syncPlace();
}

function renderSlots(error) {
    const box = $d('[data-cart-slots]');
    if (!box) return;
    const word = st.ful === 'delivery' ? 'delivery' : 'pickup';
    if (st.slots === null) return box.replaceChildren(h('p', { class: 'cart__hint', text: `Loading ${word} times…` }));
    if (error) return box.replaceChildren(h('p', { class: 'cart__hint', text: `Could not load ${word} times. ` }, h('button', { class: 'btn-link btn-accent', type: 'button', text: 'Try again', onclick: loadSlots })));
    if (!st.slots.length) return box.replaceChildren(h('p', { class: 'cart__hint', text: `No ${word} times are left today at this shop. Please try another shop` + (st.ful === 'delivery' ? ' or pickup.' : '.') }));
    box.replaceChildren(...st.slots.map((s, n) => {
        const input = h('input', { class: 'cart__slot-input', type: 'radio', name: 'pickup', value: s.slot_at, checked: s.slot_at === st.slot });
        input.addEventListener('change', () => { st.slot = s.slot_at; syncPlace(); });
        return h('label', { class: 'cart__slot' }, input,
            h('span', { class: 'cart__slot-time', text: slotLabel(s.slot_at) }),
            n === 0 ? h('span', { class: 'cart__slot-note', text: 'Earliest' }) : s.seats_left <= 2 ? h('span', { class: 'cart__slot-note', text: `${s.seats_left} left` }) : null);
    }));
}

function readAddress() {
    const a = $d('[data-cart-addr]')?.value.trim() || '';
    const l = $d('[data-cart-landmark]')?.value.trim() || '';
    return { address: a, landmark: l || null, lat: st.pin?.lat ?? null, lng: st.pin?.lng ?? null };
}

function syncPlace() {
    const btn = $d('[data-cart-place]');
    const name = $d('[data-cart-name]');
    const mobile = $d('[data-cart-mobile]');
    // the first thing still missing is shown on the button itself
    const delivery = st.ful === 'delivery';
    const why = !name || name.value.trim().length < 2 ? 'Enter your name'
        : ASK_MOBILE && !cleanMobile(mobile?.value) ? 'Enter your 10-digit mobile number'
        : !st.user ? (OTP_CHANNEL === 'email' ? 'Verify your email (or use Google) to continue' : 'Verify your mobile number to continue')
        : delivery && readAddress().address.length < 10 ? 'Enter your full delivery address'
        : delivery && belowMin() ? `Minimum order for delivery is ${rupees(st.shop.delivery_min_order)}`
        : delivery && tooFar() ? 'This address is too far for delivery'
        : st.slots === null ? 'Loading times…'
        : !st.slot ? (st.slots.length ? 'Choose a time' : 'No times left today')
        : '';
    if (btn) btn.disabled = st.busy || !!why;
    paintSummary();
    if (btn && !st.busy && why) btn.textContent = why;
}

const tooFar = () => !!(st.pin && st.shop?.lat !== null && st.shop?.lat !== undefined && kmTo(st.pin, st.shop) > Number(st.shop.delivery_radius_km));

function paintSummary() {
    const box = $d('[data-cart-summary]');
    if (!box) return;
    const sub = cartTotal();
    const fee = deliveryFee(sub);
    const rows = [h('p', { class: 'cart__summary-row' }, h('span', { text: `${cartCount()} item${cartCount() > 1 ? 's' : ''}` }), h('strong', { text: rupees(sub) }))];
    if (st.ful === 'delivery') {
        rows.push(h('p', { class: 'cart__summary-row' }, h('span', { text: 'Delivery charge' }), h('strong', { text: fee ? rupees(fee) : 'Free' })));
        const free = st.shop?.free_delivery_above;
        if (fee && free !== null && free !== undefined) rows.push(h('p', { class: 'cart__hint', text: `Free delivery on orders of ${rupees(free)} or more.` }));
        if (belowMin()) rows.push(h('p', { class: 'cart__line-problem', text: `Minimum order for delivery is ${rupees(st.shop.delivery_min_order)}. Add ${rupees(Number(st.shop.delivery_min_order) - sub)} more, or choose pickup.` }));
        rows.push(h('p', { class: 'cart__summary-row cart__summary-row--total' }, h('span', { text: 'Total' }), h('strong', { text: rupees(sub + fee) })));
    }
    rows.push(h('p', { class: 'cart__hint', text: 'You pay by UPI QR on the next screen. The shop starts making your order once it sees the payment.' }));
    box.replaceChildren(...rows);
    const btn = $d('[data-cart-place]');
    if (btn && !st.busy) btn.textContent = `Place order · ${rupees(orderTotal())}`;
}

async function loadAddresses() {
    if (!st.user) { st.addresses = []; return; }
    const { data } = await cx.from('customer_addresses').select('*').order('created_at', { ascending: false });
    st.addresses = data || [];
}

function deliveryFields() {
    const shop = st.shop;
    const addr = h('textarea', {
        class: 'cart__input cart__input--area', id: 'cart-addr', rows: 3, maxlength: 300, autocomplete: 'street-address', required: true,
        placeholder: 'House / flat no., building, street, area', 'data-cart-addr': '',
    });
    const landmark = h('input', { class: 'cart__input', id: 'cart-landmark', type: 'text', maxlength: 120, placeholder: 'Near …', 'data-cart-landmark': '' });
    const pinMsg = h('p', { class: 'cart__hint cart__hint--field', 'aria-live': 'polite' });
    const paintPin = () => {
        if (!st.pin) { pinMsg.textContent = 'Optional, but it helps the delivery person find you.'; return; }
        const known = shop?.lat !== null && shop?.lat !== undefined;
        const km = known ? kmTo(st.pin, shop) : null;
        pinMsg.textContent = km === null ? 'Location added.'
            : km > Number(shop.delivery_radius_km) ? `You are about ${km.toFixed(1)} km away. ${shop.area} delivers up to ${Number(shop.delivery_radius_km)} km. Choose pickup or a nearer shop.`
            : `Location added · about ${km.toFixed(1)} km from the shop.`;
        pinMsg.dataset.kind = km !== null && km > Number(shop.delivery_radius_km) ? 'error' : 'ok';
    };
    const locate = h('button', { class: 'btn btn-outline btn-icon cart__locate', type: 'button' },
        icon('M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z'), 'Use my current location');
    locate.addEventListener('click', () => {
        if (!navigator.geolocation) { pinMsg.textContent = 'Location is not available in this browser.'; return; }
        pinMsg.textContent = 'Finding you…';
        navigator.geolocation.getCurrentPosition(p => { st.pin = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; paintPin(); syncPlace(); },
            () => { pinMsg.textContent = 'Could not get your location. Type the address; the shop will call if needed.'; }, { timeout: 10000, enableHighAccuracy: true });
    });
    const fill = a => { addr.value = a?.address || ''; landmark.value = a?.landmark || ''; st.pin = a && a.lat !== null ? { lat: a.lat, lng: a.lng } : null; paintPin(); syncPlace(); };
    const saved = st.addresses.length ? h('select', { class: 'cart__input', id: 'cart-saved', 'aria-label': 'Saved addresses' },
        h('option', { value: '', text: 'New address' }),
        ...st.addresses.map(a => h('option', { value: a.id, text: (a.label ? a.label + ': ' : '') + a.address.slice(0, 60) }))) : null;
    saved?.addEventListener('change', () => { st.addrId = saved.value; fill(st.addresses.find(a => String(a.id) === saved.value)); saveRow.hidden = !!saved.value; });
    const save = h('input', { type: 'checkbox', checked: true, 'data-cart-save-addr': '' });
    const saveRow = h('label', { class: 'cart__check' }, save, ' Save this address to my account');
    [addr, landmark].forEach(el => el.addEventListener('input', syncPlace));
    if (st.addresses.length && !st.addrId) { st.addrId = String(st.addresses[0].id); }
    queueMicrotask(() => { if (saved && st.addrId) { saved.value = st.addrId; fill(st.addresses.find(a => String(a.id) === st.addrId)); saveRow.hidden = true; } else paintPin(); });
    return h('div', { class: 'cart__delivery' },
        saved ? h('label', { class: 'cart__label', for: 'cart-saved', text: 'Deliver to' }) : null, saved,
        h('label', { class: 'cart__label', for: 'cart-addr', text: 'Delivery address' }), addr,
        h('label', { class: 'cart__label', for: 'cart-landmark', text: 'Landmark (optional)' }), landmark,
        locate, pinMsg, st.user ? saveRow : null,
        shop ? h('p', { class: 'cart__hint', text: `${shop.area} delivers up to ${Number(shop.delivery_radius_km)} km.` }) : null);
}

function renderCheckout() {
    pickFul();
    const body = $d('[data-cart-body]');
    const foot = $d('[data-cart-foot]');
    const name = h('input', {
        class: 'cart__input', id: 'cart-name', type: 'text', autocomplete: 'name', maxlength: 80, required: true,
        value: localStorage.getItem(NAME_KEY) || '', 'data-cart-name': '',
    });
    name.addEventListener('input', syncPlace);
    const mobile = ASK_MOBILE ? h('input', {
        class: 'cart__input', id: 'cart-mobile', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', maxlength: 14, required: true,
        placeholder: '98765 43210', value: localStorage.getItem(MOBILE_KEY) || '', 'data-cart-mobile': '', 'aria-describedby': 'cart-mobile-hint',
    }) : null;
    mobile?.addEventListener('input', syncPlace);

    const way = (value, label, note, ok) => {
        const input = h('input', { class: 'cart__slot-input', type: 'radio', name: 'fulfilment', value, checked: st.ful === value, disabled: !ok });
        input.addEventListener('change', () => { st.ful = value; st.slot = ''; renderCheckout(); });
        return h('label', { class: 'cart__slot cart__way' + (ok ? '' : ' cart__way--off') }, input,
            h('span', { class: 'cart__slot-time', text: label }), h('span', { class: 'cart__slot-note', text: ok ? note : 'Not available now' }));
    };
    const fee = Number(st.shop?.delivery_fee || 0);
    const delivery = st.ful === 'delivery';

    body.replaceChildren(
        h('button', { class: 'cart__back btn-link btn-accent', type: 'button', text: 'Back to cart', onclick: () => { st.view = 'cart'; render(); } }),
        h('fieldset', { class: 'cart__group' },
            h('legend', { class: 'cart__legend', text: 'Pickup or delivery' }),
            h('div', { class: 'cart__slots' },
                way('pickup', 'Pickup', `Collect from ${st.shop?.area || 'the shop'}`, canPickup()),
                way('delivery', 'Delivery', fee ? `${rupees(fee)} charge` : 'Free delivery', canDeliver()))),
        h('fieldset', { class: 'cart__group' },
            h('legend', { class: 'cart__legend', text: 'Your details' }),
            h('label', { class: 'cart__label', for: 'cart-name', text: 'Name' }), name,
            mobile ? h('label', { class: 'cart__label', for: 'cart-mobile', text: 'Mobile number' }) : null, mobile,
            mobile ? h('p', { class: 'cart__hint cart__hint--field', id: 'cart-mobile-hint', text: delivery ? 'The shop and the delivery person call this number.' : 'The shop calls this number if there is a problem with your order.' }) : null,
            otpBlock({ idPrefix: 'cart-otp', resume: 'checkout', onChange: async user => {
                const was = st.user;
                st.user = user;
                if (user && (!name.value || (mobile && !mobile.value))) {
                    const { data } = await cx.from('customers').select('name, mobile').eq('id', user.id).maybeSingle();
                    if (data?.name && !name.value) name.value = data.name;
                    if (data?.mobile && mobile && !mobile.value) mobile.value = data.mobile.slice(-10);
                    if (!name.value && user.user_metadata?.full_name) name.value = user.user_metadata.full_name;
                }
                if (delivery && user && !was) { await loadAddresses(); if (st.addresses.length) renderCheckout(); }
                syncPlace();
            } })),
        delivery ? h('fieldset', { class: 'cart__group' }, h('legend', { class: 'cart__legend', text: 'Delivery address' }), deliveryFields()) : null,
        h('fieldset', { class: 'cart__group' },
            h('legend', { class: 'cart__legend', text: delivery ? 'Delivery time today' : `Pickup time today at ${st.shop?.area || 'the shop'}` }),
            h('div', { class: 'cart__slots', 'data-cart-slots': '' })),
        h('div', { class: 'cart__summary', 'data-cart-summary': '' }));

    foot.replaceChildren(
        h('p', { class: 'cart__msg', 'data-cart-msg': '', role: 'alert' }),
        h('button', { class: 'btn btn-primary cart__cta', type: 'button', disabled: true, 'data-cart-place': '', text: `Place order · ${rupees(orderTotal())}`, onclick: place }));
    paintSummary();
    loadSlots();
}

async function place() {
    const name = $d('[data-cart-name]').value.trim();
    st.busy = true;
    syncPlace();
    const btn = $d('[data-cart-place]');
    btn.textContent = 'Placing your order…';
    setMsg('');
    const address = st.ful === 'delivery' ? readAddress() : null;
    const { data, error } = await cx.rpc('place_order', {
        p_shop_id: cart.shopId,
        p_lines: cart.lines.map(l => ({ item_id: l.item_id, pack: l.pack, qty: l.qty })),
        p_pickup_at: st.slot,
        p_name: name,
        p_expected_total: orderTotal(),
        p_mobile: ASK_MOBILE ? cleanMobile($d('[data-cart-mobile]').value) : null,
        p_fulfilment: st.ful,
        p_address: address,
    });
    st.busy = false;
    if (error) {
        const text = errorText(error);
        if (error.hint === 'PRICE' || error.hint === 'STOCK' || error.hint === 'SHOP') {
            await refreshLive().catch(() => {});
            st.view = 'cart';
            render();
            setMsg(text);
            return;
        }
        btn.textContent = `Place order · ${rupees(orderTotal())}`;
        setMsg(text);
        if (error.hint === 'SLOT') loadSlots();
        syncPlace();
        return;
    }
    localStorage.setItem(NAME_KEY, name);
    localStorage.setItem(FUL_KEY, st.ful);
    if (address && $d('[data-cart-save-addr]')?.checked) {
        await cx.from('customer_addresses').insert({ address: address.address, landmark: address.landmark, lat: address.lat, lng: address.lng }).then(() => {}, () => {});
    }
    if (ASK_MOBILE) localStorage.setItem(MOBILE_KEY, cleanMobile($d('[data-cart-mobile]').value));
    clearCart();
    location.href = 'order-status.html?code=' + encodeURIComponent(data.code);
}

/* ---------------------------------------------------------------- open / close */
async function open(view = 'cart') {
    st.view = view;
    if (!dlg.open) dlg.showModal();
    $d('[data-cart-body]').replaceChildren(h('p', { class: 'cart__hint', text: 'Checking today\'s prices and stock…' }));
    $d('[data-cart-foot]').replaceChildren();
    try { await refreshLive(); }
    catch { /* show the cart anyway; place_order re-checks on the server */ }
    if (st.view === 'checkout' && !(canPickup() || canDeliver())) st.view = 'cart';
    render();
}

function boot() {
    if (!dlg) return;
    document.querySelectorAll('[data-cart-open]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); open(); }));
    $d('[data-cart-close]').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });   // backdrop
    dlg.addEventListener('close', () => { if (location.hash === '#cart') history.replaceState(null, '', location.pathname + location.search); });
    document.addEventListener('cart:changed', () => {
        if (!dlg.open || st.view !== 'cart') return;
        if (cart.lines.length && st.shop?.id !== cart.shopId) return refreshLive().catch(() => {}).then(renderCart);   // shop switched in another tab
        renderCart();
    });
    const resume = takeResume();   // back from Google sign-in
    if (resume === 'checkout' && cart.lines.length) open('checkout');
    else if (location.hash === '#cart' && cart.lines.length) open();
}

boot();
