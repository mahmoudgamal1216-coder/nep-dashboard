// Employee web version (iPhone): attendance, history, requests and missions. Never shows any salary.
import { write, addRow, rows, fn, signIn, signOut, userId, whenSignedOut, uploadPhoto } from './api.js?v=2';
import { placeNow, watchPlace, metres, openCamera, snap, challenge, linkPhone, confirmIdentity } from './phone.js?v=2';

const VERSION = 'web-1.0';
const app = document.getElementById('app');
const layer = document.getElementById('layer');
const $ = (s, root = document) => root.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  pin: svg('<path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  grid: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16M15 4v16"/>'),
  bell: svg('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"/>'),
  mail: svg('<path d="M4 13h4l2 3h4l2-3h4M5 5h14l2 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z"/>'),
  out: svg('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  car: svg('<path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11M4 17v-4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4a1 1 0 0 1-1 1h-1M6 18H5a1 1 0 0 1-1-1M8 18h8"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>'),
};
const LEAVE = { annual: 'اعتيادية', casual: 'عارضة', sick: 'مرضية', unpaid: 'بدون أجر', other: 'أخرى' };
const pad = (n) => String(n).padStart(2, '0');
const TZ = 'Africa/Cairo';
const timeAr = (d) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(d));
const dateAr = (d) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d));
const keyDay = (k) => dateAr(`${k}T12:00:00Z`);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const span = (m) => (m == null ? '' : m >= 60 ? `${Math.floor(m / 60)} س ${pad(Math.round(m) % 60)} د` : `${Math.round(m)} دقيقة`);

const st = { tab: 'home', me: null, sites: [], open: null, mission: null, lastMission: null, settings: {}, place: null, placeError: '', siteId: '', loadError: '', busy: '' };
let stopPlace = null;

const toast = (msg) => {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'on';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = ''), 4000);
};

/* ---------------- sign in ---------------- */
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function drawLogin() {
  app.innerHTML = `<main class="login"><img src="logo-full.png" alt="نصار للهندسة" />
    <form id="login" novalidate><h1>تسجيل الحضور</h1>
      <label>الرمز<input name="code" autocomplete="username" autocapitalize="characters" autocorrect="off" spellcheck="false" dir="ltr" /></label>
      <label>كلمة المرور<input name="password" type="password" autocomplete="current-password" dir="ltr" /></label>
      <p class="err" role="alert"></p><button class="btn main">دخول</button></form>
    ${installed() ? '' : '<p class="hint">لتثبيت التطبيق على الآيفون: اضغط زر المشاركة في Safari، ثم «إضافة إلى الشاشة الرئيسية».</p>'}
    <footer>Powered by MGS HR System</footer></main>`;
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = $('.err', f);
    const btn = $('button', f);
    if (!f.code.value.trim() || !f.password.value) return (err.textContent = 'أدخل الرمز وكلمة المرور.');
    btn.disabled = true;
    err.textContent = '';
    try {
      await signIn(f.code.value, f.password.value);
      start();
    } catch (x) {
      err.textContent = x.message;
      btn.disabled = false;
    }
  });
}

/* ---------------- data ---------------- */
async function load() {
  if (!userId()) return;
  try {
    const uid = userId();
    const [me, att, mis, set] = await Promise.all([
      rows(`profiles?id=eq.${uid}&select=name,code,role,active,site_ids,missions_allowed,web_allowed`),
      rows(`attendance?uid=eq.${uid}&status=eq.open&select=id,site_name,check_in_at&limit=1`),
      rows(`missions?uid=eq.${uid}&order=requested_at.desc&limit=5&select=id,destination,status,date,decision_note,started_at`),
      rows('settings?id=eq.1&select=selfie_required'),
    ]);
    st.me = me[0] || { active: false };
    st.open = att[0] || null;
    st.mission = mis.find((m) => ['pending', 'approved', 'active'].includes(m.status)) || null;
    st.lastMission = mis[0] || null;
    st.settings = set[0] || {};
    const ids = st.me.site_ids || [];
    st.sites = ids.length ? await rows(`sites?id=in.(${ids.join(',')})&active=is.true&order=name&select=id,name,lat,lng,radius`) : [];
    st.loadError = '';
    pickSite();
    countUnread().catch(() => {});
  } catch (e) {
    st.loadError = e.message;
  }
  if (userId() && !st.busy) draw();
}
const distance = (s) => (st.place ? metres(st.place.lat, st.place.lng, s.lat, s.lng) : null);
const inside = (s) => distance(s) !== null && distance(s) <= s.radius;
function pickSite() {
  const cur = st.sites.find((s) => s.id === st.siteId);
  if (cur && inside(cur)) return;
  const near = st.sites.filter(inside).sort((a, b) => distance(a) - distance(b))[0];
  if (near) st.siteId = near.id;
  else if (!cur) st.siteId = st.sites[0]?.id || '';
}

