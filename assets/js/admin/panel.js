/* =====================================================================
   Admin panel — pickup-ordering flow (Phase 1 + Phase 2 Orders tab,
   which lives in orders.js)
   Shop admin (§4.3 / §4.4): own shop's prices, stock, time windows,
   open / closed, pickup settings, UPI, price log.
   Head office (§4.5): everything above for any shop, plus shops,
   master menu, admin logins, price log across shops with reset.
   Security lives in the database (RLS + triggers); the UI only hides
   what a role cannot do.
   ===================================================================== */
import { sb, h, rupees, sizePrices, unitLabel, say, friendlyError, photoUrl, uploadPhoto, removePhoto, pickFile } from './supabase.js';
import { setupOrders, openOrders } from './orders.js';
import { setupDashboard } from './dashboard.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];

const state = {
    user: null, me: null, isSuper: false,
    shops: [], shopId: null,
    items: [], itemsById: new Map(),
    shopItems: new Map(),          // item_id → shop_items row for the current shop
    admins: [],
    channel: null,
};

/* ---------------------------------------------------------------- time (Ahmedabad) */
const istTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false, hour: '2-digit', minute: '2-digit' });
const hhmm = t => (t ? String(t).slice(0, 5) : '');
function inWindow(from, to, at) {
    if (!from || !to) return true;
    from = hhmm(from); to = hhmm(to);
    return from <= to ? at >= from && at < to : at >= from || at < to;
}
const fmtWhen = ts => new Date(ts).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ---------------------------------------------------------------- boot */
async function boot() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return location.replace('login.html');
    state.user = session.user;

    const { data: me, error } = await sb.from('admins').select('*').eq('id', state.user.id).maybeSingle();
    if (error || !me) {
        $('[data-shop-title]').textContent = 'No admin access';
        $('[data-shop-status]').textContent = 'This login is not linked to a shop yet. Ask head office to add you.';
        $('.admin-tabs').hidden = true;
        $$('[data-panel]').forEach(p => { p.hidden = true; });
        $('#main').setAttribute('aria-busy', 'false');
        return;
    }
    state.me = me;
    state.isSuper = me.role === 'super';
    $('[data-user-name]').textContent = me.name;
    $('[data-role-badge]').textContent = state.isSuper ? 'Head office' : 'Shop admin';
    $$('[data-super-only]').forEach(el => { el.hidden = !state.isSuper; });

    await loadShops();
    const saved = Number(localStorage.getItem('dk-admin-shop'));
    state.shopId = state.isSuper
        ? (state.shops.some(s => s.id === saved) ? saved : state.shops[0]?.id)
        : me.shop_id;

    await loadItems();
    if (state.isSuper) await loadAdmins();
    setupShopPicker();
    setupTabs();
    setupMenuTools();
    setupSettingsForm();
    setupSuperForms();
    setupOrders({ shopName: id => state.shops.find(s => s.id === id)?.area ?? '—', isSuper: state.isSuper });
    if (state.isSuper) setupDashboard({ shops: () => state.shops });
    await openShop(state.shopId);
    $('#main').setAttribute('aria-busy', 'false');

    // the "Now" column depends on the clock
    setInterval(() => renderMenu(), 60 * 1000);
}

/* ---------------------------------------------------------------- data */
async function loadShops() {
    let q = sb.from('shops_public').select('*').order('sort');
    if (!state.isSuper) q = q.eq('id', state.me.shop_id);
    const { data: pub, error } = await q;
    if (error) return say(friendlyError(error), 'error');
    // settings columns (UPI, slots) come from the table itself
    let q2 = sb.from('shops').select('*').order('sort');
    if (!state.isSuper) q2 = q2.eq('id', state.me.shop_id);
    const { data: full } = await q2;
    const byId = new Map((full || []).map(s => [s.id, s]));
    state.shops = pub.map(p => ({ ...byId.get(p.id), ...p }));
}

async function loadItems() {
    const { data, error } = await sb.from('items').select('*').order('sort');
    if (error) return say(friendlyError(error), 'error');
    state.items = data;
    state.itemsById = new Map(data.map(i => [i.id, i]));
    const cats = [...new Set(data.map(i => i.category))];
    const sel = $('[data-menu-category]');
    sel.replaceChildren(h('option', { value: '', text: 'All' }), ...cats.map(c => h('option', { value: c, text: c })));
    $('[data-category-list]').replaceChildren(...cats.map(c => h('option', { value: c })));
}

async function loadShopItems() {
    const { data, error } = await sb.from('shop_items').select('*').eq('shop_id', state.shopId);
    if (error) return say(friendlyError(error), 'error');
    state.shopItems = new Map(data.map(r => [r.item_id, r]));
}

