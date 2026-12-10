# TP Publication QR Tools — QR Development Project (v2, modular)

লগইনসহ TP Publication QR Tools। Favorite Web-এর Dynamic QR & Links-এর মতো — শুধু QR ম্যানেজমেন্ট অংশটুকু।

**মূল ধারণা:** একটাই QR, ডেস্টিনেশন বদলানো যায়। প্রতিটি QR একটি ছোট লিংকের (`/r/<alias>`) দিকে যায়। পরে ওই লিংকের আসল ঠিকানা বদলে দিলে QR আবার ছাপাতে হয় না। স্ক্যান করলে কাউন্ট বাড়ে।

## যা যা আছে (v2)

1. **সাইনআপ / লগইন / লগআউট** — ইমেইল + পাসওয়ার্ড, bcrypt হ্যাশ। প্রত্যেক ব্যবহারকারী শুধু নিজের লিংক দেখে। নতুন সব অ্যাকাউন্ট Free প্ল্যানে শুরু হয়।
2. **ট্যাব:** My links, Trash, Create QR & link, Bulk create।
3. **একটা করে লিংক বানানো** — Save in folder (ডিফল্ট Root), Label (placeholder "Menu, product, event..."), Destination URL (placeholder "https://your-destination.com/page"), Custom alias (ঐচ্ছিক, ৫–৪৮ ছোট হাতের অক্ষর/সংখ্যা/-/_; খালি রাখলে English লেবেল clean slug হয়, অন্য লেবেলে random code হয়)। বোতাম "Create link & QR"। "How dynamic links work" অংশে লেখা আছে: "Print once and update the destination later. Your QR uses a stable link. Safe URLs are ready automatically; Manual approval mode sends every URL to review. Redirects follow Free, Digital Standard or QR VIP allowances. Adult, malicious and disguised shortener URLs are not allowed."
4. **Bulk create** — প্রতি লাইনে `title,destination,slug` (কমা বা ট্যাব দিয়ে), সর্বোচ্চ ১০০ লাইন। **একই Destination, আলাদা Title — চলবে:** অনেকগুলো আলাদা টাইটেলের Destination প্রথমে একটাই লিংক হতে পারে; প্রতিটা টাইটেলের জন্য আলাদা লিংক আর আলাদা QR বানানো হবে। পরে প্রতিটা লিংকের Destination আলাদা করে Edit করে বদলাতে পারবেন। alias-টা টাইটেলের হুবহু slug হবে — কোনো extra numbering (-2, -3) যোগ করা হয় না। একই নামের লিংক আগে থেকে থাকলে সেই সারিটা বাদ যাবে (লাইন নম্বর আর "alias already exists" কারণসহ দেখাবে) — আবার বানাতে চাইলে পুরনো লিংকটা আগে Delete করুন, অথবা আলাদা টাইটেল দিন। Sample CSV বোতাম চাপলে নমুনা Rows বক্সে বসে যায় — Create links চাপলেই বানানো হবে। Clear form, Create links বোতাম।
5. **CSV Upload (Bulk-এ)** — `.csv` ফাইল সিলেক্ট করলে শুধু Rows বক্সে সারিগুলো বসবে আর কয়টা সারি পাওয়া গেল দেখাবে — লিংক বানানো হবে শুধু Generate বা Create links চাপলে (ফাইল সিলেক্ট করলেই লিংক বানানো হয় না)। কলাম `title,destination,slug`, হেডার লাইন ঐচ্ছিক। ফলাফলে দেখাবে কতটা বানানো হয়েছে, কতটা ডুপ্লিকেট alias বাদ গেছে, কতটা লাইন ভুল ছিল (লাইন নম্বর আর কারণসহ)। একই ফোল্ডার সিলেক্টর, একই নিয়ম। হেডার লাইন, খালি লাইন, শেষে অতিরিক্ত কমা, স্পেস, `" "`-এর ভেতরে কমা, শুধু URL-এর লাইন, CRLF — সব সামলানো হয়। QR ZIP-এ ফাইলের নাম হবে টাইটেল হুবহু যেমন লেখা (যেমন "Home Science t-1.png") — ছোট হাতের বা হাইফেন করা হয় না।
6. **My links টেবিল** — "My links <সংখ্যা>", কলাম: checkbox, Link, Destination, Availability, Scans, Actions। প্রতি পেজে ১০০টা, Page X of Y, Previous/Next। সার্চ "Search label or alias" (লেবেল/alias দিয়ে খোঁজে)।
7. **ফোল্ডার** — ফোল্ডার টাইল (সংখ্যাসহ), "Find a folder..." ফিল্টার, Browse folders, Download folder (PNG ZIP / SVG ZIP), Rename, Delete, + New folder। Rename করলে সব জায়গায় নাম বদলায়, লিংকের short URL একই থাকে। Delete করলে ফোল্ডার আর তার লিংক ৩০ দিন Trash-এ থাকে, QR রিডাইরেক্ট থেমে যায়; Restore করলে একই URL-সহ ফিরে আসে।
8. **সারি অ্যাকশন** — Copy (toast "Dynamic URL copied."), QR preview ডায়ালগ ("QR preview - {Label}", "Scan with any camera to test this link.", Copy dynamic link, Download PNG, Download SVG, View link, Close), Edit ডায়ালগ (alias বদলানো যায় — "The QR stays the same, but the link text changes.", লাইভ short-URL প্রিভিউ, Label, Destination, Folder, Save changes, Cancel, Move to Trash), Download QR PNG, Delete (Trash-এ যায়)।
9. **Trash** — "Restore or permanently delete trashed links and folders." ৩০ দিনের মধ্যে Restore করা যায়, Restore করলে QR রিডাইরেক্টও ফিরে আসে। খালি থাকলে "Trash is empty." সিলেকশন বারে Restore, Delete permanently, Clear।
10. **Bulk সিলেকশন বার** — সবসময় দেখা যায় (0 সিলেক্ট থাকলেও "0 item selected" লেখাসহ, বোতামগুলো নিষ্ক্রিয় থাকে; সিলেক্ট করলে শুধু সংখ্যা আর বোতামের অবস্থা বদলায়, বারটা হঠাৎ এসে লেআউট সরায় না): Move to folder, Delete, Clear, Export CSV, QR ZIP SVG, QR ZIP PNG, Download selected QR PNG। Move ডায়ালগ: "Moving a link changes where it is listed. The QR code stays the same." লিস্টের উপরে "Select all links" চেকবক্স আছে; Trash-এও একইভাবে "Select all links" আছে — এক ক্লিকে সব Trash আইটেম সিলেক্ট করে একসাথে চিরতরে মুছে ফেলা যায় (আংশিক সিলেকশনে চেকবক্স indeterminate দেখায়)। **QR ZIP PNG** চাপলে আগে QR ডিজাইন পপআপ আসে — সাইজ (512/1024/2048 px, অথবা Custom ৬৪–২০৪৮ px — যেমন 160 লিখলে QR হবে ঠিক 160x160), QR রং, ব্যাকগ্রাউন্ড রং, বর্ডার (চালু/বন্ধ + সাইজ 0/2/4 px, অথবা Custom ০–৫০ px), Error correction (L/M/Q/H) — লাইভ প্রিভিউসহ; শেষ পছন্দ (Custom মানসহ) মনে রাখা হয়। ভুল Custom মান দিলে বাংলা এরর দেখিয়ে ডাউনলোড আটকায়। QR ZIP SVG-তে পপআপ আসে না। **Download All ZIP PNG (n) / Download All ZIP SVG (n)** — সিলেক্ট না করলেও সব (Trash ছাড়া) লিংকের QR এক ZIP-এ নামে; n হলো মোট লিংকের সংখ্যা। দুটো বোতামই একই QR ডিজাইন পপআপ খোলে, পপআপের Download চাপলেই ZIP তৈরি হয়।
11. **Scans** — শুধু Scans কলামে সংখ্যা। কোনো অ্যানালিটিক্স পেজ নেই (v2-তে ইচ্ছা করে বানানো হয়নি)।
12. **Availability** — Available / Waiting for review। হেডারে "Account refreshed. Safe URLs are ready immediately." + Refresh বোতাম।
13. **Your plan & access ডায়ালগ** — বর্তমান প্ল্যান, ব্যবহার "X / limit stored links (active + Trash)", প্ল্যান তুলনা টেবিল, QR VIP বক্স "৳2,000 for 30 days"। **নিজে প্ল্যান বদলানো যায় না** — ডায়ালগে শুধু "Request plan change" আছে: অনুরোধ পাঠালে সেটা অ্যাডমিন ড্যাশবোর্ডে Pending হিসেবে যাবে, অ্যাডমিন Approve করলেই প্ল্যান বদলাবে, Reject করলে আগের প্ল্যানই থাকবে। v2-তে কোনো পেমেন্ট নেই।
16. **অ্যাডমিন প্যানেল + ড্যাশবোর্ড** — আলাদা অ্যাডমিন অ্যাকাউন্ট দিয়ে লগইন করলে Admin ট্যাব খোলে (সাধারণ ইউজার এই ট্যাব দেখতেই পায় না): পরিসংখ্যান কার্ড (মোট ইউজার, মোট লিংক, মোট স্ক্যান, এই মাসের স্ক্যান, নতুন ইউজার, বন্ধ অ্যাকাউন্ট), Pending প্ল্যান অনুরোধ (Approve/Reject), ইউজার টেবিল, সাম্প্রতিক অ্যাক্টিভিটি ফিড (signup, login, লিংক বানানো/এডিট/ডিলিট, bulk, QR ডাউনলোড, ফোল্ডার, প্ল্যান বদল, স্ক্যান)। **অ্যাডমিন ইউজারের ডেটা এডিট/ডিলিট করতে পারে না** — সার্ভারেই আটকানো হয় (403), শুধু ইউজার নিজেই পারে। অ্যাডমিন যা পারে: **Create User** বোতামে নতুন ইউজার বানানো (নাম, ইমেইল, পাসওয়ার্ড, মেম্বারশিপ, অ্যাক্সেস রোল, স্ট্যাটাস — অ্যাডমিন বানানো যায় না এখান থেকে), ইউজারের মেম্বারশিপ/অ্যাক্সেস রোল বদলানো, অ্যাকাউন্ট বন্ধ/চালু করা (বন্ধ করলে লগইন আর লিংক বানানো বন্ধ হয়, আগের লিংক মোছা হয় না), প্ল্যান অনুরোধ Approve/Reject। অ্যাডমিন ইউজার অ্যাকাউন্ট ডিলিট করতে পারে না, পাসওয়ার্ড/ইমেইল বদলাতে পারে না, অ্যাক্টিভিটি লগ এডিট/ডিলিট করতে পারে না।
17. **মেম্বারশিপ — ৩টি অপশন (Free / Premium / VIP)** — Premium মানে Digital Standard (একই লিমিট: ১,০০০ লিংক, bulk, ফোল্ডার, SVG)। VIP হলো QR VIP add-on, নিতে হলে আগে Premium লাগবে — Free থেকে সরাসরি VIP হয় না (অনুরোধ, অনুমোদন, অ্যাডমিনের সরাসরি বদল — সব জায়গায় একই নিয়ম)। মেম্বারশিপ থেকে অ্যাক্সেস রোল আলাদা: **Editor** (full use) আর **Viewer** (read-only — দেখা আর ডাউনলোড করা যায়, বানানো/এডিট/ডিলিট করা যায় না; সার্ভারেই 403 দিয়ে আটকানো হয়)।
18. **প্রতি ইউজারের আলাদা কন্ট্রোল পেজ** — ড্যাশবোর্ডে কোনো ইউজারের নামে বা "View activity"-তে ক্লিক করলে ওই ইউজারের নিজস্ব কন্ট্রোল পেজ খোলে: ইউজারের তথ্য (নাম, ইমেইল, যোগদানের তারিখ, শেষ অ্যাক্টিভ, স্ট্যাটাস), মেম্বারশিপ + অ্যাক্সেস রোল বদলানোর কন্ট্রোল, অ্যাকাউন্ট বন্ধ/চালু, মোট অ্যাক্টিভিটির হিসাব (লিংক, ফোল্ডার, স্ক্যান, QR ডাউনলোড, bulk, লগইন), ইউজার কী কী করতে পারে আর তার লিমিট (stored লিংক, redirects/month, bulk, ফোল্ডার, custom alias, QR PNG/PNG+SVG, daily cap), ইউজারের লিংক তালিকা (read-only), মেম্বারশিপ অনুরোধের ইতিহাস, আর ইউজার যা যা করেছে তার পুরো ইতিহাস (নতুন থেকে পুরনো)।
19. **অ্যাডমিন ন্যাভিগেশন + Website Theme (ওয়েবসাইট কাস্টমাইজ)** — Admin ড্যাশবোর্ডে আলাদা আলাদা পেজে যাওয়ার ন্যাভিগেশন আছে: **Dashboard** (পরিসংখ্যান), **Users** (ইউজার টেবিল + Create User + প্রতি ইউজারের কন্ট্রোল পেজ), **Website Theme**, **Membership Requests**, **Activity** — প্রতিটা বাটন চাপলে তার নিজের পেজ খোলে। **Website Theme** পেজে অ্যাডমিন পুরো ওয়েবসাইটের চেহারা বদলাতে পারে: থিম/Accent রং, ব্যাকগ্রাউন্ড রং, কার্ডের রং, লেখার রং, হেডিংয়ের ফন্ট + সাইজ + ওজন + স্টাইল, প্যারাগ্রাফের ফন্ট + সাইজ + লাইনের ফাঁক, বাটনের রং + লেখার রং + ফন্ট + সাইজ + গোল কোণ — লাইভ প্রিভিউ প্যানেলে নমুনা হেডিং, প্যারাগ্রাফ আর বাটন দেখে Save করলে পুরো সাইটে (সব ইউজারের সব পেজে, লগইন পেজসহ) নতুন থিম দেখাবে। **Reset** চাপলে ডিফল্ট ডার্ক + টিল থিমে ফিরে যায়। ফন্ট শুধু দেওয়া তালিকা থেকে বেছে নেওয়া যায়, রং শুধু #rrggbb hex — ভুল মান দিলে বাংলা এরর আসে, সেভ হয় না। থিম বদল শুধু অ্যাডমিনই করতে পারে (সাধারণ ইউজার POST করলে 403), আর প্রতিটা বদল অ্যাক্টিভিটি লগে লেখা থাকে। সেটিংস থাকে `data/settings.json`-এ; ফাইল না থাকলে ডিফল্ট থিম ব্যবহার হয়।
14. **CSV এক্সপোর্ট** — কলাম ঠিক import ফরম্যাটের মতো: `title,destination,slug` (+ folder, scans, availability, createdAt)। এক্সপোর্ট করা CSV আবার import করা যায় — তখন প্রতিটা সারির slug (alias) আগের লিংকের alias-এর সঙ্গে মিলে যায় বলে সেগুলো ডুপ্লিকেট alias হিসেবে বাদ যাবে (০টি বানানো হবে), এটাই ঠিক আচরণ।
15. **ফুটার:** "Private account workspace - plan allowance checked on every redirect - download SVG or PNG"