/* ---------------- home ---------------- */
const metreText = (d) => (d == null ? 'جارٍ تحديد موقعك' : d < 1000 ? `على بعد ${Math.round(d)} م` : `على بعد ${(d / 1000).toFixed(1)} كم`);
function hero() {
  const o = st.open;
  const s = st.sites.find((x) => x.id === st.siteId);
  const ready = o || (s && inside(s));
  const mins = o ? Math.floor((Date.now() - new Date(o.check_in_at)) / 60000) : 0;
  return `<section class="hero ${o ? 'in' : ''}"><p class="day">${dateAr(Date.now())}</p><h1>مرحبًا ${esc((st.me.name || '').split(' ')[0])}</h1>
    <button class="punch ${ready ? 'ready' : ''}" data-act="${o ? 'out' : 'in'}" ${!o && !s ? 'disabled' : ''}><b>${timeAr(Date.now())}</b><span>${o ? 'تسجيل الانصراف' : 'تسجيل الحضور'}</span></button>
    <p class="where">${o ? `حضورك مسجل في ${esc(o.site_name)} منذ ${timeAr(o.check_in_at)}<br /><strong>${span(mins)}</strong>`
      : s ? `${esc(s.name)}<br /><strong class="${inside(s) ? 'yes' : ''}">${st.place && inside(s) ? 'أنت داخل الموقع' : metreText(distance(s))}</strong>` : 'لا توجد مواقع مخصصة لك. تواصل مع الإدارة.'}</p></section>`;
}
function missionCard() {
  if (!st.me.missions_allowed) return '';
  const m = st.mission;
  const last = st.lastMission;
  const card = (title, sub, acts) => `<section class="card"><div class="line">${ICON.car}<div><h2>${title}</h2><p>${sub}</p></div></div><div class="acts">${acts}</div></section>`;
  const btn = (act, label, cls = '') => `<button class="btn ${cls}" data-act="${act}">${label}</button>`;
  if (!m) {
    const no = last?.status === 'rejected' && last.date === today();
    return card(no ? `رُفضت مأمورية: ${esc(last.destination)}` : 'المأموريات', no && last.decision_note ? `ملاحظة: ${esc(last.decision_note)}` : 'لديك عمل خارج المكتب؟ اطلب مأمورية لتوافق عليها الإدارة.', btn('mission-new', 'طلب مأمورية'));
  }
  if (m.status === 'pending') return card('بانتظار موافقة الإدارة', esc(m.destination), btn('mission-cancel', 'إلغاء الطلب'));
  if (m.status === 'approved') return card('وافقت الإدارة على المأمورية', `${esc(m.destination)}${m.decision_note ? `<br />ملاحظة: ${esc(m.decision_note)}` : ''}<br />سجّل الوصول عندما تصل إلى الجهة.`, btn('mission-start', 'تسجيل الوصول', 'main') + btn('mission-cancel', 'إلغاء'));
  return card(`مأمورية جارية: ${esc(m.destination)}`, m.started_at ? `بدأت ${timeAr(m.started_at)}` : '', btn('mission-end', 'إنهاء المأمورية', 'main'));
}
function home() {
  return `${hero()}<div class="stack">
    ${st.placeError ? `<section class="card warn"><p>${esc(st.placeError)}</p><div class="acts"><button class="btn" data-act="place">حاول مرة أخرى</button></div></section>` : ''}
    ${missionCard()}
    ${!st.open && st.sites.length > 1 ? `<section class="card"><h2>مواقعك</h2>${st.sites.map((s) => `<button class="site ${s.id === st.siteId ? 'on' : ''}" data-site="${esc(s.id)}">${ICON.pin}<span>${esc(s.name)}</span><em class="${inside(s) ? 'yes' : ''}">${st.place ? (inside(s) ? 'داخل الموقع' : metreText(distance(s))) : ''}</em></button>`).join('')}</section>` : ''}
    <footer>Powered by MGS HR System</footer></div>`;
}

