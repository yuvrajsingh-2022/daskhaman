/* =====================================================================
   Order status page (order-status.html) — flow doc §3 steps 8–10, §6
   ?code=DK-GOTA-0142 → that order (only its own customer can read it,
   enforced by RLS). Without ?code → the customer's recent orders.
   - Unpaid: UPI QR (upi://pay, payee = the shop's UPI ID, amount =
     total, note = order code) + "Open UPI app" + UTR entry
   - Live: Supabase Realtime on the order row, plus a 30 s refresh
   ===================================================================== */
import { h, rupees } from '../admin/supabase.js';
import { cx, otpBlock, currentCustomer, errorText, fmtPhone, icon, whoLabel, OTP_CHANNEL } from './customer.js';
import { reorderAndGo } from './reorder.js';

const root = document.querySelector('[data-status]');
const code = (new URLSearchParams(location.search).get('code') || '').trim().toUpperCase();
const QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm';

const STEPS = [['placed', 'Placed'], ['payment_check', 'Payment check'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['ready', 'Ready for pickup'], ['picked_up', 'Picked up']];
const STEPS_DELIVERY = [['placed', 'Placed'], ['payment_check', 'Payment check'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered']];
const isDelivery = o => o.fulfilment === 'delivery';
const FINISHED = ['picked_up', 'delivered'];
const ENDED = { rejected: 'Order rejected', cancelled: 'Order cancelled', no_show: 'Not picked up' };
const st = { order: null, shop: null, channel: null, poll: null, sig: '' };

const timeIST = iso => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const dateIST = iso => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const isToday = iso => dateIST(iso) === dateIST(new Date().toISOString());
const when = iso => (isToday(iso) ? 'today' : dateIST(iso)) + ', ' + timeIST(iso);

export function statusText(o) {
    if (o.status === 'placed') return o.payment_status === 'not_found' ? 'Payment not found' : 'Waiting for payment';
    if (o.status === 'payment_check') return o.payment_status === 'paid' ? 'Paid · waiting for the shop' : 'Checking your payment';
    return { accepted: 'Accepted', preparing: 'Being prepared', ready: isDelivery(o) ? 'Packed, leaving soon' : 'Ready for pickup', picked_up: 'Picked up',
        out_for_delivery: 'Out for delivery', delivered: 'Delivered', ...ENDED }[o.status] || o.status;
}

/* ---------------------------------------------------------------- boot */
async function boot() {
    if (!root) return;
    const user = await currentCustomer();
    if (!user) return askSignIn();
    if (code) await loadOrder(); else await loadMine(user);
}

function askSignIn() {
    root.replaceChildren(h('div', { class: 'order-status__card order-status__card--narrow' },
        h('h1', { class: 'order-status__title', text: code ? `Order ${code}` : 'Your orders' }),
        h('p', { class: 'order-status__lead', text: OTP_CHANNEL === 'email' ? 'Enter the email you ordered with. We send a code to check it is you.' : 'Enter the mobile number you ordered with. We send a code to check it is you.' }),
        otpBlock({ idPrefix: 'status-otp', onChange: u => { if (u) boot(); } })));
}

function fail(text, extra) {
    root.replaceChildren(h('div', { class: 'order-status__card order-status__card--narrow' },
        h('h1', { class: 'order-status__title', text: code ? `Order ${code}` : 'Your orders' }),
        h('p', { class: 'order-status__lead', text }), extra || null,
        h('div', { class: 'order-status__actions' },
            h('a', { class: 'btn btn-primary', href: 'order.html', text: 'Order now' }),
            h('a', { class: 'btn btn-outline', href: 'order-status.html', text: 'My orders' }))));
}

/* ---------------------------------------------------------------- one order */
async function fetchOrder() {
    const { data, error } = await cx.from('orders').select('*, order_items(*)').eq('code', code).maybeSingle();
    if (error) throw error;
    return data;
}

async function loadOrder() {
    let o;
    try { o = await fetchOrder(); }
    catch (err) { return fail('Could not load your order: ' + errorText(err)); }
    if (!o) {
        return fail(`We could not find order ${code} for this ${OTP_CHANNEL === 'email' ? 'email' : 'mobile number'}.`,
            h('button', { class: 'btn-link btn-accent', type: 'button', text: OTP_CHANNEL === 'email' ? 'Sign in with another email' : 'Sign in with another number', onclick: async () => { await cx.auth.signOut(); askSignIn(); } }));
    }
    const { data: shop } = await cx.from('shops').select('id, name, area, address, phone, lat, lng, upi_id, upi_name').eq('id', o.shop_id).single();
    st.shop = shop;
    show(o);
    subscribe(o.id);
}

async function reload() {
    try {
        const o = await fetchOrder();
        if (o) show(o);
    } catch { /* keep what is on screen; the next refresh tries again */ }
}

function show(o) {
    const sig = [o.status, o.payment_status, o.utr, o.reason, o.updated_at].join('|');
    if (sig === st.sig) return;
    const typing = root.contains(document.activeElement) && document.activeElement.matches('input');
    if (typing && st.order && st.order.status === o.status && st.order.payment_status === o.payment_status) return;   // don't wipe the UTR box
    const before = st.order;
    st.order = o;
    st.sig = sig;
    render();
    if (before && before.status !== o.status && o.status === 'ready' && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    document.title = `${statusText(o)} · ${o.code} | Das Khaman`;
    if (!ENDED[o.status] && !FINISHED.includes(o.status)) return;
    clearInterval(st.poll);   // finished: stop polling
}

function subscribe(id) {
    if (st.channel) cx.removeChannel(st.channel);
    st.channel = cx.channel('order-' + id)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: 'id=eq.' + id }, () => reload())
        .subscribe();
    clearInterval(st.poll);
    st.poll = setInterval(reload, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
}

function render() {
    const o = st.order;
    const s = st.shop || {};
    const ended = ENDED[o.status];
    root.replaceChildren(
        h('div', { class: 'order-status__head' },
            h('span', { class: 'title-eyebrow', text: isDelivery(o) ? 'Delivery order' : 'Pickup order' }),
            h('h1', { class: 'order-status__title', text: o.code }),
            h('p', { class: 'order-status__lead' }, `${s.area ? 'Das Khaman ' + s.area : 'Das Khaman'} · ${isDelivery(o) ? 'delivery' : 'pickup'} ${when(o.pickup_at)}`),
            h('p', { class: 'order-status__badge order-status__badge--' + badgeKind(o), role: 'status', text: statusText(o) })),

        ended ? h('div', { class: 'order-status__card order-status__card--ended' },
            h('h2', { class: 'order-status__h2', text: ended }),
            o.reason ? h('p', { class: 'order-status__reason', text: o.reason }) : null,
            o.payment_status === 'paid' ? h('p', { class: 'order-status__hint', text: 'You have already paid. Please call the shop about your refund.' }) : null) : timeline(o),

        payBox(o),
        pickupBox(o),
        itemsBox(o),
        shopBox(o, s));
}

function badgeKind(o) {
    if (ENDED[o.status]) return 'bad';
    if (['ready', 'picked_up', 'out_for_delivery', 'delivered'].includes(o.status)) return 'ok';
    if (o.status === 'placed') return 'warn';
    return 'info';
}

function timeline(o) {
    const steps = isDelivery(o) ? STEPS_DELIVERY : STEPS;
    const at = steps.findIndex(([k]) => k === (isDelivery(o) && o.status === 'ready' ? 'preparing' : o.status));
    return h('ol', { class: 'order-status__steps', 'aria-label': 'Order progress' },
        ...steps.map(([k, label], n) => h('li', {
            class: 'order-status__step' + (n < at ? ' order-status__step--done' : n === at ? ' order-status__step--now' : ''),
            'aria-current': n === at ? 'step' : null,
        }, h('span', { class: 'order-status__dot', 'aria-hidden': 'true' }, n < at ? icon('m5 12.5 4.5 4.5L19 7') : null), h('span', { class: 'order-status__step-label', text: label }))));
}

/* ---------------------------------------------------------------- payment (§6) */
const upiLink = (o, s) => 'upi://pay?' + [['pa', s.upi_id], ['pn', s.upi_name || s.name || 'Das Khaman'], ['am', Number(o.total).toFixed(2)], ['cu', 'INR'], ['tn', o.code]]
    .map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');

function payBox(o) {
    if (!['placed', 'payment_check'].includes(o.status)) return null;
    const s = st.shop || {};

    if (o.payment_status === 'paid') {
        return h('div', { class: 'order-status__card' },
            h('h2', { class: 'order-status__h2', text: 'Payment received' }),
            h('p', { class: 'order-status__hint', text: 'The shop is looking at your order and will accept it shortly.' }));
    }
    if (o.payment_status === 'submitted') {
        const box = h('div', { class: 'order-status__card' },
            h('h2', { class: 'order-status__h2', text: 'Checking your payment' }),
            h('p', { class: 'order-status__hint' }, 'The shop is matching UTR ', h('strong', { text: o.utr }), ' in its UPI app. This page updates by itself.'));
        const again = h('button', { class: 'btn-link btn-accent', type: 'button', text: 'Entered the wrong UTR?' });
        again.addEventListener('click', () => again.replaceWith(utrForm(o)));
        box.append(again);
        return box;
    }

    // unpaid or not found → QR + UTR
    if (!s.upi_id) return h('div', { class: 'order-status__card' }, h('p', { class: 'order-status__hint', text: 'This shop has no UPI ID set. Please call the shop to pay.' }));
    const link = upiLink(o, s);
    const canvas = h('canvas', { class: 'order-status__qr', width: 288, height: 288, role: 'img', 'aria-label': `UPI QR code: pay ${rupees(o.total)} to ${s.upi_name || s.name}` });
    drawQr(canvas, link).catch(() => canvas.replaceWith(h('p', { class: 'order-status__hint', text: 'The QR code could not load. Use the button below or pay to the UPI ID shown.' })));
    const copy = h('button', { class: 'btn-link btn-accent order-status__copy', type: 'button', text: 'Copy' });
    copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(s.upi_id); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy'; }
        setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
    });

    return h('div', { class: 'order-status__card order-status__pay' },
        h('h2', { class: 'order-status__h2', text: `Pay ${rupees(o.total)} by UPI` }),
        o.payment_status === 'not_found' && o.reason ? h('p', { class: 'order-status__reason', text: o.reason }) : null,
        h('div', { class: 'order-status__pay-grid' },
            h('div', { class: 'order-status__qr-wrap' }, canvas,
                h('a', { class: 'btn btn-primary order-status__upi-app', href: link, text: 'Open UPI app' })),
            h('div', { class: 'order-status__pay-text' },
                h('ol', { class: 'order-status__how' },
                    h('li', { text: 'Scan the QR with any UPI app (GPay, PhonePe, Paytm, BHIM), or tap "Open UPI app" on your phone.' }),
                    h('li', {}, 'Check the amount is ', h('strong', { text: rupees(o.total) }), ' and the note says ', h('strong', { text: o.code }), '.'),
                    h('li', { text: 'After paying, open the payment details in your UPI app and type the 12-digit UTR / UPI Ref No. below.' })),
                h('p', { class: 'order-status__upi' }, 'UPI ID: ', h('strong', { text: s.upi_id }), ' ', copy),
                utrForm(o))),
        o.status === 'placed' ? h('button', { class: 'btn-link order-status__cancel', type: 'button', text: 'Cancel this order', onclick: () => cancel(o) }) : null);
}

function utrForm(o) {
    const input = h('input', {
        class: 'order-status__input', id: 'utr', type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 16,
        placeholder: '12-digit UTR', required: true, 'aria-describedby': 'utr-msg',
    });
    const msg = h('p', { class: 'order-status__msg', id: 'utr-msg', role: 'alert' });
    const btn = h('button', { class: 'btn btn-secondary', type: 'submit', text: 'Send UTR' });
    const form = h('form', { class: 'order-status__utr', novalidate: true },
        h('label', { class: 'order-status__label', for: 'utr', text: 'UTR / UPI reference number' }),
        h('div', { class: 'order-status__utr-row' }, input, btn), msg);
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const utr = input.value.replace(/\s/g, '');
        if (!/^\d{12}$/.test(utr)) { msg.textContent = 'The UTR is 12 digits. You find it in your UPI app under the payment details.'; input.focus(); return; }
        btn.disabled = true; btn.textContent = 'Sending…';
        const { error } = await cx.rpc('submit_utr', { p_order_id: o.id, p_utr: utr });
        btn.disabled = false; btn.textContent = 'Send UTR';
        if (error) { msg.textContent = errorText(error); return; }
        input.blur();
        await reload();
    });
    return form;
}

