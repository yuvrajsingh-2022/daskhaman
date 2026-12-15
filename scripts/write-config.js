/* Vercel build step: writes assets/js/config.js from the project's environment variables
   (Vercel → Project → Settings → Environment Variables):
     SUPABASE_URL       https://<project-ref>.supabase.co
     SUPABASE_ANON_KEY  the publishable / anon key (never the service_role / secret key)
   Locally, copy assets/js/config.example.js to assets/js/config.js instead. */
const fs = require('fs');
const path = require('path');
const clean = v => (v || '').trim().replace(/^["']|["']$/g, '');
const url = clean(process.env.SUPABASE_URL).replace(/\/+$/, '');
const key = clean(process.env.SUPABASE_ANON_KEY);
const env = process.env.VERCEL_ENV ? ` (this is a "${process.env.VERCEL_ENV}" deployment: the variable must be ticked for that environment)` : '';
const problems = [];
if (!url) problems.push('SUPABASE_URL is missing' + env);
else if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) problems.push(`SUPABASE_URL should look like https://<project-ref>.supabase.co (got "${url}")`);
if (!key) problems.push('SUPABASE_ANON_KEY is missing' + env);
if (problems.length) {
    problems.forEach(p => console.error('✗ ' + p));
    console.error('Fix in Vercel → Settings → Environment Variables, then redeploy.');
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
