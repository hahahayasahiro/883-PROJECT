export const $ = (selector) => document.querySelector(selector);

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));

export let user;

export function setUser(value) {
  user = value;
}

const HUMAN_LABELS = {
  live_ai: 'Live AI',
  retrieval_only: 'Sources Only (Offline)',
  rules_only: 'Rule Checks (Offline)',
  no_evidence: 'No Campus Source',
  manual: 'Manual Mode',
  in_progress: 'In Progress',
  open: 'Open',
  completed: 'Completed',
  draft: 'Draft',
  submitted: 'Pending Review',
  returned: 'Needs Revision',
  approved: 'Approved',
  rejected: 'Rejected',
  active: 'Active',
  cancelled: 'Cancelled',
  pass: 'Passed',
  warning: 'Warning',
  fail: 'Issue Found',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  normal: 'Normal',
  draft_created: 'Draft Created',
  revised: 'Draft Revised',
  resubmitted: 'Resubmitted',
  imported: 'Imported Record',
};

export function humanLabel(code) {
  const key = String(code ?? '').toLowerCase();
  return HUMAN_LABELS[key] || String(code ?? '');
}

export async function api(path, method = 'GET', body) {
  const response = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw Error('Server returned an unreadable response.');
  }
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      setUser(null);
      window.dispatchEvent(new Event('signedout'));
    }
    const message =
      typeof data.detail === 'string'
        ? data.detail
        : data.detail?.message || JSON.stringify(data.detail);
    const err = Error(message);
    err.detail = data.detail;
    throw err;
  }
  return data;
}

export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 5000);
}

export function tone(status) {
  const key = String(status || '').toLowerCase();
  if (['live_ai', 'pass', 'approved', 'completed', 'active', 'low', 'on track'].includes(key)) {
    return 'ok';
  }
  if (
    [
      'returned',
      'in_progress',
      'warning',
      'retrieval_only',
      'rules_only',
      'manual',
      'submitted',
      'medium',
      'support needed',
    ].includes(key)
  ) {
    return 'warn';
  }
  if (['fail', 'rejected', 'high'].includes(key)) {
    return 'danger';
  }
  return 'muted';
}

export function badge(rawLabel, customTone, displayLabel) {
  const cls = customTone || tone(rawLabel);
  const text = displayLabel ?? humanLabel(rawLabel);
  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

export function heading(label, title, subtitle, tag = 'Prototype') {
  return (
    `<div class="page-heading">` +
    `<div><p class="eyebrow">${label}</p><h1>${title}</h1><p>${subtitle}</p></div>` +
    `<span class="tag">${esc(tag)}</span>` +
    `</div>`
  );
}

export function empty(text) {
  return `<div class="empty">${esc(text)}</div>`;
}

export function wire(formSelector, fn) {
  const element = typeof formSelector === 'string' ? $(formSelector) : formSelector;
  if (!element) return;
  element.onsubmit = async (event) => {
    event.preventDefault();
    const button = element.querySelector('button[type="submit"], button:not([type])');
    if (button) button.disabled = true;
    try {
      await fn(new FormData(element));
    } catch (err) {
      toast(err.message);
    } finally {
      if (button) button.disabled = false;
    }
  };
}

export async function render() {
  window.dispatchEvent(new Event('campusrefresh'));
}

export async function upload(file) {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch('/api/reviews/upload', { method: 'POST', body: form });
  const data = await response.json();
  if (!response.ok) throw Error(data.detail || 'Upload failed.');
  return data;
}

export function bind(selector, fn, root = document) {
  root.querySelectorAll(selector).forEach((button) => {
    button.onclick = async () => {
      button.disabled = true;
      try {
        await fn(button);
      } catch (err) {
        toast(err.message);
      } finally {
        button.disabled = false;
      }
    };
  });
}

export function dateText(value) {
  if (!value) return 'Not recorded';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  return new Date(normalized).toLocaleString();
}

export function closeModal() {
  const root = $('#modal-root');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
}

export function openModal(title, bodyHtml, onMount) {
  const root = $('#modal-root');
  if (!root) return;
  root.innerHTML =
    `<div class="modal-card" role="dialog" aria-modal="true">` +
    `<div class="modal-header">` +
    `<h3>${esc(title)}</h3>` +
    `<button type="button" class="modal-close" aria-label="Close">✕</button>` +
    `</div>` +
    `<div class="modal-body">${bodyHtml}</div>` +
    `</div>`;
  root.hidden = false;
  root.querySelector('.modal-close').onclick = closeModal;
  root.onclick = (event) => {
    if (event.target === root) closeModal();
  };
  if (onMount) onMount(root.querySelector('.modal-body'));
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeModal();
});
