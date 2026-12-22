(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = d => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const PAGE = document.body.dataset.page;
  const wide = () => window.matchMedia('(min-width:981px)').matches;
  const safeNext = n => (typeof n === 'string' && /^\/(?![\/\\])/.test(n)) ? n : '/';

  async function api(url, opts) {
    const r = await fetch(url, opts);
    let data = {};
    try { data = await r.json(); } catch (e) { /* ignore */ }
    if (!r.ok) throw new Error(data.error || 'Request failed. Please try again.');
    return data;
  }
  const send = (url, body, headers, method) => api(url, {
    method: method || 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: JSON.stringify(body)
  });

  /* ----- shared data ----- */
  const CATMAP = {};
  const catsP = api('/api/categories').then(l => { l.forEach(c => { CATMAP[c.slug] = c; }); return l; }).catch(() => []);
  const me = api('/api/me').catch(() => ({ user: null }));
  const settingsP = api('/api/settings').catch(() => ({ author: {}, social: {} }));
  const catName = s => (CATMAP[s] && CATMAP[s].name) || String(s).charAt(0).toUpperCase() + String(s).slice(1).replace(/-/g, ' ');

  const ICONS = ['fa-solid fa-code', 'fa-solid fa-laptop-code', 'fa-solid fa-database', 'fa-solid fa-server', 'fa-solid fa-cloud', 'fa-solid fa-mobile-screen', 'fa-solid fa-brain', 'fa-solid fa-shield-halved', 'fa-solid fa-bug', 'fa-solid fa-terminal', 'fa-solid fa-microchip', 'fa-solid fa-gauge-high', 'fa-solid fa-diagram-project', 'fa-solid fa-table', 'fa-solid fa-lock', 'fa-solid fa-rocket', 'fa-solid fa-lightbulb', 'fa-solid fa-book-open', 'fa-solid fa-palette', 'fa-solid fa-pen-nib', 'fa-solid fa-network-wired', 'fa-solid fa-robot', 'fa-solid fa-chart-line', 'fa-solid fa-gears', 'fa-solid fa-flask', 'fa-solid fa-cubes', 'fa-brands fa-js', 'fa-brands fa-react', 'fa-brands fa-python', 'fa-brands fa-node-js', 'fa-brands fa-github', 'fa-brands fa-docker'];

  const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('');
  const avatar = (name, url, size) => `<span class="av ${size || ''}"><span class="ini">${esc(initials(name))}</span>${url ? `<img class="av-img" src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
  document.addEventListener('error', e => { if (e.target.classList && e.target.classList.contains('av-img')) e.target.remove(); }, true);
  window.DM = { $, esc, fmt, api, send, catName, ICONS, catsP, me, settingsP, avatar };
  if (PAGE === 'admin') return;

  /* ----- contact and social links ----- */
  const LINKS = [
    ['email', 'fa-regular fa-envelope', 'Email', v => 'mailto:' + v], ['phone', 'fa-solid fa-phone', 'Phone', v => 'tel:' + v.replace(/[^\d+]/g, '')],
    ['whatsapp', 'fa-brands fa-whatsapp', 'WhatsApp', v => 'https://wa.me/' + v.replace(/\D/g, '')], ['github', 'fa-brands fa-github', 'GitHub', u => u],
    ['linkedin', 'fa-brands fa-linkedin', 'LinkedIn', u => u], ['facebook', 'fa-brands fa-facebook', 'Facebook', u => u],
    ['instagram', 'fa-brands fa-instagram', 'Instagram', u => u], ['x', 'fa-brands fa-x-twitter', 'X', u => u],
    ['youtube', 'fa-brands fa-youtube', 'YouTube', u => u], ['portfolio', 'fa-solid fa-globe', 'Portfolio', u => u]
  ];
  const linkHref = (def, v) => { const h = def[3](String(v)); return /^(https?:|mailto:|tel:)/.test(h) ? h : '#'; };
  const linkAttrs = h => `href="${esc(h)}"${/^https?:/.test(h) ? ' target="_blank" rel="noopener noreferrer"' : ''}`;
  const contactData = s => Object.assign({}, s.social || {}, { email: (s.author || {}).email, phone: (s.author || {}).phone, whatsapp: (s.author || {}).whatsapp });
  const iconLinks = (data, who) => LINKS.filter(d => data[d[0]]).map(d => `<a ${linkAttrs(linkHref(d, data[d[0]]))} aria-label="${esc(who ? who + ' on ' : '')}${d[2]}" title="${d[2]}"><i class="${d[1]}"></i></a>`).join('');

  /* ----- reusable markup ----- */
  const meta = p => `<div class="meta"><span><i class="fa-regular fa-user"></i>${esc(p.author || 'Dipro Saha')}</span><span><i class="fa-regular fa-calendar"></i>${fmt(p.date)}</span><span><i class="fa-regular fa-clock"></i>${p.readTime} min read</span><span><i class="fa-regular fa-eye"></i>${p.views.toLocaleString()} views</span></div>`;
  const catLink = (p, z) => `<a class="cat"${z ? ' style="position:relative;z-index:1"' : ''} href="/search?category=${esc(p.category)}">${esc(catName(p.category))}</a>`;
  const hasImg = p => p.images && p.images.length;
  const row = p => `<article class="row"><a class="thumb${hasImg(p) ? ' has-img' : ''}" href="/post/${esc(p.slug)}" tabindex="-1" aria-hidden="true">${hasImg(p) ? `<img src="${esc(p.images[0])}" alt="" loading="lazy">` : `<i class="${esc(p.icon)}"></i>`}</a><div class="row-body">${catLink(p)}<h3><a href="/post/${esc(p.slug)}">${esc(p.title)}</a></h3><p>${esc(p.excerpt)}</p>${meta(p)}</div></article>`;
  const card = p => `<article class="card">${hasImg(p) ? `<img class="card-img" src="${esc(p.images[0])}" alt="" loading="lazy">` : `<i class="${esc(p.icon)} ic"></i>`}<div>${catLink(p, 1)}</div><h3><a href="/post/${esc(p.slug)}">${esc(p.title)}</a></h3><p>${esc(p.excerpt)}</p>${meta(p)}</article>`;
  const empty = (msg, clear) => `<div class="empty"><p>${msg}</p>${clear ? `<p><a href="${clear}">Clear filters and see everything</a></p>` : ''}</div>`;
  const failBox = e => `<div class="empty"><p>${esc(e.message)}</p></div>`;

  /* ----- shared behaviour ----- */
  function bindSubscribe(root) {
    root.querySelectorAll('form[data-subscribe]').forEach(form => {
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const msg = form.parentElement.querySelector('.form-msg'), btn = form.querySelector('button');
        btn.disabled = true; msg.className = 'form-msg'; msg.textContent = 'Subscribing...';
        try {
          const r = await send('/api/subscribe', { email: form.email.value });
          msg.className = 'form-msg ok'; msg.textContent = r.message; form.reset();
        } catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; }
        btn.disabled = false;
      });
    });
  }

  async function logout() {
    try { await send('/api/logout', {}); } catch (e) { /* ignore */ }
    location.href = '/';
  }

  async function renderAuth() {
    const slot = $('#authSlot'), info = await me;
    if (!info.user) {
      const next = ['/login', '/register'].includes(location.pathname) ? '/' : location.pathname + location.search, q = '?next=' + encodeURIComponent(next);
      slot.innerHTML = `<a class="btn ghost sm login-link" href="/login${q}">Log in</a><a class="btn sm" href="/register${q}">Sign up</a>`;
      return;
    }
    const u = info.user;
    slot.innerHTML = `<div class="user-wrap"><button class="user-btn" id="userBtn" type="button" aria-haspopup="true" aria-expanded="false">${avatar(u.name, '', 'sm')}<span class="nm">${esc(u.name.split(' ')[0])}</span><i class="fa-solid fa-chevron-down chev"></i></button>
      <div class="user-menu" id="userMenu"><strong>${esc(u.name)}</strong><small>@${esc(u.username)}</small><a class="btn sm" href="/write"><i class="fa-solid fa-pen-to-square"></i> Write a post</a><button class="btn ghost sm" type="button" id="logoutBtn"><i class="fa-solid fa-right-from-bracket"></i> Log out</button></div></div>`;
    const btn = $('#userBtn'), menu = $('#userMenu');
    const close = () => { menu.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', e => { e.stopPropagation(); const o = menu.classList.toggle('open'); btn.setAttribute('aria-expanded', o); });
    document.addEventListener('click', e => { if (!menu.contains(e.target)) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('#logoutBtn').addEventListener('click', logout);
  }

  async function chrome() {
    const key = PAGE === 'post' || PAGE === 'write' ? 'articles' : PAGE;
    document.querySelectorAll('#nav a').forEach(a => { if (a.dataset.nav === key) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); } });
    const menu = $('#menuBtn'), nav = $('#nav');
    const setMenu = open => {
      nav.classList.toggle('open', open);
      menu.setAttribute('aria-expanded', open); menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      menu.firstElementChild.className = open ? 'fa-solid fa-xmark' : 'fa-solid fa-bars';
    };
    menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
    document.addEventListener('click', e => { if (!nav.contains(e.target) && !menu.contains(e.target)) setMenu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
    const themeBtn = $('#themeBtn');
    const paint = () => { themeBtn.firstElementChild.className = document.documentElement.dataset.theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon'; };
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('dm-theme', next); } catch (e) { /* ignore */ }
      paint();
    });
    paint();
    $('#year').textContent = new Date().getFullYear();
    document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); location.href = '/search'; } });
    bindSubscribe(document);
    renderAuth();
    const s = await settingsP;
    $('#footSocial').innerHTML = iconLinks(contactData(s));
  }

  /* ----- sidebar: top developers ----- */
  async function sidebar() {
    const el = $('#side'); if (!el) return;
    el.innerHTML = `<div id="topDev"></div><div class="side-card" id="moreDevs" hidden><h4>More top developers</h4><div id="devList"></div></div>
    <div class="side-card"><h4>Popular now</h4><ul class="mini" id="popular"></ul></div>
    <div class="side-card"><h4>Browse by topic</h4><ul class="mini" id="topics"></ul></div>
    <div class="side-card"><h4>Get new posts by email</h4><form class="inline-form" data-subscribe novalidate><label class="sr" for="sideEmail">Email address</label><input id="sideEmail" type="email" name="email" placeholder="you@example.com" required><button class="btn" type="submit">Subscribe</button></form><p class="form-msg" role="status" aria-live="polite"></p></div>`;
    bindSubscribe(el);
    const [devs, s, pop, cats] = await Promise.all([api('/api/developers').catch(() => []), settingsP, api('/api/popular').catch(() => []), catsP]);
    const top = devs.find(d => d.top) || devs[0], rest = devs.filter(d => d !== top);
    if (top) {
      const links = Object.assign({}, contactData(s));
      Object.keys(top).forEach(k => { if (top[k] && typeof top[k] === 'string') links[k] = top[k]; });
      const isOwner = top.name === (s.author || {}).name;
      $('#topDev').innerHTML = `<div class="side-card top-dev"><span class="ribbon"><i class="fa-solid fa-trophy"></i> Best developer</span>${avatar(top.name, top.avatar, 'lg')}<h4>${esc(top.name)}</h4><p>${esc(top.role)}${isOwner && s.author.tagline ? '. ' + esc(s.author.tagline) : ''}.</p>${isOwner && s.author.location ? `<p class="where"><i class="fa-solid fa-location-dot"></i> ${esc(s.author.location)}</p>` : ''}<div class="dev-links">${iconLinks(links, top.name)}</div>${(top.tags || []).length ? `<div class="badges">${top.tags.map(t => `<span class="badge">${esc(t)}</span>`).join('')}</div>` : ''}</div>`;
    }
    if (rest.length) {
      $('#moreDevs').hidden = false;
      $('#devList').innerHTML = rest.map(d => `<div class="dev">${avatar(d.name, d.avatar)}<div class="dev-info"><strong>${esc(d.name)}</strong><small>${esc(d.role)}</small><div class="dev-links">${iconLinks(d, d.name)}</div></div></div>`).join('');
    }
    $('#popular').innerHTML = pop.map(p => `<li><a href="/post/${esc(p.slug)}">${esc(p.title)}</a><span>${p.views.toLocaleString()} views</span></li>`).join('');
    $('#topics').innerHTML = cats.slice().sort((a, b) => b.count - a.count).slice(0, 8).map(c => `<li><a href="/search?category=${esc(c.slug)}">${esc(c.name)}</a><span>${c.count} ${c.count === 1 ? 'post' : 'posts'}</span></li>`).join('');
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  }
  let sideReady = Promise.resolve();

  /* Show as many rows as fit so the left column ends where the sidebar ends. */
  function fit(col, box) {
    const side = $('#side'), rows = [...box.querySelectorAll('.row')];
    if (!side || !rows.length || !wide()) return rows.length;
    col.classList.add('measure');
    rows.forEach(r => { r.hidden = false; });
    const H = side.lastElementChild.getBoundingClientRect().bottom - side.getBoundingClientRect().top, hs = rows.map(r => r.offsetHeight);
    let sum = col.offsetHeight - hs.reduce((a, b) => a + b, 0), k = 0;
    for (let i = 0; i < rows.length; i++) { if (sum + hs[i] <= H || k < 3) { sum += hs[i]; k++; } else break; }
    rows.forEach((r, i) => { r.hidden = i >= k; });
    col.classList.remove('measure');
    return k;
  }

  /* ----- pages ----- */
  async function home() {
    const hero = $('#hero'), latest = $('#latest'), col = $('#col');
    try {
      const f = (await api('/api/posts?featured=1&limit=1')).items[0];
      if (f) hero.innerHTML = `<div class="hero">${catLink(f)}<h1><a href="/post/${esc(f.slug)}">${esc(f.title)}</a></h1><p>${esc(f.excerpt)}</p>${meta(f)}<br><a class="btn" href="/post/${esc(f.slug)}">Read the article</a></div>`;
      const l = await api('/api/posts?limit=24' + (f ? '&exclude=' + f.slug : ''));
      latest.innerHTML = l.items.map(row).join('') || empty('No posts yet.');
      await sideReady;
      const k = fit(col, latest);
      col.classList.toggle('fill', k < l.items.length);
    } catch (e) { latest.innerHTML = failBox(e); }
  }

  async function listing() {
    const box = $('#list'), col = $('#col'), params = new URLSearchParams(location.search);
    const type = box.dataset.type || '', cards = box.dataset.view === 'cards', isSearch = PAGE === 'search';
    const q = params.get('q') || '', cat = params.get('category') || '', base = location.pathname;
    const input = $('#searchForm input[name=q]'); if (input) input.value = q;

    const f = $('#filters');
    if (f) {
      const cats = await catsP;
      const link = (slug, label) => {
        const u = new URLSearchParams(); if (slug) u.set('category', slug); if (q) u.set('q', q);
        return `<a class="chip${cat === slug ? ' on' : ''}" href="${base}${u.toString() ? '?' + u : ''}">${label}</a>`;
      };
      f.innerHTML = link('', 'All') + cats.map(c => link(c.slug, esc(c.name))).join('');
    }
    if (isSearch && !q && !cat) { box.innerHTML = empty('Type a word above to search every article and guide, or pick a topic.'); return; }

    const filters = new URLSearchParams(); if (type) filters.set('type', type); if (cat) filters.set('category', cat); if (q) filters.set('q', q);
    const pager = (page, pages) => {
      if (pages < 2) return;
      const go = n => { const u = new URLSearchParams(params); u.set('page', n); return base + '?' + u; };
      $('#pager').innerHTML = (page > 1 ? `<a class="btn ghost" href="${go(page - 1)}"><i class="fa-solid fa-chevron-left"></i> Previous</a>` : '') +
        `<span>Page ${page} of ${pages}</span>` + (page < pages ? `<a class="btn ghost" href="${go(page + 1)}">Next <i class="fa-solid fa-chevron-right"></i></a>` : '');
    };
    const count = t => { const c = $('#count'); if (c) c.textContent = t + (t === 1 ? ' result' : ' results'); };
    const none = () => { box.innerHTML = empty('Nothing matched. Check the spelling or try a broader word.', (q || cat) ? base : ''); };
    try {
      if (PAGE === 'articles' && wide()) {
        await sideReady;
        const first = await api('/api/posts?' + new URLSearchParams([...filters, ['limit', 24]]));
        count(first.total);
        if (!first.items.length) return none();
        box.innerHTML = first.items.map(row).join('');
        const k = fit(col, box) || 6, pages = Math.max(Math.ceil(first.total / k), 1), page = Math.min(Math.max(parseInt(params.get('page')) || 1, 1), pages);
        let shown = k;
        if (page > 1) { const d = await api('/api/posts?' + new URLSearchParams([...filters, ['limit', k], ['page', page]])); box.innerHTML = d.items.map(row).join(''); shown = d.items.length; }
        col.classList.toggle('fill', shown === k && pages > 1);
        pager(page, pages);
        return;
      }
      const d = await api('/api/posts?' + new URLSearchParams([...filters, ['limit', cards ? 9 : 6], ['page', params.get('page') || 1]]));
      count(d.total);
      if (!d.items.length) return none();
      box.innerHTML = cards ? `<div class="cards">${d.items.map(card).join('')}</div>` : d.items.map(row).join('');
      pager(d.page, d.pages);
    } catch (e) { box.innerHTML = failBox(e); }
  }

  async function categories() {
    const box = $('#cats');
    try {
      box.innerHTML = (await catsP).map(c => `<article class="card"><i class="${esc(c.icon)} ic"></i><h3><a href="/search?category=${esc(c.slug)}">${esc(c.name)}</a></h3><p>${esc(c.desc)}</p><div class="meta"><span>${c.count} ${c.count === 1 ? 'post' : 'posts'}</span></div></article>`).join('');
    } catch (e) { box.innerHTML = failBox(e); }
  }

  const renderBody = body => body.map(b => {
    if (b.startsWith('# ')) return `<h2>${esc(b.slice(2))}</h2>`;
    if (b.startsWith('```')) return `<pre><code>${esc(b.replace(/^```.*\n?/, '').replace(/```$/, ''))}</code></pre>`;
    return `<p>${esc(b)}</p>`;
  }).join('');

  async function postPage() {
    const slug = location.pathname.split('/').pop(), head = $('#postHead'), body = $('#postBody');
    try {
      const { post, related } = await api('/api/posts/' + slug);
      document.title = post.title + ' | DevMusings';
      head.innerHTML = `<a class="back" href="/${post.type === 'guide' ? 'guides' : 'articles'}"><i class="fa-solid fa-chevron-left"></i> All ${post.type === 'guide' ? 'guides' : 'articles'}</a><h1>${esc(post.title)}</h1><p style="color:var(--muted);font-size:1.15rem;margin-bottom:1rem">${esc(post.excerpt)}</p>${catLink(post)}<div style="margin-top:1rem">${meta(post)}</div>`;
      if (hasImg(post)) $('#postGallery').innerHTML = `<div class="gallery g${Math.min(post.images.length, 3)}">${post.images.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>`;
      body.innerHTML = renderBody(post.body);
      $('#related').innerHTML = related.length ? `<h2>More in ${esc(catName(post.category))}</h2>${related.map(row).join('')}` : '';
      $('#comments').hidden = false;
      loadComments(slug); commentBox(slug);
    } catch (e) {
      document.title = 'Post not found | DevMusings';
      head.innerHTML = '<h1>Post not found</h1>';
      body.innerHTML = '<p>This post does not exist or was removed. <a href="/articles" style="color:var(--blue)">Browse all articles</a>.</p>';
    }
  }
  async function commentBox(slug) {
    const box = $('#commentBox'), info = await me;
    if (!info.user) {
      const q = encodeURIComponent(location.pathname);
      box.innerHTML = `<div class="login-prompt"><p>Log in or create a free account to join the conversation.</p><a class="btn" href="/login?next=${q}">Log in</a> <a class="btn ghost" href="/register?next=${q}">Sign up</a></div>`;
      return;
    }
    box.innerHTML = `<form id="commentForm" novalidate><p class="as">${avatar(info.user.name, '', 'sm')} Commenting as <strong>${esc(info.user.name)}</strong></p><div class="field"><label class="sr" for="cmt">Comment</label><textarea id="cmt" name="text" maxlength="1000" placeholder="Share your thoughts" required></textarea></div><button class="btn" type="submit">Post comment</button><p class="form-msg" id="commentMsg" role="status" aria-live="polite"></p></form>`;
    $('#commentForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, msg = $('#commentMsg'), btn = f.querySelector('button');
      btn.disabled = true; msg.className = 'form-msg';
      try { await send(`/api/posts/${slug}/comments`, { text: f.text.value }); f.reset(); msg.className = 'form-msg ok'; msg.textContent = 'Comment posted.'; loadComments(slug); }
      catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; }
      btn.disabled = false;
    });
  }
  async function loadComments(slug) {
    const box = $('#commentList');
    try {
      const list = await api(`/api/posts/${slug}/comments`);
      box.innerHTML = list.length ? list.map(c => `<div class="comment">${avatar(c.name, '', 'sm')}<div><strong>${esc(c.name)}</strong><time>${fmt(c.date)}</time><p>${esc(c.text)}</p></div></div>`).join('') : '<p class="empty">No comments yet. Start the conversation.</p>';
    } catch (e) { box.innerHTML = failBox(e); }
  }

  /* ----- accounts ----- */
  async function authPage() {
    const info = await me, next = safeNext(new URLSearchParams(location.search).get('next'));
    if (info.user) { location.replace(next); return; }
    const other = $('#toRegister') || $('#toLogin');
    if (other) other.href = other.getAttribute('href') + '?next=' + encodeURIComponent(next);
    const f = $('#loginForm') || $('#registerForm'), msg = f.querySelector('.form-msg'), isLogin = f.id === 'loginForm';
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true; msg.className = 'form-msg'; msg.textContent = isLogin ? 'Logging in...' : 'Creating your account...';
      const data = Object.fromEntries(new FormData(f).entries());
      try { await send(isLogin ? '/api/login' : '/api/register', data); location.href = next; }
      catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; btn.disabled = false; }
    });
  }

  async function write() {
    const root = $('#writeRoot'), info = await me;
    if (!info.user) {
      root.innerHTML = `<div class="login-prompt"><p>You need an account to publish posts.</p><a class="btn" href="/login?next=/write">Log in</a> <a class="btn ghost" href="/register?next=/write">Sign up</a></div>`;
      return;
    }
    root.innerHTML = '';
    DM.postForm(root, { categories: await catsP, submitLabel: 'Publish post', onSubmit: async payload => { const p = await send('/api/posts', payload); location.href = '/post/' + p.slug; } });
    const loadMine = async () => {
      const list = await api('/api/my/posts').catch(() => []);
      $('#mine').hidden = !list.length;
      $('#mineList').innerHTML = list.map(p => `<div class="admin-row"><div><a href="/post/${esc(p.slug)}">${esc(p.title)}</a><small>${esc(p.type)}, ${fmt(p.date)}, ${p.views} views</small></div><button class="btn danger" type="button" data-del="${esc(p.slug)}">Delete</button></div>`).join('');
    };
    $('#mineList').addEventListener('click', async e => {
      const slug = e.target.dataset.del;
      if (!slug || !confirm('Delete this post? This cannot be undone.')) return;
      try { await send('/api/posts/' + slug, {}, null, 'DELETE'); loadMine(); } catch (err) { alert(err.message); }
    });
    loadMine();
  }

  /* ----- about and contact (content comes from Admin > Settings) ----- */
  async function about() {
    const s = await settingsP, a = s.author || {}, root = $('#aboutRoot');
    document.title = 'About ' + (a.name || '') + ' | DevMusings';
    root.innerHTML = `<div class="page-head"><h1>About ${esc(a.name)}</h1><p>${esc(a.role)}${a.tagline ? '. ' + esc(a.tagline) : ''}.</p></div>
    <div class="about"><div class="about-side">${avatar(a.name, '', 'xl')}<h2>${esc(a.name)}</h2><p>${esc(a.role)}</p>${a.location ? `<p class="where"><i class="fa-solid fa-location-dot"></i> ${esc(a.location)}</p>` : ''}<div class="dev-links" style="justify-content:center">${iconLinks(contactData(s), a.name)}</div></div>
    <div>${(s.about || []).map(p => `<p>${esc(p)}</p>`).join('')}
    ${(s.facts || []).length ? `<dl class="facts">${s.facts.map(f => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>` : ''}
    ${(s.journey || []).length ? `<h2 class="section-title" style="margin-top:2.5rem">My journey</h2><ol class="timeline">${s.journey.map(j => `<li><strong>${esc(j.year)}</strong><span>${esc(j.text)}</span></li>`).join('')}</ol>` : ''}
    <p style="margin-top:2rem"><a class="btn" href="/contact"><i class="fa-regular fa-envelope"></i> Get in touch</a> <a class="btn ghost" href="/articles">Read my articles</a></p></div></div>`;
  }

  async function contact() {
    const f = $('#contactForm'), msg = $('#contactMsg');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true; msg.className = 'form-msg'; msg.textContent = 'Sending...';
      try { const r = await send('/api/contact', { name: f.name.value, email: f.email.value, message: f.message.value }); msg.className = 'form-msg ok'; msg.textContent = r.message; f.reset(); }
      catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; }
      btn.disabled = false;
    });
    const s = await settingsP, data = contactData(s), items = LINKS.filter(d => data[d[0]]).map(d => {
      const v = String(data[d[0]]), shown = /^https?:/.test(v) ? v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : v;
      return `<li><a class="reach-link" ${linkAttrs(linkHref(d, v))}><span class="ric"><i class="${d[1]}"></i></span><span><strong>${d[2]}</strong><small>${esc(shown)}</small></span></a></li>`;
    });
    if ((s.author || {}).location) items.push(`<li><div class="reach-link"><span class="ric"><i class="fa-solid fa-location-dot"></i></span><span><strong>Location</strong><small>${esc(s.author.location)}</small></span></div></li>`);
    $('#reach').innerHTML = items.join('');
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await Promise.all([catsP, me, settingsP]);
    await chrome();
    sideReady = sidebar();
    ({ home, articles: listing, guides: listing, search: listing, categories, post: postPage, contact, about, login: authPage, register: authPage, write }[PAGE] || (() => {}))();
  });
})();
