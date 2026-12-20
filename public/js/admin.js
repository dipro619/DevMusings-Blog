(function () {
  'use strict';
  const { $, esc, fmt, api, send, catsP } = window.DM;
  let token = '', leaving = false, current = 'dashboard';
  try { token = sessionStorage.getItem('dm-admin') || ''; } catch (e) { /* ignore */ }
  const H = () => ({ 'x-admin-token': token });
  const get = path => api('/api/admin' + path, { headers: H() });
  const act = (path, method, body) => send('/api/admin' + path, body || {}, H(), method);

  function toast(text, bad) {
    const t = $('#toast'); t.textContent = text; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast.id); toast.id = setTimeout(() => { t.className = 'toast'; }, 3500);
  }

  /* The admin panel can only be left with the "View website" button. */
  history.pushState({ admin: 1 }, '', location.href);
  window.addEventListener('popstate', () => { history.pushState({ admin: 1 }, '', location.href); toast('Use the "View website" button to leave the admin panel.', true); });
  window.addEventListener('beforeunload', e => { if (!leaving) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (a && !leaving) { e.preventDefault(); toast('Use the "View website" button to leave the admin panel.', true); } });
  $('#viewSite').addEventListener('click', () => { leaving = true; location.href = '/'; });

  /* ----- generic helpers ----- */
  const TABS = [['dashboard', 'Dashboard', 'fa-gauge'], ['posts', 'Posts', 'fa-newspaper'], ['categories', 'Categories', 'fa-layer-group'], ['developers', 'Developers', 'fa-trophy'], ['comments', 'Comments', 'fa-comments'], ['messages', 'Messages', 'fa-envelope'], ['users', 'Users', 'fa-users'], ['subscribers', 'Subscribers', 'fa-paper-plane'], ['settings', 'Settings', 'fa-gear']];
  const box = html => `<div class="admin-box">${html}</div>`;
  const wrap = (cols, rows) => `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${cols.length}" class="empty">Nothing here yet.</td></tr>`}</tbody></table></div>`;

  function formHtml(fields, v) {
    return `<div class="fgrid">${fields.map(f => {
      const id = 'af-' + f.k, val = v[f.k] == null ? '' : v[f.k];
      if (f.t === 'checkbox') return `<label class="check full"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}> ${f.l}</label>`;
      if (f.t === 'icon') return `<fieldset class="vis full"><legend>${f.l}</legend>${DM.iconGrid(f.k, val)}</fieldset>`;
      const input = f.t === 'textarea' ? `<textarea id="${id}" name="${f.k}" style="min-height:${f.rows || 100}px">${esc(val)}</textarea>` : `<input id="${id}" name="${f.k}" type="${f.t || 'text'}" value="${esc(val)}"${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}>`;
      return `<div class="field${f.t === 'textarea' || f.full ? ' full' : ''}"><label for="${id}">${f.l}</label>${input}${f.h ? `<small>${f.h}</small>` : ''}</div>`;
    }).join('')}</div>`;
  }
  function readForm(form, fields) {
    const o = {};
    fields.forEach(f => {
      if (f.t === 'checkbox') o[f.k] = form.elements[f.k].checked;
      else if (f.t === 'icon') { const c = form.querySelector(`input[name="${f.k}"]:checked`); o[f.k] = c ? c.value : ''; }
      else o[f.k] = form.elements[f.k].value;
    });
    return o;
  }

  /* add / edit / delete list used by Categories and Developers */
  async function crud(el, cfg) {
    let items = await cfg.load(), editing = null;
    const draw = () => {
      el.innerHTML = box(`<h2>${editing ? 'Edit' : 'Add'} ${cfg.one}</h2><form id="crudForm" novalidate>${formHtml(cfg.fields, editing ? cfg.toForm(editing) : {})}<div class="form-actions"><button class="btn" type="submit">${editing ? 'Save changes' : 'Add ' + cfg.one}</button>${editing ? '<button class="btn ghost" type="button" id="cancelEdit">Cancel</button>' : ''}</div></form>`) +
        box(`<h2>All ${cfg.many} (${items.length})</h2>${wrap(cfg.cols.map(c => c[0]).concat(['']), items.map(it => `<tr>${cfg.cols.map(c => `<td>${c[1](it)}</td>`).join('')}<td class="act"><button class="btn ghost sm" type="button" data-edit="${esc(it[cfg.key])}">Edit</button> <button class="btn danger" type="button" data-del="${esc(it[cfg.key])}">Delete</button></td></tr>`).join(''))}`);
      const form = $('#crudForm');
      form.addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const body = cfg.fromForm(readForm(form, cfg.fields));
          await (editing ? act(`${cfg.path}/${editing[cfg.key]}`, 'PUT', body) : act(cfg.path, 'POST', body));
          toast(editing ? 'Saved.' : 'Added.'); editing = null; items = await cfg.load(); draw();
        } catch (err) { toast(err.message, true); }
      });
      const c = $('#cancelEdit'); if (c) c.addEventListener('click', () => { editing = null; draw(); });
      el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => { editing = items.find(i => String(i[cfg.key]) === b.dataset.edit); draw(); scrollTo(0, 0); }));
      el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('Delete this ' + cfg.one + '?')) return;
        try { await act(`${cfg.path}/${b.dataset.del}`, 'DELETE'); toast('Deleted.'); items = await cfg.load(); draw(); } catch (err) { toast(err.message, true); }
      }));
    };
    draw();
  }

  /* read-only lists with a delete button */
  async function listTab(el, name, title, cols, rowFn, key, extra) {
    const render = async () => {
      const list = await get('/' + name);
      el.innerHTML = box(`<h2>${title} (${list.length})</h2>${extra ? extra(list) : ''}${wrap(cols.concat(['']), list.map(it => `<tr>${rowFn(it)}<td class="act"><button class="btn danger" type="button" data-del="${esc(it[key])}">Delete</button></td></tr>`).join(''))}`);
      el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('Delete this item? This cannot be undone.')) return;
        try { await act(`/${name}/${encodeURIComponent(b.dataset.del)}`, 'DELETE'); toast('Deleted.'); render(); } catch (err) { toast(err.message, true); }
      }));
      const copy = $('#copyEmails'); if (copy) copy.addEventListener('click', () => { navigator.clipboard.writeText(list.map(s => s.email).join(', ')).then(() => toast('Emails copied.'), () => toast('Copy failed.', true)); });
    };
    await render();
  }

  /* ----- tabs ----- */
  const T = {};

  T.dashboard = async el => {
    const o = await get('/overview');
    const tile = (n, label, icon, tab) => `<button class="tile" type="button" data-go="${tab}"><i class="fa-solid ${icon}"></i><strong>${n}</strong><span>${label}</span></button>`;
    el.innerHTML = box('<h2>Overview</h2><div class="tiles">' + tile(o.posts, 'Published posts', 'fa-newspaper', 'posts') + tile(o.drafts, 'Drafts', 'fa-file-pen', 'posts') + tile(o.categories, 'Categories', 'fa-layer-group', 'categories') + tile(o.developers, 'Top developers', 'fa-trophy', 'developers') + tile(o.users, 'Registered users', 'fa-users', 'users') + tile(o.comments, 'Comments', 'fa-comments', 'comments') + tile(o.messages, 'Messages', 'fa-envelope', 'messages') + tile(o.subscribers, 'Subscribers', 'fa-paper-plane', 'subscribers') + '</div>') +
      box('<h2>Quick actions</h2><p class="note" style="margin-bottom:1rem">Everything on the website can be changed from this panel.</p><button class="btn" type="button" data-go="new-post"><i class="fa-solid fa-plus"></i> New post</button> <button class="btn ghost" type="button" data-go="settings"><i class="fa-solid fa-gear"></i> Site settings</button>');
    el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => show(b.dataset.go)));
  };

  T.posts = async el => {
    let list = await get('/posts'), term = '';
    const draw = () => {
      const shown = list.filter(p => (p.title + p.author + p.category).toLowerCase().includes(term));
      el.innerHTML = box(`<div class="split"><h2>Posts (${list.length})</h2><button class="btn" type="button" data-go="new-post"><i class="fa-solid fa-plus"></i> New post</button></div><div class="field"><label class="sr" for="pq">Filter posts</label><input id="pq" type="search" placeholder="Filter by title, author or category" value="${esc(term)}"></div>` +
        wrap(['Title', 'Type', 'Category', 'Author', 'Status', 'Views', ''], shown.map(p => `<tr><td>${p.featured ? '<i class="fa-solid fa-star star" title="Featured"></i> ' : ''}${esc(p.title)}</td><td>${esc(p.type)}</td><td>${esc(DM.catName(p.category))}</td><td>${esc(p.author)}</td><td><span class="pill ${p.status === 'draft' ? 'off' : 'on'}">${p.status === 'draft' ? 'Draft' : 'Live'}</span></td><td>${p.views}</td><td class="act"><button class="btn ghost sm" type="button" data-edit="${esc(p.slug)}">Edit</button> <button class="btn ghost sm" type="button" data-status="${esc(p.slug)}">${p.status === 'draft' ? 'Publish' : 'Hide'}</button> <button class="btn ghost sm" type="button" data-feat="${esc(p.slug)}">${p.featured ? 'Unfeature' : 'Feature'}</button> <button class="btn danger" type="button" data-del="${esc(p.slug)}">Delete</button></td></tr>`).join('')));
      const q = $('#pq'); q.addEventListener('input', () => { term = q.value.toLowerCase(); const pos = q.selectionStart; draw(); const n = $('#pq'); n.focus(); n.setSelectionRange(pos, pos); });
      el.querySelector('[data-go]').addEventListener('click', () => show('new-post'));
      el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => show('edit-post', b.dataset.edit)));
      const patch = async (slug, body) => { try { await act('/posts/' + slug, 'PATCH', body); list = await get('/posts'); draw(); } catch (err) { toast(err.message, true); } };
      el.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => { const p = list.find(x => x.slug === b.dataset.status); patch(p.slug, { status: p.status === 'draft' ? 'published' : 'draft' }); }));
      el.querySelectorAll('[data-feat]').forEach(b => b.addEventListener('click', () => { const p = list.find(x => x.slug === b.dataset.feat); patch(p.slug, { featured: !p.featured }); }));
      el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('Delete this post and its comments? This cannot be undone.')) return;
        try { await act('/posts/' + b.dataset.del, 'DELETE'); toast('Post deleted.'); list = await get('/posts'); draw(); } catch (err) { toast(err.message, true); }
      }));
    };
    draw();
  };

  async function postEditor(el, slug) {
    const post = slug ? await get('/posts/' + slug) : null, cats = await catsP;
    el.innerHTML = '<div class="split"><h2>' + (post ? 'Edit post' : 'New post') + '</h2><button class="btn ghost sm" type="button" id="backPosts"><i class="fa-solid fa-chevron-left"></i> Back to posts</button></div><div id="pfRoot"></div>';
    $('#backPosts').addEventListener('click', () => show('posts'));
    DM.postForm($('#pfRoot'), {
      admin: true, post: post || { author: ((await DM.settingsP).author || {}).name || '', status: 'published' }, categories: cats, headers: H, submitLabel: post ? 'Save changes' : 'Publish post', onCancel: () => show('posts'),
      onSubmit: async payload => { await (post ? act('/posts/' + post.slug, 'PUT', payload) : act('/posts', 'POST', payload)); toast(post ? 'Post saved.' : 'Post published.'); show('posts'); }
    });
  }

  T.categories = el => crud(el, {
    one: 'category', many: 'categories', path: '/categories', key: 'slug', load: async () => { const l = await api('/api/categories'); return l; },
    fields: [{ k: 'name', l: 'Name' }, { k: 'desc', l: 'Short description', full: true }, { k: 'icon', t: 'icon', l: 'Icon' }],
    cols: [['Name', c => `<i class="${esc(c.icon)}"></i> ${esc(c.name)}`], ['Description', c => esc(c.desc)], ['Posts', c => c.count]],
    toForm: c => c, fromForm: o => o
  });

  T.developers = el => crud(el, {
    one: 'developer', many: 'top developers', path: '/developers', key: 'id', load: () => api('/api/developers'),
    fields: [{ k: 'name', l: 'Name' }, { k: 'role', l: 'Role' }, { k: 'avatar', l: 'Picture link (optional)', ph: 'https://...', h: 'Leave empty to show initials.' }, { k: 'tags', l: 'Skills (comma separated)' },
      { k: 'github', l: 'GitHub link', t: 'url' }, { k: 'x', l: 'X link', t: 'url' }, { k: 'linkedin', l: 'LinkedIn link', t: 'url' }, { k: 'facebook', l: 'Facebook link', t: 'url' }, { k: 'portfolio', l: 'Portfolio link', t: 'url' }, { k: 'top', t: 'checkbox', l: 'Show as the best developer at the top of the sidebar' }],
    cols: [['Name', d => `${d.top ? '<i class="fa-solid fa-trophy star"></i> ' : ''}${esc(d.name)}`], ['Role', d => esc(d.role)], ['Links', d => ['github', 'x', 'linkedin', 'facebook', 'portfolio'].filter(k => d[k]).length]],
    toForm: d => Object.assign({}, d, { tags: (d.tags || []).join(', ') }), fromForm: o => Object.assign({}, o, { tags: o.tags.split(',').map(s => s.trim()).filter(Boolean) })
  });

  T.comments = el => listTab(el, 'comments', 'Comments', ['Name', 'Comment', 'Post', 'Date'], c => `<td>${esc(c.name)}</td><td>${esc(c.text)}</td><td>${esc(c.slug)}</td><td>${fmt(c.date)}</td>`, 'id');
  T.users = el => listTab(el, 'users', 'Registered users', ['Name', 'Username', 'Email', 'Phone', 'Location', 'Posts', 'Joined'], u => `<td>${esc(u.name)}</td><td>@${esc(u.username)}</td><td>${esc(u.email)}</td><td>${esc(u.phone || '')}</td><td>${esc(u.location || '')}</td><td>${u.posts}</td><td>${fmt(u.date)}</td>`, 'id');
  T.subscribers = el => listTab(el, 'subscribers', 'Newsletter subscribers', ['Email', 'Subscribed'], s => `<td>${esc(s.email)}</td><td>${fmt(s.date)}</td>`, 'email', l => l.length ? '<p><button class="btn ghost sm" type="button" id="copyEmails"><i class="fa-regular fa-copy"></i> Copy all emails</button></p>' : '');
  T.messages = async el => {
    const render = async () => {
      const list = await get('/messages');
      el.innerHTML = box(`<h2>Contact messages (${list.length})</h2>` + (list.map(m => `<div class="msg"><div class="split"><div><strong>${esc(m.name)}</strong> <small>${esc(m.email)}, ${fmt(m.date)}</small></div><button class="btn danger" type="button" data-del="${esc(m.id)}">Delete</button></div><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.message)}</p></div>`).join('') || '<p class="empty">No messages yet.</p>'));
      el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => { if (!confirm('Delete this message?')) return; try { await act('/messages/' + b.dataset.del, 'DELETE'); render(); } catch (err) { toast(err.message, true); } }));
    };
    await render();
  };

  T.settings = async el => {
    const s = await api('/api/settings'), a = s.author || {}, so = s.social || {};
    const FIELDS = [
      { k: 'name', l: 'Your name' }, { k: 'role', l: 'Role' }, { k: 'tagline', l: 'Tagline', full: true }, { k: 'location', l: 'Location' }, { k: 'email', l: 'Email', t: 'email' }, { k: 'phone', l: 'Phone' }, { k: 'whatsapp', l: 'WhatsApp number', h: 'Digits with country code, like 8801XXXXXXXXX' },
      { k: 'github', l: 'GitHub link', t: 'url' }, { k: 'linkedin', l: 'LinkedIn link', t: 'url' }, { k: 'facebook', l: 'Facebook link', t: 'url' }, { k: 'instagram', l: 'Instagram link', t: 'url' }, { k: 'x', l: 'X link', t: 'url' }, { k: 'youtube', l: 'YouTube link', t: 'url' }, { k: 'portfolio', l: 'Portfolio website', t: 'url' },
      { k: 'about', t: 'textarea', l: 'About text (blank line between paragraphs)', rows: 200 }, { k: 'facts', t: 'textarea', l: 'Quick facts (one per line, like "Education: Computer Science")', rows: 150 }, { k: 'journey', t: 'textarea', l: 'Journey timeline (one per line, like "2024: Became Media Secretary")', rows: 150 }
    ];
    const v = Object.assign({}, a, so, { about: (s.about || []).join('\n\n'), facts: (s.facts || []).map(f => f.label + ': ' + f.value).join('\n'), journey: (s.journey || []).map(j => j.year + ': ' + j.text).join('\n') });
    el.innerHTML = box('<h2>Site settings</h2><p class="note" style="margin-bottom:1rem">These details appear on the About page, the Contact page, the footer and the best developer card. Links you leave empty are hidden.</p><form id="setForm" novalidate>' + formHtml(FIELDS, v) + '<div class="form-actions"><button class="btn" type="submit">Save settings</button></div></form>') +
      box('<h2>Admin password</h2><form id="pwForm" novalidate><div class="fgrid"><div class="field"><label for="pwc">Current password</label><input id="pwc" type="password" autocomplete="current-password"></div><div class="field"><label for="pwn">New password</label><input id="pwn" type="password" autocomplete="new-password" placeholder="at least 8 characters"></div></div><div class="form-actions"><button class="btn" type="submit">Change password</button></div></form>');
    const lines = t => t.split(/\r?\n/).map(x => x.trim()).filter(Boolean), pair = l => { const i = l.indexOf(':'); return i < 1 ? null : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; };
    $('#setForm').addEventListener('submit', async e => {
      e.preventDefault();
      const o = readForm(e.target, FIELDS);
      const body = {
        author: { name: o.name, role: o.role, tagline: o.tagline, location: o.location, email: o.email, phone: o.phone, whatsapp: o.whatsapp },
        social: { github: o.github, linkedin: o.linkedin, facebook: o.facebook, instagram: o.instagram, x: o.x, youtube: o.youtube, portfolio: o.portfolio },
        about: o.about.split(/\n{2,}/).map(x => x.trim()).filter(Boolean),
        facts: lines(o.facts).map(pair).filter(Boolean).map(p => ({ label: p[0], value: p[1] })),
        journey: lines(o.journey).map(pair).filter(Boolean).map(p => ({ year: p[0], text: p[1] }))
      };
      try { toast((await act('/settings', 'PUT', body)).message); } catch (err) { toast(err.message, true); }
    });
    $('#pwForm').addEventListener('submit', async e => {
      e.preventDefault();
      try { toast((await act('/password', 'POST', { current: $('#pwc').value, next: $('#pwn').value })).message); e.target.reset(); } catch (err) { toast(err.message, true); }
    });
  };

  /* ----- shell ----- */
  async function show(tab, arg) {
    current = tab;
    const main = $('#adminContent');
    document.querySelectorAll('#adminNav button').forEach(b => b.classList.toggle('on', b.dataset.tab === (tab === 'new-post' || tab === 'edit-post' ? 'posts' : tab)));
    main.innerHTML = '<p class="empty">Loading...</p>';
    try {
      if (tab === 'new-post') await postEditor(main, null);
      else if (tab === 'edit-post') await postEditor(main, arg);
      else await T[tab](main);
    } catch (err) { if (/sign in/i.test(err.message)) { signedOut(); } else main.innerHTML = `<div class="admin-box"><p class="form-msg bad">${esc(err.message)}</p></div>`; }
    scrollTo(0, 0);
  }

  function signedOut() {
    token = ''; try { sessionStorage.removeItem('dm-admin'); } catch (e) { /* ignore */ }
    $('#login').hidden = false; $('#panel').hidden = true; $('#adminLogout').hidden = true;
  }
  async function enter() {
    try { await get('/overview'); } catch (e) { signedOut(); return; }
    $('#login').hidden = true; $('#panel').hidden = false; $('#adminLogout').hidden = false;
    $('#adminNav').innerHTML = TABS.map(t => `<button type="button" data-tab="${t[0]}"><i class="fa-solid ${t[2]}"></i><span>${t[1]}</span></button>`).join('');
    show(current);
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('#loginMsg'); msg.className = 'form-msg';
    try {
      token = (await send('/api/admin/login', { password: $('#pw').value })).token;
      try { sessionStorage.setItem('dm-admin', token); } catch (x) { /* ignore */ }
      $('#pw').value = ''; msg.textContent = ''; enter();
    } catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; }
  });
  $('#adminNav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.tab); });
  $('#adminLogout').addEventListener('click', async () => { try { await act('/logout', 'POST'); } catch (e) { /* ignore */ } signedOut(); });

  if (token) enter(); else signedOut();
})();
