/* Shared post form: used by the public "Write a post" page and by the admin panel. */
(function () {
  'use strict';
  const { esc, ICONS, api, send } = window.DM;
  let uid = 0;

  window.DM.iconGrid = function (name, selected, prefix) {
    const list = ICONS.slice(); if (selected && !list.includes(selected)) list.unshift(selected);
    return `<div class="icon-grid" role="radiogroup">${list.map((ic, i) => `<label class="ic-opt" title="${esc(ic.replace(/^fa-\w+ fa-/, ''))}"><input type="radio" name="${name}" value="${esc(ic)}" ${ic === selected ? 'checked' : ''} aria-label="${esc(ic.replace(/^fa-\w+ fa-/, ''))}"><span><i class="${esc(ic)}"></i></span></label>`).join('')}</div>`;
  };

  function shrink(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('"' + file.name + '" is not an image the browser can read.')); };
      img.src = url;
    });
  }

  window.DM.postForm = function (root, opts) {
    const id = 'pf' + (++uid), post = opts.post || {}, admin = !!opts.admin;
    let images = (post.images || []).slice(), visual = images.length ? 'images' : 'icon';
    const headers = () => (opts.headers ? opts.headers() : {});
    root.innerHTML = `<form class="pf admin-box" novalidate>
      <div class="field"><label for="${id}t">Title</label><input id="${id}t" name="title" maxlength="140" required value="${esc(post.title || '')}"></div>
      <div class="fgrid">
        <div class="field"><label for="${id}ty">Type</label><select id="${id}ty" name="type"><option value="article">Article</option><option value="guide">Guide or tutorial</option></select></div>
        <div class="field"><label for="${id}c">Category</label><select id="${id}c" name="category">${opts.categories.map(c => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="${id}e">Short summary</label><input id="${id}e" name="excerpt" maxlength="300" required value="${esc(post.excerpt || '')}"></div>
      <div class="field"><label for="${id}b">Body</label><textarea id="${id}b" name="body" style="min-height:240px" required>${esc((post.body || []).join('\n\n'))}</textarea><small>Separate paragraphs with a blank line. Start a line with "# " to make a heading.</small></div>
      <fieldset class="vis"><legend>Post visual (required)</legend>
        <div class="seg">
          <label class="seg-opt"><input type="radio" name="visual" value="icon"><span><i class="fa-solid fa-icons"></i> Use an icon</span></label>
          <label class="seg-opt"><input type="radio" name="visual" value="images"><span><i class="fa-regular fa-image"></i> Upload one or more images</span></label>
        </div>
        <div class="pane" data-pane="icon"><p class="note">Pick the icon shown next to your post.</p>${window.DM.iconGrid('icon', post.icon || '')}</div>
        <div class="pane" data-pane="images"><label class="drop" for="${id}f"><i class="fa-solid fa-cloud-arrow-up"></i><span>Choose images <small>JPG, PNG or WebP, up to 6. The first one is the cover.</small></span></label><input id="${id}f" class="sr" type="file" accept="image/*" multiple><div class="thumbs"></div></div>
      </fieldset>
      ${admin ? `<div class="fgrid"><div class="field"><label for="${id}a">Author name</label><input id="${id}a" name="author" maxlength="80" value="${esc(post.author || '')}"></div><div class="field"><label for="${id}s">Status</label><select id="${id}s" name="status"><option value="published">Published</option><option value="draft">Draft (hidden)</option></select></div></div>
      <label class="check"><input type="checkbox" name="featured" ${post.featured ? 'checked' : ''}> Feature this post on the home page</label>` : ''}
      <div class="form-actions"><button class="btn" type="submit">${esc(opts.submitLabel || 'Publish')}</button>${opts.onCancel ? '<button class="btn ghost" type="button" data-cancel>Cancel</button>' : ''}</div>
      <p class="form-msg" role="alert" aria-live="polite"></p>
    </form>`;
    const f = root.querySelector('form'), msg = root.querySelector('.form-msg'), thumbs = root.querySelector('.thumbs');
    if (post.type) f.type.value = post.type; if (post.category) f.category.value = post.category; if (admin && post.status) f.status.value = post.status;
    const paint = () => {
      f.visual.value = visual;
      root.querySelectorAll('.pane').forEach(p => { p.hidden = p.dataset.pane !== visual; });
      thumbs.innerHTML = images.map((u, i) => `<div class="th"><img src="${esc(u)}" alt=""><button type="button" data-rm="${i}" aria-label="Remove image ${i + 1}"><i class="fa-solid fa-xmark"></i></button>${i === 0 ? '<span>Cover</span>' : ''}</div>`).join('');
    };
    paint();
    f.querySelectorAll('input[name=visual]').forEach(r => r.addEventListener('change', () => { visual = r.value; paint(); }));
    thumbs.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { images.splice(+b.dataset.rm, 1); paint(); } });
    const cancel = root.querySelector('[data-cancel]'); if (cancel) cancel.addEventListener('click', opts.onCancel);

    f.querySelector('input[type=file]').addEventListener('change', async e => {
      const files = [...e.target.files]; e.target.value = '';
      for (const file of files) {
        if (images.length >= 6) { msg.className = 'form-msg bad'; msg.textContent = 'You can add up to 6 images.'; break; }
        msg.className = 'form-msg'; msg.textContent = 'Uploading ' + file.name + '...';
        try {
          const data = await shrink(file, 1400);
          const r = await send('/api/upload', { data }, headers());
          images.push(r.url); paint(); msg.textContent = '';
        } catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; }
      }
    });

    f.addEventListener('submit', async e => {
      e.preventDefault();
      const checked = f.querySelector('input[name=icon]:checked');
      const payload = { title: f.title.value, type: f.type.value, category: f.category.value, excerpt: f.excerpt.value, body: f.body.value, visual, icon: checked ? checked.value : '', images };
      if (admin) { payload.author = f.author.value; payload.status = f.status.value; payload.featured = f.featured.checked; }
      if (visual === 'icon' && !payload.icon) { msg.className = 'form-msg bad'; msg.textContent = 'Choose an icon, or switch to uploading images.'; return; }
      if (visual === 'images' && !images.length) { msg.className = 'form-msg bad'; msg.textContent = 'Upload at least one image, or switch to an icon.'; return; }
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true; msg.className = 'form-msg'; msg.textContent = 'Saving...';
      try { await opts.onSubmit(payload); msg.textContent = ''; } catch (err) { msg.className = 'form-msg bad'; msg.textContent = err.message; }
      btn.disabled = false;
    });
  };
})();
