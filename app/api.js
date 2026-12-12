// The only file that talks to the server. No library: a few REST calls to Supabase.
const URL_ = 'https://wpxvcmyenbfcjumjbhld.supabase.co';
const KEY = 'sb_publishable_r91Y74I1bIFzptG_vuA3Fw_SsGcv6QR'; // public key: the database rules protect the data
const EMAIL_DOMAIN = 'nep-attendance.local';
const STORE = 'mgs-employee-session';
const NO_NET = 'لا يوجد اتصال بالإنترنت أو الاتصال ضعيف. حاول مرة أخرى.';

let session = null;
try {
  session = JSON.parse(localStorage.getItem(STORE) || 'null');
} catch { /* damaged: sign in again */ }
let onSignedOut = () => {};
export const whenSignedOut = (fn) => (onSignedOut = fn);
export const userId = () => session?.uid || null;

const keep = (s) => {
  session = s;
  if (s) localStorage.setItem(STORE, JSON.stringify(s));
  else localStorage.removeItem(STORE);
};
const net = async (path, opt = {}) => {
  try {
    return await fetch(URL_ + path, { ...opt, headers: { apikey: KEY, ...opt.headers } });
  } catch {
    throw new Error(NO_NET);
  }
};
async function grant(type, body) {
  const res = await net(`/auth/v1/token?grant_type=${type}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.error_description || d.msg || ''), { status: res.status, code: d.error_code });
  keep({ at: d.access_token, rt: d.refresh_token, exp: Date.now() + d.expires_in * 1000, uid: d.user.id });
}
export async function signIn(code, password) {
  try {
    await grant('password', { email: `${code.trim().toLowerCase()}@${EMAIL_DOMAIN}`, password });
  } catch (e) {
    if (!e.status) throw e;
    const m = `${e.code} ${e.message}`.toLowerCase();
    throw new Error(m.includes('invalid') ? 'الرمز أو كلمة المرور غير صحيحة.' : m.includes('ban') ? 'حسابك موقوف. يُرجى التواصل مع الإدارة.'
      : e.status === 429 ? 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.' : 'تعذّر تسجيل الدخول.');
  }
}
export async function signOut() {
  const at = session?.at;
  keep(null);
  if (at) net('/auth/v1/logout?scope=local', { method: 'POST', headers: { Authorization: `Bearer ${at}` } }).catch(() => {});
  onSignedOut();
}
let refreshing = null;
async function token(force) {
  if (!session) throw new Error('يجب تسجيل الدخول أولًا.');
  if (force || session.exp - Date.now() < 60000) {
    refreshing ||= grant('refresh_token', { refresh_token: session.rt }).finally(() => (refreshing = null));
    try {
      await refreshing;
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 429) {
        signOut();
        throw new Error('انتهت الجلسة. سجّل الدخول مرة أخرى.');
      }
      throw new Error(NO_NET);
    }
  }
  return session.at;
}
async function call(path, opt = {}) {
  const go = async (force) => net(path, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${await token(force)}` } });
  const res = await go(false);
  return res.status === 401 ? go(true) : res;
}
export async function rows(query) {
  const res = await call(`/rest/v1/${query}`);
  if (!res.ok) throw new Error('تعذّر تحميل البيانات. حاول مرة أخرى.');
  return res.json();
}
/** Inserts a row the signed-in user may add (read receipts); a repeat is ignored. */
export async function addRow(table, body) {
  const res = await call(`/rest/v1/${table}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(body) });
  if (!res.ok && res.status !== 409) throw new Error('تعذّر الحفظ. حاول مرة أخرى.');
}
/** Writes rows through the database API (row rules decide what is allowed); throws the database's Arabic message. */
export async function write(method, path, body, prefer = 'return=minimal') {
  const res = await call(`/rest/v1/${path}`, { method, headers: { 'Content-Type': 'application/json', Prefer: prefer }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(/[\u0600-\u06FF]/.test(d.message || '') ? d.message : 'تعذّر الحفظ. حاول مرة أخرى.');
  }
}
/** Calls a database function the signed-in user may run (row rules apply). */
export async function rpcCall(name, args = {}) {
  const res = await call(`/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (!res.ok) throw new Error('تعذّر تحميل البيانات. حاول مرة أخرى.');
  return res.json();
}
/** Calls the server function; throws its Arabic message when the answer is no. */
export async function fn(route, body) {
  const res = await call(`/functions/v1/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!d.ok) throw Object.assign(new Error(d.message || 'تعذّر الاتصال بالخادم. حاول مرة أخرى.'), { reason: d.reason });
  return d;
}
export async function uploadPhoto(blob) {
  const now = new Date();
  const day = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const path = `${userId()}/${day}/${now.getTime()}.jpg`;
  const res = await call(`/storage/v1/object/selfies/${path}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: blob });
  if (!res.ok) throw new Error('تعذّر رفع الصورة. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.');
  return path;
}