async function cancel(o) {
    if (!confirm(`Cancel order ${o.code}? Only do this if you have not paid.`)) return;
    const { error } = await cx.rpc('cancel_my_order', { p_order_id: o.id });
    if (error) return alert(errorText(error));
    reload();
}

async function drawQr(canvas, text) {
    const mod = await import(QR_LIB);
    const qrcode = mod.default || mod.qrcode || mod;
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const size = canvas.width;
    const cell = Math.floor(size / (n + 8));           // 4-module quiet zone each side
    const off = Math.floor((size - cell * n) / 2);
    const css = getComputedStyle(document.documentElement);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = css.getPropertyValue('--white').trim();
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = css.getPropertyValue('--black').trim();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(off + c * cell, off + r * cell, cell, cell);
}

/* ---------------------------------------------------------------- pickup + items + shop */
function pickupBox(o) {
    if (ENDED[o.status] || FINISHED.includes(o.status)) return null;
    if (isDelivery(o)) {
        return h('div', { class: 'order-status__card order-status__pickup' + (o.status === 'out_for_delivery' ? ' order-status__pickup--ready' : '') },
            h('h2', { class: 'order-status__h2', text: o.status === 'out_for_delivery' ? 'On its way to you' : 'Delivery' }),
            h('address', { class: 'order-status__address', text: o.delivery_address + (o.delivery_landmark ? ` (near ${o.delivery_landmark})` : '') }),
            h('p', { class: 'order-status__hint', text: 'Give this code to the delivery person when you receive your order:' }),
            h('p', { class: 'order-status__code' }, h('span', { class: 'order-status__code-label', text: 'Handover code' }), h('strong', { class: 'order-status__code-num', text: o.pickup_code })),
            h('p', { class: 'order-status__hint', text: `Delivery ${when(o.pickup_at)}. The shop calls ${fmtPhone(o.customer_mobile)} if it cannot find you.` }));
    }
    return h('div', { class: 'order-status__card order-status__pickup' + (o.status === 'ready' ? ' order-status__pickup--ready' : '') },
        h('h2', { class: 'order-status__h2', text: o.status === 'ready' ? 'Your order is ready' : 'At the counter' }),
        h('p', { class: 'order-status__hint', text: 'Give the order ID or this pickup code:' }),
        h('p', { class: 'order-status__code' }, h('span', { class: 'order-status__code-label', text: 'Pickup code' }), h('strong', { class: 'order-status__code-num', text: o.pickup_code })),
        h('p', { class: 'order-status__hint', text: `Pickup ${when(o.pickup_at)}.` }));
}

