/* ================= Carty — football card binder ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const wait = ms => new Promise(r => setTimeout(r, ms));
const icon = (id, cls = '') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
const ball = (cls = '') => `<svg class="${cls}" viewBox="0 0 32 32"><use href="#logo"/></svg>`;
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const SLOTS = 9;
const RARITIES = [
  { id: 'base', label: 'Normal', color: '#cfd8d3' },
  { id: 'common', label: 'Common', color: '#b7c5bd' },
  { id: 'rare', label: 'Rare', color: '#3cc46a' },
  { id: 'uncommon', label: 'Uncommon', color: '#65b7ff' },
  { id: 'super', label: 'Super Rare', color: '#9670ff' },
  { id: 'holo', label: 'Holo', color: '#5ee7ff' },
  { id: 'gold', label: 'Gold', color: '#f4c542' },
  { id: 'legend', label: 'Legend', color: '#ff8c42' },
  { id: 'one', label: '1 of 1', color: '#a98bff' },
  { id: 'other', label: 'Other', color: '#ff6b91' },
];
const COVERS = ['night', 'pitch', 'violet', 'chalk', 'gold'];
const AVATAR_OPTIONS = [
  { id: 'ronaldo', label: 'Cristiano Ronaldo', src: 'avatar-ronaldo.png' },
  { id: 'messi', label: 'Lionel Messi', src: 'avatar-messi.png' },
  { id: 'mbappe', label: 'Kylian Mbappé', src: 'avatar-mbappe.png' },
  { id: 'neymar', label: 'Neymar Jr.', src: 'avatar-neymar.png' },
];
const rarityLabel = id => (RARITIES.find(r => r.id === id) || RARITIES[0]).label;

const S = {
  user: null, binders: [], cards: [],
  tab: 'library', binderId: null, page: 0, flipping: false,
  arrange: null, highlight: null, search: '',
  scanTarget: null,
  scan: { mode: 'camera', auto: true },
};

const binder = id => S.binders.find(b => b.id === (id ?? S.binderId));
const cardInBinder = (c, id) => (c.binderIds || [c.binderId]).includes(id);
const slotInBinder = (c, id) => c.binderSlots?.[id] ?? c.slot ?? 0;
const cardsIn = id => S.cards.filter(c => cardInBinder(c, id));
function innerPages(b) {
  const max = cardsIn(b.id).reduce((m, c) => Math.max(m, slotInBinder(c, b.id)), -1);
  return Math.max(2, Math.floor(max / SLOTS) + 2); // always a spare empty page at the end
}
function firstEmptySlot(binderId) {
  const used = new Set(cardsIn(binderId).map(c => slotInBinder(c, binderId)));
  let i = 0; while (used.has(i)) i++; return i;
}
async function saveCard(c) { await DB.put('cards', c); const i = S.cards.findIndex(x => x.id === c.id); i >= 0 ? (S.cards[i] = c) : S.cards.push(c); }
async function saveBinder(b) { await DB.put('binders', b); const i = S.binders.findIndex(x => x.id === b.id); i >= 0 ? (S.binders[i] = b) : S.binders.push(b); }

/* ---------------- UI helpers ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.innerHTML = icon('i-check') + `<span>${esc(msg)}</span>`;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.btn, .chip, .option');
  if (!b) return;
  const r = b.getBoundingClientRect();
  const s = document.createElement('span');
  const size = Math.max(r.width, r.height) / 2;
  s.className = 'ripple';
  s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  b.appendChild(s);
  setTimeout(() => s.remove(), 650);
});

let sheetTimer;
function openSheet(html, { onClose } = {}) {
  clearTimeout(sheetTimer);
  const root = $('#sheet-root');
  root.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grabber"></div><div class="sheet-body">${html}</div></div>`;
  root.classList.add('open');
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('show')));
  $('.scrim', root).addEventListener('click', () => closeSheet());
  S.onSheetClose = onClose;
  // drag the grabber down to dismiss
  const sheet = $('.sheet', root);
  let y0 = null;
  sheet.addEventListener('pointerdown', e => { if (e.target.closest('.grabber') || (sheet.scrollTop <= 0 && e.clientY - sheet.getBoundingClientRect().top < 40)) { y0 = e.clientY; sheet.style.transition = 'none'; sheet.setPointerCapture(e.pointerId); } });
  sheet.addEventListener('pointermove', e => { if (y0 == null) return; const dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
  sheet.addEventListener('pointerup', e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 110) closeSheet(); });
  return $('.sheet-body', root);
}
function closeSheet() {
  const root = $('#sheet-root');
  if (!root.classList.contains('open')) return;
  root.classList.remove('show');
  const cb = S.onSheetClose; S.onSheetClose = null; cb?.();
  sheetTimer = setTimeout(() => { root.classList.remove('open'); root.innerHTML = ''; }, 380);
}
function confirmSheet({ title, text, ok = 'Confirm', danger = false }) {
  return new Promise(resolve => {
    let answered = false;
    const body = openSheet(`<h3>${esc(title)}</h3><p class="sub">${esc(text)}</p>
      <div class="sheet-actions two"><button class="btn ghost" data-r="0">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${esc(ok)}</button></div>`,
      { onClose: () => { if (!answered) resolve(false); } });
    $$('[data-r]', body).forEach(b => b.addEventListener('click', () => { answered = true; resolve(b.dataset.r === '1'); closeSheet(); }));
  });
}

function countUp(root) {
  $$('[data-count]', root).forEach(el => {
    const to = +el.dataset.count; const t0 = performance.now(); const dur = 900;
    const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

/* ================= Boot / splash / auth ================= */
async function boot() {
  const minSplash = wait(4300);
  setTimeout(() => Stadium.burst(46), 2050);
  let bootError = '';
  try {
    const u = await CartyCloud.currentUser();
    if (u) await loadUser(u);
  } catch (e) { console.error(e); bootError = 'Could not connect to your cloud collection. Check the Supabase setup and internet connection.'; }
  await minSplash;
  $('#splash').classList.add('out');
  setTimeout(() => $('#splash').remove(), 800);
  S.user ? showApp() : showAuth();
  if (bootError) $('#authError').textContent = bootError;
}

async function loadUser(u) {
  S.user = { id: u.id, email: u.email, name: u.user_metadata?.name || u.email, avatar: u.user_metadata?.avatar || '', createdAt: Date.parse(u.created_at) || Date.now() };
  S.binders = (await DB.byUser('binders')).sort((a, b) => a.createdAt - b.createdAt);
  S.cards = await DB.byUser('cards');
  if (!S.binders.length && !S.cards.length) {
    const legacy = await CartyCloud.readLegacyLocal(S.user.email);
    if (legacy?.binders.length || legacy?.cards.length) {
      for (const b of legacy.binders) await DB.put('binders', b);
      for (const c of legacy.cards) await DB.put('cards', c);
      S.binders = (await DB.byUser('binders')).sort((a, b) => a.createdAt - b.createdAt);
      S.cards = await DB.byUser('cards');
      S.migratedLegacy = legacy.cards.length;
    }
  }
  if (!S.binders.length) {
    const b = { id: uid(), userId: S.user.id, name: 'My Collection', cover: 'night', createdAt: Date.now() };
    await saveBinder(b);
  }
}