async function loadAdmins() {
    const { data, error } = await sb.from('admins').select('*').order('role').order('name');
    if (!error) state.admins = data;
}

const currentShop = () => state.shops.find(s => s.id === state.shopId);

async function openShop(id) {
    state.shopId = id;
    if (state.isSuper) localStorage.setItem('dk-admin-shop', id);
    await loadShopItems();
    renderHead();
    renderMenu();
    fillSettings();
    await renderLog();
    if (state.isSuper) { renderShops(); renderItems(); renderAdmins(); }
    subscribe();
    openOrders(id);
}

/* Live updates: another device (or head office) changes this shop */
function subscribe() {
    if (state.channel) sb.removeChannel(state.channel);
    state.channel = sb.channel('shop-' + state.shopId)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shop_items', filter: 'shop_id=eq.' + state.shopId }, ({ new: row }) => {
            state.shopItems.set(row.item_id, row);
            const tr = $(`[data-item-row="${row.item_id}"]`);
            if (tr && !tr.contains(document.activeElement)) tr.replaceWith(menuRow(state.itemsById.get(row.item_id), row));
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shops', filter: 'id=eq.' + state.shopId }, async () => {
            await loadShops();
            renderHead();
            if (!$('[data-settings-form]').contains(document.activeElement)) fillSettings();
        })
        .subscribe();
}

/* ---------------------------------------------------------------- header + tabs */
function renderHead() {
    const s = currentShop();
    if (!s) return;
    $('[data-shop-title]').textContent = s.name;
    const bits = [];
    bits.push(s.is_open ? (s.open_now ? 'Open now' : 'Outside opening hours') : 'Closed today');
    bits.push(s.accepting_orders ? 'taking pickup orders' : 'not taking pickup orders');
    bits.push(s.accepting_delivery ? 'taking delivery orders' : 'no delivery');
    if (!s.upi_id) bits.push('UPI ID not set');
    if (!Object.keys(s.open_hours || {}).length) bits.push('opening hours not set');
    $('[data-shop-status]').textContent = bits.join(' · ');
    document.title = 'Das Khaman — ' + s.area + ' admin';
}

function setupShopPicker() {
    if (!state.isSuper) return;
    const wrap = $('[data-shop-picker]');
    const sel = $('[data-shop-select]');
    wrap.hidden = false;
    sel.replaceChildren(...state.shops.map(s => h('option', { value: s.id, text: s.area })));
    sel.value = state.shopId;
    sel.addEventListener('change', () => openShop(Number(sel.value)));
    $('[data-admin-shop]').replaceChildren(...state.shops.map(s => h('option', { value: s.id, text: s.area })));
}

function setupTabs() {
    const tabs = $$('[data-tab]').filter(t => !t.hidden);
    const show = name => {
        tabs.forEach(t => {
            const on = t.dataset.tab === name;
            t.setAttribute('aria-selected', on);
            t.tabIndex = on ? 0 : -1;
        });
        $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== name; });
        history.replaceState(null, '', '#' + name);
    };
    tabs.forEach(t => {
        t.setAttribute('aria-controls', 'panel-' + t.dataset.tab);
        t.addEventListener('click', () => show(t.dataset.tab));
        t.addEventListener('keydown', e => {
            const i = tabs.indexOf(t);
            const next = e.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : e.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length] : null;
            if (next) { e.preventDefault(); next.focus(); show(next.dataset.tab); }
        });
    });
    const start = location.hash.slice(1);
    show(tabs.some(t => t.dataset.tab === start) ? start : 'orders');
    state.showTab = show;
}

/* ---------------------------------------------------------------- MENU & PRICES */
function setupMenuTools() {
    ['[data-menu-search]', '[data-menu-category]', '[data-menu-filter]'].forEach(s => $(s).addEventListener('input', () => renderMenu()));
}

function itemStatus(item, si) {
    if (!si.is_listed) return ['Not sold here', 'off'];
    if (!si.in_stock) return ['Out of stock', 'bad'];
    if (!inWindow(si.available_from, si.available_to, istTime())) return ['Outside its hours', 'warn'];
    return ['Can be ordered', 'ok'];
}

