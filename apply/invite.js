// The applicant's interview invitation: when and where, add it to his calendar, confirm or ask for another time.
const API = 'https://wpxvcmyenbfcjumjbhld.supabase.co/functions/v1/apply';
const token = new URLSearchParams(location.search).get('i') || '';
const body = document.getElementById('body');
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const MODES = { office: 'في مقر الشركة', site: 'في الموقع', phone: 'مكالمة هاتفية', video: 'مكالمة فيديو' };
const STATE = { confirmed: 'أكّدت حضورك. ننتظرك في الموعد.', declined: 'سجّلنا اعتذارك. شكرًا لإبلاغنا.', other: 'وصلنا طلبك بموعد آخر، وسنتواصل معك.' };
const day = (k) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${k}T12:00:00Z`));
const t12 = (t) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'صباحًا' : 'مساءً'}`;
};

function ics(d) {
  const [h, m] = (d.time || '10:00').split(':').map(Number);
  const s = new Date(`${d.date}T00:00:00Z`);
  s.setUTCHours(h, m);
  const e = new Date(s.getTime() + (d.duration || 45) * 6e4);
  const f = (x) => x.toISOString().replace(/[-:]/g, '').slice(0, 15);
  const c = (x) => String(x).replace(/[\;,]/g, (y) => `\\${y}`).replace(/\r?\n/g, '\\n');
  const where = d.mode === 'video' ? d.link : d.mode === 'phone' ? MODES.phone : d.location || MODES[d.mode];
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MGS HR System//AR', 'BEGIN:VEVENT', `UID:${token}@mgs-hr`, `DTSTAMP:${f(new Date())}Z`,
    `DTSTART;TZID=Africa/Cairo:${f(s)}`, `DTEND;TZID=Africa/Cairo:${f(e)}`, `SUMMARY:${c(`مقابلة وظيفة ${d.job}، ${d.company}`)}`, `LOCATION:${c(where || '')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT120M', 'ACTION:DISPLAY', 'DESCRIPTION:موعد المقابلة بعد ساعتين', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), download: 'موعد المقابلة.ics' });
  a.click();
}

async function show() {
  const title = document.getElementById('title');
  title.textContent = 'دعوة لمقابلة شخصية';
  document.title = 'دعوة لمقابلة شخصية';
  let d;
  try {
    d = await (await fetch(`${API}?invite=${encodeURIComponent(token)}`)).json();
  } catch {
    return body.replaceChildren(el('div', { className: 'done' }, el('h2', { textContent: 'تعذّر الاتصال' }), el('p', { textContent: 'تحقق من الإنترنت ثم أعد فتح الصفحة.' })));
  }
  if (!d.date) return body.replaceChildren(el('div', { className: 'done' }, el('h2', { textContent: 'الرابط غير صحيح' }), el('p', { textContent: d.error || '' })));
  d.company = String(d.company || '').replace(/^NEAP\s*—\s*/, '');
  document.getElementById('company').textContent = d.company;

  const where = d.mode === 'phone' ? 'سنتصل بك على رقم هاتفك.' : d.mode === 'video' ? 'مكالمة فيديو، والرابط بالأسفل.' : d.location || MODES[d.mode];
  const facts = el('dl', { className: 'facts' },
    el('dt', { textContent: 'الوظيفة' }), el('dd', { textContent: d.job }),
    el('dt', { textContent: 'اليوم' }), el('dd', { textContent: day(d.date) }),
    ...(d.time ? [el('dt', { textContent: 'الساعة' }), el('dd', { textContent: `${t12(d.time)}، لمدة ${d.duration} دقيقة تقريبًا` })] : []),
    el('dt', { textContent: 'نوع المقابلة' }), el('dd', { textContent: MODES[d.mode] || '' }),
    el('dt', { textContent: d.mode === 'video' || d.mode === 'phone' ? 'التفاصيل' : 'المكان' }), el('dd', { textContent: where }));
  const parts = [el('p', { className: 'about', textContent: `مرحبًا ${d.name}، يسعدنا لقاؤك في مقابلة شخصية.` }), facts];
  if (d.mode === 'video' && /^https:\/\//.test(d.link)) parts.push(el('a', { className: 'btn-link', href: d.link, target: '_blank', rel: 'noopener noreferrer', textContent: 'فتح رابط المكالمة' }));
  if (d.closed) {
    parts.push(el('p', { className: 'state', textContent: 'انتهى موعد هذه المقابلة.' }));
    return body.replaceChildren(...parts);
  }
  const state = el('p', { className: 'state', role: 'status', textContent: STATE[d.confirm] || '' });
  const cal = el('button', { type: 'button', className: 'ghost', textContent: 'أضف الموعد إلى تقويم هاتفك' });
  cal.onclick = () => ics(d);
  const note = el('textarea', { maxLength: 500, rows: 3, placeholder: 'اكتب الأوقات المناسبة لك' });
  const noteBox = el('div', { hidden: d.confirm !== 'other' }, el('label', { textContent: 'ما الموعد المناسب لك؟' }), note);
  if (d.confirm === 'other') note.value = d.note || '';
  const err = el('p', { className: 'err', role: 'alert' });
  const send = async (answer, btn) => {
    err.textContent = '';
    if (answer === 'other' && noteBox.hidden) {
      noteBox.hidden = false;
      return note.focus();
    }
    if (answer === 'other' && note.value.trim().length < 3) return (err.textContent = 'اكتب الموعد المناسب لك.');
    const all = [...body.querySelectorAll('.choices button')];
    all.forEach((b) => (b.disabled = true));
    try {
      const r = await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invite: token, answer, note: answer === 'other' ? note.value.trim() : '' }) })).json();
      if (!r.ok) throw new Error(r.error);
      state.textContent = STATE[answer];
      if (answer !== 'other') noteBox.hidden = true;
    } catch (x) {
      err.textContent = /[؀-ۿ]/.test(x.message) ? x.message : 'تعذّر الإرسال. حاول مرة أخرى.';
    }
    all.forEach((b) => (b.disabled = false));
    btn.blur();
  };
  const b = (text, answer, cls = '') => {
    const x = el('button', { type: 'button', className: cls, textContent: text });
    x.onclick = () => send(answer, x);
    return x;
  };
  parts.push(state, el('div', { className: 'choices' }, b('أؤكد الحضور', 'confirmed'), b('أطلب موعدًا آخر', 'other', 'ghost'), b('أعتذر عن المقابلة', 'declined', 'ghost')), noteBox, err, cal);
  body.replaceChildren(...parts);
}
show();
