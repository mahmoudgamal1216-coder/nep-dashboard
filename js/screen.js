// The CV filter. Pure functions: reads what the applicant answered and what his CV says, and measures both against the job.
// It never rejects anyone. It only sorts people into: fits, close (look at him yourself), far.

export const NEED = { must: ['أساسي', 3], important: ['مهم', 2], plus: ['ميزة إضافية', 1] };
export const DEGREES = ['بدون مؤهل', 'مؤهل متوسط', 'مؤهل فوق متوسط', 'بكالوريوس أو ليسانس', 'ماجستير أو دكتوراه'];
export const STRICT = { flexible: ['مرن', 65, 40], balanced: ['متوازن', 75, 50], strict: ['دقيق', 85, 60] };
export const VERDICTS = { fit: ['مناسب', 'ok'], review: ['قريب من الشروط', 'warn'], far: ['بعيد عن الشروط', 'off'] };

export function norm(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[ً-ْـ​-‏‪-‮]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g, ' ').trim();
}
const ESC = /[.*+?^${}()|[\]\\]/g;
/** Does the text mention the word? "AutoCAD/أوتوكاد" = either spelling; spaces and dashes inside a word do not matter. */
export function mentions(text, item) {
  return item.split('/').map(norm).filter(Boolean).some((w) => {
    const body = w.split(/[\s\-_.]+/).map((p) => p.replace(ESC, '\\$&')).join('[\\s\\-_.]*');
    return new RegExp(`(^|[^\\p{L}\\p{N}])(?:ال|وال|و|بال|ب)?${body}(?![\\p{L}\\p{N}])`, 'u').test(text);
  });
}

/** Best guesses from a CV, used only where the applicant was not asked (a CV that came by e-mail or WhatsApp). */
export function readCv(raw) {
  const text = norm(raw);
  const years = [...text.matchAll(/(\d{1,2})\s*\+?\s*(?:years?|yrs?|سنوات|سنه|سنين|اعوام|عام)(?![\p{L}])/gu)].map((m) => Number(m[1])).filter((n) => n > 0 && n <= 40);
  // "2019 – 2023", "2021 - present": the span of the working dates
  const now = new Date().getFullYear();
  let span = 0;
  for (const m of text.matchAll(/\b((?:19|20)\d\d)\s*(?:-|–|—|to|الي|حتي)\s*((?:19|20)\d\d|present|now|current|الان|حتي الان|تاريخه)/g)) {
    const to = /^\d/.test(m[2]) ? Number(m[2]) : now;
    if (to >= Number(m[1]) && to <= now) span = Math.max(span, to - Number(m[1]));
  }
  const degree = /\b(master|msc|m\.sc|phd|doctorate)\b|ماجستير|دكتوراه/.test(text) ? 4
    : /\b(bachelor|bsc|b\.sc|b\.a|ba|faculty|university)\b|بكالوريوس|ليسانس|كليه/.test(text) ? 3
      : /\bdiploma\b|دبلوم|معهد/.test(text) ? 2 : null;
  const phone = (String(raw).normalize('NFKC').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s\-()]/g, '').match(/(?:\+?20)?01[0125]\d{8}/) || [''])[0].replace(/^\+?20/, '0').replace(/^00/, '0');
  const email = (String(raw).match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/) || [''])[0];
  return { years: years.length ? Math.max(...years) : span || null, yearsSure: years.length > 0, degree, phone, email };
}