function renderMenu() {
    const tbody = $('[data-menu-rows]');
    if (document.activeElement && tbody.contains(document.activeElement)) return;   // never redraw under the cursor
    const q = $('[data-menu-search]').value.trim().toLowerCase();
    const cat = $('[data-menu-category]').value;
    const f = $('[data-menu-filter]').value;
    const rows = [];
    let shown = 0;
    let lastCat = null;
    for (const item of state.items) {
        const si = state.shopItems.get(item.id);
        if (!si || !item.is_active) continue;
        if (q && !(item.name_en.toLowerCase().includes(q) || (item.name_gu || '').includes(q))) continue;
        if (cat && item.category !== cat) continue;
        if (f === 'out' && si.in_stock) continue;
        if (f === 'timed' && !si.available_from) continue;
        if (f === 'changed' && Number(si.price) === Number(item.default_price)) continue;
        if (f === 'hidden' && si.is_listed) continue;
        if (item.category !== lastCat) {
            rows.push(h('tr', { class: 'admin-table__group' }, h('th', { colspan: 6, scope: 'colgroup', text: item.category })));
            lastCat = item.category;
        }
        rows.push(menuRow(item, si));
        shown++;
    }
    tbody.replaceChildren(...rows);
    $('[data-menu-count]').textContent = `Showing ${shown} of ${state.shopItems.size} items`;
}

function menuRow(item, si) {
    const [statusText, statusKind] = itemStatus(item, si);
    const changed = Number(si.price) !== Number(item.default_price);
    const sizes = sizePrices(item, Number(si.price));

    const priceInput = h('input', {
        class: 'admin-field__input admin-price__input', type: 'number', min: '0', step: '0.01', inputmode: 'decimal',
        value: Number(si.price), 'aria-label': `Price ${unitLabel(item.unit)} for ${item.name_en}`,
    });
    const savePrice = async () => {
        const v = Math.round(Number(priceInput.value) * 100) / 100;
        if (!priceInput.value || !Number.isFinite(v) || v < 0) { priceInput.value = Number(si.price); return say('Enter a price of ₹0 or more.', 'error'); }
        if (v === Number(si.price)) return;
        if (v < Number(item.default_price) * 0.5 && !confirm(`${item.name_en}: ${rupees(v)} is less than half the usual price (${rupees(item.default_price)}). Save it anyway?`)) {
            priceInput.value = Number(si.price);
            return;
        }
        await patchShopItem(item, { price: v }, `${item.name_en}: price is now ${rupees(v)} ${unitLabel(item.unit)}`);
    };
    priceInput.addEventListener('change', savePrice);
    priceInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); priceInput.blur(); } });

    const toggle = (field, label, checked) => {
        const input = h('input', { class: 'admin-switch__input', type: 'checkbox', checked, 'aria-label': `${label}: ${item.name_en}` });
        input.addEventListener('change', () => patchShopItem(item, { [field]: input.checked },
            field === 'in_stock' ? `${item.name_en} is ${input.checked ? 'back in stock' : 'out of stock'}` : `${item.name_en} is ${input.checked ? 'sold' : 'not sold'} at this shop`));
        return h('label', { class: 'admin-switch admin-switch--compact' }, input, h('span', { class: 'admin-switch__label', text: checked ? 'Yes' : 'No' }));
    };

    const from = h('input', { class: 'admin-field__input admin-window__input', type: 'time', value: hhmm(si.available_from), 'aria-label': `${item.name_en} sold from` });
    const to = h('input', { class: 'admin-field__input admin-window__input', type: 'time', value: hhmm(si.available_to), 'aria-label': `${item.name_en} sold until` });
    const saveWindow = () => {
        if (!!from.value !== !!to.value) return;   // wait for both
        if (from.value && from.value === to.value) return say('Start and end time cannot be the same.', 'error');
        const patch = { available_from: from.value || null, available_to: to.value || null };
        if (hhmm(si.available_from) === (from.value || '') && hhmm(si.available_to) === (to.value || '')) return;
        patchShopItem(item, patch, from.value ? `${item.name_en}: sold ${from.value}–${to.value}` : `${item.name_en}: sold all day`);
    };
    from.addEventListener('change', saveWindow);
    to.addEventListener('change', saveWindow);
    const allDay = si.available_from
        ? h('button', { class: 'admin-window__clear', type: 'button', text: 'All day', onclick: () => { from.value = ''; to.value = ''; saveWindow(); } })
        : null;

    return h('tr', { class: 'admin-table__row' + (si.is_listed ? '' : ' admin-table__row--muted'), dataset: { itemRow: item.id } },
        h('td', {}, h('div', { class: 'admin-item' },
            shopPhotoButton(item, si),
            h('span', { class: 'admin-item__text' },
                h('span', { class: 'admin-item__name', text: item.name_en }),
                item.name_gu ? h('span', { class: 'admin-item__gu', lang: 'gu', text: item.name_gu }) : null,
                h('span', { class: 'admin-item__meta', text: item.serving ? `${unitLabel(item.unit)} · ${item.serving}` : unitLabel(item.unit) }),
                si.photo ? h('button', { class: 'admin-window__clear', type: 'button', text: 'Use head office photo', onclick: () => setShopPhoto(item, si, null) }) : null))),
        h('td', { class: 'admin-price' },
            h('span', { class: 'admin-price__field' }, h('span', { class: 'admin-price__cur', 'aria-hidden': 'true', text: '₹' }), priceInput),
            sizes.length ? h('span', { class: 'admin-price__sizes', text: sizes.map(([l, p]) => `${l} ${rupees(Math.round(p))}`).join(' · ') }) : null,
            h('span', { class: 'admin-price__default' + (changed ? ' admin-price__default--changed' : ''), text: `Default ${rupees(item.default_price)}` },
                changed && state.isSuper ? h('button', { class: 'admin-price__reset', type: 'button', text: 'Reset', onclick: () => resetPrice(state.shopId, item) }) : null)),
        h('td', {}, toggle('in_stock', 'In stock', si.in_stock)),
        h('td', { class: 'admin-window' }, from, h('span', { class: 'admin-window__sep', 'aria-hidden': 'true', text: '–' }), to, allDay),
        h('td', {}, toggle('is_listed', 'Sold at this shop', si.is_listed)),
        h('td', {}, h('span', { class: 'admin-badge admin-badge--' + statusKind, text: statusText })));
}

