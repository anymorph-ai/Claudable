/**
 * Preview Inspector Bridge Script
 * Installed into scaffolded Next.js projects at public/__claudable_inspector.js.
 * Provides:
 *  1. Lovable-style Visual Element Picker (toggleable via postMessage, completely inert when off)
 *  2. Browser runtime error forwarding (window.onerror + unhandledrejection) for 1-click Fix with AI
 *  3. SPA route synchronization back to Claudable's preview address bar
 */

import fs from 'node:fs/promises';
import path from 'node:path';

export const PREVIEW_INSPECTOR_FILENAME = '__claudable_inspector.js';

export const PREVIEW_INSPECTOR_SCRIPT = `/* Claudable Preview Bridge (dev-only) */
(function () {
  if (typeof window === 'undefined' || window.__claudableInspectorInitialized) return;
  window.__claudableInspectorInitialized = true;

  var enabled = false;
  var overlay = null;
  var label = null;
  var lastReportedError = '';
  var lastErrorAt = 0;

  function postToParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, '*');
      }
    } catch (_) {}
  }

  function reportRoute() {
    try {
      var route = window.location.pathname + window.location.search + window.location.hash;
      postToParent({ type: 'claudable:preview:route', path: route || '/' });
    } catch (_) {}
  }

  // Track client-side navigation
  try {
    var origPush = history.pushState;
    var origReplace = history.replaceState;
    history.pushState = function () {
      var res = origPush.apply(this, arguments);
      reportRoute();
      return res;
    };
    history.replaceState = function () {
      var res = origReplace.apply(this, arguments);
      reportRoute();
      return res;
    };
    window.addEventListener('popstate', reportRoute);
    window.addEventListener('hashchange', reportRoute);
    window.addEventListener('load', reportRoute);
  } catch (_) {}

  // Forward runtime errors to parent for 1-click Fix with AI
  function forwardError(msg) {
    var text = String(msg || '').trim();
    if (!text) return;
    var now = Date.now();
    if (text === lastReportedError && now - lastErrorAt < 2500) return;
    lastReportedError = text;
    lastErrorAt = now;
    postToParent({
      type: 'claudable:preview:error',
      message: text.slice(0, 2000),
      route: window.location.pathname || '/',
    });
  }

  window.addEventListener('error', function (event) {
    var err = event.error;
    var detail = (err && (err.stack || err.message)) || event.message || 'Unhandled runtime error';
    forwardError(detail);
  });

  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    var detail =
      (reason && (reason.stack || reason.message)) ||
      (typeof reason === 'string' ? reason : 'Unhandled promise rejection');
    forwardError(detail);
  });

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.setAttribute('data-claudable-inspector', 'true');
    overlay.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #2563eb;background:rgba(37,99,235,0.10);border-radius:4px;display:none;transition:all 40ms ease;';
    label = document.createElement('div');
    label.setAttribute('data-claudable-inspector', 'true');
    label.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483647;background:#111827;color:#ffffff;font:600 11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;padding:3px 6px;border-radius:4px;display:none;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.2);';
    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(label);
  }

  function hideOverlay() {
    if (overlay) overlay.style.display = 'none';
    if (label) label.style.display = 'none';
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return '#' + el.id;
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth < 4) {
      var seg = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift('#' + cur.id);
        break;
      }
      var cls = typeof cur.className === 'string'
        ? cur.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2)
        : [];
      if (cls.length) seg += '.' + cls.join('.');
      parts.unshift(seg);
      cur = cur.parentElement;
      depth += 1;
    }
    return parts.join(' > ');
  }

  function isInspectorNode(el) {
    return Boolean(el && el.getAttribute && el.getAttribute('data-claudable-inspector') === 'true');
  }

  function onMouseMove(e) {
    if (!enabled) return;
    var target = e.target;
    if (!target || target === document.documentElement || target === document.body || isInspectorNode(target)) {
      hideOverlay();
      return;
    }
    ensureOverlay();
    var rect = target.getBoundingClientRect();
    overlay.style.display = 'block';
    overlay.style.top = rect.top + 'px';
    overlay.style.left = rect.left + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';

    var tag = target.tagName.toLowerCase();
    var cls = typeof target.className === 'string'
      ? target.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2).join('.')
      : '';
    label.textContent = tag + (target.id ? '#' + target.id : cls ? '.' + cls : '');
    label.style.display = 'block';
    label.style.left = Math.max(4, Math.min(window.innerWidth - 180, rect.left)) + 'px';
    label.style.top = (rect.top > 26 ? rect.top - 24 : rect.bottom + 4) + 'px';
  }

  function onClick(e) {
    if (!enabled) return;
    var target = e.target;
    if (!target || isInspectorNode(target)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    var text = (target.innerText || target.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    var className = typeof target.className === 'string' ? target.className.trim().slice(0, 180) : '';
    var selector = buildSelector(target);
    var tag = target.tagName.toLowerCase();

    setEnabled(false);
    postToParent({
      type: 'claudable:inspector:select',
      element: {
        tag: tag,
        id: target.id || '',
        className: className,
        text: text,
        selector: selector,
        route: window.location.pathname || '/',
      },
    });
  }

  function onKeyDown(e) {
    if (enabled && e.key === 'Escape') {
      setEnabled(false);
      postToParent({ type: 'claudable:inspector:cancelled' });
    }
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (enabled) {
      document.documentElement.style.cursor = 'crosshair';
      document.addEventListener('mousemove', onMouseMove, true);
      document.addEventListener('click', onClick, true);
      document.addEventListener('keydown', onKeyDown, true);
    } else {
      document.documentElement.style.cursor = '';
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      hideOverlay();
    }
  }

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'claudable:inspector:toggle') {
      setEnabled(Boolean(data.enabled));
    }
  });

  postToParent({ type: 'claudable:inspector:ready' });
})();
`;

export async function ensurePreviewInspectorScript(projectPath: string): Promise<void> {
  try {
    const publicDir = path.join(projectPath, 'public');
    await fs.mkdir(publicDir, { recursive: true });
    const scriptPath = path.join(publicDir, PREVIEW_INSPECTOR_FILENAME);
    await fs.writeFile(scriptPath, PREVIEW_INSPECTOR_SCRIPT, 'utf8');
  } catch (error) {
    // Non-critical helper
    console.warn('[PreviewInspector] Failed to install inspector script:', error);
  }
}