## প্ল্যান লিমিট (শুধু src/plans.js-এ — আর কোথাও লিমিট লেখা নেই)

|  | Free | Digital Standard | QR VIP |
|---|---|---|---|
| Stored links | 10 | 1,000 | Unlimited |
| Redirects / month | 300 | Unlimited | Unlimited |
| Bulk creation | Not allowed | Included | Included |
| Custom alias | Random only | Included | Included |
| Folders | No folders | Included | Included |
| Manual approval | Required | Safe URLs only | Safe URLs only |
| QR download | PNG only | PNG+SVG | PNG+SVG |
| Daily cap | 10 | No daily cap | No daily cap |

QR VIP হলো add-on, ৩০ দিনের জন্য ৳২,০০০ — Digital Standard থাকলে তবেই নেওয়া যায় (অরিজিনাল সাইটের নিয়ম)।

## টেকনোলজি

- Node.js v24 + Express
- স্টোরেজ: `data/` ফোল্ডারে JSON ফাইল (`users.json`, `links.json`, `folders.json`, `stats.json`) — কোনো ডাটাবেজ ইন্সটল লাগে না
- `bcryptjs`, `express-session`, `qrcode`, `archiver` (QR ZIP), `multer` (CSV আপলোড), `jpeg-js` (PNG থেকে JPG বানানো — QR Studio-তে)
- ফ্রন্টএন্ড: `public/`-এ সাধারণ HTML / CSS / JS, মোবাইল-বান্ধব, বাংলা লেবেল