/* ---------------------------------------------------------------- PHOTOS (Phase 3) */
function photoThumb(src) {
    return src
        ? h('img', { class: 'admin-item__photo', src: photoUrl(src, '../'), alt: '', width: 72, height: 48, loading: 'lazy' })
        : h('span', { class: 'admin-item__photo admin-item__photo--empty', 'aria-hidden': 'true' });
}

/* Menu & prices: this shop's own photo (falls back to head office's) */
function shopPhotoButton(item, si) {
    return h('button', {
        class: 'admin-photo' + (si.photo ? ' admin-photo--own' : ''), type: 'button',
        'aria-label': `${si.photo ? 'Change' : 'Upload'} this shop's photo of ${item.name_en}`,
        title: si.photo ? "This shop's own photo. Tap to change it." : "Tap to upload this shop's own photo",
        onclick: async () => {
            const file = await pickFile();
            if (!file) return;
            try {
                say(`Uploading the photo of ${item.name_en}…`);
                const url = await uploadPhoto(sb, 'shops/' + state.shopId, file, item.slug);
                await setShopPhoto(item, si, url);
            } catch (err) { say(friendlyError(err), 'error'); }
        },
    }, photoThumb(si.photo || item.photo), h('span', { class: 'admin-photo__tag', 'aria-hidden': 'true', text: si.photo ? 'Shop photo' : 'Change' }));
}

async function setShopPhoto(item, si, url) {
    const old = si.photo;
    await patchShopItem(item, { photo: url }, url ? `${item.name_en}: this shop's photo saved` : `${item.name_en}: back to head office's photo`);
    if (old && old !== state.shopItems.get(item.id)?.photo) removePhoto(sb, old).catch(() => {});
}

async function patchShopItem(item, patch, okMsg) {
    const { data, error } = await sb.from('shop_items').update(patch)
        .eq('shop_id', state.shopId).eq('item_id', item.id).select().single();
    if (error) {
        say(friendlyError(error), 'error');
    } else {
        state.shopItems.set(item.id, data);
        say(okMsg);
        if ('price' in patch) renderLog();
    }
    const tr = $(`[data-item-row="${item.id}"]`);
    if (tr) {
        const fresh = menuRow(item, state.shopItems.get(item.id));
        const focusedLabel = document.activeElement?.getAttribute('aria-label');
        tr.replaceWith(fresh);
        if (focusedLabel) $(`[aria-label="${CSS.escape(focusedLabel)}"]`, fresh)?.focus();
    }
}

async function resetPrice(shopId, item) {
    if (!confirm(`Reset ${item.name_en} to the default price ${rupees(item.default_price)}?`)) return;
    const { error } = await sb.rpc('reset_shop_price', { p_shop_id: shopId, p_item_id: item.id });
    if (error) return say(friendlyError(error), 'error');
    say(`${item.name_en} reset to ${rupees(item.default_price)}`);
    if (shopId === state.shopId) { await loadShopItems(); renderMenu(); }
    renderLog();
}

