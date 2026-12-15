/* =====================================================================
   Order — the customer's Supabase client + one-time-code sign-in.
   Kept apart from the admin login (own storageKey), so a customer
   session never replaces an admin's on the same browser.

   OTP_CHANNEL decides how the code is sent:
   - 'email' (now): Supabase email OTP. The email "Magic Link" template
     must show {{ .Token }}; checkout then asks for the mobile number
     separately (not verified). See supabase/README.md, Phase 2.
   - 'phone' (after DLT approval): SMS OTP; the mobile is verified.
   ===================================================================== */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { h } from '../admin/supabase.js';

export const OTP_CHANNEL = 'email';
const OTP_LENGTH = 8;   // Supabase Auth → Email OTP length (this project sends 8); 6–10 digits are accepted

export const cx = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'dk-customer-auth' },
});

/* 919876543210 / +919876543210 → +91 98765 43210 */
export function fmtPhone(p) {
    const d = String(p || '').replace(/\D/g, '');
    const local = d.length > 10 ? d.slice(-10) : d;
    return (d.length > 10 ? '+' + d.slice(0, d.length - 10) + ' ' : '') + local.slice(0, 5) + ' ' + local.slice(5);
}

/* 10-digit Indian mobile from whatever was typed, or '' */
export function cleanMobile(v) {
    const d = String(v || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    return /^[6-9]\d{9}$/.test(d) ? d : '';
}

export async function currentCustomer() {
    const { data: { session } } = await cx.auth.getSession();
    const u = session?.user;
    return u && (u.phone || u.email) ? u : null;
}

export const whoLabel = u => (u.phone ? fmtPhone(u.phone) : u.email);

export function errorText(error) {
    if (!error) return 'Something went wrong. Please try again.';
    const m = error.message || String(error);
    if (/sms|phone provider|unsupported phone/i.test(m)) return 'We could not send a code right now. Please try again in a minute, or call the shop.';
    if (/error sending|smtp|email.*(provider|address).*not/i.test(m)) return 'We could not send the email right now. Please try again in a minute, or call the shop.';
    if (/expired|invalid/i.test(m) && /otp|token/i.test(m)) return 'That code is wrong or has expired. Check it, or send a new one.';
    if (/rate|too many|security purposes/i.test(m)) return 'Too many tries. Please wait a minute and try again.';
    if (/fetch|network/i.test(m)) return 'No connection. Check your internet and try again.';
    return m;
}

/* One-path stroke icon (inline SVG, currentColor) — h() only makes HTML elements */
export function icon(d, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    const path = document.createElementNS(ns, 'path');
    for (const [k, v] of Object.entries({ d, stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(k, v);
    svg.append(path);
    return svg;
}

/* Google sign-in (Phase 3). Needs Authentication → Providers → Google turned on and this site's
   pages listed under Authentication → URL Configuration → Redirect URLs (see supabase/README.md).
   The browser leaves the page, so `resume` is remembered and read back by the page after login. */
export const RESUME_KEY = 'dk-after-login';
export async function signInWithGoogle(resume = '') {
    if (resume) sessionStorage.setItem(RESUME_KEY, resume);
    const redirectTo = location.origin + location.pathname + location.search;
    const { error } = await cx.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
}
export function takeResume() {
    const v = sessionStorage.getItem(RESUME_KEY);
    sessionStorage.removeItem(RESUME_KEY);
    return v || '';
}

function googleButton(resume, show) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'otp__google-icon');
    // the Google "G" in one colour (currentColor), simplified
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('fill', 'currentColor');
    p.setAttribute('d', 'M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.4 3-7.3ZM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Zm-5.6-8a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9l3.3-2.5ZM12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6Z');
    svg.append(p);
    const btn = h('button', { class: 'btn btn-outline btn-icon otp__google', type: 'button' }, svg, 'Continue with Google');
    btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { await signInWithGoogle(resume); }
        catch (err) { btn.disabled = false; show(errorText(err)); }
    });
    return btn;
}

/* Google or email (or mobile) → code → verified.
   resume: what the page should reopen after the Google round trip (e.g. 'checkout').
   onChange(user | null) runs whenever the verified state changes. */