## প্রজেক্টের গঠন (v2 — modular)

```
QR-Development-Project/
├── server.js              # পাতলা এন্ট্রি: কনফিগ লোড, রাউটার মাউন্ট, সার্ভার চালু
├── package.json           # npm start -> node server.js
├── src/
│   ├── config.js          # পোর্ট, সেশন সিক্রেট, পেজ সাইজ, bulk লিমিট
│   ├── store.js           # JSON ফাইল স্টোর (users/links/folders/stats)
│   ├── auth.js            # সাইনআপ/লগইন/লগআউট/বর্তমান ব্যবহারকারী
│   ├── plans.js           # ★ প্ল্যান লিমিট — শুধু এই ফাইলে
│   ├── links.js           # ★ QR কোর: slug নিয়ম, ডুপ্লিকেট, bulk ইঞ্জিন
│   ├── validate.js        # URL safety stub (ব্লকলিস্ট)
│   ├── qr.js              # QR PNG 512x512 + SVG বানানো
│   ├── settings.js        # ★ Website Theme: ডিফল্ট থিম + validation (ফন্ট allowlist, hex রং, সাইজের সীমা)
│   ├── activity.js        # অ্যাক্টিভিটি লগ (append-only)
│   ├── admin.js           # অ্যাডমিনের নিয়ম (requireAdmin, অ্যাডমিন ইউজারের ডেটা ছুঁতে পারে না)
│   ├── planRequests.js    # মেম্বারশিপ অনুরোধ (approve/reject)
│   └── routes/
│       ├── auth.js        # /api/auth/*
│       ├── admin.js       # /api/admin/* (ড্যাশবোর্ড, ইউজার, প্ল্যান অনুরোধ)
│       ├── settings.js    # /api/settings (public read) + /api/admin/settings (admin write/reset)
│       ├── links.js       # /api/links/* (CRUD, সার্চ, পেজিনেশন, CSV এক্সপোর্ট)
│       ├── folders.js     # /api/folders/*
│       ├── bulk.js        # /api/links/bulk/* (paste + CSV upload)
│       ├── qr.js          # /api/links/:id/qr.*, /api/qr-zip, /api/qr-zip/all, /api/folders/:name/zip
│       ├── studio.js      # /api/studio/* (generate, bulk, zip, usage — স্ট্যাটিক QR)
│       ├── redirect.js    # /r/:alias (স্ক্যান কাউন্ট + 302)
│       └── plans.js       # /api/plans/* (তথ্য + প্ল্যান বদলানো)
├── public/
│   ├── index.html         # লগইন + Home + ড্যাশবোর্ড (My links/Trash/Create/Bulk) + সব ডায়ালগ
│   ├── studio.html        # QR Studio — আলাদা পেজ (লগইন আবশ্যক)
│   ├── studio.js          # QR Studio পেজের লজিক (single/bulk/CSV/ZIP)
│   ├── csv.js             # শেয়ার্ড CSV হেল্পার (index + studio দুটো পেজেই)
│   ├── theme.js           # শেয়ার্ড Website Theme হেল্পার (index + studio দুটো পেজেই)
│   ├── style.css
│   └── app.js
├── data/
│   ├── users.json         # (অটো তৈরি হয়, Git-এ যাবে না)
│   ├── links.json
│   ├── folders.json
│   └── stats.json         # দৈনিক/মাসিক রিডাইরেক্ট কাউন্ট
├── .gitignore
└── README.md
```