/* ---------------- history and requests ---------------- */
async function history(box) {
  const list = await rows(`attendance?uid=eq.${userId()}&order=check_in_at.desc&limit=60&select=date,site_name,status,check_in_at,check_out_at,duration_minutes,late,late_minutes`);
  box.innerHTML = list.length ? list.map((r) => `<section class="card row"><div><h2>${keyDay(r.date)}</h2><p>${esc(r.site_name)}</p>${r.late ? `<p class="late">تأخير ${r.late_minutes} دقيقة</p>` : ''}</div>
    <div class="times"><b>${timeAr(r.check_in_at)}</b><b>${r.check_out_at ? timeAr(r.check_out_at) : 'حتى الآن'}</b><span>${r.status === 'open' ? '' : span(r.duration_minutes)}</span></div></section>`).join('') : '<p class="none">لا توجد تسجيلات بعد.</p>';
}
const reqTitle = (r) => (r.type === 'leave' ? `إجازة ${LEAVE[r.leave_kind] || ''}، ${r.start_date === r.end_date ? r.start_date : `من ${r.start_date} إلى ${r.end_date}`}`
  : r.type === 'permission' ? `إذن ${r.perm_kind === 'late' ? 'تأخير عن الحضور' : 'انصراف مبكر'}، ${r.perm_date}، ${r.minutes} دقيقة` : `سلفة ${Number(r.amount).toLocaleString('en-US')} جنيه`);
const REQ = { pending: ['بانتظار الرد', ''], approved: ['تمت الموافقة', 'ok'], rejected: ['مرفوض', 'bad'], cancelled: ['ملغى', 'off'] };
async function requests(box) {
  const { requests: list } = await fn('request', { action: 'list' });
  box.innerHTML = `<button class="btn main wide" data-act="req-new">طلب جديد</button>${list.length ? list.map((r) => {
    const [l, c] = REQ[r.status] || [r.status, ''];
    return `<section class="card"><div class="line between"><h2>${esc(reqTitle(r))}</h2><em class="pill ${c}">${l}</em></div>${r.note ? `<p>${esc(r.note)}</p>` : ''}${r.decision_note ? `<p>رد الإدارة: ${esc(r.decision_note)}</p>` : ''}
      <p class="dim">${dateAr(r.requested_at)}، ${timeAr(r.requested_at)}</p>${r.status === 'pending' ? `<div class="acts"><button class="btn" data-act="req-cancel" data-id="${esc(r.id)}">إلغاء الطلب</button></div>` : ''}</section>`;
  }).join('') : '<p class="none">لا توجد طلبات بعد.</p>'}`;
}

/* ---------------- notices: administrative decisions, circulars, late alerts ---------------- */
const NOTE_KIND = { circular: 'تعميم إداري', warning1: 'لفت نظر أول', warning2: 'لفت نظر تاني', late_alert: 'تنبيه تأخير', care: 'رسالة من الإدارة' };
const notices = async () => {
  const from = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const [list, read] = await Promise.all([
    rows(`admin_decisions?status=eq.approved&date=gte.${from}&order=created_at.desc&limit=60&select=id,no,year,date,kind,title,body,effective_date`),
    rows(`decision_reads?uid=eq.${userId()}&select=decision_id`),
  ]);
  const seen = new Set(read.map((r) => r.decision_id));
  return list.map((d) => ({ ...d, read: seen.has(d.id) }));
};
async function countUnread() {
  const n = (await notices()).filter((d) => !d.read).length;
  if (n !== st.unread) { st.unread = n; if (!st.busy && !layer.innerHTML) draw(); }
}
async function notes(box) {
  const list = await notices();
  box.innerHTML = list.length ? list.map((d) => `<section class="card${d.read ? '' : ' unread'}"><div class="line between"><h2>${esc(d.title)}</h2><em class="pill ${/warning|late/.test(d.kind) ? '' : 'ok'}">${esc(NOTE_KIND[d.kind] || 'قرار إداري')}</em></div>
    <p class="dim">${d.no ? `رقم ${d.no}/${d.year}، ` : ''}${keyDay(d.date)}${d.effective_date ? `، يسري من ${keyDay(d.effective_date)}` : ''}</p>
    <p style="white-space:pre-line">${esc(d.body)}</p></section>`).join('') : '<p class="none">مفيش إشعارات.</p>';
  const fresh = list.filter((d) => !d.read);
  if (fresh.length) {
    await Promise.all(fresh.map((d) => addRow('decision_reads', { decision_id: d.id, uid: userId() }))).catch(() => {});
    st.unread = 0;
    const dot = document.querySelector('nav .dot');
    if (dot) dot.remove();
  }
}

