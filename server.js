// QR Generator — v2 (modular)
// Thin entry point only: loads config, mounts routers, serves public/, starts.
// To add a future feature: add src/<feature>.js + src/routes/<feature>.js
// and mount its router below. Do NOT edit src/links.js (the QR core).
const express = require('express');
const session = require('express-session');
const config = require('./src/config');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: config.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: config.SESSION_MAX_AGE },
}));
app.use(express.static(config.PUBLIC_DIR));

// Routers — one responsibility each, business logic lives in src/*.js
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/admin', require('./src/routes/admin'));
// Website Theme settings: public read at /api/settings, admin write at
// /api/settings (PUT) and /api/admin/settings (PUT + POST /reset).
app.use('/api/settings', require('./src/routes/settings'));
app.use('/api/admin/settings', require('./src/routes/settings'));
app.use('/api/plans', require('./src/routes/plans'));
app.use('/api/links', require('./src/routes/links'));
app.use('/api/links/bulk', require('./src/routes/bulk'));
app.use('/api/folders', require('./src/routes/folders'));
app.use('/api', require('./src/routes/qr'));
app.use('/api/studio', require('./src/routes/studio'));
app.use('/r', require('./src/routes/redirect'));
// Android app update check: the app shell loads the site with ?appv=N
// (its versionCode) and compares against this. Bump versionCode here
// whenever a new APK is published to public/download/qr-generator.apk.
app.get('/api/app-version', (req, res) => res.json({ ok: true, versionCode: 1, versionName: '1.0', apk: '/download/qr-generator.apk' }));
app.get('/', (req, res) => res.sendFile(require('path').join(config.PUBLIC_DIR, 'index.html')));

// Boot: load the store first (in Postgres mode this creates the schema
// and loads every table into the cache — see src/store.js). A failed
// Postgres init stops the server instead of silently writing to the
// wrong place; in JSON mode init() is a no-op.
// Optional admin bootstrap: if ADMIN_EMAIL + ADMIN_PASSWORD are set and
// no admin exists yet, create that admin account on first run.
(async () => {
  try {
    await require('./src/store').init();
  } catch (e) {
    console.error('store init ব্যর্থ:', e.message);
    process.exit(1);
  }
  require('./src/auth').bootstrapAdminFromEnv().catch(e => console.error('admin bootstrap error', e.message));
  app.listen(config.PORT, () => console.log(`QR Generator v2 চলছে: http://localhost:${config.PORT}`));
})();