/** One condition: { s: 0..1 or null when unknown, why }. */
function measure(c, a, text, cv) {
  const asked = a.answers?.[c.id];
  if (c.kind === 'years') {
    const v = asked !== '' && asked != null && Number.isFinite(Number(asked)) ? Number(asked) : null;
    const n = v ?? cv.years;
    if (n == null) return { s: null, why: 'غير مذكورة' };
    const min = Number(c.min) || 1;
    return { s: Math.min(1, n / min), why: `${v == null ? 'من السيرة تقريبًا: ' : ''}${n} من ${min} سنوات` };
  }
  if (c.kind === 'degree') {
    const n = asked !== '' && asked != null && DEGREES[Number(asked)] ? Number(asked) : cv.degree;
    if (n == null) return { s: null, why: 'غير مذكور' };
    const gap = Number(c.min) - n;
    return { s: gap <= 0 ? 1 : gap === 1 ? 0.5 : 0, why: DEGREES[n] };
  }
  if (c.kind === 'yes') {
    const v = asked === true || asked === 'yes' ? 1 : asked === false || asked === 'no' ? 0 : null;
    return { s: v, why: v == null ? 'لم يُسأل' : v ? 'نعم' : 'لا' };
  }
  // skills: what he ticked and what his CV mentions
  const items = (c.items || []).filter(Boolean);
  if (!items.length) return { s: null, why: '' };
  if (!Array.isArray(asked) && !text) return { s: null, why: 'لم تُقرأ السيرة' };
  const got = items.map((it, i) => {
    const said = Array.isArray(asked) && asked.map(Number).includes(i);
    const found = !!text && mentions(text, it);
    return { name: it.split('/')[0].trim(), s: found ? 1 : said ? (text ? 0.8 : 0.9) : 0, onlySaid: said && !found && !!text };
  });
  // some PDFs store Arabic letters without their dots: not finding a word there means nothing
  if (!Array.isArray(asked) && /[\u066e\u066f\u06a1]/.test(text) && got.some((g) => !g.s)) return { s: null, why: 'لم تُقرأ السيرة بوضوح، راجعها بنفسك' };
  const has = got.filter((g) => g.s);
  const no = got.filter((g) => !g.s);
  const said = got.filter((g) => g.onlySaid);
  return { s: got.reduce((t, g) => t + g.s, 0) / got.length,
    why: [has.length ? `لديه: ${has.map((g) => g.name).join('، ')}` : '', no.length ? `لم تظهر: ${no.map((g) => g.name).join('، ')}` : '', said.length ? `ذكرها ولم تظهر في سيرته: ${said.map((g) => g.name).join('، ')}` : ''].filter(Boolean).join('. ') };
}

/** The applicant against the job: score out of 100, verdict, and the reason for each condition. */
export function screen(job, a) {
  const text = norm(a.cvText);
  const cv = readCv(a.cvText);
  const list = (job.criteria || []).map((c) => ({ c, ...measure(c, a, text, cv) }));
  if (job.salaryMax && a.expectedSalary) {
    const over = a.expectedSalary / job.salaryMax - 1;
    list.push({ c: { label: 'الراتب المتوقع', need: 'important', kind: 'salary' }, s: over <= 0 ? 1 : over <= 0.1 ? 0.8 : over <= 0.25 ? 0.5 : 0, why: over <= 0 ? 'في حدود الميزانية' : `أعلى من الميزانية بنسبة ${Math.round(over * 100)}%` });
  }
  const w = (x) => NEED[x.c.need]?.[1] || 1;
  const total = list.reduce((t, x) => t + w(x), 0);
  // Not knowing is not failing: an unknown counts as half, and the person is shown for a look.
  const score = total ? Math.round((list.reduce((t, x) => t + w(x) * (x.s ?? 0.5), 0) / total) * 100) : 100;
  const [, pass, near] = STRICT[job.strictness] || STRICT.flexible;
  const missing = list.filter((x) => x.c.need === 'must' && x.s != null && x.s < 0.6);
  const unknown = list.filter((x) => x.s == null);
  const musts = list.filter((x) => x.c.need === 'must');
  const verdict = score >= pass && !missing.length && !unknown.some((x) => x.c.need === 'must') ? 'fit'
    : score >= near || (musts.length > 0 && !missing.length) ? 'review' : 'far';
  return { score, verdict, list, missing, unknown };
}