/* ---------------- project timesheet: a week (Saturday to Friday), hours per project and activity ---------------- */
const TS = { week: null, rows: [], projects: [], acts: [] };
const addKey = (k, n) => { const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekStart = (k) => addKey(k, -((new Date(`${k}T12:00:00Z`).getUTCDay() + 1) % 7));
const dm = (k) => `${Number(k.slice(8))}/${Number(k.slice(5, 7))}`;
const DAYS = ['سبت', 'أحد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة'];
const TSST = { draft: ['مسودة', 'off'], submitted: ['بانتظار الاعتماد', ''], approved: ['معتمد', 'ok'], rejected: ['مرفوض', 'bad'] };
async function ts(box) {
  TS.week = TS.week || weekStart(today());
  const from = TS.week;
  const to = addKey(from, 6);
  const [entries, projects, acts] = await Promise.all([
    rows(`timesheet_entries?uid=eq.${userId()}&date=gte.${from}&date=lte.${to}&select=id,date,project_id,activity_id,hours,note,status,decision_note`),
    rows('projects?status=eq.active&order=code&select=id,code,name'),
    rows('ts_activities?active=is.true&order=sort&select=id,name'),
  ]);
  TS.projects = projects;
  TS.acts = acts;
  const lines = new Map();
  for (const e of entries) {
    const key = `${e.project_id}|${e.activity_id}`;
    if (!lines.has(key)) lines.set(key, { p: e.project_id, a: e.activity_id, cells: {} });
    lines.get(key).cells[e.date] = e;
  }
  for (const l of TS.rows) if (!lines.has(`${l.p}|${l.a}`)) lines.set(`${l.p}|${l.a}`, { p: l.p, a: l.a, cells: {} });
  const days = [...Array(7)].map((_, i) => addKey(from, i));
  const pName = (id) => { const p = projects.find((x) => x.id === id); return p ? `${p.code}، ${p.name}` : 'مشروع مقفول'; };
  const aName = (id) => acts.find((x) => x.id === id)?.name || '—';
  const dayTotal = (k) => entries.filter((e) => e.date === k).reduce((s, e) => s + Number(e.hours), 0);
  const rejected = entries.filter((e) => e.status === 'rejected' && e.decision_note);
  const open = entries.some((e) => ['draft', 'rejected'].includes(e.status));
  box.innerHTML = `<section class="card"><div class="line between"><button class="btn" data-w="-7" aria-label="الأسبوع اللي فات">›</button>
      <h2 style="text-align:center">الأسبوع من ${dm(from)} إلى ${dm(to)}</h2><button class="btn" data-w="7" aria-label="الأسبوع الجاي" ${to >= today() ? 'disabled' : ''}>‹</button></div>
      <p class="dim">اكتب عدد الساعات اللي اشتغلتها على كل مشروع في كل يوم، واحفظ. في آخر الأسبوع دوس «إرسال للاعتماد».</p></section>
    ${rejected.length ? `<section class="card"><p class="late">مرفوض: ${rejected.map((e) => `${dm(e.date)} (${esc(e.decision_note)})`).join('، ')}. عدّل الساعات وابعتها تاني.</p></section>` : ''}
    <section class="card ts-wrap"><table class="ts"><thead><tr><th>المشروع والنشاط</th>${days.map((k, i) => `<th class="${k === today() ? 'now' : ''}">${DAYS[i]}<br><small>${dm(k)}</small></th>`).join('')}<th>الإجمالي</th></tr></thead>
      <tbody>${[...lines.values()].map((l) => `<tr><td class="pj"><b>${esc(pName(l.p))}</b><small>${esc(aName(l.a))}</small></td>${days.map((k) => {
        const c = l.cells[k];
        const lock = (c && !['draft', 'rejected'].includes(c.status)) || k > today() || !projects.some((x) => x.id === l.p);
        return `<td class="${c ? `st-${c.status}` : ''}"><input inputmode="decimal" data-p="${l.p}" data-a="${l.a}" data-d="${k}" data-id="${c?.id || ''}" value="${c ? Number(c.hours) : ''}" ${lock ? 'disabled' : ''} aria-label="ساعات ${dm(k)}" /></td>`;
      }).join('')}<td><b>${Object.values(l.cells).reduce((s, c) => s + Number(c.hours), 0) || ''}</b></td></tr>`).join('') || `<tr><td colspan="9" class="dim" style="text-align:center;padding:18px">ضيف أول سطر: اختار المشروع والنشاط تحت.</td></tr>`}</tbody>
      <tfoot><tr><td>إجمالي اليوم</td>${days.map((k) => `<td>${dayTotal(k) || ''}</td>`).join('')}<td><b>${entries.reduce((s, e) => s + Number(e.hours), 0) || ''}</b></td></tr></tfoot></table></section>
    <section class="card ts-add"><h2>إضافة سطر</h2>
      ${projects.length ? `<label>المشروع<select id="tsP">${projects.map((p) => `<option value="${p.id}">${esc(p.code)}، ${esc(p.name)}</option>`).join('')}</select></label>
      <label>النشاط<select id="tsA">${acts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
      <button class="btn wide" data-add>إضافة السطر</button>` : '<p class="dim">مفيش مشروعات مفتوحة لسه. الإدارة هتضيفها وهيوصلك تعميم.</p>'}</section>
    <div class="acts ts-acts"><button class="btn wide" data-save>حفظ</button><button class="btn main wide" data-submit ${open || TS.rows.length ? '' : 'disabled'}>إرسال للاعتماد</button></div>
    <p class="dim" style="text-align:center">الحالة: ${Object.entries(TSST).map(([k, [l, c]]) => `<em class="pill ${c}">${l}</em>`).join(' ')}</p>`;
  const save = async (submit) => {
    const inputs = [...box.querySelectorAll('input[data-d]:not(:disabled)')];
    for (const i of inputs) {
      const v = i.value.trim().replace(',', '.').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
      const h = v === '' ? 0 : Number(v);
      if (!(h >= 0 && h <= 16)) throw new Error(`الساعات في يوم ${dm(i.dataset.d)} لازم تبقى من 0 لـ 16.`);
      if (!h && i.dataset.id) await write('DELETE', `timesheet_entries?id=eq.${i.dataset.id}`);
      else if (h) {
        const body = { uid: userId(), date: i.dataset.d, project_id: i.dataset.p, activity_id: i.dataset.a, hours: Math.round(h * 4) / 4, status: 'draft' };
        if (i.dataset.id) await write('PATCH', `timesheet_entries?id=eq.${i.dataset.id}`, { hours: body.hours, status: 'draft' });
        else await write('POST', 'timesheet_entries', body);
      }
    }
    if (submit) await write('PATCH', `timesheet_entries?uid=eq.${userId()}&date=gte.${from}&date=lte.${to}&status=in.(draft,rejected)`, { status: 'submitted' });
    TS.rows = [];
  };
  box.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.w) { TS.week = addKey(TS.week, Number(b.dataset.w)); TS.rows = []; return ts(box); }
    if (b.hasAttribute('data-add')) {
      const p = $('#tsP', box).value; const a = $('#tsA', box).value;
      if (lines.has(`${p}|${a}`)) return toast('السطر ده موجود فعلًا.');
      TS.rows.push({ p, a });
      return ts(box);
    }
    if (b.hasAttribute('data-save') || b.hasAttribute('data-submit')) {
      const submit = b.hasAttribute('data-submit');
      if (submit && !(await ask('إرسال للاعتماد', 'بعد الإرسال مش هتقدر تعدّل ساعات الأسبوع ده إلا لو اترفضت. تبعت؟', 'إرسال'))) return;
      b.disabled = true;
      try {
        await save(submit);
        toast(submit ? 'اتبعت التايم شيت للاعتماد.' : 'اتحفظ.');
        countUnread().catch(() => {});
      } catch (err) {
        toast(err.message);
      }
      return ts(box);
    }
  };
}