## ভবিষ্যতে নতুন ফিচার যোগ করতে হলে (QR কোরে হাত না দিয়ে)

১. নতুন ফাইল বানান: `src/<feature>.js` (নিয়ম/লজিক) + `src/routes/<feature>.js` (শুধু রাউটার, লজিক নয়)
২. `server.js`-এ এক লাইন যোগ করুন: `app.use('/api/<feature>', require('./src/routes/<feature>'));`
৩. `public/app.js`-এ নতুন ট্যাব/বোতাম যোগ করুন
৪. প্ল্যান লিমিট লাগলে `src/plans.js`-এ যোগ করুন — অন্য কোনো ফাইলে লিমিট লিখবেন না

উদাহরণ: অ্যানালিটিক্স যোগ করতে হলে `src/analytics.js` + `src/routes/analytics.js` বানান, `src/links.js` ছোঁবেন না।

## Windows-এ চালানো (VS Code)

১. VS Code-এ রিপোজিটরি ফোল্ডারটি খুলুন।
২. Terminal খুলুন (`Ctrl + `` `) — PowerShell-এ `npm` না চললে Command Prompt প্রোফাইলে যান, অথবা `npm.cmd` লিখুন।
৩. লিখুন:
   ```
   npm install
   npm start
   ```
   দেখবেন: `TP Publication QR Tools v2 চলছে: http://localhost:3000`
