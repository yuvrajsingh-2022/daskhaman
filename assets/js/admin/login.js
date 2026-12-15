/* =====================================================================
   Admin — sign in (email + password, Supabase Auth)
   ===================================================================== */
import { sb } from './supabase.js';

const form = document.querySelector('[data-login-form]');
const errorEl = document.querySelector('[data-login-error]');

// already signed in → straight to the panel
const { data: { session } } = await sb.auth.getSession();
if (session) location.replace('index.html');

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || !password) {
        errorEl.textContent = 'Enter your email and password.';
        errorEl.hidden = false;
        return;
    }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
        errorEl.textContent = error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message;
        errorEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Sign in';
        return;
    }
    location.replace('index.html');
});