/* ---------------- frame ---------------- */
const TABS = { home: ['الحضور', ICON.clock], history: ['السجل', ICON.list], requests: ['الطلبات', ICON.mail], ts: ['التايم شيت', ICON.grid], notes: ['الإشعارات', ICON.bell] };
function draw() {
  document.body.dataset.tab = st.tab;
  if (!userId()) return drawLogin();
  const shell = (body) => `<header class="top"><img src="logo-full.png" alt="نصار للهندسة" /><button data-act="logout" aria-label="خروج">${ICON.out}</button></header><main id="main">${body}</main>`;
  if (!st.me) return (app.innerHTML = shell(st.loadError ? `<p class="none">${esc(st.loadError)}</p><button class="btn main wide" data-act="reload">حاول مرة أخرى</button>` : '<div class="boot"></div>'));
  if (!st.me.active || st.me.role !== 'engineer') return (app.innerHTML = shell('<p class="none">حسابك موقوف أو غير مفعّل. يُرجى التواصل مع الإدارة.</p>'));
  if (!st.me.web_allowed) return (app.innerHTML = shell('<p class="none">نسخة الآيفون غير مفعّلة لحسابك. تواصل مع الإدارة.</p><button class="btn wide" data-act="reload">تحديث</button>'));
  app.innerHTML = `${shell(st.tab === 'home' ? home() : '<div class="stack pad" id="box"><div class="boot"></div></div>')}
    <nav>${Object.entries(TABS).map(([k, [l, i]]) => `<button data-tab="${k}" class="${k === st.tab ? 'on' : ''}" ${k === st.tab ? 'aria-current="page"' : ''}>${i}<span>${l}${k === 'notes' && st.unread ? ` <b class="dot">${st.unread}</b>` : ''}</span></button>`).join('')}</nav>`;
  const box = $('#box');
  if (box) ({ history, requests, notes, ts }[st.tab] || requests)(box).catch((e) => (box.innerHTML = `<p class="none">${esc(e.message)}</p>`));
}