/* ---------------------------------------------------------------- SHOP SETTINGS */
function setupSettingsForm() {
    const hours = $('[data-hours]');
    hours.replaceChildren(...DAYS.map(([k, label]) => h('div', { class: 'admin-hours__row', dataset: { day: k } },
        h('label', { class: 'admin-switch admin-switch--compact admin-hours__day' },
            h('input', { class: 'admin-switch__input', type: 'checkbox', name: 'open_' + k }),
            h('span', { class: 'admin-switch__label', text: label })),
        h('input', { class: 'admin-field__input', type: 'time', name: 'from_' + k, 'aria-label': label + ' opens at' }),
        h('span', { class: 'admin-hours__sep', 'aria-hidden': 'true', text: 'to' }),
        h('input', { class: 'admin-field__input', type: 'time', name: 'to_' + k, 'aria-label': label + ' closes at' }))));

    const copy = h('button', { class: 'btn-link btn-accent admin-hours__copy', type: 'button', text: 'Copy Monday to every day' });
    copy.addEventListener('click', () => {
        const f = $('[data-settings-form]');
        for (const [k] of DAYS.slice(1)) {
            f['open_' + k].checked = f.open_mon.checked;
            f['from_' + k].value = f.from_mon.value;
            f['to_' + k].value = f.to_mon.value;
        }
    });
    hours.append(copy);

    $('[data-settings-form]').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const s = currentShop();
        const open_hours = {};
        for (const [k, label] of DAYS) {
            if (!f['open_' + k].checked) continue;
            const a = f['from_' + k].value, b = f['to_' + k].value;
            if (!a || !b || a === b) return say(`${label}: enter both opening and closing time.`, 'error');
            const extra = (s.open_hours?.[k] || []).slice(1);    // keep any second range set elsewhere
            open_hours[k] = [[a, b], ...extra];
        }
        const num = n => Number(f[n].value);
        const patch = {
            is_open: f.is_open.checked,
            accepting_orders: f.accepting_orders.checked,
            open_hours,
            prep_minutes: num('prep_minutes'), slot_minutes: num('slot_minutes'), orders_per_slot: num('orders_per_slot'),
            upi_id: f.upi_id.value.trim() || null,
            upi_name: f.upi_name.value.trim() || null,
            accepting_delivery: f.accepting_delivery.checked,
            delivery_fee: num('delivery_fee'),
            free_delivery_above: f.free_delivery_above.value === '' ? null : num('free_delivery_above'),
            delivery_min_order: num('delivery_min_order'),
            delivery_radius_km: num('delivery_radius_km'),
            delivery_minutes: num('delivery_minutes'),
        };
        for (const n of ['prep_minutes', 'slot_minutes', 'orders_per_slot', 'delivery_fee', 'free_delivery_above', 'delivery_min_order', 'delivery_radius_km', 'delivery_minutes']) {
            if ((f[n].required && f[n].value === '') || !f[n].checkValidity()) {
                f[n].focus();
                return say(`Check "${f[n].closest('label').querySelector('.admin-field__label').textContent}".`, 'error');
            }
        }
        if (patch.upi_id && !/^[A-Za-z0-9._-]{2,200}@[A-Za-z]{2,64}$/.test(patch.upi_id)) return say('UPI ID looks wrong. It should look like name@bank.', 'error');
        if ((patch.accepting_orders || patch.accepting_delivery) && (!patch.upi_id || !Object.keys(open_hours).length)) return say('Set the UPI ID and opening hours before taking orders.', 'error');
        if (state.isSuper) {
            Object.assign(patch, {
                name: f.name.value.trim(), area: f.area.value.trim(), code: f.code.value.trim().toUpperCase(),
                phone: f.phone.value.trim() || null, address: f.address.value.trim(),
                lat: f.lat.value === '' ? null : Number(f.lat.value), lng: f.lng.value === '' ? null : Number(f.lng.value),
            });
        }
        const btn = f.querySelector('[type="submit"]');
        btn.disabled = true;
        const { error } = await sb.from('shops').update(patch).eq('id', state.shopId);
        btn.disabled = false;
        if (error) return say(friendlyError(error), 'error');
        await loadShops();
        renderHead();
        if (state.isSuper) { renderShops(); setupShopPickerOptions(); }
        say('Shop settings saved');
    });
}

function setupShopPickerOptions() {
    const sel = $('[data-shop-select]');
    sel.replaceChildren(...state.shops.map(s => h('option', { value: s.id, text: s.area })));
    sel.value = state.shopId;
    $('[data-admin-shop]').replaceChildren(...state.shops.map(s => h('option', { value: s.id, text: s.area })));
}

