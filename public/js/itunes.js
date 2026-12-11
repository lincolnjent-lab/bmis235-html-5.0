// Apple's free music search (no key), called straight from the visitor's browser.
// It's loaded as a script with a callback (JSONP), which works from any page.
// Calls from our server get turned away when Apple is busy; each visitor's own
// browser has its own limit, so it's far more reliable this way.

let n = 0;
export function searchApple(params, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const name = `__apple${Date.now()}${n++}`;
    const script = document.createElement('script');
    const done = (fn, value) => {
      clearTimeout(timer);
      delete window[name];
      script.remove();
      fn(value);
    };
    const timer = setTimeout(() => done(reject, new Error('Apple search timed out')), timeout);
    window[name] = (data) => done(resolve, data?.results || []);
    script.onerror = () => done(reject, new Error('Apple search failed'));
    const query = new URLSearchParams({ country: 'us', ...params, callback: name });
    script.src = `https://itunes.apple.com/search?${query}`;
    document.head.append(script);
  });
}

export const squash = (s = '') => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