function itemsBox(o) {
    return h('div', { class: 'order-status__card' },
        h('h2', { class: 'order-status__h2', text: 'Your items' }),
        h('ul', { class: 'order-status__items' }, ...o.order_items.map(i => h('li', { class: 'order-status__item' },
            h('span', { text: `${i.qty} × ${i.name_en} (${i.size_label})` }),
            h('span', { text: rupees(i.line_total) })))),
        Number(o.delivery_fee) > 0 ? h('p', { class: 'order-status__item' }, h('span', { text: 'Delivery charge' }), h('span', { text: rupees(o.delivery_fee) })) : null,
        h('p', { class: 'order-status__total' }, h('span', { text: 'Total' }), h('strong', { text: rupees(o.total) })),
        h('p', { class: 'order-status__hint', text: `Ordered ${when(o.created_at)} by ${o.customer_name} (${fmtPhone(o.customer_mobile)})` }));
}

function shopBox(o, s) {
    const tel = s.phone ? s.phone.replace(/[^\d+]/g, '') : null;
    const maps = s.lat !== null && s.lng !== null && s.lat !== undefined
        ? `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Das Khaman ' + (s.area || '') + ' Ahmedabad')}`;
    return h('div', { class: 'order-status__card' },
        h('h2', { class: 'order-status__h2', text: s.area ? `Das Khaman ${s.area}` : 'The shop' }),
        s.address ? h('address', { class: 'order-status__address', text: s.address }) : null,
        h('div', { class: 'order-status__actions' },
            tel ? h('a', { class: 'btn btn-outline', href: 'tel:' + tel, text: 'Call the shop' }) : null,
            h('a', { class: 'btn-link btn-accent', href: maps, target: '_blank', rel: 'noopener' }, 'Directions', h('span', { class: 'sr-only', text: ' (opens Google Maps)' })),
            h('button', { class: 'btn btn-primary', type: 'button', text: 'Reorder', onclick: e => reorderAndGo(o, e.currentTarget) }),
            h('a', { class: 'btn-link btn-accent', href: 'account.html', text: 'My account and orders' })));
}

