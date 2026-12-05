// src/routes/auth.js — auth routes only; logic lives in src/auth.js
const express = require('express');
const router = express.Router();
const auth = require('../auth');
router.post('/signup', async (req, res) => {
  try {
    const user = await auth.signup(req.body || {});
    req.session.userId = user.id;
    res.json({ ok: true, user });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
router.post('/login', async (req, res) => {
  try {
    const user = await auth.login(req.body || {});
    req.session.userId = user.id;
    res.json({ ok: true, user });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
router.post('/logout', (req, res) => { req.session.destroy(() => res.json({ ok: true })); });
router.get('/me', (req, res) => {
  const u = auth.currentUser(req);
  if (!u) return res.status(401).json({ error: 'লগইন করা হয়নি।' });
  res.json({ user: auth.publicUser(u) });
});
module.exports = router;
