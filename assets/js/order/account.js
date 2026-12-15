/* =====================================================================
   Customer account page (account.html) — Phase 3
   Sign in (Google or email code) → profile (name + mobile, via
   save_my_profile()), saved delivery addresses, favourites and past
   orders with "Reorder". RLS keeps every row to its own customer.
   ===================================================================== */
import { h, rupees, photoUrl } from '../admin/supabase.js';
import { cx, otpBlock, currentCustomer, errorText, whoLabel, cleanMobile, OTP_CHANNEL } from './customer.js';
import { reorderAndGo } from './reorder.js';
import { statusText } from './status.js';   // status.js does nothing else on a page without [data-status]

const root = document.querySelector('[data-account]');
const when = iso => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

async function boot() {
    if (!root) return;
    const user = await currentCustomer();
    if (!user) return askSignIn();
    root.replaceChildren(h('p', { class: 'account__loading', text: 'Loading your account…' }));
    const [prof, addrs, favs, orders] = await Promise.all([
        cx.from('customers').select('name, mobile').eq('id', user.id).maybeSingle(),
        cx.from('customer_addresses').select('*').order('created_at', { ascending: false }),
        cx.from('favourites').select('item_id, items(name_en, photo)').order('created_at', { ascending: false }),
        cx.from('orders').select('*, order_items(*), shops(area)').order('created_at', { ascending: false }).limit(30),
    ]);
    const err = prof.error || addrs.error || favs.error || orders.error;
    if (err) { root.replaceChildren(card('Your account', h('p', { class: 'account__msg', text: 'Could not load your account: ' + errorText(err) }))); return; }

    root.replaceChildren(
        h('div', { class: 'account__head' },
            h('span', { class: 'title-eyebrow', text: whoLabel(user) }),
            h('h1', { class: 'account__title', text: 'My account' }),
            h('div', { class: 'account__actions' },
                h('a', { class: 'btn btn-primary', href: 'order.html', text: 'Order now' }),
                h('button', { class: 'btn-link btn-accent', type: 'button', text: 'Sign out', onclick: async () => { await cx.auth.signOut(); askSignIn(); } }))),
        h('div', { class: 'account__grid' },
            profileCard(user, prof.data),
            addressesCard(addrs.data),
            favouritesCard(favs.data)),
        ordersCard(orders.data));
}

function askSignIn() {
    root.replaceChildren(card('Sign in',
        h('p', { class: 'account__lead', text: 'See your orders, reorder in one tap, save delivery addresses and favourites.' }),
        otpBlock({ idPrefix: 'account-otp', onChange: u => { if (u) boot(); } })));
}

function card(title, ...kids) {
    return h('div', { class: 'account__card' }, h('h2', { class: 'account__h2', text: title }), ...kids);
}

