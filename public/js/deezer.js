// Deezer's free music API (no key), called straight from the visitor's browser as a
// script with a callback (JSONP), like itunes.js. We use it because it tells us how many
// fans each artist has, which Apple's search doesn't.
// Deezer allows about 50 calls every 5 seconds, so calls go out a few at a time.

const MAX_AT_ONCE = 6;
let n = 0;
let running = 0;
const waiting = [];

export function deezer(path, params = {}, timeout = 8000) {
  return new Promise((resolve, reject) => {
    waiting.push(() => send(path, params, timeout).then(resolve, reject).finally(() => {
      running--;
      next();
    }));
    next();
  });
}

function next() {
  while (running < MAX_AT_ONCE && waiting.length) {
    running++;
    waiting.shift()();
  }
}

function send(path, params, timeout) {
  return new Promise((resolve, reject) => {
    const name = `__deezer${Date.now()}${n++}`;
    const script = document.createElement('script');
    const done = (fn, value) => {
      clearTimeout(timer);
      delete window[name];
      script.remove();
      fn(value);
    };
    const timer = setTimeout(() => done(reject, new Error('Deezer timed out')), timeout);
    window[name] = (data) => (data?.error ? done(reject, new Error(data.error.message || 'Deezer error')) : done(resolve, data));
    script.onerror = () => done(reject, new Error('Deezer failed'));
    const query = new URLSearchParams({ ...params, output: 'jsonp', callback: name });
    script.src = `https://api.deezer.com/${path}?${query}`;
    document.head.append(script);
  });
}