let authMode = 'signin';
function setAuthMode(m) {
  authMode = m;
  const card = $('.auth-card');
  card.classList.toggle('signup', m === 'signup');
  $('.seg').classList.toggle('right', m === 'signup');
  $$('.seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#authTitle').textContent = m === 'signup' ? 'Start your binder' : 'Welcome back';
  $('#authSub').textContent = m === 'signup' ? 'Make an account — it takes 10 seconds.' : 'Your whole collection, in your pocket.';
  $('#authSubmit').textContent = m === 'signup' ? 'Create account' : 'Sign in';
  $('[name=password]').autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  $('#authError').textContent = '';
}
function showAuth() {
  $('#auth').hidden = false;
  $('#app').hidden = true;
  setAuthMode(authMode);
}
$$('.seg button').forEach(b => b.addEventListener('click', () => setAuthMode(b.dataset.mode)));
$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const name = f.name.value.trim();
  const email = f.email.value.trim().toLowerCase();
  const password = f.password.value;
  const err = $('#authError');
  const fail = msg => { err.textContent = msg; const c = $('.auth-card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); };
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail('Enter a valid email address.');
  if (password.length < 6) return fail('Password needs at least 6 characters.');
  const btn = $('#authSubmit'); btn.disabled = true;
  try {
    if (authMode === 'signup') {
      if (!name) return fail('Tell us your name.');
      const { data, error } = await CartyCloud.signUp(email, password, name);
      if (error) throw error;
      if (!data.session) {
        err.textContent = 'Check your email to confirm your account, then sign in here.';
        return;
      }
      await loadUser(data.user);
    } else {
      const { data, error } = await CartyCloud.signIn(email, password);
      if (error) return fail(error.message.includes('Invalid login credentials') ? 'Email or password is not right.' : error.message);
      await loadUser(data.user);
    }
    f.reset();
    $('#auth').hidden = true;
    showApp(true);
  } catch (ex) {
    console.error(ex); fail(ex.message || 'Something went wrong. Try again.');
  } finally { btn.disabled = false; }
});

function showApp(welcome) {
  $('#auth').hidden = true;
  $('#app').hidden = false;
  renderTopAvatar();
  S.tab = null;
  setTab('library');
  if (S.migratedLegacy) {
    const count = S.migratedLegacy; S.migratedLegacy = 0;
    toast(`Imported ${count} card${count === 1 ? '' : 's'} from this device`);
  } else if (welcome) toast(`Welcome, ${S.user.name.split(' ')[0]}!`);
}

function renderTopAvatar() {
  const button = $('#topAvatar');
  const option = AVATAR_OPTIONS.find(item => item.src === S.user?.avatar);
  button.innerHTML = option ? `<img src="${option.src}" alt="">` : esc((S.user?.name || S.user?.email || 'A')[0].toUpperCase());
}

/* ================= Tabs ================= */
const TAB_ORDER = ['library', 'scan', 'account'];
function setTab(t) {
  const prev = S.tab;
  if (prev === 'scan' && t !== 'scan') stopCamera();
  S.tab = t;
  $('.tabbar').dataset.on = t;
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  const dir = prev ? Math.sign(TAB_ORDER.indexOf(t) - TAB_ORDER.indexOf(prev)) : 0;
  $$('.view').forEach(v => {
    const on = v.id === 'view-' + t;
    v.style.setProperty('--from', (on ? dir * 40 : -dir * 40) + 'px');
    v.classList.toggle('active', on);
  });
  if (t === 'library') renderLibrary();
  if (t === 'scan') { if (S.scan.mode === 'camera') renderScan(); }
  if (t === 'account') renderAccount();
}
$$('.tab').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.tab === S.tab && S.tab === 'library' && S.binderId) { S.binderId = null; S.arrange = null; renderLibrary(); return; }
  setTab(b.dataset.tab);
}));

/* ---------- global click actions ---------- */
const actions = {};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (fn) fn(el, e);
});
actions['go-library'] = () => { S.binderId = null; S.arrange = null; setTab('library'); };
actions['go-account'] = () => setTab('account');

/* ================= Library ================= */
function renderLibrary() {
  const v = $('#view-library');
  if (S.binderId && binder()) return renderBook(v);
  S.binderId = null;
  const total = S.cards.length;
  v.innerHTML = `<div class="view-inner">
    <div class="lib-head">
      <div><p class="eyebrow">Your library</p><h1>Binders</h1></div>
      <div class="count-chip"><b>${total}</b> card${total === 1 ? '' : 's'}</div>
    </div>
    <label class="search">${icon('i-search')}<input id="searchInput" type="search" placeholder="Search players, teams, sets…" value="${esc(S.search)}" autocomplete="off"></label>
    <div id="libBody"></div>
  </div>`;
  const input = $('#searchInput', v);
  input.addEventListener('input', () => { S.search = input.value; renderLibBody(); });
  renderLibBody();
}