/* ---------------------------------------------------------------- profile */
function profileCard(user, p) {
    const askMobile = !user.phone;
    const name = h('input', { class: 'cart__input', id: 'acc-name', type: 'text', autocomplete: 'name', maxlength: 80, required: true, value: p?.name || user.user_metadata?.full_name || localStorage.getItem('dk-name') || '' });
    const mobile = askMobile ? h('input', { class: 'cart__input', id: 'acc-mobile', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', maxlength: 14, placeholder: '98765 43210', value: (p?.mobile || '').slice(-10) || localStorage.getItem('dk-mobile') || '' }) : null;
    const msg = h('p', { class: 'account__msg', role: 'alert' });
    const btn = h('button', { class: 'btn btn-secondary', type: 'submit', text: 'Save' });
    const form = h('form', { class: 'account__form', novalidate: true },
        h('label', { class: 'cart__label', for: 'acc-name', text: 'Name' }), name,
        mobile ? h('label', { class: 'cart__label', for: 'acc-mobile', text: 'Mobile number' }) : null, mobile,
        h('p', { class: 'cart__hint', text: (OTP_CHANNEL === 'email' || !user.phone ? 'Signed in as ' : 'Verified mobile: ') + whoLabel(user) }),
        btn, msg);
    form.addEventListener('submit', async e => {
        e.preventDefault();
        msg.dataset.kind = 'error';
        if (name.value.trim().length < 2) { msg.textContent = 'Please enter your name.'; return name.focus(); }
        if (mobile && !cleanMobile(mobile.value)) { msg.textContent = 'Please enter your 10-digit mobile number.'; return mobile.focus(); }
        btn.disabled = true;
        const { error } = await cx.rpc('save_my_profile', { p_name: name.value.trim(), p_mobile: mobile ? cleanMobile(mobile.value) : null });
        btn.disabled = false;
        if (error) { msg.textContent = errorText(error); return; }
        localStorage.setItem('dk-name', name.value.trim());
        if (mobile) localStorage.setItem('dk-mobile', cleanMobile(mobile.value));
        msg.dataset.kind = 'ok';
        msg.textContent = 'Saved. Checkout fills these in for you.';
    });
    return card('Profile', form);
}

/* ---------------------------------------------------------------- addresses */
function addressesCard(list) {
    const ul = h('ul', { class: 'account__list' });
    const paint = () => ul.replaceChildren(...(list.length ? list.map(a => h('li', { class: 'account__row' },
        h('span', { class: 'account__row-text' },
            a.label ? h('strong', { text: a.label + ' · ' }) : null, a.address,
            a.landmark ? h('span', { class: 'account__meta', text: ` (near ${a.landmark})` }) : null,
            a.lat !== null ? h('span', { class: 'account__meta', text: ' · map pin saved' }) : null),
        h('button', { class: 'btn-link account__remove', type: 'button', text: 'Delete', 'aria-label': 'Delete address: ' + a.address, onclick: async () => {
            if (!confirm('Delete this address?')) return;
            const { error } = await cx.from('customer_addresses').delete().eq('id', a.id);
            if (error) return alert(errorText(error));
            list = list.filter(x => x.id !== a.id);
            paint();
        } })))
        : [h('li', { class: 'account__empty', text: 'No saved addresses yet. Add one here or tick "Save this address" at checkout.' })]));
    paint();

    const label = h('input', { class: 'cart__input', id: 'acc-addr-label', type: 'text', maxlength: 40, placeholder: 'Home, Office…' });
    const addr = h('textarea', { class: 'cart__input cart__input--area', id: 'acc-addr', rows: 3, maxlength: 300, placeholder: 'House / flat no., building, street, area' });
    const landmark = h('input', { class: 'cart__input', id: 'acc-addr-landmark', type: 'text', maxlength: 120, placeholder: 'Near …' });
    const msg = h('p', { class: 'account__msg', role: 'alert' });
    const form = h('form', { class: 'account__form', novalidate: true },
        h('label', { class: 'cart__label', for: 'acc-addr-label', text: 'Name it (optional)' }), label,
        h('label', { class: 'cart__label', for: 'acc-addr', text: 'Address' }), addr,
        h('label', { class: 'cart__label', for: 'acc-addr-landmark', text: 'Landmark (optional)' }), landmark,
        h('button', { class: 'btn btn-outline', type: 'submit', text: 'Add address' }), msg);
    form.addEventListener('submit', async e => {
        e.preventDefault();
        if (addr.value.trim().length < 10) { msg.textContent = 'Please enter the full address (house, street, area).'; return addr.focus(); }
        const { data, error } = await cx.from('customer_addresses')
            .insert({ label: label.value.trim() || null, address: addr.value.trim(), landmark: landmark.value.trim() || null }).select().single();
        if (error) { msg.textContent = errorText(error); return; }
        list = [data, ...list];
        form.reset(); msg.textContent = '';
        paint();
    });
    return card('Delivery addresses', ul, h('details', { class: 'account__add' }, h('summary', { class: 'btn-link btn-accent', text: 'Add an address' }), form));
}

/* ---------------------------------------------------------------- favourites */
function favouritesCard(list) {
    const ul = h('ul', { class: 'account__favs' });
    const paint = () => ul.replaceChildren(...(list.length ? list.map(f => h('li', { class: 'account__fav' },
        f.items?.photo ? h('img', { class: 'account__fav-photo', src: photoUrl(f.items.photo), alt: '', width: 72, height: 48, loading: 'lazy' }) : h('span', { class: 'account__fav-photo', 'aria-hidden': 'true' }),
        h('span', { class: 'account__row-text', text: f.items?.name_en || 'Item' }),
        h('button', { class: 'btn-link account__remove', type: 'button', text: 'Remove', 'aria-label': 'Remove from favourites: ' + (f.items?.name_en || ''), onclick: async () => {
            const { error } = await cx.from('favourites').delete().eq('item_id', f.item_id);
            if (error) return alert(errorText(error));
            list = list.filter(x => x.item_id !== f.item_id);
            paint();
        } })))
        : [h('li', { class: 'account__empty', text: 'Tap the heart on any dish in the menu to save it here.' })]));
    paint();
    return card('Favourites', ul, h('a', { class: 'btn-link btn-accent', href: 'order.html', text: 'Open the menu' }));
}

/* ---------------------------------------------------------------- orders */
function ordersCard(list) {
    return card('My orders', list.length
        ? h('ul', { class: 'account__orders' }, ...list.map(o => h('li', { class: 'account__order' },
            h('div', { class: 'account__order-head' },
                h('a', { class: 'account__order-code', href: 'order-status.html?code=' + encodeURIComponent(o.code), text: o.code }),
                h('span', { class: 'account__meta', text: `${o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'} · ${o.shops?.area || ''} · ${when(o.created_at)}` }),
                h('span', { class: 'account__status', text: statusText(o) })),
            h('p', { class: 'account__order-items', text: o.order_items.map(i => `${i.qty} × ${i.name_en} (${i.size_label})`).join(', ') }),
            h('div', { class: 'account__order-foot' },
                h('strong', { text: rupees(o.total) }),
                h('button', { class: 'btn btn-outline account__reorder', type: 'button', text: 'Reorder', onclick: e => reorderAndGo(o, e.currentTarget) })))))
        : h('p', { class: 'account__empty', text: 'No orders yet.' }));
}

boot().catch(err => { console.error(err); root.replaceChildren(card('Your account', h('p', { class: 'account__msg', text: 'Something went wrong: ' + errorText(err) }))); });
