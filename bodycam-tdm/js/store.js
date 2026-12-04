// ---------------------------------------------------------------
// store.js  -  saved settings + lifetime stats (localStorage, always wrapped: it can be blocked or empty)
// ---------------------------------------------------------------
const KEY = 'bodycam-tdm-v1';

export function loadStore() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY));
    return o && typeof o === 'object' ? o : {};
  } catch { return {}; }
}

export function saveStore(o) {
  try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode etc. */ }
}
