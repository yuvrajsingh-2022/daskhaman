/* =====================================================================
   Admin — Orders tab (flow doc §4.2)
   - Today's orders + anything still open, for the selected shop
   - New order / new UTR → sound + browser notification + tab badge
     (browsers only allow sound after a click: "Turn on order alerts")
   - Actions go through public.order_action(); the database checks who
     may do what and which step can follow which.
   ===================================================================== */
import { sb, h, rupees, say, friendlyError } from './supabase.js';

const $ = (s, r = document) => r.querySelector(s);
const ACTIVE = ['placed', 'payment_check', 'accepted', 'preparing', 'ready', 'out_for_delivery'];
const DONE = ['picked_up', 'delivered', 'rejected', 'cancelled', 'no_show'];
const NO_SHOW_AFTER_MIN = 60;   // must match order_action('no_show') in the Phase 2 migration
const ALERTS_KEY = 'dk-admin-alerts';

const st = { shopId: null, orders: new Map(), channel: null, audio: null, alerts: localStorage.getItem(ALERTS_KEY) === 'on', unseen: 0, timer: null,
    all: false, shopName: () => '', isSuper: false };
const isDelivery = o => o.fulfilment === 'delivery';

const timeIST = iso => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const todayStartISO = () => new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30').toISOString();
const phone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length > 10 ? '+' + d : d; };

const needsAction = o => (o.payment_status === 'submitted' && ['placed', 'payment_check'].includes(o.status))
    || (o.payment_status === 'paid' && ['placed', 'payment_check'].includes(o.status));

function statusLabel(o) {
    if (o.status === 'placed') return o.payment_status === 'not_found' ? ['Payment not found', 'bad'] : ['Waiting for payment', 'off'];
    if (o.status === 'payment_check') return o.payment_status === 'paid' ? ['Paid · accept it', 'warn'] : ['Check UTR', 'warn'];
    return ({
        accepted: ['Accepted', 'ok'], preparing: ['Preparing', 'ok'], ready: [isDelivery(o) ? 'Packed' : 'Ready', 'ok'], picked_up: ['Picked up', 'off'],
        out_for_delivery: ['Out for delivery', 'ok'], delivered: ['Delivered', 'off'],
        rejected: ['Rejected', 'bad'], cancelled: ['Cancelled', 'off'], no_show: ['No-show', 'bad'],
    })[o.status];
}

/* ---------------------------------------------------------------- setup (once) */
export function setupOrders({ shopName, isSuper } = {}) {
    if (shopName) st.shopName = shopName;
    st.isSuper = !!isSuper;
    $('[data-orders-filter]').addEventListener('change', render);
    $('[data-orders-type]').addEventListener('change', render);
    $('[data-orders-scope]')?.addEventListener('change', e => { st.all = e.target.value === 'all'; openOrders(st.shopId); });
    const btn = $('[data-orders-alerts]');
    syncAlertsBtn();
    btn.addEventListener('click', async () => {
        st.alerts = !st.alerts;
        localStorage.setItem(ALERTS_KEY, st.alerts ? 'on' : 'off');
        if (st.alerts) {
            unlockAudio();
            beep();   // so they know what it sounds like
            if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
        }
        syncAlertsBtn();
    });
    // audio may only start after a user gesture: unlock on the first click anywhere
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { st.unseen = 0; paintBadge(); } });

    const dlg = $('[data-reject-dialog]');
    const form = $('[data-reject-form]');
    form.preset.addEventListener('change', () => { form.reason.required = form.preset.value === ''; });
    dlg.addEventListener('close', async () => {
        if (dlg.returnValue !== 'ok') return;
        const id = Number(dlg.dataset.orderId);
        const reason = [form.preset.value, form.reason.value.trim()].filter(Boolean).join('. ');
        if (!reason) return say('Give a reason; the customer sees it.', 'error');
        await act(id, 'reject', reason);
    });

    clearInterval(st.timer);
    st.timer = setInterval(render, 60 * 1000);   // pickup times + no-show button depend on the clock
}