function renderLibBody() {
  const body = $('#libBody');
  if (!body) return;
  const q = S.search.trim().toLowerCase();
  if (q) {
    const hits = S.cards.filter(c => [c.name, c.team, c.set, c.season, c.number, rarityLabel(c.rarity)].some(f => String(f || '').toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    body.innerHTML = hits.length
      ? `<h3 class="section-title">${hits.length} result${hits.length === 1 ? '' : 's'}</h3><div class="results">${hits.map((c, i) => `
          <button class="result-item" style="--i:${i}" data-action="open-card" data-id="${c.id}">
            <div class="thumb"><img src="${c.image}" alt="" loading="lazy"></div>
            <b>${esc(c.name)}</b><small>${esc(c.team || (c.binderIds || [c.binderId]).map(id => binder(id)?.name).filter(Boolean).join(', ') || '')}</small>
          </button>`).join('')}</div>`
      : `<div class="empty-state">${ball()}<p>No cards match “${esc(S.search)}”.</p></div>`;
    return;
  }
  body.innerHTML = `<div class="shelf">${S.binders.map((b, i) => {
    const cs = cardsIn(b.id).sort((a, c) => c.createdAt - a.createdAt).slice(0, 3);
    return `<button class="binder-tile" style="--i:${i}" data-action="open-binder" data-id="${b.id}">
      <div class="binder-peek">${cs.map(c => `<img src="${c.image}" alt="">`).join('')}</div>
      <div class="binder-3d cv-${b.cover}"><div class="spine"></div>
        <div class="cover-face">${ball('emblem')}<b>${esc(b.name)}</b><small>${cardsIn(b.id).length} cards</small></div>
      </div>
    </button>`;
  }).join('')}
    <button class="binder-tile new-binder" style="--i:${S.binders.length}" data-action="new-binder">
      <div class="binder-3d"><span class="plus">${icon('i-plus')}</span><span class="lbl">New binder</span></div>
    </button>
  </div>`;
}

actions['open-binder'] = el => {
  S.binderId = el.dataset.id; S.page = 0; S.arrange = null;
  renderLibrary();
  setTimeout(() => { if (S.binderId === el.dataset.id && S.page === 0) flip(1); }, 650);
};
actions['open-card'] = el => openCard(el.dataset.id);

function binderFormHTML(b = {}) {
  const cover = b.cover || 'violet';
  return `<div class="field"><input name="bname" maxlength="40" placeholder=" " value="${esc(b.name || '')}"><label>Binder name</label></div>
    <p class="chip-label">Cover</p>
    <div class="cover-picker">${COVERS.map(c => `<button type="button" class="cover-swatch cv-${c} ${c === cover ? 'on' : ''}" data-cover="${c}" aria-label="${c} cover"></button>`).join('')}</div>`;
}
function wireCoverPicker(root) {
  $$('.cover-swatch', root).forEach(s => s.addEventListener('click', () => { $$('.cover-swatch', root).forEach(x => x.classList.remove('on')); s.classList.add('on'); }));
}
actions['new-binder'] = () => {
  const body = openSheet(`<h3>New binder</h3><p class="sub">Group cards however you like — by club, league, season…</p>
    ${binderFormHTML()}<div class="sheet-actions"><button class="btn primary wide" id="mkBinder">Create binder</button></div>`);
  wireCoverPicker(body);
  setTimeout(() => $('[name=bname]', body)?.focus(), 400);
  $('#mkBinder', body).addEventListener('click', async () => {
    const name = $('[name=bname]', body).value.trim() || 'New binder';
    const b = { id: uid(), userId: S.user.id, name, cover: $('.cover-swatch.on', body).dataset.cover, createdAt: Date.now() };
    await saveBinder(b);
    closeSheet();
    toast(`“${name}” created`);
    renderLibrary();
  });
};

/* ---------------- The book ---------------- */
function renderBook(v) {
  const b = binder();
  const P = innerPages(b);
  S.page = Math.max(0, Math.min(S.page, P));
  v.innerHTML = `<div class="view-inner">
    <div class="book-bar">
      <button class="icon-btn" data-action="close-binder" aria-label="Back to binders">${icon('i-back')}</button>
      <div class="book-title"><b>${esc(b.name)}</b><small id="pageLabel"></small></div>
      <button class="icon-btn ${S.arrange ? 'on' : ''}" data-action="toggle-arrange" aria-label="Arrange cards" title="Arrange">${icon('i-move')}</button>
      <button class="icon-btn" data-action="binder-menu" aria-label="Binder options">${icon('i-more')}</button>
    </div>
    <div class="book-stage" id="bookStage">
      <div class="book ${S.arrange ? 'arranging' : ''}" id="book"><div class="rings"><i></i><i></i><i></i><i></i></div></div>
    </div>
    <p class="arrange-tip" id="arrangeTip"></p>
    <div class="book-nav">
      <button class="icon-btn" data-action="flip-prev" aria-label="Previous page">${icon('i-back')}</button>
      <div class="dots" id="dots"></div>
      <button class="icon-btn" data-action="flip-next" aria-label="Next page">${icon('i-next')}</button>
    </div>
  </div>`;
  const book = $('#book', v);
  const leaf = makeLeaf(S.page); leaf.classList.add('current');
  book.appendChild(leaf);
  wireSwipe($('#bookStage', v));
  updateBookUI();
  if (S.highlight) setTimeout(() => { S.highlight = null; }, 3000);
}

function makeLeaf(i) {
  const b = binder();
  const leaf = document.createElement('div');
  leaf.className = 'leaf';
  leaf.dataset.index = i;
  if (i === 0) {
    const n = cardsIn(b.id).length;
    leaf.innerHTML = `<div class="face front cv-${b.cover}"><div class="cover-page" data-action="flip-next">
        <span class="emblem">${ball()}</span><h2>${esc(b.name)}</h2><p>${n} card${n === 1 ? '' : 's'}</p>
        <span class="open-hint">Open →</span></div></div><div class="face back cover-back"></div>`;
  } else {
    leaf.innerHTML = `<div class="face front">${pageHTML(b, i)}</div><div class="face back"></div>`;
  }
  return leaf;
}

function pageHTML(b, i) {
  const start = (i - 1) * SLOTS;
  const bySlot = new Map(cardsIn(b.id).map(c => [slotInBinder(c, b.id), c]));
  let html = '';
  for (let s = start; s < start + SLOTS; s++) {
    const c = bySlot.get(s);
    if (c) {
      const lifted = S.arrange?.selected === c.id ? 'lifted' : '';
      const pulse = S.highlight === c.id ? 'pulse' : '';
      html += `<button class="pocket filled r-${c.rarity || 'base'} ${c.landscape ? 'landscape' : ''} ${lifted} ${pulse}" data-action="pocket" data-slot="${s}" data-id="${c.id}" aria-label="${esc(c.name)}"><img src="${c.image}" alt="" draggable="false"></button>`;
    } else {
      html += `<button class="pocket empty" data-action="pocket" data-slot="${s}" aria-label="Empty pocket">${icon('i-plus')}</button>`;
    }
  }
  return `<div class="paper"><div class="pockets">${html}</div><span class="page-label">${esc(b.name)}</span><span class="page-num">${i}</span></div>`;
}

function refreshCurrentLeaf() {
  const cur = $('#book .leaf.current');
  if (!cur) return;
  const i = +cur.dataset.index;
  if (i > 0) $('.face.front', cur).innerHTML = pageHTML(binder(), i);
}

function updateBookUI() {
  const b = binder(); if (!b) return;
  const P = innerPages(b);
  $('#pageLabel').innerHTML = `<span>${S.page === 0 ? 'Cover' : `Page ${S.page} of ${P}`}</span>`;
  const dots = $('#dots');
  const show = Math.min(P + 1, 11);
  const offset = Math.max(0, Math.min(S.page - 5, P + 1 - show));
  dots.innerHTML = Array.from({ length: show }, (_, k) => {
    const idx = k + offset;
    return `<i class="${idx === S.page ? 'on' : ''} ${idx === 0 ? 'cover' : ''}"></i>`;
  }).join('');
  $('[data-action=flip-prev]').disabled = S.page === 0;
  $('[data-action=flip-next]').disabled = S.page >= P;
  $('#book').classList.toggle('at-cover', S.page === 0);
  $('#arrangeTip').textContent = S.arrange
    ? (S.arrange.selected ? 'Now tap any pocket to move it there — flip pages if you need.' : 'Tap a card to pick it up.')
    : '';
}

function flip(dir) {
  const b = binder(); if (!b || S.flipping) return;
  const book = $('#book');
  const P = innerPages(b);
  const n = S.page + dir;
  if (n < 0 || n > P) {
    book.classList.remove('nudge-l', 'nudge-r'); void book.offsetWidth;
    book.classList.add(dir < 0 ? 'nudge-l' : 'nudge-r');
    return;
  }
  const cur = $('.leaf.current', book);
  S.flipping = true;
  const finish = () => { S.flipping = false; };
  if (dir > 0) {
    const next = makeLeaf(n);
    book.insertBefore(next, cur);
    cur.classList.add('turn-fwd');
    cur.addEventListener('animationend', function h(e) {
      if (e.target !== cur) return;
      cur.removeEventListener('animationend', h);
      cur.remove(); next.classList.add('current'); finish();
    });
  } else {
    const prev = makeLeaf(n);
    prev.classList.add('turn-back');
    book.appendChild(prev);
    prev.addEventListener('animationend', function h(e) {
      if (e.target !== prev) return;
      prev.removeEventListener('animationend', h);
      cur.remove(); prev.classList.remove('turn-back'); prev.classList.add('current'); finish();
    });
  }
  S.page = n;
  updateBookUI();
  if (navigator.vibrate) navigator.vibrate(8);
}
actions['flip-next'] = () => flip(1);
actions['flip-prev'] = () => flip(-1);
actions['close-binder'] = () => { S.binderId = null; S.arrange = null; renderLibrary(); };
document.addEventListener('keydown', e => {
  if (S.tab !== 'library' || !S.binderId || $('#sheet-root').classList.contains('open')) return;
  if (e.key === 'ArrowRight') flip(1);
  if (e.key === 'ArrowLeft') flip(-1);
});

let swallowClick = false;
function wireSwipe(stage) {
  let x0 = null, y0 = 0;
  stage.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
  stage.addEventListener('pointerup', e => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      swallowClick = true; setTimeout(() => (swallowClick = false), 60);
      flip(dx < 0 ? 1 : -1);
    }
  });
  stage.addEventListener('click', e => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); } }, true);
}

actions['toggle-arrange'] = el => {
  S.arrange = S.arrange ? null : { selected: null };
  el.classList.toggle('on', !!S.arrange);
  $('#book').classList.toggle('arranging', !!S.arrange);
  refreshCurrentLeaf(); updateBookUI();
  if (S.arrange) toast('Arrange mode — tap a card, then a pocket');
};

