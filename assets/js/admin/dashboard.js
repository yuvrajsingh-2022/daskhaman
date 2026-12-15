/* =====================================================================
   Admin — Sales dashboard tab (head office only, Phase 3)
   Numbers come from public.sales_report() (head-office check in the
   database). One chart: daily sales as single-hue bars with a hover /
   focus tooltip; the same numbers are in "Show as a table".
   Orders table: every shop's orders in the period (RLS lets head
   office read all of them).
   ===================================================================== */
import { sb, h, rupees, say, friendlyError } from './supabase.js';

const $ = (s, r = document) => r.querySelector(s);
const ORDERS_LIMIT = 300;
let getShops = () => [];
let loaded = false;

const istDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });   // YYYY-MM-DD
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00+05:30'); d.setDate(d.getDate() + n); return istDate(d); };
const dayLabel = ymd => new Date(ymd + 'T12:00:00+05:30').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const whenIST = ts => new Date(ts).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STATUS = {
    placed: 'Waiting for payment', payment_check: 'Payment check', accepted: 'Accepted', preparing: 'Preparing', ready: 'Ready',
    out_for_delivery: 'Out for delivery', delivered: 'Delivered', picked_up: 'Picked up', rejected: 'Rejected', cancelled: 'Cancelled', no_show: 'No-show',
};

export function setupDashboard({ shops }) {
    getShops = shops;
    const form = $('[data-dash-form]');
    form.from.value = addDays(istDate(), -6);
    form.to.value = istDate();
    form.addEventListener('change', () => {
        document.querySelectorAll('[data-dash-custom]').forEach(el => { el.hidden = form.range.value !== 'custom'; });
        load();
    });
    form.addEventListener('submit', e => e.preventDefault());
    // load the first time the tab is opened
    const tab = $('[data-tab="dashboard"]');
    const first = () => { if (!loaded) load(); };
    tab.addEventListener('click', first);
    if (location.hash === '#dashboard') first();
}

function range() {
    const f = $('[data-dash-form]');
    const today = istDate();
    switch (f.range.value) {
        case '0': return [today, today];
        case '1': return [addDays(today, -1), addDays(today, -1)];
        case '30': return [addDays(today, -29), today];
        case 'month': return [today.slice(0, 8) + '01', today];
        case 'custom': return f.from.value <= f.to.value ? [f.from.value, f.to.value] : [f.to.value, f.from.value];
        default: return [addDays(today, -6), today];
    }
}

async function load() {
    loaded = true;
    const f = $('[data-dash-form]');
    const shopSel = $('[data-dash-shop]');
    const keep = shopSel.value;
    shopSel.replaceChildren(h('option', { value: '', text: 'All shops' }), ...getShops().map(s => h('option', { value: s.id, text: s.area })));
    shopSel.value = keep;
    const [from, to] = range();
    if (!from || !to) return;
    const shopId = f.shop.value ? Number(f.shop.value) : null;
    $('[data-dash-count]').textContent = 'Loading…';

    const startISO = new Date(from + 'T00:00:00+05:30').toISOString();
    const endISO = new Date(addDays(to, 1) + 'T00:00:00+05:30').toISOString();
    let oq = sb.from('orders').select('id, code, shop_id, fulfilment, customer_name, total, status, payment_status, created_at')
        .gte('created_at', startISO).lt('created_at', endISO).order('created_at', { ascending: false }).limit(ORDERS_LIMIT);
    if (shopId) oq = oq.eq('shop_id', shopId);

    const [rep, ord] = await Promise.all([
        sb.rpc('sales_report', { p_from: from, p_to: to, p_shop_id: shopId }),
        oq,
    ]);
    if (rep.error) { $('[data-dash-count]').textContent = ''; return say(friendlyError(rep.error), 'error'); }
    const r = rep.data;
    $('[data-dash-count]').textContent = from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
    tiles(r);
    chart(r.daily);
    bars($('[data-dash-items]'), r.top_items.map(i => [i.name, Number(i.sales), `${i.qty} sold · ${rupees(i.sales)}`]), 'No sales yet in this period.');
    bars($('[data-dash-shops]'), r.by_shop.map(s => [s.area, Number(s.sales), `${s.orders} order${s.orders === 1 ? '' : 's'} · ${rupees(s.sales)}`]), 'No sales yet in this period.');
    ordersTable(ord.error ? [] : ord.data);
    if (ord.error) say(friendlyError(ord.error), 'error');
}