/* ---------------- sheets ---------------- */
const closeSheet = () => (layer.innerHTML = '');
function sheet(title, html) {
  layer.innerHTML = `<div class="shade"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="line between"><h2>${esc(title)}</h2><button data-close aria-label="إغلاق">${ICON.x}</button></div>${html}</div></div>`;
  layer.firstElementChild.addEventListener('click', (e) => (e.target === e.currentTarget || e.target.closest('[data-close]')) && closeSheet());
  return $('.sheet', layer);
}
const say = (title, msg) => new Promise((ok) => {
  const s = sheet(title, `<p class="msg">${esc(msg)}</p><button class="btn main wide" data-close>حسنًا</button>`);
  s.closest('.shade').addEventListener('click', () => !layer.innerHTML && ok());
});
const ask = (title, msg, yes) => new Promise((ok) => {
  const s = sheet(title, `<p class="msg">${esc(msg)}</p><div class="acts"><button class="btn main" data-yes>${yes}</button><button class="btn" data-close>إلغاء</button></div>`);
  $('[data-yes]', s).addEventListener('click', () => {
    ok(true);
    closeSheet();
  });
  s.closest('.shade').addEventListener('click', () => !layer.innerHTML && ok(false));
});
const working = (msg) => {
  st.busy = msg;
  layer.innerHTML = msg ? `<div class="shade mid"><div class="boot"></div><p>${esc(msg)}</p></div>` : '';
};

