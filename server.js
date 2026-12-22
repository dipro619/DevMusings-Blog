'use strict';
/*
  DevMusings server. No npm install needed: only Node's built-in modules.
  Run:  node server.js     then open  http://localhost:3000
*/
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Optional .env file (KEY=value per line)
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach(l => {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (e) { /* no .env file, that is fine */ }

// Settings: environment variable / .env first, then config.js, then a default.
let CONFIG = {};
try { CONFIG = require('./config'); } catch (e) { /* config.js is optional */ }
const setting = (k, d) => (k in process.env ? process.env[k] : (CONFIG[k] !== undefined ? CONFIG[k] : d));

const PORT = setting('PORT', 3000);
const ROOT = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data');
const UPLOADS = path.join(DATA, 'uploads');
const DB_FILE = path.join(DATA, 'db.json');
const ADMIN_PASSWORD = setting('ADMIN_PASSWORD', 'admin123') || 'admin123';
const SESSION_DAYS = 30;
fs.mkdirSync(UPLOADS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};
const ICON_RE = /^fa-(solid|brands|regular) fa-[a-z0-9-]{2,40}$/;
const IMG_RE = /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/;

/* ---------- database: MongoDB when MONGODB_URI is set, otherwise data/db.json ---------- */
// All data is kept in memory for speed. Every change is saved straight away: to MongoDB
// (only the documents that changed) or to the JSON file.
const COLS = { posts: 'slug', categories: 'slug', developers: 'id', users: 'id', comments: 'id', messages: 'id', subscribers: 'email' };
let db = null, storeKind = 'file', mdb = null, mclient = null;
const snap = { sessions: new Map(), settings: '' };
Object.keys(COLS).forEach(c => { snap[c] = new Map(); });
const DBNAME = setting('MONGODB_DB', 'devmusings') || 'devmusings';

function normalize() {
  Object.keys(COLS).forEach(c => { db[c] = db[c] || []; });
  db.sessions = db.sessions || {}; db.settings = db.settings || {};
}
function buildSnapshots() {
  Object.keys(COLS).forEach(c => db[c].forEach(x => snap[c].set(String(x[COLS[c]]), JSON.stringify(x))));
  Object.entries(db.sessions).forEach(([k, v]) => snap.sessions.set(k, JSON.stringify(v)));
  snap.settings = JSON.stringify(db.settings);
}
function diff(name, entries) {
  const map = snap[name], ops = [], apply = [], seen = new Set();
  for (const [k, obj] of entries) {
    seen.add(k); const str = JSON.stringify(obj);
    if (map.get(k) !== str) { ops.push({ replaceOne: { filter: { _id: k }, replacement: Object.assign({ _id: k }, obj), upsert: true } }); apply.push([k, str]); }
  }
  for (const k of map.keys()) if (!seen.has(k)) { ops.push({ deleteOne: { filter: { _id: k } } }); apply.push([k, null]); }
  return { ops, apply };
}
async function flushMongo() {
  const jobs = Object.keys(COLS).map(c => [c, diff(c, db[c].map(x => [String(x[COLS[c]]), x]))]);
  jobs.push(['sessions', diff('sessions', Object.entries(db.sessions))]);
  for (const [name, d] of jobs) {
    if (!d.ops.length) continue;
    await mdb.collection(name).bulkWrite(d.ops, { ordered: false });
    d.apply.forEach(([k, str]) => (str === null ? snap[name].delete(k) : snap[name].set(k, str)));
  }
  const str = JSON.stringify(db.settings);
  if (str !== snap.settings) {
    await mdb.collection('settings').replaceOne({ _id: 'site' }, Object.assign({ _id: 'site' }, db.settings), { upsert: true });
    snap.settings = str;
  }
}
let flushing = false, again = false;
async function pump() {
  if (flushing) { again = true; return; }
  flushing = true;
  try { do { again = false; await flushMongo(); } while (again); }
  catch (e) { console.error('MongoDB save failed, retrying in 5 seconds:', e.message); setTimeout(pump, 5000).unref(); }
  flushing = false;
}
function save() {
  if (storeKind === 'mongodb') return pump();
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
async function shutdown() {
  try { while (flushing) await new Promise(r => setTimeout(r, 50)); if (mdb) await flushMongo(); if (mclient) await mclient.close(); } catch (e) { /* ignore */ }
  process.exit(0);
}
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);

async function initDb() {
  const fileData = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  const uri = setting('MONGODB_URI', '');
  if (!uri) { db = fileData; normalize(); return; }
  let MongoClient;
  try { ({ MongoClient } = require('mongodb')); } catch (e) { throw new Error('The "mongodb" package is missing. Run "npm install" in this folder, then start again.'); }
  mclient = new MongoClient(uri, { serverSelectionTimeoutMS: parseInt(setting('MONGODB_TIMEOUT_MS', 0)) || 15000 });
  try { await mclient.connect(); mdb = mclient.db(DBNAME); await mdb.command({ ping: 1 }); }
  catch (e) { throw new Error('Could not connect to MongoDB: ' + e.message + '\n  Check that: (1) your internet works, (2) your IP address is allowed in Atlas under Network Access, (3) the username and password in config.js (or .env) are correct.'); }
  storeKind = 'mongodb';
  db = { sessions: {}, settings: {} };
  for (const c of Object.keys(COLS)) db[c] = (await mdb.collection(c).find({}).toArray()).map(({ _id, ...rest }) => rest);
  (await mdb.collection('sessions').find({}).toArray()).forEach(({ _id, ...rest }) => { db.sessions[_id] = rest; });
  const site = await mdb.collection('settings').findOne({ _id: 'site' });
  if (site) { const { _id, ...rest } = site; db.settings = rest; }
  if (!db.posts.length && !db.categories.length) {
    // first run: copy the starter content from data/db.json into MongoDB
    Object.keys(COLS).forEach(c => { db[c] = fileData[c] || []; }); db.settings = fileData.settings || {};
    console.log('First run: copying starter content (' + db.posts.length + ' posts) into MongoDB...');
    await flushMongo();
  }
  buildSnapshots();
}

/* ---------- helpers ---------- */
const adminTokens = new Set();
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 120;
const isUrl = v => v === '' || /^https?:\/\/[^\s]+$/.test(v);
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const hashPw = pw => { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); };
function verifyPw(pw, stored) {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(String(pw), salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const checkAdmin = pw => db.settings.adminHash ? verifyPw(pw, db.settings.adminHash) : sha(String(pw)) === sha(ADMIN_PASSWORD);

const hits = new Map();
function limited(req, key, max, windowMs) {
  const k = key + ':' + req.socket.remoteAddress, now = Date.now();
  const list = (hits.get(k) || []).filter(t => now - t < windowMs); list.push(now); hits.set(k, list);
  return list.length > max;
}

function send(res, code, body, type, extra) {
  res.writeHead(code, Object.assign({ 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, extra || {}));
  res.end(type ? body : JSON.stringify(body));
}
const fail = (res, code, message) => send(res, code, { error: message });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > (limit || 100000)) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split(/=(.*)/s).slice(0, 2)).filter(c => c[0] && c[1] !== undefined).map(([k, v]) => { try { return [k, decodeURIComponent(v)]; } catch (e) { return [k, '']; } }));
const cookie = (name, val, age) => `${name}=${encodeURIComponent(val)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}`;

function currentUser(req) {
  const t = cookies(req).dm_session; if (!t) return null;
  const s = db.sessions[sha(t)];
  if (!s) return null;
  if (s.exp < Date.now()) { delete db.sessions[sha(t)]; save(); return null; }
  return db.users.find(u => u.id === s.userId) || null;
}
function startSession(userId) {
  const now = Date.now();
  for (const k of Object.keys(db.sessions)) if (db.sessions[k].exp < now) delete db.sessions[k];
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[sha(token)] = { userId, exp: now + SESSION_DAYS * 864e5 }; save();
  return token;
}
const sessionCookie = token => cookie('dm_session', token, SESSION_DAYS * 86400);
const publicUser = u => ({ name: u.name, username: u.username, email: u.email, phone: u.phone || '', location: u.location || '', bio: u.bio || '' });
const isAdmin = req => adminTokens.has(req.headers['x-admin-token']);

const summary = p => { const { body, ...rest } = p; return rest; };
const published = () => db.posts.filter(p => p.status !== 'draft');
const partial = name => fs.readFileSync(path.join(ROOT, 'partials', name + '.html'), 'utf8');

function sendPage(res, name, status) {
  let html = fs.readFileSync(path.join(ROOT, name + '.html'), 'utf8');
  html = html.replace('<!--HEAD-->', () => partial('head')).replace('<!--HEADER-->', () => partial('header')).replace('<!--FOOTER-->', () => partial('footer'));
  send(res, status || 200, html, MIME['.html']);
}
function serveFile(res, base, rel, cache) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache || 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}
function serveStatic(res, pathname) {
  if (pathname.startsWith('/uploads/')) return serveFile(res, UPLOADS, pathname.slice(9), 'public, max-age=86400');
  if (path.extname(pathname) === '.html' || pathname.startsWith('/partials/')) return false;
  return serveFile(res, ROOT, pathname);
}
const PAGES = { '/': 'index', '/articles': 'articles', '/guides': 'guides', '/categories': 'categories', '/about': 'about', '/contact': 'contact', '/search': 'search', '/admin': 'admin', '/login': 'login', '/register': 'register', '/write': 'write' };