function tiles(r) {
    const t = r.totals;
    const avg = t.orders ? Number(t.sales) / t.orders : 0;
    const tile = (label, value, note) => h('div', { class: 'admin-dash__tile' },
        h('p', { class: 'admin-dash__tile-label', text: label }),
        h('p', { class: 'admin-dash__tile-value', text: value }),
        note ? h('p', { class: 'admin-dash__tile-note', text: note }) : null);
    $('[data-dash-tiles]').replaceChildren(
        tile('Sales', rupees(Math.round(Number(t.sales))), Number(t.delivery_fees) ? `incl. ${rupees(t.delivery_fees)} delivery charges` : null),
        tile('Paid orders', String(t.orders), `${t.pickup} pickup · ${t.delivery} delivery`),
        tile('Average order', rupees(Math.round(avg))),
        tile('Not completed', String(r.not_completed), `rejected or cancelled · ${r.unpaid} still unpaid`));
}

/* Daily sales: one series, one hue (--accent-green), bars on a shared baseline */
function chart(days) {
    const box = $('[data-dash-chart]');
    const max = Math.max(...days.map(d => Number(d.sales)), 0);
    $('[data-dash-daily]').replaceChildren(...days.map(d => h('tr', { class: 'admin-table__row' },
        h('td', { text: dayLabel(d.day) }), h('td', { text: d.orders }), h('td', { text: rupees(d.sales) }))));
    if (!max) { box.replaceChildren(h('p', { class: 'admin-dash__empty', text: 'No sales yet in this period.' })); return; }
    const tip = h('p', { class: 'admin-dash__tip', role: 'status', hidden: true });
    const step = Math.max(1, Math.ceil(days.length / 10));   // at most ~10 date labels
    const cols = days.map((d, n) => {
        const pct = Math.max(Number(d.sales) ? 2 : 0, Math.round(Number(d.sales) / max * 100));
        const text = `${dayLabel(d.day)}: ${rupees(d.sales)} from ${d.orders} order${d.orders === 1 ? '' : 's'}`;
        const col = h('li', { class: 'admin-dash__col', tabindex: 0, 'aria-label': text },
            h('span', { class: 'admin-dash__bar', dataset: { pct } }),
            h('span', { class: 'admin-dash__day', 'aria-hidden': 'true', text: n % step === 0 || n === days.length - 1 ? dayLabel(d.day) : '' }));
        const show = () => { tip.textContent = text; tip.hidden = false; };
        col.addEventListener('pointerenter', show);
        col.addEventListener('focus', show);
        col.addEventListener('pointerleave', () => { tip.hidden = true; });
        col.addEventListener('blur', () => { tip.hidden = true; });
        return col;
    });
    box.replaceChildren(
        h('p', { class: 'admin-dash__axis', 'aria-hidden': 'true', text: `Top of chart: ${rupees(Math.round(max))}` }),
        h('ol', { class: 'admin-dash__cols', 'aria-label': 'Daily sales' }, ...cols),
        tip);
    // bar heights are runtime values (JS may write inline styles, CLAUDE.md §1.9)
    box.querySelectorAll('.admin-dash__bar').forEach(b => { b.style.height = b.dataset.pct + '%'; });
}

/* Ranked horizontal bars (top items, shops) */
function bars(list, rows, empty) {
    if (!rows.length) { list.replaceChildren(h('li', { class: 'admin-dash__empty', text: empty })); return; }
    const max = Math.max(...rows.map(r => r[1]), 1);
    list.replaceChildren(...rows.map(([name, v, note]) => {
        const fill = h('span', { class: 'admin-dash__fill' });
        fill.style.width = Math.max(2, Math.round(v / max * 100)) + '%';
        return h('li', { class: 'admin-dash__row' },
            h('span', { class: 'admin-dash__name', text: name }),
            h('span', { class: 'admin-dash__track', 'aria-hidden': 'true' }, fill),
            h('span', { class: 'admin-dash__value', text: note }));
    }));
}

function ordersTable(rows) {
    const shopName = id => getShops().find(s => s.id === id)?.area ?? '—';
    const kind = o => (['rejected', 'cancelled', 'no_show'].includes(o.status) ? 'bad' : ['picked_up', 'delivered'].includes(o.status) ? 'off' : o.payment_status === 'paid' ? 'ok' : 'warn');
    $('[data-dash-orders]').replaceChildren(...(rows.length ? rows.map(o => h('tr', { class: 'admin-table__row' },
        h('td', {}, h('strong', { text: o.code })),
        h('td', { text: whenIST(o.created_at) }),
        h('td', { text: shopName(o.shop_id) }),
        h('td', { text: o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup' }),
        h('td', { text: o.customer_name }),
        h('td', { text: rupees(o.total) }),
        h('td', {}, h('span', { class: 'admin-badge admin-badge--' + kind(o), text: (STATUS[o.status] || o.status) + (o.payment_status === 'paid' ? '' : ' · unpaid') }))))
        : [h('tr', {}, h('td', { colspan: 7, class: 'admin-table__empty', text: 'No orders in this period.' }))]));
    $('[data-dash-orders-note]').textContent = rows.length === ORDERS_LIMIT ? `Showing the latest ${ORDERS_LIMIT}. Choose a shorter period to see the rest.` : '';
}
