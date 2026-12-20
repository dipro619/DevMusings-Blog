/* Adds a show/hide (eye) button to every password field, including fields created later. */
(function () {
  'use strict';

  var EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19c-6.4 0-10-7-10-7a18.7 18.7 0 0 1 4.1-5.1M9.9 4.2A10.2 10.2 0 0 1 12 4c6.4 0 10 7 10 7a18.6 18.6 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M1 1l22 22"/></svg>';

  var CSS = '.pw-wrap{position:relative;display:block}' +
    '.pw-wrap input{padding-right:2.9rem}' +
    '.pw-eye{position:absolute;top:50%;right:.35rem;transform:translateY(-50%);width:36px;height:36px;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--muted,#566074);cursor:pointer;transition:color .2s,background-color .2s}' +
    '.pw-eye:hover{color:var(--blue,#2457d6);background:var(--soft,#e8eefc)}' +
    '.pw-eye:focus-visible{outline:3px solid var(--blue,#2457d6);outline-offset:1px}' +
    '.pw-eye[aria-pressed="true"]{color:var(--blue,#2457d6)}' +
    'input::-ms-reveal,input::-ms-clear{display:none}';

  function paint(btn, shown) {
    btn.innerHTML = shown ? EYE_OFF : EYE;
    btn.setAttribute('aria-pressed', shown ? 'true' : 'false');
    btn.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
    btn.title = shown ? 'Hide password' : 'Show password';
  }

  function add(input) {
    if (input.dataset.eye) return;
    input.dataset.eye = '1';
    var wrap = document.createElement('span');
    wrap.className = 'pw-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-eye';
    wrap.appendChild(btn);
    paint(btn, false);

    btn.addEventListener('click', function () {
      var show = input.type === 'password', start = input.selectionStart, end = input.selectionEnd;
      input.type = show ? 'text' : 'password';
      paint(btn, show);
      input.focus();
      try { input.setSelectionRange(start, end); } catch (e) { /* not supported */ }
    });
  }

  function scan() {
    document.querySelectorAll('input[type="password"]').forEach(add);
  }

  function init() {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    scan();

    // fields that are created later (for example the admin settings tab)
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; scan(); });
    }).observe(document.documentElement, { childList: true, subtree: true });

    // hide the password again when a form is reset
    document.addEventListener('reset', function (e) {
      e.target.querySelectorAll('input[data-eye]').forEach(function (input) {
        if (input.type === 'password') return;
        input.type = 'password';
        var btn = input.parentNode.querySelector('.pw-eye');
        if (btn) paint(btn, false);
      });
    }, true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();