/* ---------------- punching ---------------- */
/** Live photo, then one tap that confirms with Face ID. Resolves null when cancelled. */
const takePhoto = (needPhoto) => new Promise((ok, no) => {
  if (!needPhoto) {
    const s = sheet('تأكيد التسجيل', '<p class="msg">أكّد هويتك ببصمة الوجه أو رمز الهاتف.</p><button class="btn main wide" data-go>تأكيد</button>');
    let gone = false;
    $('[data-go]', s).addEventListener('click', () => ((gone = true), ok({ blob: null })));
    return s.closest('.shade').addEventListener('click', () => !layer.innerHTML && !gone && ok(null));
  }
  layer.innerHTML = `<div class="cam"><video playsinline muted></video><div class="ring"></div><p>ضع وجهك داخل الدائرة</p><div class="cam-acts"><button class="btn" data-x>إلغاء</button><button class="shot" aria-label="التقاط الصورة" disabled></button><button class="btn main" data-ok hidden>تأكيد</button></div></div>`;
  const video = $('video', layer);
  const shot = $('.shot', layer);
  let stop = () => {};
  let blob = null;
  let over = false;
  const end = () => {
    over = true;
    stop();
  };
  const begin = () => openCamera(video).then((s) => {
    if (over) return s();
    stop = s;
    shot.disabled = false;
  }, (e) => (end(), closeSheet(), no(e)));
  begin();
  shot.addEventListener('click', async () => {
    try {
      if (blob) { // take it again
        blob = null;
        $('img', layer)?.remove();
        $('[data-ok]', layer).hidden = true;
        $('.cam p', layer).textContent = 'ضع وجهك داخل الدائرة';
        shot.classList.remove('again');
        return;
      }
      blob = await snap(video);
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      $('.ring', layer).append(img);
      shot.classList.add('again');
      $('[data-ok]', layer).hidden = false;
      $('.cam p', layer).textContent = 'اضغط «تأكيد» ثم استخدم بصمة الوجه';
    } catch (e) {
      toast(e.message);
    }
  });
  $('[data-x]', layer).addEventListener('click', () => (end(), closeSheet(), ok(null)));
  $('[data-ok]', layer).addEventListener('click', () => (end(), ok({ blob })));
});

async function ensureLinked() {
  const ch = await challenge();
  if (ch.credId) return ch;
  working('');
  const go = await ask('ربط هاتفك بحسابك', 'سيُربط حسابك بهذا الهاتف ببصمة الوجه، ولن يعمل على هاتف آخر إلا بموافقة الإدارة.', 'ربط الهاتف');
  if (!go) return null;
  await linkPhone(ch, st.me.code);
  working('جارٍ تجهيز الكاميرا…');
  return challenge();
}

async function identify(title, send) {
  if (st.busy) return;
  try {
    working('جارٍ تحديد موقعك بدقة…');
    const place = await placeNow();
    st.place = place;
    if (!(await ensureLinked())) return;
    working('');
    const ch = await challenge(); // ready before the tap, so that Face ID opens at once
    const photo = await takePhoto(st.settings.selfie_required !== false);
    if (!photo) return;
    const web = await confirmIdentity(ch);
    let selfiePath = null;
    if (photo.blob) {
      working('جارٍ رفع الصورة…');
      selfiePath = await uploadPhoto(photo.blob);
    }
    working('جارٍ التسجيل…');
    const d = await send({ ...place, isMocked: false, deviceId: 'web', selfiePath, liveness: 'web', web, appVersion: VERSION });
    working('');
    await say(title, d.message + (d.late ? `. تأخير ${d.lateMinutes} دقيقة.` : ''));
  } catch (e) {
    working('');
    await say('لم يتم التسجيل', e.message);
  } finally {
    working('');
    closeSheet();
    load();
  }
}

