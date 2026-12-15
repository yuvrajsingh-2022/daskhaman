/* =====================================================================
   Admin — shared Supabase client + small helpers
   ===================================================================== */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
});

/* DOM builder — text is always set with textContent (no HTML injection) */
export function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
        if (kid === null || kid === undefined || kid === false) continue;
        el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
}

export const rupees = v => '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/* Price of one pack — must match public.place_order() in the Phase 2 migration:
   kg → rounded to whole rupees, piece → price × pieces, plate / item → the price */
export function packPrice(unit, price, pack) {
    if (unit === 'kg') return Math.round(price * pack / 1000);
    if (unit === 'piece') return Math.round(price * pack * 100) / 100;
    return Number(price);
}
export const packLabel = (unit, pack) => unit === 'kg' ? (pack >= 1000 ? pack / 1000 + ' kg' : pack + ' g') : pack + ' pcs';

/* Sizes a customer can buy and what each costs, from the shop's unit price */
export function sizePrices(item, price) {
    if (item.unit === 'kg' || item.unit === 'piece') return item.pack_sizes.map(n => [packLabel(item.unit, n), packPrice(item.unit, price, n), n]);
    return [];
}

export const unitLabel = u => ({ kg: 'per kg', piece: 'per piece', plate: 'per plate', item: 'per item' }[u]);

/* Item photos are a site path (assets/images/menu/x.webp) or a full Storage URL (Phase 3 uploads).
   prefix = '../' on admin pages. */
export const photoUrl = (p, prefix = '') => (!p ? '' : /^https?:\/\//.test(p) ? p : prefix + p);

/* Phase 3: upload a photo to the public "menu-photos" bucket.
   The image is shrunk to at most 1200 px wide and saved as WebP in the browser first.
   folder: 'items' (head office) or 'shops/<shop id>' (a shop's own photo; Storage policy enforces it). */
export const PHOTO_BUCKET = 'menu-photos';
export async function uploadPhoto(client, folder, file, name = 'photo') {
    if (!file || !/^image\//.test(file.type)) throw new Error('Choose a photo (JPG, PNG or WebP).');
    if (file.size > 15 * 1024 * 1024) throw new Error('That photo is too large (15 MB at most).');
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / bmp.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise(res => canvas.toBlob(res, 'image/webp', 0.82));
    if (!blob) throw new Error('This browser could not prepare the photo. Try another photo or browser.');
    const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';
    const path = `${folder}/${slug}-${Date.now().toString(36)}.webp`;
    const { error } = await client.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
    if (error) throw error;
    return client.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

/* Remove an uploaded photo when it is replaced (site paths are left alone) */
export async function removePhoto(client, url) {
    const m = String(url || '').match(new RegExp(`/storage/v1/object/public/${PHOTO_BUCKET}/(.+)$`));
    if (m) await client.storage.from(PHOTO_BUCKET).remove([decodeURIComponent(m[1])]);
}

/* A hidden file input opened by a button; resolves with the chosen file (or null) */
export function pickFile(accept = 'image/jpeg,image/png,image/webp') {
    return new Promise(resolve => {
        const input = Object.assign(document.createElement('input'), { type: 'file', accept });
        input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
        input.click();
    });
}

/* Toast-style status line (one live region per page) */
let toastTimer;
export function say(msg, kind = 'ok') {
    const el = document.querySelector('[data-admin-toast]');
    if (!el) return;
    el.textContent = msg;
    el.dataset.kind = kind;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, kind === 'error' ? 7000 : 3000);
}

export function friendlyError(error) {
    if (!error) return 'Something went wrong.';
    if (error.code === '42501') return error.message || 'You are not allowed to do that.';
    return error.message || String(error);
}