৪. ব্রাউজারে যান: http://localhost:3000
৫. **নতুন অ্যাকাউন্ট** ট্যাবে সাইনআপ করুন (ইমেইল + পাসওয়ার্ড, কমপক্ষে ৬ অক্ষর)। নতুন অ্যাকাউন্ট Free প্ল্যানে শুরু হয়।
৬. Create ট্যাবে প্রথম লিংক বানান, যেমন লেবেল `অধ্যায় ১`, Destination `https://example.com/ch1`। Short link খুললে আসল ঠিকানায় যাবে, স্ক্যান ১ বাড়বে।
৭. Bulk ট্যাবে CSV আপলোড করে পরীক্ষা করতে পারেন (Sample CSV বোতামে নমুনা পাবেন)।

> সার্ভার বন্ধ করতে Terminal-এ `Ctrl + C` চাপুন। আবার চালাতে `npm start`।

## অ্যাডমিন অ্যাকাউন্ট বানানো (শুধু আল করবে, নিজের PC-তে)

অ্যাডমিনের ইমেইল: `mamun204696@gmail.com` — পাসওয়ার্ড চ্যাটে দেওয়া হয়নি, দেওয়াও যাবে না। পাসওয়ার্ড সেট হবে শুধু আপনার PC-র টার্মিনালে, স্ক্রিপ্ট জিজ্ঞেস করলে টাইপ করে:

```
npm.cmd install
node scripts/create-admin.js mamun204696@gmail.com
```

টার্মিনালে পাসওয়ার্ড চাইলে টাইপ করুন (টাইপ করলে অক্ষর দেখা যাবে না — এটাই স্বাভাবিক), তারপর আবার একই পাসওয়ার্ড লিখে নিশ্চিত করুন। তৈরি হয়ে গেলে ওই ইমেইল + পাসওয়ার্ড দিয়ে লগইন করলেই Admin Dashboard খুলবে।

বিকল্প (সার্ভার চালুর সময়): `ADMIN_EMAIL` আর `ADMIN_PASSWORD` এনভায়রনমেন্ট ভেরিয়েবল সেট করে সার্ভার চালালে প্রথমবার কোনো অ্যাডমিন না থাকলে সেই অ্যাকাউন্ট তৈরি হবে। সাইনআপ ফর্ম দিয়ে অ্যাডমিন বানানো যায় না — সাইনআপ সবসময় সাধারণ ইউজার বানায়।

**রোলের নিয়ম:** ইউজার শুধু তার রোল যা দেয়, তাই করতে পারে — Free রোলে Bulk, ফোল্ডার, Custom alias, SVG কিছুই নেই; সার্ভার প্রতিটা API কলে রোল চেক করে (403 দেয়), তাই ব্রাউজার থেকে সরাসরি API ডাকলেও রোলের বাইরে কিছু করা যায় না। অ্যাডমিনই শুধু ইউজারের রোল/প্ল্যান বদলাতে পারে।

## QR Studio (সাধারণ QR বানানো — আলাদা পেজ)

লগইন করা ইউজারদের জন্য আলাদা টুল — **আলাদা পেজ `studio.html`**, ড্যাশবোর্ডের ট্যাব নয়। Home ("আমাদের সার্ভিস") পেজের QR Studio কার্ড চাপলে ওই পেজ খোলে; লোগোতে ক্লিক করলে হোম পেজে (`/`) ফেরা যায়। Dynamic QR-এর সাথে Studio কখনো এক সেকশনে থাকে না — Studio-তে বানানো QR কোনো লিংক রেকর্ড বানায় না, `links.json` ছোঁয়ই না। শুধু **URL আর Text** টাইপের QR বানায় (WiFi/vCard/Email/Phone/SMS নেই)। এটা **স্ট্যাটিক QR** — কোনো শর্ট লিংক, ডেটাবেজ রেকর্ড, স্ক্যান হিসাব বা রিডাইরেক্ট নেই; ডেস্টিনেশন পরে বদলাতে চাইলে Dynamic QR Manager ব্যবহার করতে হবে।

