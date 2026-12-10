// src/config.js — one place for all configuration. No business logic here.
const path = require('path');
module.exports = {
  PORT: process.env.PORT || 3000,
  BASE_URL: process.env.BASE_URL || null, // null = use request host
  SESSION_SECRET: process.env.SESSION_SECRET || 'qr-dev-secret-change-me',
  SESSION_MAX_AGE: 7 * 24 * 60 * 60 * 1000,
  // DATA_DIR can point at a persistent disk (e.g. a Railway Volume
  // mounted at /data, via the DATA_DIR env var). Without it the JSON
  // files live in ./data inside the container, which a redeploy wipes.
  DATA_DIR: process.env.DATA_DIR || path.join(__dirname, '..', 'data'),
  PUBLIC_DIR: path.join(__dirname, '..', 'public'),
  PAGE_SIZE: 100,          // My Links pagination, matches reference site
  BULK_MAX_ROWS: 100,      // max rows per bulk / CSV import request
  ALIAS_RE: /^[a-z0-9_-]{5,48}$/,
};
