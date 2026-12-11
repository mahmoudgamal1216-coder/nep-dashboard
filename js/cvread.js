// The text inside a CV file (PDF or Word), read in a sealed frame: apply/read.html. '' when it cannot be read.
export function cvText(file, page = 'apply/read.html') {
  return new Promise((done) => {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.hidden = true;
    const id = Math.random().toString(36);
    const end = (text) => {
      removeEventListener('message', on);
      clearTimeout(timer);
      f.remove();
      done(text);
    };
    const timer = setTimeout(() => end(''), 20000);
    const on = async (e) => {
      if (e.source !== f.contentWindow) return;
      if (e.data?.cvReady) f.contentWindow.postMessage({ id, buf: await file.arrayBuffer() }, '*');
      else if (e.data?.cv === id) end(String(e.data.text || ''));
    };
    addEventListener('message', on);
    f.src = page;
    document.body.append(f);
  });
}