/* ---------------------------------------------------------------- my orders */
async function loadMine(user) {
    const { data, error } = await cx.from('orders').select('id, code, status, payment_status, total, pickup_at, created_at')
        .order('created_at', { ascending: false }).limit(20);
    if (error) return fail('Could not load your orders: ' + errorText(error));
    root.replaceChildren(h('div', { class: 'order-status__card order-status__card--narrow' },
        h('span', { class: 'title-eyebrow', text: whoLabel(user) }),
        h('h1', { class: 'order-status__title', text: 'Your orders' }),
        data.length
            ? h('ul', { class: 'order-status__mine' }, ...data.map(o => h('li', { class: 'order-status__mine-row' },
                h('a', { class: 'order-status__mine-link', href: 'order-status.html?code=' + encodeURIComponent(o.code) },
                    h('strong', { text: o.code }), h('span', { text: `${when(o.pickup_at)} · ${rupees(o.total)}` })),
                h('span', { class: 'order-status__badge order-status__badge--' + badgeKind(o), text: statusText(o) }))))
            : h('p', { class: 'order-status__lead', text: 'No orders yet for this login.' }),
        h('div', { class: 'order-status__actions' },
            h('a', { class: 'btn btn-primary', href: 'order.html', text: 'Order now' }),
            h('a', { class: 'btn-link btn-accent', href: 'account.html', text: 'My account' }),
            h('button', { class: 'btn-link btn-accent', type: 'button', text: 'Sign out', onclick: async () => { await cx.auth.signOut(); askSignIn(); } }))));
}

boot().catch(err => { console.error(err); fail('Something went wrong: ' + errorText(err)); });
