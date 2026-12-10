// scripts/create-admin.js — create the separate admin account.
// Run on your own PC (in the project folder, VS Code terminal):
//   node scripts/create-admin.js mamun204696@gmail.com
// The script then asks for a password IN THE TERMINAL (typed characters
// are hidden) — never type or paste a password in chat, and never put one
// in this file. The password is stored only as a bcrypt hash.
// If the email is omitted it defaults to mamun204696@gmail.com.
// To change an existing user's password, use this script again only after
// deleting that account — it refuses to overwrite an existing account.
const readline = require('readline');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const store = require('../src/store');

const DEFAULT_ADMIN_EMAIL = 'mamun204696@gmail.com';

// Password prompt. On a real terminal (TTY) typed characters are hidden
// by re-printing asterisks. When stdin is piped/redirected (e.g. in a
// script or test), readline never resolves a second prompt after EOF, so
// piped input is read all at once and served line by line instead.
let rl = null;
let pipedLines = null;
function getRl() {
  if (!rl) rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl;
}
function askHidden(question) {
  if (!process.stdin.isTTY) {
    if (pipedLines === null) {
      const fs = require('fs');
      pipedLines = fs.readFileSync(0, 'utf-8').split(/\r?\n/);
    }
    process.stdout.write(question + '\n');
    return Promise.resolve(pipedLines.shift() || '');
  }
  return new Promise((resolve) => {
    const r = getRl();
    const stdin = process.stdin;
    const onData = (ch) => {
      const c = String(ch);
      if (c === '\n' || c === '\r' || c === '\u0004') return; // let readline finish
      process.stdout.write('\x1b[2K\x1b[200D' + question + '*'.repeat(r.line.length));
    };
    stdin.on('data', onData);
    r.question(question, (answer) => {
      stdin.removeListener('data', onData);
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  await store.init(); // Postgres mode: create schema + load cache first
  const email = String(process.argv[2] || process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) { console.error('সঠিক ইমেইল দিন। যেমন: node scripts/create-admin.js mamun204696@gmail.com'); process.exit(1); }
  const users = store.getUsers();
  if (users.some(u => u.email === email)) {
    console.error(`এই ইমেইলে (${email}) already অ্যাকাউন্ট আছে। অ্যাডমিন বানানো হয়নি।`);
    process.exit(1);
  }
  console.log(`অ্যাডমিন অ্যাকাউন্ট বানানো হচ্ছে: ${email}`);
  console.log('পাসওয়ার্ড লিখুন (টাইপ করলে দেখা যাবে না):');
  const password = await askHidden('পাসওয়ার্ড: ');
  if (!password || password.length < 6) { console.error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'); process.exit(1); }
  const confirm = await askHidden('পাসওয়ার্ড আবার লিখুন: ');
  if (confirm !== password) { console.error('দুইবারের পাসওয়ার্ড মিলছে না। আবার চালান।'); process.exit(1); }
  const admin = {
    id: crypto.randomUUID(), name: 'Admin', email,
    passwordHash: await bcrypt.hash(password, 10),
    plan: 'standard', memberRole: 'standard', role: 'admin', status: 'active',
    createdAt: new Date().toISOString(), lastActiveAt: null,
  };
  users.push(admin); store.saveUsers(users);
  if (rl) rl.close();
  console.log(`অ্যাডমিন অ্যাকাউন্ট তৈরি হয়েছে: ${email}`);
  console.log('এবার এই ইমেইল + পাসওয়ার্ড দিয়ে লগইন করলেই Admin Dashboard খুলবে।');
}
main().catch(e => { console.error(e.message); process.exit(1); });