function syncAlertsBtn() {
    const btn = $('[data-orders-alerts]');
    btn.setAttribute('aria-pressed', String(st.alerts));
    btn.textContent = st.alerts ? 'Order alerts on' : 'Turn on order alerts';
}

/* ---------------------------------------------------------------- data */
export async function openOrders(shopId) {
    st.shopId = shopId;
    st.orders = new Map();
    render();
    let q = sb.from('orders').select('*, order_items(*)');
    if (!st.all) q = q.eq('shop_id', shopId);
    const { data, error } = await q
        .or(`created_at.gte.${todayStartISO()},status.in.(${ACTIVE.join(',')})`)
        .order('pickup_at', { ascending: true });
    if (error) return say(friendlyError(error), 'error');
    st.orders = new Map(data.map(o => [o.id, o]));
    render();
    subscribe();
}

async function fetchOne(id) {
    const { data } = await sb.from('orders').select('*, order_items(*)').eq('id', id).maybeSingle();
    return data;
}

function subscribe() {
    if (st.channel) sb.removeChannel(st.channel);
    const filter = st.all ? {} : { filter: 'shop_id=eq.' + st.shopId };   // all shops: RLS sends head office every row
    st.channel = sb.channel('orders-' + (st.all ? 'all' : st.shopId))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', ...filter }, async ({ new: row }) => {
            const o = await fetchOne(row.id);
            if (!o) return;
            st.orders.set(o.id, o);
            alertNew(`New ${isDelivery(o) ? 'delivery' : 'pickup'} order ${o.code}`, `${o.customer_name} · ${rupees(o.total)} · ${isDelivery(o) ? 'deliver' : 'pickup'} ${timeIST(o.pickup_at)}`);
            render();
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', ...filter }, async ({ new: row }) => {
            const before = st.orders.get(row.id);
            const o = await fetchOne(row.id);
            if (!o) return;
            st.orders.set(o.id, o);
            if (o.payment_status === 'submitted' && before?.payment_status !== 'submitted') alertNew(`UTR for ${o.code}`, `Check ${o.utr} in your UPI app (${rupees(o.total)})`);
            if (o.status === 'cancelled' && before?.status !== 'cancelled') say(`${o.code} was cancelled by the customer`);
            render();
        })
        .subscribe();
}

/* ---------------------------------------------------------------- alerts */
function unlockAudio() {
    if (st.audio) { st.audio.resume?.(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) st.audio = new Ctx();
}

function beep() {
    if (!st.audio) return;
    const t0 = st.audio.currentTime;
    [[880, 0], [1175, .18], [880, .36], [1175, .54]].forEach(([f, at]) => {
        const osc = st.audio.createOscillator();
        const gain = st.audio.createGain();
        osc.frequency.value = f;
        gain.gain.setValueAtTime(.0001, t0 + at);
        gain.gain.exponentialRampToValueAtTime(.35, t0 + at + .02);
        gain.gain.exponentialRampToValueAtTime(.0001, t0 + at + .16);
        osc.connect(gain).connect(st.audio.destination);
        osc.start(t0 + at);
        osc.stop(t0 + at + .17);
    });
}

function alertNew(title, body) {
    say(`${title}: ${body}`);
    if (document.hidden) st.unseen++;
    paintBadge();
    if (!st.alerts) return;
    beep();
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        const n = new Notification(title, { body, tag: title, icon: '../assets/images/logo-das-khaman.svg' });
        n.onclick = () => { window.focus(); n.close(); };
    }
}

function paintBadge() {
    const n = [...st.orders.values()].filter(needsAction).length;
    const badge = $('[data-orders-badge]');
    badge.textContent = n;
    badge.hidden = n === 0;
    const base = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = st.unseen ? `(${st.unseen}) ${base}` : base;
}

