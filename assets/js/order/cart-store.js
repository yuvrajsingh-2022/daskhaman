/* =====================================================================
   Order — the cart (one shop at a time), kept in localStorage.
   Shared by menu.js (add) and cart.js (drawer + checkout).
   A line: { key, item_id, name, unit, pack, label, price, qty }
     pack = grams (kg) / pieces (piece) / null (plate, item)
     price = one pack, as last seen on the live menu (the server
     re-prices every line when the order is placed)
   ===================================================================== */
const KEY = 'dk-cart';

function load() {
    try {
        const c = JSON.parse(localStorage.getItem(KEY));
        if (c && Array.isArray(c.lines)) {
            c.lines = c.lines.filter(l => l && 'pack' in l && l.qty > 0);   // drop carts saved before Phase 2
            return c;
        }
    } catch { /* fall through */ }
    return { shopId: null, lines: [] };
}

export const cart = load();

export const cartCount = () => cart.lines.reduce((a, l) => a + l.qty, 0);
export const cartTotal = () => Math.round(cart.lines.reduce((a, l) => a + l.price * l.qty, 0) * 100) / 100;

function paintCount() {
    const n = cartCount();
    document.querySelectorAll('[data-cart-count]').forEach(el => { el.textContent = n; el.hidden = n === 0; });
    // home page header: "Order now" opens the cart on order.html once something is in it
    document.querySelectorAll('a[data-order-open]').forEach(a => { a.href = n ? 'order.html#cart' : 'order.html'; });
}

export function saveCart() {
    if (!cart.lines.length) cart.shopId = null;
    localStorage.setItem(KEY, JSON.stringify(cart));
    paintCount();
    document.dispatchEvent(new CustomEvent('cart:changed', { detail: cart }));
}

/* returns false when the cart holds another shop's items and the visitor keeps them */
export function addLine(shopId, line, otherShopName) {
    if (cart.shopId && cart.shopId !== shopId && cart.lines.length) {
        if (!confirm(`Your cart has items from ${otherShopName || 'another shop'}. Clear it and start a new order here?`)) return false;
        cart.lines = [];
    }
    cart.shopId = shopId;
    const key = line.item_id + '|' + (line.pack ?? '');
    const have = cart.lines.find(l => l.key === key);
    if (have) have.qty = Math.min(50, have.qty + 1);
    else cart.lines.push({ ...line, key, qty: 1 });
    saveCart();
    return true;
}

export function setQty(key, qty) {
    const l = cart.lines.find(x => x.key === key);
    if (!l) return;
    if (qty <= 0) cart.lines = cart.lines.filter(x => x.key !== key);
    else l.qty = Math.min(50, qty);
    saveCart();
}

export function clearCart() {
    cart.lines = [];
    saveCart();
}

/* another tab changed the cart */
window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    Object.assign(cart, load());
    saveCart();
});

paintCount();