/* ---------- posts and images ---------- */
function removeUnusedImages(list) {
  (list || []).forEach(u => {
    if (!IMG_RE.test(u) || db.posts.some(p => (p.images || []).includes(u))) return;
    try { fs.unlinkSync(path.join(UPLOADS, path.basename(u))); } catch (e) { /* already gone */ }
  });
}
function buildPost(b) {
  const title = clean(b.title, 140), excerpt = clean(b.excerpt, 300), text = clean(b.body, 30000);
  const category = slugify(clean(b.category, 40)), type = b.type === 'guide' ? 'guide' : 'article';
  if (!title || !excerpt || text.length < 20) return { error: 'Title, a short summary and a body of at least a few words are required.' };
  const cat = db.categories.find(c => c.slug === category);
  if (!cat) return { error: 'Please choose a category from the list.' };
  const visual = b.visual === 'images' ? 'images' : 'icon';
  const images = (Array.isArray(b.images) ? b.images : []).filter(u => IMG_RE.test(u) && fs.existsSync(path.join(UPLOADS, path.basename(u)))).slice(0, 6);
  const icon = ICON_RE.test(b.icon || '') ? b.icon : '';
  if (visual === 'images' && !images.length) return { error: 'Upload at least one image, or switch to an icon.' };
  if (visual === 'icon' && !icon) return { error: 'Choose an icon, or switch to uploading images.' };
  return { post: { title, excerpt, category, type, icon: icon || cat.icon, images: visual === 'images' ? images : [], body: text.split(/\n{2,}/).map(s => s.trim()).filter(Boolean), readTime: Math.max(1, Math.ceil(text.split(/\s+/).length / 200)) } };
}
function uniqueSlug(title) {
  const base = slugify(title) || 'post'; let slug = base, n = 2;
  while (db.posts.some(x => x.slug === slug)) slug = base + '-' + n++;
  return slug;
}