/* ---------------------------------------------------------------- render */
function render() {
    const list = $('[data-orders-list]');
    const f = $('[data-orders-filter]').value;
    const today = todayStartISO();
    let rows = [...st.orders.values()];
    if (f === 'active') rows = rows.filter(o => ACTIVE.includes(o.status));
    if (f === 'done') rows = rows.filter(o => DONE.includes(o.status) && o.created_at >= today);
    if (f === 'today') rows = rows.filter(o => o.created_at >= today);
    const type = $('[data-orders-type]').value;
    if (type) rows = rows.filter(o => (o.fulfilment || 'pickup') === type);
    rows.sort(f === 'active'
        ? (a, b) => needsAction(b) - needsAction(a) || a.pickup_at.localeCompare(b.pickup_at)
        : (a, b) => b.created_at.localeCompare(a.created_at));

    paintBadge();
    const todays = [...st.orders.values()].filter(o => o.created_at >= today && !['rejected', 'cancelled'].includes(o.status));
    $('[data-orders-count]').textContent = `${todays.length} order${todays.length === 1 ? '' : 's'} today · ${rupees(todays.filter(o => o.payment_status === 'paid').reduce((a, o) => a + Number(o.total), 0))} paid`;

    if (list.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return;   // never redraw under the cursor
    if (!rows.length) {
        list.replaceChildren(h('li', { class: 'admin-orders__empty', text: f === 'active' ? 'No open orders right now. New orders appear here by themselves.' : 'No orders.' }));
        return;
    }
    list.replaceChildren(...rows.map(card));
}

function card(o) {
    const [label, kind] = statusLabel(o);
    const late = ['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status) && Date.now() >= new Date(o.pickup_at).getTime() + NO_SHOW_AFTER_MIN * 60000;
    const btn = (text, action, cls = 'btn-secondary') => h('button', { class: `btn ${cls} admin-order__btn`, type: 'button', text, onclick: () => act(o.id, action) });
    const actions = [];
    const open = ['placed', 'payment_check'].includes(o.status);
    if (open && o.payment_status === 'submitted') actions.push(btn('Payment received', 'payment_received', 'btn-primary'), btn('Payment not found', 'payment_not_found', 'btn-outline'));
    if (open && ['unpaid', 'not_found'].includes(o.payment_status)) actions.push(btn('Mark paid (seen in UPI app)', 'payment_received', 'btn-outline'));
    if (open && o.payment_status === 'paid') actions.push(btn('Accept', 'accept', 'btn-primary'));
    if (o.status === 'accepted') actions.push(btn('Preparing', 'preparing'), btn('Ready', 'ready', 'btn-primary'));
    if (isDelivery(o)) {
        if (o.status === 'preparing') actions.push(btn('Packed', 'ready'), btn('Out for delivery', 'out_for_delivery', 'btn-primary'));
        if (o.status === 'ready') actions.push(btn('Out for delivery', 'out_for_delivery', 'btn-primary'));
        if (o.status === 'out_for_delivery') actions.push(btn('Delivered', 'delivered', 'btn-primary'));
    } else {
        if (o.status === 'preparing') actions.push(btn('Ready for pickup', 'ready', 'btn-primary'));
        if (o.status === 'ready') actions.push(btn('Picked up', 'picked_up', 'btn-primary'));
    }
    if (late) actions.push(btn(isDelivery(o) ? 'Could not deliver' : 'No-show', 'no_show', 'btn-outline'));
    if ([...ACTIVE].slice(0, 4).includes(o.status)) {
        actions.push(h('button', { class: 'admin-link admin-link--danger admin-order__reject', type: 'button', text: 'Reject', onclick: () => openReject(o) }));
    }
    const unpaidLong = o.status === 'placed' && o.payment_status === 'unpaid' && Date.now() - new Date(o.created_at).getTime() > 30 * 60000;

    return h('li', { class: 'admin-order' + (needsAction(o) ? ' admin-order--action' : '') + (DONE.includes(o.status) ? ' admin-order--done' : ''), dataset: { orderId: o.id } },
        h('div', { class: 'admin-order__head' },
            h('h3', { class: 'admin-order__code', text: o.code }),
            h('span', { class: 'admin-badge admin-badge--' + kind, text: label }),
            h('span', { class: 'admin-badge admin-badge--' + (isDelivery(o) ? 'warn' : 'off'), text: isDelivery(o) ? 'Delivery' : 'Pickup' }),
            st.all ? h('span', { class: 'admin-badge admin-badge--off', text: st.shopName(o.shop_id) }) : null,
            h('p', { class: 'admin-order__pickup' }, isDelivery(o) ? 'Deliver by ' : 'Pickup ', h('strong', { text: timeIST(o.pickup_at) }))),
        h('p', { class: 'admin-order__who' },
            h('span', { text: o.customer_name }), ' · ',
            h('a', { class: 'admin-link', href: 'tel:' + phone(o.customer_mobile), text: phone(o.customer_mobile) }),
            o.customer_email ? [' · ', h('a', { class: 'admin-link', href: 'mailto:' + o.customer_email, text: o.customer_email })] : null,
            ' · ', h('span', { class: 'admin-item__meta admin-order__placed', text: 'placed ' + timeIST(o.created_at) })),
        isDelivery(o) ? h('div', { class: 'admin-order__reason admin-order__address' },
            h('strong', { text: 'Deliver to: ' }), o.delivery_address,
            o.delivery_landmark ? ` (near ${o.delivery_landmark})` : null,
            h('br'),
            o.delivery_km !== null && o.delivery_km !== undefined ? `${Number(o.delivery_km)} km from the shop · ` : 'No map pin: check the address · ',
            h('a', {
                class: 'admin-link', target: '_blank', rel: 'noopener',
                href: o.delivery_lat !== null && o.delivery_lat !== undefined
                    ? `https://www.google.com/maps/search/?api=1&query=${o.delivery_lat},${o.delivery_lng}`
                    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.delivery_address)}`,
            }, 'Open in Maps')) : null,
        h('ul', { class: 'admin-order__items' }, ...o.order_items.map(i => h('li', { class: 'admin-order__item' },
            h('span', { class: 'admin-order__qty', text: i.qty + ' ×' }),
            h('span', { class: 'admin-order__name', text: `${i.name_en} · ${i.size_label}` }),
            h('span', { class: 'admin-order__line', text: rupees(i.line_total) })))),
        h('div', { class: 'admin-order__pay' },
            h('p', { class: 'admin-order__total' }, 'Total ', h('strong', { text: rupees(o.total) })),
            Number(o.delivery_fee) > 0 ? h('p', { text: `incl. delivery ${rupees(o.delivery_fee)}` }) : null,
            o.utr ? h('p', { class: 'admin-order__utr' }, 'UTR ', h('strong', { text: o.utr })) : null,
            h('p', { class: 'admin-order__pin' }, isDelivery(o) ? 'Handover code ' : 'Pickup code ', h('strong', { text: o.pickup_code }))),
        o.reason && !['placed'].includes(o.status) ? h('p', { class: 'admin-order__reason', text: o.reason }) : null,
        unpaidLong ? h('p', { class: 'admin-order__reason', text: 'Not paid for 30+ minutes; its pickup slot has been freed. Reject it if the customer does not pay.' }) : null,
        actions.length ? h('div', { class: 'admin-order__actions' }, ...actions) : null);
}

/* ---------------------------------------------------------------- actions */
function openReject(o) {
    const dlg = $('[data-reject-dialog]');
    const form = $('[data-reject-form]');
    form.reset();
    form.reason.required = true;
    dlg.dataset.orderId = o.id;
    $('[data-reject-code]').textContent = o.code;
    $('[data-reject-paid]').hidden = o.payment_status !== 'paid';
    dlg.showModal();
}

async function act(id, action, reason = null) {
    const o = st.orders.get(id);
    const card = $(`[data-order-id="${id}"]`);
    card?.querySelectorAll('button').forEach(b => { b.disabled = true; });
    const { error } = await sb.rpc('order_action', { p_order_id: id, p_action: action, p_reason: reason });
    if (error) {
        card?.querySelectorAll('button').forEach(b => { b.disabled = false; });
        return say(friendlyError(error), 'error');
    }
    const fresh = await fetchOne(id);
    if (fresh) st.orders.set(id, fresh);
    say(`${o?.code || 'Order'}: ${statusLabel(fresh || o)[0]}`);
    render();
}
