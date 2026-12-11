// Reads the text of a CV. Runs only inside a sandboxed frame with no access to the dashboard, the session or the network,
// so a harmful file can do nothing. Scanned pictures have no text: the answer is then empty.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/';
const LIMIT = 30000;

async function pdf(buf) {
  await import(`${PDFJS}pdf.worker.min.mjs`); // loaded first, so it runs right here and needs no worker
  const lib = await import(`${PDFJS}pdf.min.mjs`);
  const doc = await lib.getDocument({ data: new Uint8Array(buf), disableFontFace: true, isEvalSupported: false, useWasm: false }).promise;
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 12) && out.length < LIMIT; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    out += `${items.map((x) => (x.str || '') + (x.hasEOL ? '\n' : '')).join(' ')}\n`;
  }
  return out;
}

async function docx(buf) {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && v.getUint32(at, true) === 0x02014b50; n--) {
    const len = v.getUint16(at + 28, true);
    if (new TextDecoder().decode(new Uint8Array(buf, at + 46, len)) === 'word/document.xml') {
      const size = v.getUint32(at + 20, true);
      const local = v.getUint32(at + 42, true);
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = new Uint8Array(buf, start, size);
      let xml = '';
      if (v.getUint16(at + 10, true) === 0) xml = new TextDecoder().decode(raw);
      else {
        const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream()).getReader();
        for (let x = await r.read(); !x.done && xml.length < 4e6; x = await r.read()) xml += x.value;
      }
      return xml.replace(/<w:(tab|br)[^>]*>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return '';
}

addEventListener('message', async (e) => {
  if (e.source !== parent || !(e.data?.buf instanceof ArrayBuffer)) return;
  let text = '';
  try {
    const b = new Uint8Array(e.data.buf, 0, 4);
    if (b[0] === 0x25 && b[1] === 0x50) text = await pdf(e.data.buf);
    else if (b[0] === 0x50 && b[1] === 0x4b) text = await docx(e.data.buf);
  } catch (err) { console.warn('cv not read', err); }
  parent.postMessage({ cv: e.data.id, text: text.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').slice(0, LIMIT) }, '*');
});
parent.postMessage({ cvReady: true }, '*');
