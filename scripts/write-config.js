/* Vercel build step: writes assets/js/config.js from the project's environment variables
   (Vercel → Project → Settings → Environment Variables):
     SUPABASE_URL       https://<project-ref>.supabase.co
     SUPABASE_ANON_KEY  the publishable / anon key (never the service_role / secret key)
   Locally, copy assets/js/config.example.js to assets/js/config.js instead. */
const fs = require('fs');
const path = require('path');
const url = (process.env.SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_ANON_KEY || '').trim();
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key) {
    console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel → Settings → Environment Variables.');
    process.exit(1);
}
if (/service_role|^sb_secret_/.test(key)) {
    console.error('SUPABASE_ANON_KEY must be the publishable (anon) key, not the secret / service_role key.');
    process.exit(1);
}
const out = path.join(__dirname, '..', 'assets', 'js', 'config.js');
fs.writeFileSync(out, `/* Written by scripts/write-config.js at deploy time. */
export const SUPABASE_URL = ${JSON.stringify(url)};
export const SUPABASE_ANON_KEY = ${JSON.stringify(key)};
`);
console.log('config.js written for', url);
