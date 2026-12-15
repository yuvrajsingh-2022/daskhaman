/* =====================================================================
   Order — "Reorder" (Phase 3): put a past order's items back in the
   cart at TODAY's prices from that shop's live menu, then open the
   cart. Items no longer sold, out of stock or in another size are
   skipped and listed. The server re-checks everything at checkout.
   Used by status.js (order page) and account.js (account page).
   ===================================================================== */
import { packPrice, packLabel } from '../admin/supabase.js';
import { cart, saveCart } from './cart-store.js';
import { cx } from './customer.js';

export async function reorder(order) {
    const { data: menu, error } = await cx.from('shop_menu_live').select('*').eq('shop_id', order.shop_id);
    if (error) throw error;
    const live = new Map(menu.map(m => [m.item_id, m]));
    const lines = [];
    const skipped = [];
    for (const i of order.order_items) {
        const m = live.get(i.item_id);
        const pack = i.pack ?? null;
        if (!m || !m.orderable_now || (pack !== null && !m.pack_sizes.includes(pack))) { skipped.push(i.name_en); continue; }
        lines.push({
            key: m.item_id + '|' + (pack ?? ''), item_id: m.item_id, name: m.name_en, unit: m.unit, pack,
            label: pack === null ? i.size_label : packLabel(m.unit, pack),
            price: pack === null ? Number(m.price) : packPrice(m.unit, Number(m.price), pack),
            qty: i.qty,
        });
    }
    if (!lines.length) return { added: 0, skipped };
    if (cart.lines.length && !confirm('Replace what is in your cart now with this order\'s items?')) return { added: 0, skipped, cancelled: true };
    cart.shopId = order.shop_id;
    cart.lines = lines;
    saveCart();
    localStorage.setItem('dk-shop', order.shop_id);   // the menu opens on this shop
    if (order.fulfilment) localStorage.setItem('dk-fulfilment', order.fulfilment);
    return { added: lines.length, skipped };
}

/* Reorder, explain anything skipped, and go to the cart */
export async function reorderAndGo(order, button) {
    if (button) { button.disabled = true; button.textContent = 'Adding…'; }
    try {
        const r = await reorder(order);
        if (r.cancelled) return;
        if (!r.added) { alert('None of these items can be ordered from this shop right now.'); return; }
        if (r.skipped.length) alert(`Not available right now, so left out: ${r.skipped.join(', ')}.`);
        location.href = 'order.html#cart';
    } catch (err) {
        alert('Could not reorder: ' + (err.message || err));
    } finally {
        if (button) { button.disabled = false; button.textContent = 'Reorder'; }
    }
}
