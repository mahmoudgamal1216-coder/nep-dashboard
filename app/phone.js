// The phone's own parts: place, camera and passkey (Face ID / fingerprint).
import { fn, userId } from './api.js?v=1';

/* ---------- place ---------- */
export const metres = (aLat, aLng, bLat, bLng) => {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
};
const placeError = (e) => new Error(e.code === 1 ? 'يجب السماح باستخدام الموقع: الإعدادات، ثم الخصوصية والأمن، ثم خدمات الموقع، ثم Safari، واختر «أثناء استخدام التطبيق» مع تفعيل «الموقع الدقيق».'
  : 'تعذّر تحديد موقعك. انتقل إلى مكان مفتوح وحاول مرة أخرى.');
const point = (p) => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });

/** A fresh place: the most accurate fix within a few seconds. */
export const placeNow = () => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error('متصفحك لا يدعم تحديد الموقع.'));
  let best = null;
  const done = (err) => {
    clearTimeout(soft);
    clearTimeout(hard);
    navigator.geolocation.clearWatch(id);
    best ? ok(best) : no(placeError(err || { code: 3 }));
  };
  const id = navigator.geolocation.watchPosition((p) => {
    if (Date.now() - p.timestamp > 15000) return; // an old fix
    if (!best || p.coords.accuracy < best.accuracy) best = point(p);
    if (best.accuracy <= 25) done();
  }, (e) => (e.code === 1 || !best) && done(e), { enableHighAccuracy: true, maximumAge: 0, timeout: 24000 });
  const soft = setTimeout(() => best && done(), 9000);
  const hard = setTimeout(done, 25000);
});
export function watchPlace(onPoint, onError) {
  if (!navigator.geolocation) return () => {};
  const id = navigator.geolocation.watchPosition((p) => onPoint(point(p)), (e) => onError(placeError(e)), { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  return () => navigator.geolocation.clearWatch(id);
}

/* ---------- camera ---------- */
export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('متصفحك لا يدعم الكاميرا. حدّث نظام الهاتف.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'يجب السماح باستخدام الكاميرا. افتح إعدادات Safari واسمح بالكاميرا لهذا الموقع.' : 'تعذّر فتح الكاميرا. أغلق التطبيقات الأخرى وحاول مرة أخرى.');
  }
  video.srcObject = stream;
  await video.play();
  return () => stream.getTracks().forEach((t) => t.stop());
}
export const snap = (video) => new Promise((ok, no) => {
  const side = Math.min(video.videoWidth, video.videoHeight);
  if (!side) return no(new Error('الكاميرا لم تجهز بعد.'));
  const c = document.createElement('canvas');
  c.width = c.height = Math.min(720, side);
  c.getContext('2d').drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, c.width, c.width);
  c.toBlob((b) => (b ? ok(b) : no(new Error('تعذّر التقاط الصورة.'))), 'image/jpeg', 0.86);
});

/* ---------- passkey ---------- */
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const face = (e) => (e.name === 'NotAllowedError' ? new Error('لم يكتمل التأكيد ببصمة الوجه. حاول مرة أخرى.') : new Error('تعذّر التأكيد ببصمة الوجه. تأكد من تفعيل رمز قفل للهاتف وتفعيل iCloud Keychain.'));

/** A one-time number from the server; credId is null until this phone is linked. */
export const challenge = () => fn('web', { action: 'challenge' });

export async function linkPhone(ch, name) {
  if (!window.PublicKeyCredential) throw new Error('نظام الهاتف قديم. حدّث iOS إلى 16 أو أحدث.');
  let c;
  try {
    c = await navigator.credentials.create({ publicKey: {
      challenge: bytes(ch.challenge), rp: { name: 'نصار للهندسة' }, user: { id: new TextEncoder().encode(userId()), name, displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }], attestation: 'none', timeout: 60000,
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' } } });
  } catch (e) {
    throw face(e);
  }
  return fn('web', { action: 'register', id: text(c.rawId), publicKey: text(c.response.getPublicKey()), clientData: text(c.response.clientDataJSON), authData: text(c.response.getAuthenticatorData()) });
}

/** Face ID on this phone → the proof the server checks. Call it straight from a tap. */
export async function confirmIdentity(ch) {
  let a;
  try {
    a = await navigator.credentials.get({ publicKey: { challenge: bytes(ch.challenge), allowCredentials: [{ type: 'public-key', id: bytes(ch.credId) }], userVerification: 'required', timeout: 60000 } });
  } catch (e) {
    throw face(e);
  }
  return { id: text(a.rawId), clientData: text(a.response.clientDataJSON), authData: text(a.response.authenticatorData), signature: text(a.response.signature) };
}