function fillSettings() {
    const s = currentShop();
    const f = $('[data-settings-form]');
    if (!s) return;
    f.is_open.checked = s.is_open;
    f.accepting_orders.checked = s.accepting_orders;
    f.accepting_delivery.checked = !!s.accepting_delivery;
    for (const n of ['delivery_fee', 'free_delivery_above', 'delivery_min_order', 'delivery_radius_km', 'delivery_minutes']) f[n].value = s[n] === null || s[n] === undefined ? '' : Number(s[n]);
    for (const [k] of DAYS) {
        const r = s.open_hours?.[k]?.[0];
        f['open_' + k].checked = !!r;
        f['from_' + k].value = r ? r[0] : '';
        f['to_' + k].value = r ? r[1] : '';
    }
    for (const n of ['prep_minutes', 'slot_minutes', 'orders_per_slot']) f[n].value = s[n];
    f.upi_id.value = s.upi_id || '';
    f.upi_name.value = s.upi_name || '';
    for (const n of ['name', 'area', 'code', 'phone', 'address', 'lat', 'lng']) f[n].value = s[n] ?? '';
}

/* ---------------------------------------------------------------- PRICE LOG */
async function renderLog() {
    const all = state.isSuper && $('[data-log-scope]').value === 'all';
    let q = sb.from('price_changes').select('*').order('changed_at', { ascending: false }).limit(300);
    if (!all) q = q.eq('shop_id', state.shopId);
    const { data, error } = await q;
    const tbody = $('[data-log-rows]');
    if (error) { tbody.replaceChildren(); return say(friendlyError(error), 'error'); }
    const shopName = id => state.shops.find(s => s.id === id)?.area ?? '—';
    const who = id => {
        if (!id) return 'System';
        if (id === state.user.id) return 'You';
        const a = state.admins.find(x => x.id === id);
        return a ? a.name : (state.isSuper ? 'Removed login' : 'Head office / other admin');
    };
    tbody.replaceChildren(...data.map(r => {
        const item = state.itemsById.get(r.item_id);
        const up = Number(r.new_price) > Number(r.old_price);
        return h('tr', { class: 'admin-table__row' },
            h('td', { text: fmtWhen(r.changed_at) }),
            h('td', { text: shopName(r.shop_id) }),
            h('td', { text: item ? `${item.name_en} (${unitLabel(item.unit)})` : '#' + r.item_id }),
            h('td', { text: rupees(r.old_price) }),
            h('td', {}, h('span', { class: 'admin-badge admin-badge--' + (up ? 'warn' : 'ok'), text: rupees(r.new_price) })),
            h('td', { text: who(r.changed_by) }),
            state.isSuper ? h('td', {}, item ? h('button', { class: 'admin-link', type: 'button', text: 'Reset to default', onclick: () => resetPrice(r.shop_id, item) }) : null) : null);
    }));
    if (!data.length) tbody.replaceChildren(h('tr', {}, h('td', { colspan: 7, class: 'admin-table__empty', text: 'No price changes yet.' })));
    $('[data-log-count]').textContent = data.length ? `${data.length} change${data.length > 1 ? 's' : ''}${data.length === 300 ? ' (latest 300)' : ''}` : '';
}
$('[data-log-scope]').addEventListener('change', renderLog);

/* ---------------------------------------------------------------- HEAD OFFICE: shops */
function renderShops() {
    $('[data-shops-rows]').replaceChildren(...state.shops.map(s => h('tr', { class: 'admin-table__row' },
        h('td', {}, h('span', { class: 'admin-item__name', text: s.area }), h('span', { class: 'admin-item__meta', text: s.address })),
        h('td', { text: s.code }),
        h('td', {}, s.lat !== null && s.lng !== null
            ? h('a', { class: 'admin-link', href: `https://www.google.com/maps?q=${s.lat},${s.lng}`, target: '_blank', rel: 'noopener', text: `${(+s.lat).toFixed(4)}, ${(+s.lng).toFixed(4)}` })
            : h('span', { class: 'admin-badge admin-badge--bad', text: 'Missing' })),
        h('td', {}, s.upi_id ? s.upi_id : h('span', { class: 'admin-badge admin-badge--warn', text: 'Not set' })),
        h('td', {}, h('span', { class: 'admin-badge admin-badge--' + (s.can_order_now ? 'ok' : 'off'), text: s.can_order_now ? 'Taking orders' : s.open_now ? 'Open, no orders' : 'Closed' })),
        h('td', {}, h('button', { class: 'admin-link', type: 'button', text: 'Manage', onclick: async () => {
            $('[data-shop-select]').value = s.id;
            await openShop(s.id);
            state.showTab('settings');
        } })))));
}

