// src/walkthrough/firewall.js
//
// The last-line network seal for the walkthrough: nothing may reach Supabase,
// Stripe, Plaid, the alert endpoints or any other backend. Every integration
// already returns a simulated answer before it would call out (the guards in
// src/lib), so this is the net under them, not the mechanism: a call somebody
// missed is refused here and logged, which turns "we think nothing leaks"
// into something a test can assert on (window.__pcWalkthrough.blocked).
//
// Allowed: this origin, data:, blob:, about:, and the two Google Fonts hosts
// index.html already uses. Everything else is refused.
//
// Nothing runs while this file is being imported: the browser's own functions
// are captured inside installFirewall(), each wrapper only if the API exists
// in this browser, each in its own try/catch so one failure cannot stop the
// next.

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// Elements that load a URL the moment it is assigned: [constructor, property, log name].
const URL_PROPS = [
  ['HTMLScriptElement', 'src', 'script'],
  ['HTMLIFrameElement', 'src', 'iframe'],
  ['HTMLImageElement', 'src', 'img'],
  ['HTMLLinkElement', 'href', 'link'],
];
// The same pairs for setAttribute, by tag name.
const URL_ATTRS = { SCRIPT: 'src', IFRAME: 'src', IMG: 'src', LINK: 'href' };

function isAllowed(url) {
  let u;
  try { u = new URL(String(url), window.location.href); } catch { return false; }
  if (u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'about:') return true;
  if (u.origin === window.location.origin) return true;
  // A socket back to this same host (the dev server's reload channel) is same-origin in all but scheme.
  if ((u.protocol === 'ws:' || u.protocol === 'wss:') && u.host === window.location.host) return true;
  return u.protocol === 'https:' && FONT_HOSTS.includes(u.hostname);
}

/**
 * Install the wrappers. `log(kind, url)` is called for every refused request.
 * Returns the wrappers that could not be installed, as [{ item, message }]
 * (empty when all is well).
 */
export function installFirewall(log) {
  const failed = [];
  const each = (item, fn) => {
    try { fn(); } catch (err) { failed.push({ item, message: String(err?.message ?? err) }); }
  };
  const refuse = (kind, url) => {
    try { log(kind, String(url)); } catch { /* a refusal must never throw into the caller */ }
  };

  // fetch rejects exactly like an offline browser, so every existing catch and fallback runs.
  each('fetch', () => {
    if (typeof window.fetch !== 'function') return;
    const realFetch = window.fetch;
    window.fetch = function fetch(input, init) {
      const url = typeof input === 'string' ? input : (input?.url ?? input);
      if (isAllowed(url)) return realFetch.call(window, input, init);
      refuse('fetch', url);
      return Promise.reject(new TypeError('Failed to fetch'));
    };
  });

  each('xhr', () => {
    if (typeof XMLHttpRequest === 'undefined') return;
    const realOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function open(method, url) {
      if (!isAllowed(url)) {
        refuse('xhr', url);
        throw new TypeError('Failed to open the request');
      }
      // `arguments`, not named params: open(method, url) and open(method, url, undefined) differ (async vs sync).
      return realOpen.apply(this, arguments);
    };
  });

  each('beacon', () => {
    if (typeof navigator.sendBeacon !== 'function') return;
    const realBeacon = navigator.sendBeacon;
    navigator.sendBeacon = function sendBeacon(url, data) {
      if (isAllowed(url)) return realBeacon.call(navigator, url, data);
      refuse('beacon', url);
      return false;
    };
  });

  ['WebSocket', 'EventSource'].forEach(name => each(name, () => {
    const Real = window[name];
    if (typeof Real !== 'function') return;
    const Guarded = function (url, ...rest) {
      if (!isAllowed(url)) {
        refuse(name, url);
        throw new TypeError(`Failed to construct '${name}'`);
      }
      return new Real(url, ...rest);
    };
    Guarded.prototype = Real.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(state => { if (state in Real) Guarded[state] = Real[state]; });
    window[name] = Guarded;
  }));

  // A refused src / href is dropped: the element simply never loads (no load and no error event).
  URL_PROPS.forEach(([ctorName, prop, kind]) => each(`${kind}.${prop}`, () => {
    const Ctor = window[ctorName];
    const desc = Ctor && Object.getOwnPropertyDescriptor(Ctor.prototype, prop);
    if (!desc || !desc.set) return;
    Object.defineProperty(Ctor.prototype, prop, {
      ...desc,
      set(value) {
        if (isAllowed(value)) desc.set.call(this, value);
        else refuse(kind, value);
      },
    });
  }));

  each('setAttribute', () => {
    if (typeof Element === 'undefined') return;
    const realSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function setAttribute(name, value) {
      const guarded = URL_ATTRS[this.tagName];
      if (guarded && String(name).toLowerCase() === guarded && !isAllowed(value)) {
        refuse(this.tagName.toLowerCase(), value);
        return undefined;
      }
      return realSetAttribute.apply(this, arguments);
    };
  });

  return failed;
}