const ACTS = {
  in: () => identify('تم تسجيل الحضور', (p) => fn('punch', { type: 'in', siteId: st.siteId, ...p })),
  out: () => identify('تم تسجيل الانصراف', (p) => fn('punch', { type: 'out', siteId: null, ...p })),
  'mission-start': () => identify('تم تسجيل الوصول', (p) => fn('mission', { action: 'start', ...p })),
  'mission-end': () => identify('انتهت المأمورية', (p) => fn('mission', { action: 'end', ...p })),
  'mission-new': () => formSheet('طلب مأمورية', `<label>جهة المأمورية<input name="destination" maxlength="200" /></label><label>الغرض<textarea name="purpose" rows="2" maxlength="500"></textarea></label>`,
    (f) => fn('mission', { action: 'request', destination: f.destination.value.trim(), purpose: f.purpose.value.trim() })),
  'mission-cancel': async () => (await ask('إلغاء المأمورية', 'هل تريد إلغاء المأمورية؟', 'إلغاء المأمورية')) && quick(() => fn('mission', { action: 'cancel' })),
  'req-new': newRequest,
  'req-cancel': async (b) => (await ask('إلغاء الطلب', 'هل تريد إلغاء هذا الطلب؟', 'إلغاء الطلب')) && quick(() => fn('request', { action: 'cancel', id: b.dataset.id })),
  place: () => locate(),
  reload: () => load(),
  logout: async () => (await ask('تسجيل الخروج', 'هل تريد تسجيل الخروج؟', 'خروج')) && signOut(),
};
async function quick(run) {
  try {
    toast((await run()).message || 'تم');
  } catch (e) {
    toast(e.message);
  }
  load();
}
function formSheet(title, fields, send) {
  const s = sheet(title, `<form novalidate>${fields}<p class="err" role="alert"></p><button class="btn main wide">إرسال الطلب</button></form>`);
  const f = $('form', s);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('button:not([type])', f);
    b.disabled = true;
    try {
      const d = await send(f);
      closeSheet();
      toast(d.message || 'تم الإرسال');
      load();
    } catch (x) {
      $('.err', f).textContent = x.message;
      b.disabled = false;
    }
  });
  return f;
}
function newRequest() {
  const opt = (o) => Object.entries(o).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  const f = formSheet('طلب جديد', `<label>نوع الطلب<select name="type">${opt({ leave: 'إجازة', permission: 'إذن', advance: 'سلفة' })}</select></label>
    <div data-for="leave"><label>نوع الإجازة<select name="leaveKind">${opt(LEAVE)}</select></label><div class="two"><label>من<input type="date" name="startDate" value="${today()}" /></label><label>إلى<input type="date" name="endDate" value="${today()}" /></label></div></div>
    <div data-for="permission" hidden><label>نوع الإذن<select name="permKind">${opt({ late: 'تأخير عن الحضور', early: 'انصراف مبكر' })}</select></label><div class="two"><label>اليوم<input type="date" name="permDate" value="${today()}" /></label><label>المدة بالدقائق<input type="number" name="minutes" inputmode="numeric" min="1" max="600" value="60" /></label></div></div>
    <div data-for="advance" hidden><label>المبلغ بالجنيه<input type="number" name="amount" inputmode="decimal" min="1" /></label></div>
    <label>ملاحظة<textarea name="note" rows="2" maxlength="500"></textarea></label>`, () => {
    const t = f.type.value;
    const body = { action: 'create', type: t, note: f.note.value.trim() };
    if (t === 'leave') Object.assign(body, { leaveKind: f.leaveKind.value, startDate: f.startDate.value, endDate: f.endDate.value });
    else if (t === 'permission') Object.assign(body, { permKind: f.permKind.value, permDate: f.permDate.value, minutes: Number(f.minutes.value) });
    else body.amount = Number(f.amount.value);
    return fn('request', body);
  });
  f.type.addEventListener('change', () => f.querySelectorAll('[data-for]').forEach((d) => (d.hidden = d.dataset.for !== f.type.value)));
}

/* ---------------- start ---------------- */
let drawnAt = 0;
function locate() {
  stopPlace?.();
  st.placeError = '';
  stopPlace = watchPlace((p) => {
    const first = !st.place;
    st.place = p;
    st.placeError = '';
    pickSite();
    if ((first || Date.now() - drawnAt > 4000) && st.tab === 'home' && st.me && !layer.innerHTML) {
      drawnAt = Date.now();
      draw();
    }
  }, (e) => {
    st.placeError = e.message;
    if (st.tab === 'home' && st.me && !layer.innerHTML) draw();
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !app.contains(b)) return;
  if (b.dataset.tab) {
    st.tab = b.dataset.tab;
    draw();
    scrollTo(0, 0);
  } else if (b.dataset.site) {
    st.siteId = b.dataset.site;
    draw();
  } else ACTS[b.dataset.act]?.(b);
});
whenSignedOut(() => {
  stopPlace?.();
  Object.assign(st, { me: null, place: null, sites: [], tab: 'home', open: null, mission: null });
  closeSheet();
  drawLogin();
});
function start() {
  draw();
  load();
  locate();
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && userId() && !layer.innerHTML && load());
setInterval(() => document.visibilityState === 'visible' && userId() && !layer.innerHTML && st.tab === 'home' && load(), 30000);
if (userId()) start();
else drawLogin();