/* ---------------------------------------------------------------- HEAD OFFICE: master menu */
function renderItems() {
    $('[data-items-rows]').replaceChildren(...state.items.map(item => {
        const field = (name, attrs = {}) => {
            const input = h('input', { class: 'admin-field__input', name, value: item[name] ?? '', 'aria-label': `${name.replace('_', ' ')} for ${item.name_en}`, ...attrs });
            input.addEventListener('change', () => patchItem(item, { [name]: attrs.type === 'number' ? Number(input.value) : (input.value.trim() || null) }));
            return input;
        };
        const active = h('input', { class: 'admin-switch__input', type: 'checkbox', checked: item.is_active, 'aria-label': `${item.name_en} active` });
        active.addEventListener('change', () => patchItem(item, { is_active: active.checked }));
        return h('tr', { class: 'admin-table__row' + (item.is_active ? '' : ' admin-table__row--muted') },
            h('td', {}, field('name_en', { required: true })),
            h('td', {}, field('name_gu', { lang: 'gu', class: 'admin-field__input admin-field__input--gu' })),
            h('td', {}, field('category', { list: 'admin-categories' })),
            h('td', { text: unitLabel(item.unit) }),
            h('td', { text: item.pack_sizes.length ? item.pack_sizes.join(', ') + (item.unit === 'kg' ? ' g' : ' pcs') : (item.serving || '—') }),
            h('td', {}, field('default_price', { type: 'number', min: 0, step: '0.01' })),
            h('td', {}, h('div', { class: 'admin-item admin-item--photo' },
                h('button', {
                    class: 'admin-photo', type: 'button', 'aria-label': `${item.photo ? 'Change' : 'Upload'} the photo of ${item.name_en}`,
                    onclick: () => uploadItemPhoto(item),
                }, photoThumb(item.photo), h('span', { class: 'admin-photo__tag', 'aria-hidden': 'true', text: item.photo ? 'Change' : 'Upload' })),
                item.photo ? h('button', { class: 'admin-window__clear', type: 'button', text: 'Remove', onclick: () => {
                    if (confirm(`Remove the photo of ${item.name_en}? Shops that uploaded their own keep theirs.`)) savePhoto(item, null);
                } }) : null)),
            h('td', {}, h('label', { class: 'admin-switch admin-switch--compact' }, active, h('span', { class: 'admin-switch__label', text: item.is_active ? 'Yes' : 'No' }))),
            h('td', { text: item.slug, class: 'admin-item__meta' }));
    }));
}

async function uploadItemPhoto(item) {
    const file = await pickFile();
    if (!file) return;
    try {
        say(`Uploading the photo of ${item.name_en}…`);
        await savePhoto(item, await uploadPhoto(sb, 'items', file, item.slug));
    } catch (err) { say(friendlyError(err), 'error'); }
}

async function savePhoto(item, url) {
    const old = item.photo;
    const ok = await patchItem(item, { photo: url });
    if (ok && old && old !== url) removePhoto(sb, old).catch(() => {});
}

async function patchItem(item, patch) {
    if ('default_price' in patch && !(patch.default_price >= 0)) { say('Enter a default price of ₹0 or more.', 'error'); return false; }
    if ('default_price' in patch && confirm(`Also set ${item.name_en} to ${rupees(patch.default_price)} ${unitLabel(item.unit)} at every shop now?\n\nOK = every shop. Cancel = only the default (shops keep their own prices).`)) {
        const { data: n, error } = await sb.rpc('set_price_all_shops', { p_item_id: item.id, p_price: patch.default_price });
        if (error) { say(friendlyError(error), 'error'); renderItems(); return false; }
        item.default_price = patch.default_price;
        say(`${item.name_en}: ${rupees(patch.default_price)} at every shop (${n} shop${n === 1 ? '' : 's'} changed)`);
        await loadShopItems();
        renderItems(); renderMenu(); renderLog();
        return true;
    }
    if ('name_en' in patch && !patch.name_en) return say('The English name cannot be empty.', 'error');
    const { data, error } = await sb.from('items').update(patch).eq('id', item.id).select().single();
    if (error) { say(friendlyError(error), 'error'); return false; }
    Object.assign(item, data);
    say(`${item.name_en} saved`);
    renderItems();
    renderMenu();
    return true;
}

/* ---------------------------------------------------------------- HEAD OFFICE: admins */
function renderAdmins() {
    const shopName = id => state.shops.find(s => s.id === id)?.area ?? '—';
    $('[data-admins-rows]').replaceChildren(...state.admins.map(a => h('tr', { class: 'admin-table__row' },
        h('td', { text: a.name }),
        h('td', { text: a.email }),
        h('td', {}, h('span', { class: 'admin-badge admin-badge--' + (a.role === 'super' ? 'warn' : 'off'), text: a.role === 'super' ? 'Head office' : 'Shop admin' })),
        h('td', { text: a.role === 'shop' ? shopName(a.shop_id) : 'All shops' }),
        h('td', {}, a.id === state.user.id ? h('span', { class: 'admin-item__meta', text: 'You' })
            : h('button', { class: 'admin-link admin-link--danger', type: 'button', text: 'Remove login', onclick: () => removeAdmin(a) })))));
}