export function otpBlock({ onChange, idPrefix = 'otp', resume = '' } = {}) {
    const byEmail = OTP_CHANNEL === 'email';
    const wrap = h('div', { class: 'otp' });
    let target = '';          // the email, or +91XXXXXXXXXX
    let resendTimer;

    const msg = h('p', { class: 'otp__msg', role: 'alert' });
    const show = (text, kind = 'error') => { msg.textContent = text; msg.dataset.kind = kind; };
    const send = () => cx.auth.signInWithOtp(byEmail ? { email: target, options: { shouldCreateUser: true } } : { phone: target });

    const done = user => {
        clearInterval(resendTimer);
        wrap.replaceChildren(
            h('p', { class: 'otp__done' },
                icon('m5 12.5 4.5 4.5L19 7', 'otp__tick'),
                'Verified: ', h('strong', { text: whoLabel(user) })),
            h('button', {
                class: 'btn-link btn-accent otp__change', type: 'button', text: byEmail ? 'Use another email' : 'Use another number',
                onclick: async () => { await cx.auth.signOut(); askTarget(); onChange?.(null); },
            }));
        onChange?.(user);
    };

    function askTarget() {
        clearInterval(resendTimer);
        const input = byEmail
            ? h('input', { class: 'otp__input', id: idPrefix + '-target', type: 'email', inputmode: 'email', autocomplete: 'email', placeholder: 'you@example.com', required: true, 'aria-describedby': idPrefix + '-hint', value: target })
            : h('input', { class: 'otp__input', id: idPrefix + '-target', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', maxlength: 10, placeholder: '98765 43210', required: true, 'aria-describedby': idPrefix + '-hint', value: target.slice(3) });
        const btn = h('button', { class: 'btn btn-secondary otp__btn', type: 'button', text: 'Send code' });
        const go = async () => {
            if (byEmail) {
                const e = input.value.trim().toLowerCase();
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) { show('Enter a valid email address.'); input.focus(); return; }
                target = e;
            } else {
                const d = cleanMobile(input.value);
                if (!d) { show('Enter your 10-digit mobile number.'); input.focus(); return; }
                target = '+91' + d;
            }
            btn.disabled = true; btn.textContent = 'Sending…';
            const { error } = await send();
            btn.disabled = false; btn.textContent = 'Send code';
            if (error) { show(errorText(error)); return; }
            askCode();
        };
        btn.addEventListener('click', go);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
        wrap.replaceChildren(
            googleButton(resume, show),
            h('p', { class: 'otp__or', text: byEmail ? 'or get a code by email' : 'or get a code by SMS' }),
            h('label', { class: 'otp__label', for: idPrefix + '-target', text: byEmail ? 'Email' : 'Mobile number' }),
            h('div', { class: 'otp__row' }, byEmail ? null : h('span', { class: 'otp__cc', 'aria-hidden': 'true', text: '+91' }), input, btn),
            h('p', { class: 'otp__hint', id: idPrefix + '-hint', text: byEmail
                ? 'We email you a one-time code to check it is you. It stops fake orders.'
                : 'We send a one-time code by SMS to check the number. It stops fake orders.' }),
            msg);
        show('', 'ok');
    }

    function askCode() {
        const input = h('input', {
            class: 'otp__input otp__input--code', id: idPrefix + '-code', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code',
            maxlength: 10, placeholder: 'Code from the email', required: true,
        });
        const verify = h('button', { class: 'btn btn-secondary otp__btn', type: 'button', text: 'Verify' });
        const resend = h('button', { class: 'btn-link btn-accent otp__resend', type: 'button', disabled: true, text: 'Resend code' });
        const change = h('button', { class: 'btn-link btn-accent otp__resend', type: 'button', text: byEmail ? 'Change email' : 'Change number', onclick: askTarget });

        const go = async () => {
            const token = input.value.replace(/\D/g, '');
            if (token.length < 6 || token.length > 10) { show('Enter the code from the email or SMS.'); input.focus(); return; }
            verify.disabled = true; verify.textContent = 'Checking…';
            const { data, error } = await cx.auth.verifyOtp(byEmail ? { email: target, token, type: 'email' } : { phone: target, token, type: 'sms' });
            verify.disabled = false; verify.textContent = 'Verify';
            if (error || !data?.user) { show(errorText(error)); input.select(); return; }
            done(data.user);
        };
        verify.addEventListener('click', go);
        input.addEventListener('input', () => { if (input.value.replace(/\D/g, '').length === OTP_LENGTH) go(); });
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });

        let wait = 60;
        const tick = () => {
            resend.disabled = wait > 0;
            resend.textContent = wait > 0 ? `Resend code in ${wait}s` : 'Resend code';
            if (wait-- <= 0) clearInterval(resendTimer);
        };
        clearInterval(resendTimer);
        resendTimer = setInterval(tick, 1000);
        tick();
        resend.addEventListener('click', async () => {
            const { error } = await send();
            if (error) return show(errorText(error));
            show('A new code is on its way.', 'ok');
            wait = 60; clearInterval(resendTimer); resendTimer = setInterval(tick, 1000); tick();
        });

        wrap.replaceChildren(
            h('label', { class: 'otp__label', for: idPrefix + '-code' }, 'Code sent to ', h('strong', { text: byEmail ? target : fmtPhone(target) })),
            h('div', { class: 'otp__row' }, input, verify),
            byEmail ? h('p', { class: 'otp__hint', text: 'Check your inbox (and spam folder) for an email from Das Khaman.' }) : null,
            h('div', { class: 'otp__links' }, resend, change),
            msg);
        show('', 'ok');
        input.focus();
    }

    currentCustomer().then(u => (u ? done(u) : askTarget()));
    return wrap;
}