actions['pocket'] = async el => {
  if (S.flipping) return;
  const slot = +el.dataset.slot;
  const id = el.dataset.id;
  if (S.arrange) {
    const sel = S.arrange.selected;
    if (!sel) { if (id) { S.arrange.selected = id; refreshCurrentLeaf(); updateBookUI(); } return; }
    if (sel === id) { S.arrange.selected = null; refreshCurrentLeaf(); updateBookUI(); return; }
    const moving = S.cards.find(c => c.id === sel);
    const other = id ? S.cards.find(c => c.id === id) : null;
    const from = slotInBinder(moving, S.binderId);
    moving.binderSlots ||= {}; moving.binderSlots[S.binderId] = slot; await saveCard(moving);
    if (other) { other.binderSlots ||= {}; other.binderSlots[S.binderId] = from; await saveCard(other); }
    S.arrange.selected = null; S.highlight = moving.id;
    refreshCurrentLeaf(); updateBookUI();
    setTimeout(() => { S.highlight = null; }, 1500);
    return;
  }
  if (id) return openCard(id);
  const body = openSheet(`<h3>Empty pocket</h3><p class="sub">Page ${Math.floor(slot / SLOTS) + 1}, pocket ${slot % SLOTS + 1}</p>
    <div class="option-list">
      <button class="option" id="optScan"><span class="ic">${icon('i-scan')}</span><span><b>Scan a card into this pocket</b><small>Use the camera</small></span></button>
      <button class="option" id="optUpload"><span class="ic">${icon('i-image')}</span><span><b>Use a photo</b><small>Pick one from your gallery</small></span></button>
    </div>`);
  const target = { binderId: S.binderId, slot };
  $('#optScan', body).addEventListener('click', () => { closeSheet(); S.scanTarget = target; resetScan(); setTab('scan'); });
  $('#optUpload', body).addEventListener('click', () => {
    closeSheet(); S.scanTarget = target; resetScan(); setTab('scan');
    setTimeout(() => $('#uploadInput')?.click(), 120);
  });
};

actions['binder-menu'] = () => {
  const b = binder();
    const n = cardsIn(b.id).length;
  const body = openSheet(`<h3>Binder settings</h3><p class="sub">${n} card${n === 1 ? '' : 's'} · created ${fmtDate(b.createdAt)}</p>
    ${binderFormHTML(b)}
    <div class="sheet-actions"><button class="btn primary wide" id="saveBinder">Save changes</button>
    <button class="btn danger wide" id="delBinder">${icon('i-trash')} Delete binder</button></div>`);
  wireCoverPicker(body);
  $('#saveBinder', body).addEventListener('click', async () => {
    b.name = $('[name=bname]', body).value.trim() || b.name;
    b.cover = $('.cover-swatch.on', body).dataset.cover;
    await saveBinder(b); closeSheet(); renderLibrary(); toast('Binder updated');
  });
  $('#delBinder', body).addEventListener('click', async () => {
    if (S.binders.length === 1) { toast('You need at least one binder'); return; }
    const ok = await confirmSheet({ title: `Delete “${b.name}”?`, text: n ? `Cards in other collections will stay there. Cards only in this collection will be deleted. This can’t be undone.` : 'This can’t be undone.', ok: 'Delete', danger: true });
    if (!ok) return;
    await DB.del('binders', b.id);
    for (const c of [...S.cards]) {
      if (!cardInBinder(c, b.id)) continue;
      c.binderIds = (c.binderIds || [c.binderId]).filter(id => id !== b.id);
      if (c.binderSlots) delete c.binderSlots[b.id];
      if (!c.binderIds.length) { await DB.del('cards', c.id); S.cards = S.cards.filter(x => x.id !== c.id); }
      else { c.binderId = c.binderIds[0]; c.slot = slotInBinder(c, c.binderId); await saveCard(c); }
    }
    S.binders = S.binders.filter(x => x.id !== b.id);
    S.binderId = null; renderLibrary(); toast('Binder deleted');
  });
};