async function removeAdmin(a) {
    if (!confirm(`Remove the login for ${a.name} (${a.email})? They will be signed out and cannot sign in again.`)) return;
    const { data, error } = await sb.functions.invoke('admin-users', { body: { action: 'delete', id: a.id } });
    if (error || data?.error) return say(data?.error || friendlyError(error), 'error');
    await loadAdmins();
    renderAdmins();
    say(`${a.name}'s login removed`);
}

/* ---------------------------------------------------------------- HEAD OFFICE: forms */
function setupSuperForms() {
    if (!state.isSuper) return;

    const roleSel = $('[data-admin-add]').role;
    const syncRole = () => { $('[data-admin-shop]').closest('label').hidden = roleSel.value === 'super'; };
    roleSel.addEventListener('change', syncRole);
    syncRole();

    $('[data-admin-add]').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.currentTarget;
        if (!f.reportValidity()) return;
        const body = { action: 'create', name: f.name.value.trim(), email: f.email.value.trim(), password: f.password.value, role: f.role.value, shop_id: Number(f.shop_id.value) };
        const btn = f.querySelector('[type="submit"]');
        btn.disabled = true;
        const { data, error } = await sb.functions.invoke('admin-users', { body });
        btn.disabled = false;
        if (error || data?.error) return say(data?.error || friendlyError(error), 'error');
        f.reset();
        syncRole();
        await loadAdmins();
        renderAdmins();
        say(`Login created for ${body.name}. Share the email and first password with them privately.`);
    });

    $('[data-shop-add]').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.currentTarget;
        if (!f.reportValidity()) return;
        const area = f.area.value.trim();
        const row = {
            area, name: 'Das Khaman ' + area, code: f.code.value.trim().toUpperCase(), address: f.address.value.trim(),
            phone: f.phone.value.trim() || null,
            lat: f.lat.value === '' ? null : Number(f.lat.value), lng: f.lng.value === '' ? null : Number(f.lng.value),
            sort: Math.max(0, ...state.shops.map(s => s.sort)) + 1,
        };
        const { error } = await sb.from('shops').insert(row);
        if (error) return say(friendlyError(error), 'error');
        f.reset();
        await loadShops();
        setupShopPickerOptions();
        renderShops();
        say(`${row.name} added with every menu item at its default price. Set its hours and UPI ID next.`);
    });

    $('[data-item-add]').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.currentTarget;
        if (!f.reportValidity()) return;
        const unit = f.unit.value;
        const pack_sizes = f.pack_sizes.value.split(/[,\s]+/).filter(Boolean).map(Number);
        if ((unit === 'kg' || unit === 'piece') && (!pack_sizes.length || pack_sizes.some(n => !Number.isInteger(n) || n <= 0)))
            return say(unit === 'kg' ? 'Enter the sizes in grams, e.g. 250, 500, 750, 1000.' : 'Enter the pack sizes in pieces, e.g. 6, 12.', 'error');
        const name_en = f.name_en.value.trim();
        const row = {
            slug: name_en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
            name_en, name_gu: f.name_gu.value.trim() || null, category: f.category.value.trim(), unit,
            pack_sizes: unit === 'kg' || unit === 'piece' ? pack_sizes : [],
            serving: f.serving.value.trim() || null, default_price: Number(f.default_price.value),
            photo: null,
            sort: Math.max(0, ...state.items.map(i => i.sort)) + 10,
        };
        const btn = f.querySelector('[type="submit"]');
        btn.disabled = true;
        try {
            if (f.photo_file.files[0]) row.photo = await uploadPhoto(sb, 'items', f.photo_file.files[0], row.slug);
        } catch (err) { btn.disabled = false; return say(friendlyError(err), 'error'); }
        const { error } = await sb.from('items').insert(row);
        btn.disabled = false;
        if (error && row.photo) removePhoto(sb, row.photo).catch(() => {});
        if (error) return say(error.code === '23505' ? 'An item with this name already exists.' : friendlyError(error), 'error');
        f.reset();
        await loadItems();
        await loadShopItems();
        renderItems();
        renderMenu();
        say(`${name_en} added to every shop at ${rupees(row.default_price)}`);
    });
}

/* ---------------------------------------------------------------- sign out */
$('[data-sign-out]').addEventListener('click', async () => {
    await sb.auth.signOut();
    location.replace('login.html');
});
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.replace('login.html'); });

boot().catch(err => {
    console.error(err);
    say('Could not load the admin panel: ' + friendlyError(err), 'error');
});
