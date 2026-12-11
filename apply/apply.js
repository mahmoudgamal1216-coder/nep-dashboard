// The public application page: the job, its questions and the CV. Everything from the server is written as text, never as HTML.
import { cvText } from '../js/cvread.js';
import { DEGREES } from '../js/screen.js';

const API = 'https://wpxvcmyenbfcjumjbhld.supabase.co/functions/v1/apply';
const job = new URLSearchParams(location.search).get('j') || '';
const body = document.getElementById('body');
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const done = (title, text) => body.replaceChildren(el('div', { className: 'done' }, el('h2', { textContent: title }), el('p', { textContent: text })));
const field = (text, input, optional) => {
  const l = el('label', {}, text);
  if (optional) l.append(el('span', { className: 'opt', textContent: ' (اختياري)' }));
  const id = `f${Math.random().toString(36).slice(2)}`;
  input.id = id;
  l.htmlFor = id;
  return el('div', {}, l, input);
};

async function start() {
  const title = document.getElementById('title');
  let d;
  try {
    d = await (await fetch(`${API}?job=${encodeURIComponent(job)}`)).json();
  } catch {
    title.textContent = 'تعذّر الاتصال';
    return done('تحقق من الإنترنت', 'ثم أعد فتح الصفحة.');
  }
  if (!d.title) {
    title.textContent = 'التقديم على وظيفة';
    return done('التقديم غير متاح', d.error || 'الرابط غير صحيح.');
  }
  title.textContent = d.title;
  document.title = `التقديم على وظيفة ${d.title}`;
  d.company = d.company.replace(/^NEAP\s*—\s*/, '');
  document.getElementById('company').textContent = d.company;

  const name = el('input', { required: true, maxLength: 120, autocomplete: 'name' });
  const phone = el('input', { required: true, type: 'tel', maxLength: 20, className: 'ltr', autocomplete: 'tel' });
  const email = el('input', { type: 'email', maxLength: 120, className: 'ltr', autocomplete: 'email' });
  const salary = el('input', { type: 'number', min: 0, max: 9999999, className: 'ltr', inputMode: 'numeric' });
  const file = el('input', { type: 'file', required: true, accept: '.pdf,.docx,.jpg,.jpeg,.png' });
  const consent = el('input', { type: 'checkbox', required: true });
  const trap = el('input', { name: 'website', tabIndex: -1, autocomplete: 'off' });
  const err = el('p', { className: 'err', role: 'alert' });
  const send = el('button', { type: 'submit', textContent: 'إرسال الطلب' });
  const read = {}; // question id → its answer
  const questions = d.questions.map((q) => {
    if (q.kind === 'years') {
      const i = el('input', { type: 'number', min: 0, max: 50, step: 'any', required: true, className: 'ltr', inputMode: 'decimal' });
      read[q.id] = () => i.value;
      return field(`${q.label} (عدد السنوات)`, i);
    }
    if (q.kind === 'degree') {
      const s = el('select', { required: true }, el('option', { value: '', textContent: 'اختر' }), ...DEGREES.map((t, n) => el('option', { value: n, textContent: t })));
      read[q.id] = () => s.value;
      return field(q.label, s);
    }
    const yes = q.kind === 'yes';
    const inputs = (yes ? ['نعم', 'لا'] : q.items).map((t, n) => [t, el('input', { type: yes ? 'radio' : 'checkbox', name: q.id, value: n, required: yes })]);
    read[q.id] = () => (yes ? inputs[0][1].checked : inputs.filter(([, i]) => i.checked).map(([, i]) => Number(i.value)));
    return el('div', { className: 'q' }, el('span', { textContent: yes ? q.label : `${q.label} (اختر ما تجيده)` }), el('div', { className: 'chips' }, ...inputs.map(([t, i]) => el('label', {}, i, t))));
  });
  const form = el('form', { noValidate: false },
    field('الاسم', name), el('div', { className: 'row' }, field('رقم الهاتف', phone), field('البريد الإلكتروني', email, true)),
    ...questions, field('الراتب الشهري المتوقع بالجنيه', salary, true), field('السيرة الذاتية: PDF أو Word أو صورة، حتى 4 ميجابايت', file),
    el('div', { className: 'hp', ariaHidden: 'true' }, trap),
    el('label', { className: 'ok' }, consent, el('span', { textContent: `أوافق على أن تحفظ ${d.company || 'الشركة'} بياناتي وسيرتي الذاتية لغرض التوظيف فقط.` })), err, send);
  if (d.about) body.append(el('p', { className: 'about', textContent: d.about }));
  body.append(form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (file.files[0].size > 4 * 1024 * 1024) return (err.textContent = 'حجم الملف أكبر من 4 ميجابايت.');
    if (phone.value.replace(/\D/g, '').length < 8) return (err.textContent = 'رقم الهاتف غير صحيح.');
    send.disabled = true;
    send.textContent = 'جارٍ الإرسال';
    try {
      const out = new FormData();
      out.append('data', JSON.stringify({ job, name: name.value, phone: phone.value, email: email.value, salary: salary.value, consent: consent.checked, website: trap.value,
        answers: Object.fromEntries(Object.entries(read).map(([k, f]) => [k, f()])), cvText: await cvText(file.files[0], 'read.html') }));
      out.append('cv', file.files[0], 'cv');
      const r = await (await fetch(API, { method: 'POST', body: out })).json();
      if (!r.ok) throw new Error(r.error);
      done('وصل طلبك، شكرًا لك', 'سنراجع سيرتك الذاتية ونتواصل معك.');
      scrollTo(0, 0);
    } catch (x) {
      err.textContent = /[؀-ۿ]/.test(x.message) ? x.message : 'تعذّر الإرسال. تحقق من الإنترنت ثم حاول مرة أخرى.';
      send.disabled = false;
      send.textContent = 'إرسال الطلب';
    }
  });
}
if (new URLSearchParams(location.search).has("i")) import("./invite.js");
else start();