- **একটা QR** — URL বা Text, ঐচ্ছিক ফাইলের নাম, ডিজাইন (সাইজ, Error correction, QR রং, ব্যাকগ্রাউন্ড রং, বর্ডার) + প্রিসেট (Classic/Blue/Dark/Green), লাইভ প্রিভিউ। একবার Generate করলেই PNG + JPG + SVG একসাথে ফেরত আসে — পরে ডাউনলোড করলে আর গোনা হয় না।
- **Bulk QR** — এক লাইনে একটা করে, সর্বোচ্চ ১০০টি; ফরম্যাট "শুধু URL/লেখা", "টাইটেল | URL" বা "টাইটেল URL"। প্রতিটা সফল QR দৈনিক লিমিটে গোনা হয়; লিমিট শেষ হলে বাকিগুলো `limitSkipped` হিসেবে জানানো হয়, আর ভুল সারি সারি নম্বরসহ দেখানো হয়।
- **CSV Import** — `.csv` ফাইল (কলাম `title,url`, প্রথম সারি হেডার) সিলেক্ট করলে শুধু সারি গোনা হয় — QR বানানো হয় শুধু Generate চাপলে। UTF-8 / UTF-16 দুটোই চলে (Dynamic Bulk-এর মতোই)।
- **ZIP ডাউনলোড (স্টাইল পপআপসহ)** — "Download All ZIP PNG/JPG/SVG" (পেজের সব QR) আর "Download Selected ZIP" (টিক দেওয়া QR) — দুটোতেই আগে QR স্টাইল পপআপ আসে: প্রিসেট, Custom সাইজ, QR/ব্যাকগ্রাউন্ড রং, বর্ডার, Error correction, ফরম্যাট (PNG/JPG/SVG), লাইভ প্রিভিউ; শেষ পছন্দ localStorage-এ মনে রাখা হয় (Dynamic পপআপের সাথে একই `qrDesign` কি)। "Download ZIP" চাপলেই ZIP তৈরি হয় — ZIP বানানো দৈনিক লিমিটে গোনা হয় না। ফাইলের নাম টাইটেল হুবহু যেমন লেখা। Manifest CSV-ও নামানো যায়।
- **দৈনিক লিমিট:** Free প্ল্যানে দিনে **১০টি**, Premium (Digital Standard) আর VIP-তে **আনলিমিটেড**। লিমিটের সংখ্যাটা শুধু `src/plans.js`-এ থাকে (`studioDailyLimit()`, Free-র `dailyCap: 10` ব্যবহার করে)। লাইভ প্রিভিউ আর ZIP ডাউনলোড লিমিট কমায় না — শুধু আসল Generate/Bulk গোনা হয়।
- **ডাউনলোড:** PNG আর JPG সবার জন্য; SVG পেতে Premium/VIP লাগে (আগের প্ল্যানের নিয়ম, `can(user,'svg')`) — Free-র জবাবে `svg: null` আসে। ফাইলের নাম টাইটেল হুবহু যেমন লেখা (শুধু Windows-এ অবৈধ অক্ষর বদলায়) — টাইটেল না দিলে `qr.png` / `qr.jpg` / `qr.svg`।
- **আলাদা মডিউল:** `src/studio.js` (কনটেন্ট এনকোডিং + দৈনিক ব্যবহারের হিসাব — স্টোরে থাকে, JSON মোডে `data/studio_usage.json`, Postgres মোডে `studio_usage` টেবিল; PNG থেকে JPG বানানো + সব ফরম্যাট একসাথে রেন্ডার করা) আর `src/routes/studio.js` (`POST /api/studio/generate`, `POST /api/studio/bulk`, `POST /api/studio/zip`, `GET /api/studio/usage`) — `src/links.js` আর `src/qr.js` ছোঁয়া হয়নি।

## Dynamic QR — লিংক বানানোর সময় QR ডিজাইন

Create ট্যাবে ("Create your reusable QR") লিংক বানানোর সময়ই QR-এর ডিজাইন ঠিক করা যায় — QR Studio-র মতো ইনলাইন ডিজাইন সেকশন: প্রিসেট (Classic/Blue/Dark/Green), QR সাইজ (512/1024/2048 + Custom ৬৪–২০৪৮ px), QR রং, ব্যাকগ্রাউন্ড রং, বর্ডার (px), Error correction (L/M/Q/H) আর লাইভ প্রিভিউ (`GET /api/links/preview.png` — Destination URL দিয়ে রেন্ডার করে, কিছু বানায় না, লিমিট কমায় না)। পছন্দগুলো localStorage-এ `qrDesign` কী-তে মনে থাকে — ZIP পপআপ আর Studio-র সাথে শেয়ার করা।

- ডিজাইনটা **লিংকের সাথে সেভ হয়** (`design` ফিল্ড: `{size, dark, light, borderPx, ecc}`) — JSON মোডে `links.json`-এ, Postgres মোডে `links.design` JSONB কলামে (পুরনো ডেটাবেজে `ALTER TABLE links ADD COLUMN IF NOT EXISTS design JSONB` দিয়ে কলাম যোগ হয়, আগের সব সারি অক্ষত থাকে)।
- **Single PNG/SVG ডাউনলোডে আর কোনো ডিজাইন পপআপ খোলে না** — My links-এর PNG/SVG বাটন আর "QR দেখুন" পপআপের ডাউনলোড সরাসরি লিংকের সেভ করা ডিজাইন দিয়ে নামে। সেভ করা ডিজাইন না থাকলে (আগের লিংক, Bulk-এ বানানো লিংক) ডিফল্ট ডিজাইন ব্যবহৃত হয়: 1024 px, কালো QR সাদা ব্যাকগ্রাউন্ডে, 4 px বর্ডার, ECC M।
- **ZIP ডাউনলোডে (Selected ZIP, Download All ZIP PNG/SVG) আগের মতোই আগে QR ডিজাইন পপআপ আসে** — শুধু ZIP-এর সময়ই পপআপ দেখাবে। লিংক এডিট করলে সেভ করা ডিজাইন অপরিবর্তিত থাকে। Free প্ল্যানের SVG নিয়ম আগের মতোই (সার্ভার 403 দেয়)।

## ডেটাবেজ (Postgres — Neon)

ডেটা দুইভাবে থাকতে পারে — অ্যাপের বাকি অংশ জানে না কোনটা চলছে:

- **DATABASE_URL না থাকলে (ডিফল্ট):** JSON ফাইল, `data/` ফোল্ডারে (`users.json`, `links.json`, `folders.json`, `stats.json`, `activity.json`, `plan_requests.json`, `settings.json`, `studio_usage.json`)। এটাই আগের আচরণ — লোকাল PC-তে এভাবেই চলে।
- **DATABASE_URL থাকলে:** Postgres (Neon ফ্রি প্রজেক্ট `tp-publication-qr-tools`, সিঙ্গাপুর, ডেটাবেজ `neondb`)। Railway-তে `DATABASE_URL` ভেরিয়েবলে Neon-এর **pooled** কানেকশন স্ট্রিং বসাতে হয় (পাসওয়ার্ডসহ পুরো স্ট্রিং — কখনো চ্যাটে বা কোডে লিখবে না, শুধু Railway Variables-এ বসাবে)। Neon হোস্টের জন্য SSL আপনাআপনি চালু হয়।

Postgres মোডে কী হয়:
- সার্ভার চালু হলে `CREATE TABLE IF NOT EXISTS` দিয়ে ৮টা টেবিল বানানো হয় (`users`, `links`, `folders`, `redirect_stats`, `activity`, `plan_requests`, `settings`, `studio_usage`) — টেবিল থাকলে আবার বানানোর চেষ্টা করে না। টাইমস্ট্যাম্প JSON-এর ISO স্ট্রিং হিসেবেই ফেরত আসে, তাই অ্যাপের কোনো কোড বদলাতে হয়নি।
- সব `store.*` ফাংশনের নাম, আর্গুমেন্ট আর রিটার্ন একই থাকে — শুধু `src/store.js` ভেতরে ভেতরে Postgres ব্যবহার করে (`src/db.js` কানেকশন + স্কিমা, `src/pgStore.js` আসল কাজ)। স্ক্যানের হিসাব (`scans`, দৈনিক/মাসিক রিডাইরেক্ট) অ্যাটমিকভাবে বাড়ে — একসাথে অনেক স্ক্যান এলেও গোনা হারায় না।
- হোস্ট বদলালেও ডেটা একই থাকে — ডেটা অ্যাপের সার্ভারের ভেতরে নেই, Neon-এ আছে। Railway-তে Volume লাগানো থাকলেও Postgres মোডে সেটা আর দরকার হয় না (তবে ক্ষতি নেই)।

হোস্ট বদলের সময় ডেটা নেওয়া (`scripts/import-json-to-pg.js`):
- পুরনো হোস্টের `data/*.json` ফাইলগুলো কপি করে নতুন জায়গায় `data/`-তে রাখো, `DATABASE_URL` সেট করে `node scripts/import-json-to-pg.js` চালাও। যেসব রেকর্ডের id ইতিমধ্যে Postgres-এ আছে সেগুলো বাদ যায় (দুবার চালালে দ্বিতীয়বার কিছু বদলায় না); Stats আর Studio usage-এর সংখ্যা বড়টা নেওয়া হয়। স্ক্রিপ্টটা শুধু সংখ্যা ছাপে — কানেকশন স্ট্রিং বা পাসওয়ার্ড কখনো ছাপে না।

## সীমাবদ্ধতা (v2)

- লগইন সেশন মেমরিতে থাকে, সার্ভার রিস্টার্ট করলে লগইন আবার করতে হবে (ইউজার/লিংক ডেটা Postgres-এ বা JSON ফাইলে সেভ থাকে, হারাবে না)।
- Short link `localhost:3000`-এ চলে — ইন্টারনেটে সবাইকে দিতে হলে পরে ngrok বা হোস্টিং লাগবে।
- কোনো পেমেন্ট সিস্টেম নেই — প্ল্যান বদলানো ডেমো হিসেবে কাজ করে।
- Scans শুধু সংখ্যা — ইউজারদের জন্য কোনো অ্যানালিটিক্স পেজ নেই; অ্যাডমিন ড্যাশবোর্ডে শুধু অ্যাক্টিভিটি ফিড আছে।

## যা যাচাই করা যায়নি (অরিজিনাল সাইট থেকে)

রিয়েল ডাটা না বদলে এগুলো দেখা যায়নি, তাই v2-তে যুক্তিসঙ্গত অনুমান ব্যবহার করা হয়েছে: CSV এক্সপোর্টের ঠিক কলামগুলো, ZIP ফাইলের ভেতরের নাম/গঠন, একটা লিংক Delete করার কনফার্মেশন লেখা, Trash থেকে Restore-এর কনফার্মেশন লেখা।
