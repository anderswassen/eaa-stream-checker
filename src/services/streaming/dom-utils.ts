/**
 * Browser-side helpers injected into every page/frame via `addInitScript`.
 *
 * Two problems this solves:
 *
 *  1. Shadow DOM. Many modern players are web components whose <video>,
 *     <track> and control elements live inside a shadow root. Plain
 *     `document.querySelectorAll` does not pierce shadow roots, so the
 *     streaming detectors would see nothing. `__eaaDeepAll` / `__eaaDeepFind`
 *     walk open shadow roots recursively.
 *
 *  2. Dev-mode (tsx/esbuild). esbuild injects a `__name(fn, "name")` helper
 *     into functions to preserve their names. When such a function is
 *     serialized and shipped into the browser by `page.evaluate`, `__name`
 *     is undefined there and every evaluate throws `ReferenceError: __name is
 *     not defined` — silently disabling streaming analysis in development.
 *     A no-op `window.__name` shim makes those functions run in the browser.
 */
declare global {
  interface Window {
    /** Shadow-DOM-piercing querySelectorAll. Returns matches across open shadow roots. */
    __eaaDeepAll: (selector: string, root?: Document | Element | ShadowRoot) => Element[];
    /** Shadow-DOM-piercing querySelector. First match across open shadow roots, or null. */
    __eaaDeepFind: (selector: string, root?: Document | Element | ShadowRoot) => Element | null;
    /** Same as __eaaDeepAll but with (root, selector) order, mirroring element.querySelectorAll. */
    __eaaQ: (root: Document | Element | ShadowRoot, selector: string) => Element[];
  }
}

export const BROWSER_INIT_SCRIPT = `
(() => {
  if (typeof window.__name === 'undefined') {
    window.__name = function (target) { return target; };
  }

  window.__eaaDeepAll = function (selector, root) {
    root = root || document;
    var out = [];
    var visit = function (node) {
      if (!node || !node.querySelectorAll) return;
      node.querySelectorAll(selector).forEach(function (el) { out.push(el); });
      node.querySelectorAll('*').forEach(function (el) {
        if (el.shadowRoot) visit(el.shadowRoot);
      });
    };
    if (root.shadowRoot) visit(root.shadowRoot);
    visit(root);
    return out;
  };

  window.__eaaDeepFind = function (selector, root) {
    var all = window.__eaaDeepAll(selector, root);
    return all.length ? all[0] : null;
  };

  window.__eaaQ = function (root, selector) {
    return window.__eaaDeepAll(selector, root);
  };
})();
`;