/* ---------------- Card detail ---------------- */
function openCard(id) {
  const c = S.cards.find(x => x.id === id); if (!c) return;
  const cardBinders = (c.binderIds || [c.binderId]).map(id => binder(id)).filter(Boolean);
  const b = cardBinders[0];
  const activeBinderId = S.binderId && cardInBinder(c, S.binderId) ? S.binderId : b?.id;
  const body = openSheet(`
    <div class="card-stage" id="cardStage"><div class="card3d r-${c.rarity || 'base'} ${c.landscape ? 'landscape' : ''}" id="card3d"><img src="${c.image}" alt=""><div class="holo"></div><div class="glare"></div></div></div>
    <div class="detail-head"><h3>${esc(c.name)}</h3><p>${esc([c.team, c.season].filter(Boolean).join(' · ') || 'No team added')}</p></div>
    <div class="tags">
      <span class="tag rar">${rarityLabel(c.rarity)}</span>
      ${c.set ? `<span class="tag">${esc(c.set)}</span>` : ''}
      ${c.number ? `<span class="tag">#${esc(c.number)}</span>` : ''}
      <span class="tag">${cardBinders.map(x => esc(x.name)).join(', ')}</span>
      <span class="tag">Added ${fmtDate(c.createdAt)}</span>
    </div>
    ${c.notes ? `<div class="notes">${esc(c.notes)}</div>` : ''}
    <div class="detail-actions">
      <button class="btn ghost" id="cEdit">${icon('i-edit')} Edit</button>
      <button class="btn ghost" id="cGo">${icon('i-book')} Find</button>
      <button class="btn danger" id="cDel">${icon('i-trash')}</button>
    </div>`);
  wireTilt($('#cardStage', body), $('#card3d', body));
  $('#cEdit', body).addEventListener('click', () => editCard(c));
  $('#cGo', body).addEventListener('click', () => {
    closeSheet();
    S.search = ''; S.binderId = activeBinderId; S.page = Math.floor(slotInBinder(c, activeBinderId) / SLOTS) + 1; S.highlight = c.id; S.arrange = null;
    setTab('library'); renderLibrary();
  });
  $('#cDel', body).addEventListener('click', async () => {
    const ok = await confirmSheet({ title: `Remove ${c.name}?`, text: 'The card is deleted from your binder. This can’t be undone.', ok: 'Delete card', danger: true });
    if (!ok) return;
    await DB.del('cards', c.id);
    S.cards = S.cards.filter(x => x.id !== c.id);
    rerenderCurrent(); toast('Card deleted');
  });
}

function wireTilt(stage, card) {
  const set = (x, y) => {
    card.style.setProperty('--rx', ((0.5 - y) * 22).toFixed(2) + 'deg');
    card.style.setProperty('--ry', ((x - 0.5) * 26).toFixed(2) + 'deg');
    card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
    card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
  };
  stage.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect();
    set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
  });
  stage.addEventListener('pointerleave', () => set(0.5, 0.5));
  stage.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') set(0.5, 0.5); });
  // gentle idle sway so holo cards shimmer on their own
  let t0 = performance.now();
  const idle = t => {
    if (!card.isConnected) return;
    if (!stage.matches(':hover')) {
      const k = (t - t0) / 1000;
      set(0.5 + Math.sin(k * 0.9) * 0.18, 0.5 + Math.cos(k * 0.7) * 0.12);
    }
    requestAnimationFrame(idle);
  };
  requestAnimationFrame(idle);
}

function rerenderCurrent() {
  if (S.tab === 'library') renderLibrary();
  if (S.tab === 'account') renderAccount();
}

/* ---------------- Card form (shared by scanner + edit) ---------------- */
function cardFormHTML(c = {}, binderId) {
  const teams = [...new Set(S.cards.map(x => x.team).filter(Boolean))];
  const sets = [...new Set(S.cards.map(x => x.set).filter(Boolean))];
  const rar = c.rarity || 'base';
  const bids = c.binderIds || (c.binderId ? [c.binderId] : binderId ? [binderId] : [S.binders[0]?.id]);
  return `
    <div class="field"><input name="name" maxlength="60" placeholder=" " value="${esc(c.name)}" autocomplete="off"><label>Player name</label></div>
    <div class="field-row">
      <div class="field"><input name="team" list="dlTeams" maxlength="40" placeholder=" " value="${esc(c.team)}" autocomplete="off"><label>Team / club</label></div>
      <div class="field"><input name="season" maxlength="20" placeholder=" " value="${esc(c.season)}" autocomplete="off"><label>Season</label></div>
    </div>
    <div class="field-row">
      <div class="field"><input name="set" list="dlSets" maxlength="40" placeholder=" " value="${esc(c.set)}" autocomplete="off"><label>Set / brand</label></div>
      <div class="field"><input name="number" maxlength="12" placeholder=" " value="${esc(c.number)}" autocomplete="off"><label>Card #</label></div>
    </div>
    <datalist id="dlTeams">${teams.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <datalist id="dlSets">${sets.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <p class="chip-label">Rarity</p>
    <div class="chip-group" data-name="rarity">${RARITIES.map(r => `<button type="button" class="chip ${r.id === rar ? 'on' : ''}" data-v="${r.id}"><span class="dot" style="background:${r.color}"></span>${r.label}</button>`).join('')}</div>
    <p class="chip-label">Add to collections</p>
    <div class="collection-checks">${S.binders.map(b => `<label><input type="checkbox" name="binderIds" value="${b.id}" ${bids.includes(b.id) ? 'checked' : ''}><span>${esc(b.name)}</span></label>`).join('')}</div>
    <div class="field"><textarea name="notes" maxlength="400" placeholder=" ">${esc(c.notes)}</textarea><label>Notes (optional)</label></div>`;
}
function wireChips(root) {
  $$('.chip-group', root).forEach(g => $$('.chip', g).forEach(ch => ch.addEventListener('click', () => {
    $$('.chip', g).forEach(x => x.classList.remove('on')); ch.classList.add('on');
  })));
}
function readCardForm(root) {
  const v = n => $(`[name=${n}]`, root).value.trim();
  return { name: v('name'), team: v('team'), season: v('season'), set: v('set'), number: v('number'), notes: v('notes'), binderIds: $$('[name=binderIds]:checked', root).map(x => x.value), rarity: $('.chip-group .chip.on', root)?.dataset.v || 'base' };
}

function editCard(c) {
  const body = openSheet(`<h3>Edit card</h3><p class="sub">Update the details for this card.</p>
    <form id="editForm">${cardFormHTML(c)}<p class="form-error" id="editErr"></p>
    <button class="btn primary wide" type="submit">${icon('i-check')} Save</button></form>`);
  wireChips(body);
  $('#editForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const d = readCardForm(body);
    if (!d.name) { $('#editErr', body).textContent = 'Add the player name.'; return; }
    if (!d.binderIds.length) { $('#editErr', body).textContent = 'Choose at least one collection.'; return; }
    const oldIds = c.binderIds || [c.binderId];
    const oldSlots = c.binderSlots || { [c.binderId]: c.slot };
    const nextSlots = {};
    for (const id of d.binderIds) nextSlots[id] = oldIds.includes(id) ? (oldSlots[id] ?? c.slot) : firstEmptySlot(id);
    Object.assign(c, d);
    c.binderSlots = nextSlots; c.binderId = d.binderIds[0]; c.slot = nextSlots[c.binderId];
    await saveCard(c);
    closeSheet(); rerenderCurrent(); toast('Card saved');
  });
}

/* ================= Scanner ================= */
function resetScan() {
  stopCamera();
  S.scan = { mode: 'camera', auto: S.scan.auto ?? true };
}

function scanHeader() {
  const t = S.scanTarget;
  const chip = t && binder(t.binderId)
    ? `<span class="target-chip">→ ${esc(binder(t.binderId).name)}, page ${Math.floor(t.slot / SLOTS) + 1}<button data-action="clear-target" aria-label="Clear target">×</button></span>` : '';
  return `<div class="scan-top"><div><p class="eyebrow">Scanner</p><h1 class="page-title">Add a card</h1></div>${chip}</div>`;
}
actions['clear-target'] = el => { S.scanTarget = null; el.closest('.target-chip')?.remove(); };

function renderScan() {
  const v = $('#view-scan');
  const m = S.scan.mode;
  if (m === 'camera') {
    v.innerHTML = `<div class="view-inner">${scanHeader()}
      <div class="viewfinder" id="vf">
        <video id="vfVideo" playsinline muted autoplay></video>
        <canvas class="vf-overlay" id="vfOverlay"></canvas>
        <div class="guide" id="vfGuide"><i></i><i></i><i></i><i></i></div>
        <div class="vf-status"><span class="dot"></span><span id="vfText">Starting camera…</span></div>
        <div class="flash" id="vfFlash"></div>
        <div class="vf-error" id="vfError" hidden></div>
      </div>
      <div class="scan-controls">
        <label class="round-btn" aria-label="Upload a photo">${icon('i-image')}<input type="file" accept="image/*" id="uploadInput"></label>
        <button class="shutter" id="shutter" aria-label="Capture">
          <svg class="ring" viewBox="0 0 82 82"><circle class="bg" cx="41" cy="41" r="38" fill="none" stroke-width="3"/><circle class="fg" cx="41" cy="41" r="38" fill="none" stroke-width="4" stroke-linecap="round" id="ringFg"/></svg>
          <span class="core"></span>
        </button>
        <button class="round-btn auto ${S.scan.auto ? 'on' : ''}" id="autoBtn" aria-pressed="${S.scan.auto}">AUTO</button>
      </div>
      <p class="scan-hint">Lay the card on a plain, darker surface and fill the frame.</p>
    </div>`;
    $('#shutter').addEventListener('click', () => capture());
    $('#autoBtn').addEventListener('click', e => { S.scan.auto = !S.scan.auto; e.currentTarget.classList.toggle('on', S.scan.auto); e.currentTarget.setAttribute('aria-pressed', S.scan.auto); });
    $('#uploadInput').addEventListener('change', e => { const f = e.target.files[0]; if (f) useUpload(f); });
    CardScanner.load();
    startCamera();
  } else if (m === 'adjust') renderAdjust(v);
  else if (m === 'busy') v.innerHTML = `<div class="view-inner">${scanHeader()}<div class="busy"><div class="spinner"></div><p>${esc(S.scan.busyText || 'Working…')}</p></div></div>`;
  else if (m === 'details') renderDetails(v);
}

function setVF(text, locked) {
  const t = $('#vfText'); if (t) t.textContent = text;
  $('#vf')?.classList.toggle('locked', !!locked);
}
function camError(msg) {
  const e = $('#vfError'); if (!e) return;
  e.hidden = false;
  e.innerHTML = `${icon('i-scan')}<b style="color:#fff">Camera unavailable</b><p>${esc(msg)}</p>
    <label class="btn primary" style="margin:0 auto">${icon('i-image')} Use a photo<input type="file" accept="image/*" hidden id="uploadInput2"></label>`;
  $('#uploadInput2').addEventListener('change', ev => { const f = ev.target.files[0]; if (f) useUpload(f); });
  setVF('No camera');
}

async function startCamera() {
  const video = $('#vfVideo');
  if (!video) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    return camError(location.protocol === 'https:' || location.hostname === 'localhost' ? 'This browser has no camera access.' : 'Camera needs a secure (https) link. Open the hosted version of the app — or use a photo for now.');
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    if (!video.isConnected || S.tab !== 'scan' || S.scan.mode !== 'camera') { stream.getTracks().forEach(t => t.stop()); return; }
    S.scan.stream = stream;
    video.srcObject = stream;
    await video.play().catch(() => {});
    detectLoop(video);
  } catch (err) {
    console.warn(err);
    camError(err.name === 'NotAllowedError' ? 'Camera permission was blocked. Allow it in your browser settings, or use a photo.' : 'Could not start the camera. You can still use a photo.');
  }
}

function stopCamera() {
  const sc = S.scan;
  if (sc.raf) cancelAnimationFrame(sc.raf);
  sc.raf = null;
  sc.stream?.getTracks().forEach(t => t.stop());
  sc.stream = null;
}

/* map between video frame pixels and on-screen (object-fit: cover) pixels */
function coverMap(video) {
  const cw = video.clientWidth, ch = video.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
  const s = Math.max(cw / vw, ch / vh);
  return { s, ox: (cw - vw * s) / 2, oy: (ch - vh * s) / 2, cw, ch, vw, vh };
}
function guideQuad(video) {
  const m = coverMap(video);
  const g = $('#vfGuide').getBoundingClientRect(), r = video.getBoundingClientRect();
  const f = (x, y) => ({ x: (x - r.left - m.ox) / m.s, y: (y - r.top - m.oy) / m.s });
  return [f(g.left, g.top), f(g.right, g.top), f(g.right, g.bottom), f(g.left, g.bottom)];
}

function detectLoop(video) {
  const small = document.createElement('canvas');
  const sctx = small.getContext('2d', { willReadFrequently: true });
  const overlay = $('#vfOverlay');
  const octx = overlay.getContext('2d');
  const ring = $('#ringFg');
  let last = 0, stable = 0, prevQ = null, shown = null;
  S.scan.live = null;
  const NEED = 7;

  const tick = t => {
    if (!video.isConnected || !S.scan.stream) return;
    S.scan.raf = requestAnimationFrame(tick);
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw) return;

    if (t - last > 150) {
      last = t;
      if (!CardScanner.ready()) {
        setVF('Loading smart scanner…');
      } else {
        const sw = 360, sh = Math.round(vh * sw / vw);
        small.width = sw; small.height = sh;
        sctx.drawImage(video, 0, 0, sw, sh);
        const q = CardScanner.detect(small);
        const k = vw / sw;
        const fq = q ? q.map(p => ({ x: p.x * k, y: p.y * k })) : null;
        if (fq && prevQ && fq.every((p, i) => CardScanner.dist(p, prevQ[i]) < vw * 0.03)) stable++;
        else stable = fq ? 1 : 0;
        prevQ = fq;
        S.scan.live = fq;
        if (!fq) setVF('Looking for a card…');
        else if (S.scan.auto) setVF(stable >= NEED ? 'Got it!' : 'Hold still…', true);
        else setVF('Card found — tap to capture', true);
        ring.style.strokeDashoffset = 239 * (1 - (S.scan.auto ? Math.min(1, stable / NEED) : fq ? 1 : 0));
        if (S.scan.auto && stable >= NEED) { capture(); return; }
      }
    }

    // draw (smoothed) outline
    const dpr = window.devicePixelRatio || 1;
    const m = coverMap(video);
    if (overlay.width !== Math.round(m.cw * dpr)) { overlay.width = Math.round(m.cw * dpr); overlay.height = Math.round(m.ch * dpr); }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, m.cw, m.ch);
    const target = S.scan.live?.map(p => ({ x: p.x * m.s + m.ox, y: p.y * m.s + m.oy }));
    if (target) shown = shown ? shown.map((p, i) => ({ x: p.x + (target[i].x - p.x) * 0.35, y: p.y + (target[i].y - p.y) * 0.35 })) : target;
    else shown = null;
    if (shown) {
      octx.beginPath(); shown.forEach((p, i) => i ? octx.lineTo(p.x, p.y) : octx.moveTo(p.x, p.y)); octx.closePath();
      octx.fillStyle = 'rgba(139,84,255,.22)'; octx.fill();
      octx.lineWidth = 3; octx.strokeStyle = '#3cc46a'; octx.lineJoin = 'round'; octx.shadowColor = 'rgba(60,196,106,.9)'; octx.shadowBlur = 14; octx.stroke();
      octx.shadowBlur = 0; octx.fillStyle = '#fff';
      shown.forEach(p => { octx.beginPath(); octx.arc(p.x, p.y, 6, 0, Math.PI * 2); octx.fill(); });
    }
  };
  S.scan.raf = requestAnimationFrame(tick);
}

function capture() {
  const video = $('#vfVideo');
  if (!video || !video.videoWidth) { toast('Camera is not ready yet'); return; }
  const c = document.createElement('canvas');
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0);
  const quad = S.scan.live || guideQuad(video);
  const fl = $('#vfFlash'); fl?.classList.add('go');
  if (navigator.vibrate) navigator.vibrate([10, 40, 10]);
  stopCamera();
  S.scan.capture = c;
  S.scan.quad = quad.map(p => ({ x: Math.max(0, Math.min(c.width, p.x)), y: Math.max(0, Math.min(c.height, p.y)) }));
  setTimeout(() => { S.scan.mode = 'adjust'; renderScan(); }, 260);
}

async function useUpload(file) {
  stopCamera();
  S.scan.mode = 'busy'; S.scan.busyText = 'Reading photo…'; renderScan();
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const maxD = 2200, k = Math.min(1, maxD / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    S.scan.busyText = 'Finding the card edges…'; renderScan();
    await Promise.race([CardScanner.load(), wait(9000)]);
    let quad = null;
    if (CardScanner.ready()) {
      const sw = 480, sh = Math.round(c.height * sw / c.width);
      const s = document.createElement('canvas'); s.width = sw; s.height = sh;
      s.getContext('2d').drawImage(c, 0, 0, sw, sh);
      const q = CardScanner.detect(s);
      if (q) quad = q.map(p => ({ x: p.x * c.width / sw, y: p.y * c.height / sh }));
    }
    if (!quad) { const ix = c.width * 0.1, iy = c.height * 0.1; quad = [{ x: ix, y: iy }, { x: c.width - ix, y: iy }, { x: c.width - ix, y: c.height - iy }, { x: ix, y: c.height - iy }]; }
    S.scan.capture = c; S.scan.quad = quad; S.scan.mode = 'adjust'; renderScan();
  } catch (e) {
    console.error(e); toast('Could not read that photo'); resetScan(); renderScan();
  }
}

function renderAdjust(v) {
  const c = S.scan.capture;
  const ar = c.width / c.height;
  v.innerHTML = `<div class="view-inner">${scanHeader()}
    <div class="adjust-stage" id="adjStage" style="aspect-ratio:${ar};width:min(100%, calc(58dvh * ${ar.toFixed(4)}))">
      <svg class="poly" viewBox="0 0 ${c.width} ${c.height}" preserveAspectRatio="none"><polygon id="adjPoly"/></svg>
      ${[0, 1, 2, 3].map(i => `<div class="handle" data-i="${i}"></div>`).join('')}
      <canvas class="loupe" id="loupe" width="224" height="224"></canvas>
    </div>
    <p class="step-title">Drag the dots onto the card’s corners</p>
    <div class="row-btns"><button class="btn ghost" id="retake">Retake</button><button class="btn primary" id="flatten">${icon('i-crop')} Flatten card</button></div>
  </div>`;
  const stage = $('#adjStage');
  c.className = 'photo';
  stage.prepend(c);
  const poly = $('#adjPoly'), loupe = $('#loupe'), lctx = loupe.getContext('2d');
  const q = S.scan.quad;
  const place = () => {
    $$('.handle', stage).forEach(h => { const p = q[+h.dataset.i]; h.style.left = (p.x / c.width * 100) + '%'; h.style.top = (p.y / c.height * 100) + '%'; });
    poly.setAttribute('points', q.map(p => `${p.x},${p.y}`).join(' '));
  };
  place();
  $$('.handle', stage).forEach(h => {
    h.addEventListener('pointerdown', e => { e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('drag'); move(e); });
    const move = e => {
      if (!h.classList.contains('drag')) return;
      const r = stage.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * c.width;
      const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * c.height;
      q[+h.dataset.i] = { x, y }; place();
      // magnifier
      const ds = r.width / c.width, reg = 112 / ds / 2.6;
      lctx.fillStyle = '#000'; lctx.fillRect(0, 0, 224, 224);
      lctx.drawImage(c, x - reg / 2, y - reg / 2, reg, reg, 0, 0, 224, 224);
      lctx.strokeStyle = '#3cc46a'; lctx.lineWidth = 3; lctx.beginPath(); lctx.moveTo(112, 92); lctx.lineTo(112, 132); lctx.moveTo(92, 112); lctx.lineTo(132, 112); lctx.stroke();
      const lx = x * ds, ly = y * ds;
      loupe.style.left = Math.max(-20, Math.min(r.width - 92, lx - 56)) + 'px';
      loupe.style.top = (ly > 150 ? ly - 150 : ly + 40) + 'px';
      loupe.classList.add('show');
    };
    h.addEventListener('pointermove', move);
    const end = () => { h.classList.remove('drag'); loupe.classList.remove('show'); };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  });
  $('#retake').addEventListener('click', () => { resetScan(); renderScan(); });
  $('#flatten').addEventListener('click', async () => {
    S.scan.mode = 'busy'; S.scan.busyText = 'Flattening your card…'; renderScan();
    await wait(60);
    const o = CardScanner.order(q);
    const D = CardScanner.dist;
    const landscape = (D(o[0], o[1]) + D(o[3], o[2])) > (D(o[0], o[3]) + D(o[1], o[2])) * 1.05;
    const [W, H] = landscape ? [1000, 714] : [714, 1000];
    const out = CardScanner.warp(c, o, W, H);
    S.scan.result = out.toDataURL('image/jpeg', 0.9);
    S.scan.landscape = landscape;
    S.scan.mode = 'details'; renderScan();
  });
}

async function rotateImage(dataUrl, deg) {
  const img = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = dataUrl; });
  const c = document.createElement('canvas');
  c.width = img.height; c.height = img.width;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180);
  x.drawImage(img, -img.width / 2, -img.height / 2);
  return { url: c.toDataURL('image/jpeg', 0.9), landscape: c.width > c.height };
}

function renderDetails(v) {
  const t = S.scanTarget;
  const draft = S.scan.draft || {};
  v.innerHTML = `<div class="view-inner">${scanHeader()}
    <div class="result-wrap">
      <div class="result-card ${S.scan.landscape ? 'landscape' : ''}" id="resultCard"><img src="${S.scan.result}" alt="Scanned card" id="resultImg"></div>
      <div class="result-tools">
        <button class="icon-btn" id="rotL" aria-label="Rotate left">${icon('i-rotl')}</button>
        <button class="icon-btn" id="reAdj" aria-label="Adjust corners">${icon('i-crop')}</button>
        <button class="icon-btn" id="rotR" aria-label="Rotate right">${icon('i-rotr')}</button>
      </div>
    </div>
    <form class="form-card" id="scanForm">
      ${cardFormHTML(draft, t?.binderId)}
      <p class="form-error" id="scanErr"></p>
      <div class="row-btns"><button type="button" class="btn ghost" id="discard">Discard</button><button class="btn primary" type="submit">${icon('i-plus')} Add to binder</button></div>
    </form>
  </div>`;
  const form = $('#scanForm');
  wireChips(form);
  const keepDraft = () => { S.scan.draft = readCardForm(form); };
  const rot = async deg => { keepDraft(); const r = await rotateImage(S.scan.result, deg); S.scan.result = r.url; S.scan.landscape = r.landscape; renderScan(); };
  $('#rotL').addEventListener('click', () => rot(-90));
  $('#rotR').addEventListener('click', () => rot(90));
  $('#reAdj').addEventListener('click', () => { keepDraft(); S.scan.mode = 'adjust'; renderScan(); });
  $('#discard').addEventListener('click', () => { resetScan(); renderScan(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const d = readCardForm(form);
    if (!d.name) { $('#scanErr').textContent = 'Add the player name.'; $('[name=name]', form).focus(); return; }
    if (!d.binderIds.length) { $('#scanErr').textContent = 'Choose at least one collection.'; return; }
    const binderSlots = {};
    for (const id of d.binderIds) binderSlots[id] = t && t.binderId === id && !cardsIn(id).some(c => slotInBinder(c, id) === t.slot) ? t.slot : firstEmptySlot(id);
    const card = { id: uid(), userId: S.user.id, ...d, binderId: d.binderIds[0], binderSlots, slot: binderSlots[d.binderIds[0]], image: S.scan.result, landscape: !!S.scan.landscape, createdAt: Date.now() };
    await saveCard(card);
    flyToLibrary($('#resultImg'), card.image);
    S.scanTarget = null;
    resetScan();
    const b = binder(card.binderId), slot = card.slot;
    toast(`${card.name} added to ${b.name} · page ${Math.floor(slot / SLOTS) + 1}`);
    setTimeout(() => {
      S.binderId = card.binderId; S.page = Math.floor(slot / SLOTS) + 1; S.highlight = card.id; S.arrange = null; S.search = '';
      setTab('library');
    }, 700);
  });
}

function flyToLibrary(fromEl, src) {
  if (!fromEl) return;
  const r = fromEl.getBoundingClientRect();
  const to = $('.tab[data-tab=library]').getBoundingClientRect();
  const f = document.createElement('img');
  f.src = src; f.className = 'fly';
  f.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  document.body.appendChild(f);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    f.style.cssText = `left:${to.left + to.width / 2 - 14}px;top:${to.top + 6}px;width:28px;height:38px;opacity:.2;transform:rotate(-20deg)`;
  }));
  setTimeout(() => f.remove(), 900);
}

/* ================= Account ================= */
let friendsRenderId = 0;
function renderAccount() {
  const v = $('#view-account');
  const u = S.user;
  const savedAvatar = AVATAR_OPTIONS.some(option => option.src === u.avatar) ? u.avatar : '';
  const cards = S.cards;
  const day = 86400000;
  const days = Math.max(1, Math.floor((Date.now() - u.createdAt) / day) + 1);
  const teams = {};
  cards.forEach(c => { if (c.team) teams[c.team] = (teams[c.team] || 0) + 1; });
  const topTeams = Object.entries(teams).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const special = cards.filter(c => ['holo', 'gold', 'one'].includes(c.rarity)).length;
  const first = cards.reduce((m, c) => (!m || c.createdAt < m.createdAt ? c : m), null);
  const recent = [...cards].sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
  v.innerHTML = `<div class="view-inner">
    <div class="profile">
      <div class="profile-row">
        <button class="big-avatar" data-action="choose-avatar" aria-label="Change avatar" title="Change avatar">
          ${savedAvatar ? `<img src="${esc(savedAvatar)}" alt="">` : esc((u.name || u.email)[0].toUpperCase())}
        </button>
        <div><h2>${esc(u.name)}</h2><p class="email">${esc(u.email)}</p><button class="avatar-change" data-action="choose-avatar">Change avatar</button></div>
      </div>
      <span class="since"><i class="live"></i> Collector since ${fmtDate(u.createdAt)}</span>
    </div>
    <div class="stats">
      <div class="stat hero" style="--i:0"><div><div class="num" data-count="${cards.length}">0</div><div class="lbl">cards in your collection</div></div><span class="hero-mark">${ball()}</span></div>
      <div class="stat" style="--i:1"><div class="num" data-count="${S.binders.length}">0</div><div class="lbl">binders</div></div>
      <div class="stat" style="--i:2"><div class="num" data-count="${Object.keys(teams).length}">0</div><div class="lbl">teams</div></div>
      <div class="stat" style="--i:3"><div class="num" data-count="${special}">0</div><div class="lbl">holo, gold &amp; 1/1s</div></div>
      <div class="stat" style="--i:4"><div class="num" data-count="${days}">0</div><div class="lbl">day${days === 1 ? '' : 's'} collecting</div></div>
    </div>
    ${recent.length ? `<div class="panel"><h3 class="section-title">Latest pulls</h3><div class="recent">${recent.map(c => `<button data-action="open-card" data-id="${c.id}" aria-label="${esc(c.name)}"><img src="${c.image}" alt=""></button>`).join('')}</div>
      ${first ? `<p class="muted" style="font-size:13px;margin-top:12px">First card: <b style="color:#fff">${esc(first.name)}</b> on ${fmtDate(first.createdAt)}</p>` : ''}</div>` : ''}
    ${topTeams.length ? `<div class="panel"><h3 class="section-title">Top teams</h3><div class="bars">${topTeams.map(([t, n]) => `
      <div class="bar-row"><span>${esc(t)}</span><b>${n}</b><div class="track"><div class="fill" style="width:${(n / topTeams[0][1] * 100).toFixed(1)}%"></div></div></div>`).join('')}</div></div>` : ''}
    <div class="panel friends-panel">
      <h3 class="section-title">Friends</h3>
      <p class="muted friends-intro">Connect by email. You’ll only see each other’s card totals after the request is accepted.</p>
      <form id="friendAddForm" class="friend-add">
        <div class="field"><input type="email" name="friendEmail" placeholder=" " autocomplete="email" required><label>Friend’s account email</label></div>
        <button class="btn primary wide" type="submit">Send request</button>
      </form>
      <div id="friendList" class="friend-list"><p class="muted">Loading friends…</p></div>
    </div>
    <div class="list-btns">
      <button class="btn ghost wide" data-action="export">${icon('i-down')} Back up my collection</button>
      <button class="btn ghost wide" data-action="import">${icon('i-up')} Restore a backup</button>
      <button class="btn danger wide" data-action="logout">${icon('i-out')} Log out</button>
    </div>
    <p class="footer-sig">MADE BY <b>ADAM</b></p>
  </div>`;
  countUp(v);
  loadFriends(v, ++friendsRenderId);
}

actions['choose-avatar'] = () => {
  const body = openSheet(`<h3>Choose your avatar</h3><p class="sub">Choose one of these football illustrations. No personal photo is used.</p>
    <div class="avatar-options">${AVATAR_OPTIONS.map(option => `
      <button class="avatar-option ${S.user.avatar === option.src ? 'selected' : ''}" data-avatar="${esc(option.src)}" aria-pressed="${S.user.avatar === option.src}">
        <img src="${esc(option.src)}" alt=""><span>${esc(option.label)}</span>
      </button>`).join('')}</div>`);
  $$('.avatar-option', body).forEach(button => button.addEventListener('click', async () => {
    if (button.dataset.avatar === S.user.avatar) { closeSheet(); return; }
    $$('.avatar-option', body).forEach(option => { option.disabled = true; });
    try {
      await CartyCloud.setAvatar(button.dataset.avatar);
      S.user.avatar = button.dataset.avatar;
      renderTopAvatar();
      closeSheet();
      renderAccount();
      toast('Avatar updated');
    } catch (error) {
      $$('.avatar-option', body).forEach(option => { option.disabled = false; });
      toast(error.message || 'Could not update avatar');
    }
  }));
};

async function loadFriends(view, renderId) {
  const list = $('#friendList', view);
  if (!list) return;
  try {
    const [friends, requests] = await Promise.all([CartyCloud.friendCounts(), CartyCloud.friendRequests()]);
    if (renderId !== friendsRenderId || !list.isConnected) return;
    const incoming = requests.filter(r => r.direction === 'incoming');
    const outgoing = requests.filter(r => r.direction === 'outgoing');
    list.innerHTML = `${friends.length ? `<h4>Connected</h4>${friends.map(f => `
      <div class="friend-row"><div class="friend-initial">${esc((f.display_name || '?')[0].toUpperCase())}</div><div class="friend-details"><b>${esc(f.display_name)}</b><span>${Number(f.card_count)} cards</span></div><button class="friend-remove" data-action="friend-remove" data-id="${esc(f.friend_id)}" aria-label="Remove ${esc(f.display_name)}">Remove</button></div>`).join('')}` : ''}
      ${incoming.length ? `<h4>Requests for you</h4>${incoming.map(r => `
      <div class="friend-row"><div class="friend-initial">${esc((r.display_name || '?')[0].toUpperCase())}</div><div class="friend-details"><b>${esc(r.display_name)}</b><span>Wants to connect</span></div><button class="btn primary friend-small" data-action="friend-accept" data-id="${esc(r.id)}">Accept</button><button class="friend-remove" data-action="friend-decline" data-id="${esc(r.id)}">Decline</button></div>`).join('')}` : ''}
      ${outgoing.length ? `<h4>Waiting for acceptance</h4>${outgoing.map(r => `
      <div class="friend-row"><div class="friend-initial">${esc((r.display_name || '?')[0].toUpperCase())}</div><div class="friend-details"><b>${esc(r.display_name)}</b><span>Request sent</span></div><button class="friend-remove" data-action="friend-decline" data-id="${esc(r.id)}">Cancel</button></div>`).join('')}` : ''}
      ${!friends.length && !incoming.length && !outgoing.length ? '<p class="muted">No friends connected yet.</p>' : ''}`;
  } catch {
    if (renderId === friendsRenderId && list.isConnected) list.innerHTML = '<p class="muted">Could not load friends. Check the friend setup in Supabase and try again.</p>';
  }
}

$('#view-account').addEventListener('submit', async e => {
  if (e.target.id !== 'friendAddForm') return;
  e.preventDefault();
  const input = $('input[name="friendEmail"]', e.target);
  const button = $('button[type="submit"]', e.target);
  const email = input.value.trim();
  if (!email) return;
  button.disabled = true;
  try {
    const result = await CartyCloud.requestFriend(email);
    toast(result === 'connected' ? 'You’re now connected' : result === 'already_connected' ? 'You’re already connected' : result === 'request_exists' ? 'A request is already waiting' : 'Friend request sent');
    input.value = '';
    renderAccount();
  } catch (error) { toast(error.message || 'Could not send request'); }
  finally { button.disabled = false; }
});

actions['friend-accept'] = async el => {
  try {
    if (!await CartyCloud.acceptFriend(el.dataset.id)) throw new Error('That request is no longer available.');
    toast('Friend connected'); renderAccount();
  } catch (error) { toast(error.message || 'Could not accept request'); }
};
actions['friend-decline'] = async el => {
  try { await CartyCloud.cancelFriendRequest(el.dataset.id); toast('Request removed'); renderAccount(); }
  catch (error) { toast(error.message || 'Could not remove request'); }
};
actions['friend-remove'] = async el => {
  const row = el.closest('.friend-row');
  const name = $('.friend-details b', row)?.textContent || 'this friend';
  if (!await confirmSheet({ title: 'Remove friend?', text: `Remove ${name}? They won’t be able to see your card count anymore.`, ok: 'Remove', danger: true })) return;
  try { await CartyCloud.removeFriend(el.dataset.id); toast('Friend removed'); renderAccount(); }
  catch (error) { toast(error.message || 'Could not remove friend'); }
};

actions['logout'] = async () => {
  const ok = await confirmSheet({ title: 'Log out?', text: 'Your collection is saved to your account. Sign in again from any device.', ok: 'Log out' });
  if (!ok) return;
  const { error } = await CartyCloud.signOut();
  if (error) { toast('Could not log out. Try again.'); return; }
  Object.assign(S, { user: null, binders: [], cards: [], binderId: null, search: '', scanTarget: null });
  resetScan();
  authMode = 'signin';
  showAuth();
};

actions['export'] = () => {
  const data = { app: 'carty', version: 1, exportedAt: Date.now(), binders: S.binders, cards: S.cards };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `carty-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup saved');
};
actions['import'] = () => $('#importFile').click();
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== 'carty' || !Array.isArray(data.cards) || !Array.isArray(data.binders)) throw new Error('bad file');
    const ok = await confirmSheet({ title: 'Restore backup?', text: `Adds ${data.binders.length} binders and ${data.cards.length} cards to your account. Cards with the same ID are replaced.`, ok: 'Restore' });
    if (!ok) return;
    for (const b of data.binders) await saveBinder({ ...b, userId: S.user.id });
    for (const c of data.cards) await saveCard({ ...c, userId: S.user.id });
    rerenderCurrent(); toast('Backup restored');
  } catch { toast('That file is not a Carty backup'); }
});

/* ================= Go ================= */
Stadium.init();
boot();