function saveUpload(data) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 32 || buf.length > 2.5 * 1024 * 1024) return null;
  const ok = (m[1] === 'jpeg' && buf[0] === 0xff && buf[1] === 0xd8) || (m[1] === 'png' && buf.slice(1, 4).toString() === 'PNG') || (m[1] === 'webp' && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP');
  if (!ok) return null;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1], name = crypto.randomBytes(12).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  return '/uploads/' + name;
}

/* ---------- settings, categories, developers ---------- */
function readSettings(b) {
  const a = b.author || {}, s = b.social || {};
  const author = { name: clean(a.name, 80), role: clean(a.role, 120), tagline: clean(a.tagline, 160), location: clean(a.location, 100), email: clean(a.email, 120), phone: clean(a.phone, 40), whatsapp: clean(a.whatsapp, 25).replace(/\D/g, '') };
  if (!author.name) return { error: 'Your name is required.' };
  if (author.email && !isEmail(author.email)) return { error: 'The email address is not valid.' };
  const social = {};
  for (const k of ['github', 'linkedin', 'facebook', 'instagram', 'x', 'youtube', 'portfolio']) {
    social[k] = clean(s[k], 200);
    if (!isUrl(social[k])) return { error: 'Links must start with http:// or https:// (check ' + k + ').' };
  }
  const list = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
  return { settings: {
    author, social,
    about: list(b.about, 10).map(x => clean(x, 1500)).filter(Boolean),
    facts: list(b.facts, 12).map(x => ({ label: clean(x && x.label, 40), value: clean(x && x.value, 200) })).filter(x => x.label && x.value),
    journey: list(b.journey, 12).map(x => ({ year: clean(x && x.year, 12), text: clean(x && x.text, 300) })).filter(x => x.year && x.text)
  } };
}
function readCategory(b) {
  const name = clean(b.name, 40), desc = clean(b.desc, 200), icon = ICON_RE.test(b.icon || '') ? b.icon : 'fa-solid fa-folder';
  return name ? { category: { name, desc, icon } } : { error: 'Category name is required.' };
}
function readDeveloper(b) {
  const d = { name: clean(b.name, 80), role: clean(b.role, 120), avatar: clean(b.avatar, 300), tags: (Array.isArray(b.tags) ? b.tags : []).map(t => clean(t, 30)).filter(Boolean).slice(0, 8), top: !!b.top };
  if (!d.name) return { error: 'Developer name is required.' };
  if (d.avatar && !(isUrl(d.avatar) || IMG_RE.test(d.avatar))) return { error: 'The picture must be an image link or an uploaded image.' };
  for (const k of ['github', 'x', 'linkedin', 'facebook', 'portfolio']) { d[k] = clean(b[k], 200); if (!isUrl(d[k])) return { error: 'Links must start with http:// or https:// (check ' + k + ').' }; }
  return { dev: d };
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method, q = url.searchParams;
  let match;

  /* ----- public ----- */
  if (m === 'GET' && p === '/api/health') {
    let ping = false;
    if (mdb) { try { await mdb.command({ ping: 1 }); ping = true; } catch (e) { /* not reachable */ } }
    return send(res, 200, { storage: storeKind, mongodbPing: ping, onVercel: !!process.env.VERCEL });
  }
  if (m === 'GET' && p === '/api/posts') {
    const type = q.get('type'), cat = q.get('category'), term = (q.get('q') || '').toLowerCase().trim();
    let items = published().sort((a, b) => b.date.localeCompare(a.date));
    if (type) items = items.filter(x => x.type === type);
    if (cat) items = items.filter(x => x.category === cat);
    if (q.get('featured')) items = items.filter(x => x.featured);
    if (q.get('exclude')) items = items.filter(x => x.slug !== q.get('exclude'));
    if (term) items = items.filter(x => (x.title + ' ' + x.excerpt + ' ' + x.category + ' ' + x.author).toLowerCase().includes(term));
    const limit = Math.min(Math.max(parseInt(q.get('limit')) || 6, 1), 24);
    const pages = Math.max(Math.ceil(items.length / limit), 1);
    const page = Math.min(Math.max(parseInt(q.get('page')) || 1, 1), pages);
    return send(res, 200, { total: items.length, page, pages, items: items.slice((page - 1) * limit, page * limit).map(summary) });
  }
  if (m === 'GET' && p === '/api/popular') return send(res, 200, published().sort((a, b) => b.views - a.views).slice(0, 4).map(summary));
  if (m === 'GET' && p === '/api/categories') {
    return send(res, 200, db.categories.map(c => Object.assign({}, c, { count: published().filter(x => x.category === c.slug).length })));
  }
  if (m === 'GET' && p === '/api/settings') return send(res, 200, { author: db.settings.author || {}, social: db.settings.social || {}, about: db.settings.about || [], facts: db.settings.facts || [], journey: db.settings.journey || [] });
  if (m === 'GET' && p === '/api/developers') return send(res, 200, db.developers);

  if ((match = p.match(/^\/api\/posts\/([a-z0-9-]+)$/))) {
    const post = db.posts.find(x => x.slug === match[1]);
    if (m === 'GET') {
      if (!post || post.status === 'draft') return fail(res, 404, 'Post not found.');
      post.views++; save();
      return send(res, 200, { post, related: published().filter(x => x.slug !== post.slug && x.category === post.category).slice(0, 3).map(summary) });
    }
    if (m === 'DELETE') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'Please log in first.');
      if (!post || post.authorId !== user.id) return fail(res, 404, 'Post not found.');
      db.posts = db.posts.filter(x => x !== post); db.comments = db.comments.filter(c => c.slug !== post.slug); save(); removeUnusedImages(post.images);
      return send(res, 200, { ok: true });
    }
  }

  if ((match = p.match(/^\/api\/posts\/([a-z0-9-]+)\/comments$/))) {
    if (!db.posts.some(x => x.slug === match[1] && x.status !== 'draft')) return fail(res, 404, 'Post not found.');
    if (m === 'GET') return send(res, 200, db.comments.filter(c => c.slug === match[1]).sort((a, b) => b.date.localeCompare(a.date)).map(c => ({ id: c.id, name: c.name, text: c.text, date: c.date })));
    if (m === 'POST') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'Please log in to comment.');
      const text = clean((await readBody(req)).text, 1000);
      if (!text) return fail(res, 400, 'Please write a comment first.');
      const c = { id: crypto.randomUUID(), slug: match[1], userId: user.id, name: user.name, text, date: new Date().toISOString() };
      db.comments.push(c); save();
      return send(res, 201, { id: c.id, name: c.name, text: c.text, date: c.date });
    }
  }

  if (m === 'POST' && p === '/api/subscribe') {
    const email = clean((await readBody(req)).email, 120).toLowerCase();
    if (!isEmail(email)) return fail(res, 400, 'Enter a valid email address, like name@example.com.');
    if (db.subscribers.some(s => s.email === email)) return send(res, 200, { message: 'You are already subscribed.' });
    db.subscribers.push({ email, date: new Date().toISOString() }); save();
    return send(res, 201, { message: 'You are subscribed. Thanks for joining.' });
  }
  if (m === 'POST' && p === '/api/contact') {
    const b = await readBody(req), name = clean(b.name, 80), email = clean(b.email, 120), message = clean(b.message, 3000);
    if (!name || !isEmail(email) || message.length < 5) return fail(res, 400, 'Please fill in your name, a valid email and a message.');
    db.messages.push({ id: crypto.randomUUID(), name, email, message, date: new Date().toISOString() }); save();
    return send(res, 201, { message: 'Message sent. I will reply as soon as I can.' });
  }

  /* ----- accounts ----- */
  if (m === 'POST' && p === '/api/register') {
    if (limited(req, 'register', 10, 3600e3)) return fail(res, 429, 'Too many sign-ups from this device. Please try again later.');
    const b = await readBody(req);
    const name = clean(b.name, 80), username = clean(b.username, 20).toLowerCase(), email = clean(b.email, 120).toLowerCase();
    const phone = clean(b.phone, 20), location = clean(b.location, 80), bio = clean(b.bio, 300), password = typeof b.password === 'string' ? b.password : '';
    if (name.length < 2) return fail(res, 400, 'Please enter your full name.');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return fail(res, 400, 'Username must be 3 to 20 letters, numbers or underscores.');
    if (!isEmail(email)) return fail(res, 400, 'Please enter a valid email address.');
    if (phone && !/^[0-9+\-\s()]{6,20}$/.test(phone)) return fail(res, 400, 'Please enter a valid phone number or leave it empty.');
    if (password.length < 8 || password.length > 100) return fail(res, 400, 'Password must be at least 8 characters.');
    if (password !== b.confirm) return fail(res, 400, 'The two passwords do not match.');
    if (db.users.some(u => u.email === email)) return fail(res, 409, 'An account with this email already exists. Try logging in.');
    if (db.users.some(u => u.username === username)) return fail(res, 409, 'That username is taken. Please pick another.');
    const user = { id: crypto.randomUUID(), name, username, email, phone, location, bio, password: hashPw(password), date: new Date().toISOString() };
    db.users.push(user); save();
    return send(res, 201, { user: publicUser(user) }, null, { 'Set-Cookie': sessionCookie(startSession(user.id)) });
  }
  if (m === 'POST' && p === '/api/login') {
    if (limited(req, 'login', 12, 600e3)) return fail(res, 429, 'Too many attempts. Please wait a few minutes and try again.');
    const b = await readBody(req), id = clean(b.login, 120).toLowerCase();
    const user = db.users.find(u => u.email === id || u.username === id);
    if (!user || !verifyPw(b.password, user.password)) return fail(res, 401, 'Wrong email, username or password.');
    return send(res, 200, { user: publicUser(user) }, null, { 'Set-Cookie': sessionCookie(startSession(user.id)) });
  }
  if (m === 'GET' && p === '/api/me') { const u = currentUser(req); return send(res, 200, { user: u ? publicUser(u) : null }); }
  if (m === 'POST' && p === '/api/logout') {
    const t = cookies(req).dm_session;
    if (t && db.sessions[sha(t)]) { delete db.sessions[sha(t)]; save(); }
    return send(res, 200, { ok: true }, null, { 'Set-Cookie': cookie('dm_session', '', 0) });
  }

  /* ----- user posts and uploads ----- */
  if (m === 'POST' && p === '/api/upload') {
    if (!currentUser(req) && !isAdmin(req)) return fail(res, 401, 'Please log in to upload images.');
    if (limited(req, 'upload', 60, 3600e3)) return fail(res, 429, 'Too many uploads. Please try again later.');
    const url2 = saveUpload((await readBody(req, 4e6)).data);
    return url2 ? send(res, 201, { url: url2 }) : fail(res, 400, 'Use a JPG, PNG or WebP image under 2.5 MB.');
  }
  if (m === 'GET' && p === '/api/my/posts') {
    const u = currentUser(req); if (!u) return fail(res, 401, 'Please log in first.');
    return send(res, 200, db.posts.filter(x => x.authorId === u.id).sort((a, b) => b.date.localeCompare(a.date)).map(summary));
  }
  if (m === 'POST' && p === '/api/posts') {
    const u = currentUser(req); if (!u) return fail(res, 401, 'Please log in to write a post.');
    if (limited(req, 'newpost', 20, 3600e3)) return fail(res, 429, 'You are posting too quickly. Please wait a little.');
    const r = buildPost(await readBody(req, 20000)); if (r.error) return fail(res, 400, r.error);
    const post = Object.assign({ slug: uniqueSlug(r.post.title), featured: false, status: 'published', author: u.name, authorId: u.id, date: new Date().toISOString(), views: 0 }, r.post);
    db.posts.push(post); save();
    return send(res, 201, summary(post));
  }

  /* ----- admin ----- */
  if (m === 'POST' && p === '/api/admin/login') {
    if (limited(req, 'admin', 10, 600e3)) return fail(res, 429, 'Too many attempts. Please wait a few minutes.');
    if (!checkAdmin((await readBody(req)).password)) return fail(res, 401, 'Wrong password.');
    const token = crypto.randomBytes(24).toString('hex'); adminTokens.add(token);
    return send(res, 200, { token });
  }
  if (!p.startsWith('/api/admin/')) return fail(res, 404, 'Unknown API route.');
  if (!isAdmin(req)) return fail(res, 401, 'Please sign in again.');

  if (m === 'POST' && p === '/api/admin/logout') { adminTokens.delete(req.headers['x-admin-token']); return send(res, 200, { ok: true }); }
  if (m === 'GET' && p === '/api/admin/overview') {
    return send(res, 200, { posts: db.posts.filter(x => x.status !== 'draft').length, drafts: db.posts.filter(x => x.status === 'draft').length, categories: db.categories.length, developers: db.developers.length, users: db.users.length, comments: db.comments.length, messages: db.messages.length, subscribers: db.subscribers.length, storage: storeKind });
  }
  if (m === 'POST' && p === '/api/admin/password') {
    const b = await readBody(req);
    if (!checkAdmin(b.current)) return fail(res, 400, 'The current password is wrong.');
    if (typeof b.next !== 'string' || b.next.length < 8) return fail(res, 400, 'The new password must be at least 8 characters.');
    db.settings.adminHash = hashPw(b.next); save();
    return send(res, 200, { message: 'Admin password changed.' });
  }
  if (m === 'PUT' && p === '/api/admin/settings') {
    const r = readSettings(await readBody(req, 60000)); if (r.error) return fail(res, 400, r.error);
    Object.assign(db.settings, r.settings); save();
    return send(res, 200, { message: 'Settings saved.' });
  }

  // posts
  if (m === 'GET' && p === '/api/admin/posts') return send(res, 200, db.posts.slice().sort((a, b) => b.date.localeCompare(a.date)).map(summary));
  if (m === 'POST' && p === '/api/admin/posts') {
    const b = await readBody(req, 40000), r = buildPost(b); if (r.error) return fail(res, 400, r.error);
    const post = Object.assign({ slug: uniqueSlug(r.post.title), featured: false, status: b.status === 'draft' ? 'draft' : 'published', author: clean(b.author, 80) || (db.settings.author || {}).name || 'Admin', authorId: '', date: new Date().toISOString(), views: 0 }, r.post);
    if (b.featured && post.status === 'published') { db.posts.forEach(x => { x.featured = false; }); post.featured = true; }
    db.posts.push(post); save();
    return send(res, 201, summary(post));
  }
  if ((match = p.match(/^\/api\/admin\/posts\/([a-z0-9-]+)$/))) {
    const post = db.posts.find(x => x.slug === match[1]);
    if (!post) return fail(res, 404, 'Post not found.');
    if (m === 'GET') return send(res, 200, post);
    if (m === 'PUT') {
      const b = await readBody(req, 40000), r = buildPost(b); if (r.error) return fail(res, 400, r.error);
      const oldImages = post.images; Object.assign(post, r.post);
      post.status = b.status === 'draft' ? 'draft' : 'published'; post.author = clean(b.author, 80) || post.author;
      if (b.featured && post.status === 'published') { db.posts.forEach(x => { x.featured = false; }); post.featured = true; } else post.featured = false;
      save(); removeUnusedImages(oldImages);
      return send(res, 200, summary(post));
    }
    if (m === 'PATCH') {
      const b = await readBody(req);
      if (b.status) post.status = b.status === 'draft' ? 'draft' : 'published';
      if ('featured' in b) { if (b.featured) db.posts.forEach(x => { x.featured = false; }); post.featured = !!b.featured && post.status === 'published'; }
      if (post.status === 'draft') post.featured = false;
      save(); return send(res, 200, summary(post));
    }
    if (m === 'DELETE') {
      db.posts = db.posts.filter(x => x !== post); db.comments = db.comments.filter(c => c.slug !== post.slug); save(); removeUnusedImages(post.images);
      return send(res, 200, { ok: true });
    }
  }

  // categories
  if (m === 'POST' && p === '/api/admin/categories') {
    const b = await readBody(req), r = readCategory(b); if (r.error) return fail(res, 400, r.error);
    const slug = slugify(r.category.name);
    if (!slug || db.categories.some(c => c.slug === slug)) return fail(res, 400, 'A category with this name already exists.');
    db.categories.push(Object.assign({ slug }, r.category)); save();
    return send(res, 201, { ok: true });
  }
  if ((match = p.match(/^\/api\/admin\/categories\/([a-z0-9-]+)$/))) {
    const cat = db.categories.find(c => c.slug === match[1]);
    if (!cat) return fail(res, 404, 'Category not found.');
    if (m === 'PUT') { const r = readCategory(await readBody(req)); if (r.error) return fail(res, 400, r.error); Object.assign(cat, r.category); save(); return send(res, 200, { ok: true }); }
    if (m === 'DELETE') {
      const n = db.posts.filter(x => x.category === cat.slug).length;
      if (n) return fail(res, 400, n + ' post(s) use this category. Move or delete them first.');
      db.categories = db.categories.filter(c => c !== cat); save(); return send(res, 200, { ok: true });
    }
  }

  // developers
  if (m === 'POST' && p === '/api/admin/developers') {
    const r = readDeveloper(await readBody(req)); if (r.error) return fail(res, 400, r.error);
    let id = slugify(r.dev.name) || 'dev', n = 2; const base = id;
    while (db.developers.some(d => d.id === id)) id = base + '-' + n++;
    if (r.dev.top) db.developers.forEach(d => { d.top = false; });
    db.developers.push(Object.assign({ id }, r.dev)); save();
    return send(res, 201, { ok: true });
  }
  if ((match = p.match(/^\/api\/admin\/developers\/([a-z0-9-]+)$/))) {
    const dev = db.developers.find(d => d.id === match[1]);
    if (!dev) return fail(res, 404, 'Developer not found.');
    if (m === 'PUT') {
      const r = readDeveloper(await readBody(req)); if (r.error) return fail(res, 400, r.error);
      if (r.dev.top) db.developers.forEach(d => { d.top = false; });
      Object.assign(dev, r.dev); save(); return send(res, 200, { ok: true });
    }
    if (m === 'DELETE') { db.developers = db.developers.filter(d => d !== dev); save(); return send(res, 200, { ok: true }); }
  }

  // comments, messages, users, subscribers
  if ((match = p.match(/^\/api\/admin\/(comments|messages|users|subscribers)(?:\/(.+))?$/))) {
    const name = match[1], key = name === 'subscribers' ? 'email' : 'id';
    if (m === 'GET' && !match[2]) {
      let list = db[name].slice().reverse();
      if (name === 'users') list = list.map(u => ({ id: u.id, name: u.name, username: u.username, email: u.email, phone: u.phone, location: u.location, bio: u.bio, date: u.date, posts: db.posts.filter(x => x.authorId === u.id).length }));
      return send(res, 200, list);
    }
    if (m === 'DELETE' && match[2]) {
      const val = decodeURIComponent(match[2]), before = db[name].length;
      db[name] = db[name].filter(x => x[key] !== val);
      if (db[name].length === before) return fail(res, 404, 'Not found.');
      if (name === 'users') for (const k of Object.keys(db.sessions)) if (db.sessions[k].userId === val) delete db.sessions[k];
      save(); return send(res, 200, { ok: true });
    }
  }
  return fail(res, 404, 'Unknown API route.');
}

/* ---------- server ---------- */
initDb().then(() => http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
    if (pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method not allowed.');
    if (PAGES[pathname]) return sendPage(res, PAGES[pathname]);
    if (/^\/post\/[a-z0-9-]+$/.test(pathname)) return sendPage(res, 'post');
    if (serveStatic(res, pathname)) return;
    sendPage(res, '404', 404);
  } catch (err) {
    console.error(err.message);
    if (res.headersSent) return;
    if (err.message === 'too large') return fail(res, 413, 'That upload is too large.');
    fail(res, err.message === 'Invalid JSON' ? 400 : 500, err.message === 'Invalid JSON' ? 'Invalid request.' : 'Something went wrong on the server.');
  }
}).listen(PORT, () => {
  console.log('\nDevMusings is running:  http://localhost:' + PORT);
  console.log('Storage:                ' + (storeKind === 'mongodb' ? 'MongoDB (database "' + DBNAME + '")' : 'data/db.json'));
  console.log('Admin panel:            http://localhost:' + PORT + '/admin');
})).catch(err => { console.error('\nCould not start DevMusings.\n' + err.message + '\n'); process.exit(1); });
