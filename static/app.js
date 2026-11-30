import { $, esc, user, setUser, api, toast, heading, badge, openModal, closeModal, dateText } from '/shared.js';

const ROLE_LABELS = {
  student: 'GCU / Student experience',
  admin: 'GCU / Administrative operations',
  maintenance: 'GCU / Facilities & maintenance',
};

const ROLE_PAGES = {
  student: ['home', 'assistant', 'learning', 'facilities', 'maintenance', 'reviews', 'applications'],
  admin: ['home', 'applications', 'facilities', 'maintenance', 'assistant'],
  maintenance: ['home', 'maintenance', 'facilities', 'assistant'],
};

const NAV_LABELS = {
  assistant: 'Study Assistant (AI)',
  learning: 'Learning Path & Risk',
  facilities: 'Room Matrix & Booking',
  maintenance: 'Energy & Maintenance',
  reviews: 'Document Pre-review (AI)',
  applications: 'Service Portal & Mail',
};

const TILE_ICONS = {
  assistant:
    '<svg class="sols-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 5h16v11H8l-4 4V5z"/><path d="M8 9h8M8 12.5h5"/></svg>',
  learning:
    '<svg class="sols-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 19h16M7 16v-5M12 16V7M17 16v-8"/></svg>',
  facilities:
    '<svg class="sols-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 13h3M13 13h3M8 17h3"/></svg>',
  maintenance:
    '<svg class="sols-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  reviews:
    '<svg class="sols-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 3h9l4 4v14H6V3z"/><path d="M15 3v4h4M9 13l2 2 4-4"/></svg>',
  applications:
    '<svg class="sols-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
};

function showLogin() {
  closeModal();
  $('#shell').hidden = true;
  $('#login').hidden = false;
}

function updateAiIndicator(configured, model) {
  const el = $('#ai-status');
  if (!el) return;
  if (configured) {
    el.innerHTML = `<span class="status-dot"></span> Live AI · ${esc(model || 'DeepSeek')}`;
  } else {
    el.innerHTML = '<span class="status-dot warn"></span> Offline fallback';
  }
}

let latestOverview = null;

function isLearningAcked() {
  return Boolean(user && sessionStorage.getItem('learning-alert-ack-' + user.id) === '1');
}

function setLearningAcked(val) {
  if (!user) return;
  if (val) sessionStorage.setItem('learning-alert-ack-' + user.id, '1');
  else sessionStorage.removeItem('learning-alert-ack-' + user.id);
}

function resolveActiveBadges(overview) {
  const raw = overview?.badges || {};
  const active = {};
  for (const [page, info] of Object.entries(raw)) {
    if (!info || !info.count) continue;
    if (page === 'learning' && user?.role === 'student' && isLearningAcked()) continue;
    active[page] = info;
  }
  return active;
}

function openBadgeGuideModal(focusPage = '') {
  const active = resolveActiveBadges(latestOverview);
  const entries = Object.values(active);
  if (focusPage) {
    entries.sort((a, b) => (a.page === focusPage ? -1 : b.page === focusPage ? 1 : 0));
  }

  const bodyHtml = entries.length
    ? `<p class="compact-meta mb-12">Each red badge indicates an active reminder or queue item. Review the cause below and use the action buttons to resolve or clear it.</p>` +
      entries
        .map((item) => {
          const isFocus = focusPage && item.page === focusPage;
          const kindTag =
            item.kind === 'unread'
              ? badge('Unread Mail', 'warn', 'Unread Mail')
              : item.kind === 'alert'
                ? badge('Early Warning', 'danger', 'Early Warning')
                : badge('Action Queue', 'warn', 'Action Queue');
          let buttonsHtml = '';
          if (item.page === 'applications' && item.kind === 'unread') {
            buttonsHtml =
              `<button type="button" class="small badge-mark-all-read">Mark all read ✓</button>` +
              `<button type="button" class="small secondary badge-go" data-page="applications">Open Service Portal →</button>`;
          } else if (item.page === 'learning' && item.dismissible) {
            buttonsHtml =
              `<button type="button" class="small badge-ack-learning">Acknowledge &amp; Clear Badge ✓</button>` +
              `<button type="button" class="small secondary badge-go" data-page="learning">Open Learning Path →</button>`;
          } else if (item.page === 'applications' && user.role === 'admin') {
            buttonsHtml =
              `<button type="button" class="small badge-go-pending">Filter Pending Queue →</button>`;
          } else if (item.page === 'maintenance') {
            buttonsHtml =
              `<button type="button" class="small badge-go-queue">Open Repair Queue →</button>`;
          } else {
            buttonsHtml = `<button type="button" class="small badge-go" data-page="${esc(item.page)}">${esc(item.action_label || 'Open module →')}</button>`;
          }

          return (
            `<div class="badge-modal-item ${isFocus ? 'focused' : ''}">` +
            `<div class="risk-row-head">` +
            `<div><span class="nav-pill inline-pill">${item.count}</span> <strong>${esc(item.label)}</strong> ${kindTag}</div>` +
            `</div>` +
            `<p class="mt-8"><strong>Why it appeared:</strong> ${esc(item.reason)}</p>` +
            `<p class="compact-meta"><strong>How to clear:</strong> ${esc(item.how_to_clear)}</p>` +
            `<div class="quick-actions-row">${buttonsHtml}</div>` +
            `</div>`
          );
        })
        .join('')
    : `<div class="notice">All caught up — you have no active red badges right now.</div>`;

  openModal('Active Badges & Resolution Guide', bodyHtml, (bodyEl) => {
    bodyEl.querySelectorAll('.badge-go').forEach((btn) => {
      btn.onclick = () => {
        closeModal();
        const target = btn.dataset.page;
        if (location.hash.slice(1) === target) render();
        else location.hash = target;
      };
    });

    const markBtn = bodyEl.querySelector('.badge-mark-all-read');
    if (markBtn) {
      markBtn.onclick = async () => {
        markBtn.disabled = true;
        try {
          const res = await api('/applications/notifications/read-all', 'POST');
          toast(`Cleared ${res.cleared || 0} unread notification(s).`);
          closeModal();
          await refreshShellOverview();
          if (['home', 'applications'].includes(location.hash.slice(1) || 'home')) {
            await render();
          }
        } catch (err) {
          toast(err.message);
          markBtn.disabled = false;
        }
      };
    }

    const ackBtn = bodyEl.querySelector('.badge-ack-learning');
    if (ackBtn) {
      ackBtn.onclick = async () => {
        setLearningAcked(true);
        toast('Academic alert acknowledged; sidebar badge cleared.');
        closeModal();
        if (latestOverview) syncNavForRole(latestOverview);
        if (['home', 'learning'].includes(location.hash.slice(1) || 'home')) {
          await render();
        }
      };
    }

    const pendingBtn = bodyEl.querySelector('.badge-go-pending');
    if (pendingBtn) {
      pendingBtn.onclick = () => {
        sessionStorage.setItem('application-filter-' + user.id, JSON.stringify({ status: 'submitted' }));
        closeModal();
        if (location.hash.slice(1) === 'applications') render();
        else location.hash = 'applications';
      };
    }

    const queueBtn = bodyEl.querySelector('.badge-go-queue');
    if (queueBtn) {
      queueBtn.onclick = () => {
        sessionStorage.setItem('maintenance-tab', 'queue');
        sessionStorage.setItem('maintenance-filter', JSON.stringify({ status: 'open' }));
        closeModal();
        if (location.hash.slice(1) === 'maintenance') render();
        else location.hash = 'maintenance';
      };
    }
  });
}

function syncNavForRole(overview) {
  latestOverview = overview;
  const allowed = ROLE_PAGES[user.role] || ROLE_PAGES.student;
  const activeBadges = resolveActiveBadges(overview);

  document.querySelectorAll('#nav a[data-page]').forEach((link) => {
    const page = link.dataset.page;
    if (page === 'home') return;
    const visible = allowed.includes(page);
    link.hidden = !visible;
    const info = activeBadges[page];
    const count = info?.count || 0;
    const tip = info ? `${info.title} — Click red badge for resolution steps` : '';
    link.title = tip;
    link.innerHTML =
      `<span>${esc(NAV_LABELS[page] || page)}</span>` +
      (count
        ? `<button type="button" class="nav-pill" data-badge-page="${esc(page)}" title="${esc(tip)}" aria-label="${esc(tip)}">${count}</button>`
        : '');
    const pillBtn = link.querySelector('.nav-pill');
    if (pillBtn) {
      pillBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openBadgeGuideModal(page);
      };
    }
  });

  const summaryBtn = $('#active-alerts-summary');
  if (summaryBtn) {
    const badgeList = Object.values(activeBadges);
    const totalBadges = badgeList.length;
    if (totalBadges > 0) {
      summaryBtn.hidden = false;
      summaryBtn.innerHTML =
        `<span class="alert-dot-mini"></span>` +
        `<span>${totalBadges} active badge${totalBadges === 1 ? '' : 's'} · How to clear</span>`;
      summaryBtn.onclick = () => openBadgeGuideModal();
    } else {
      summaryBtn.hidden = true;
    }
  }

  document.querySelectorAll('.nav-group').forEach((group) => {
    const anyVisible = Array.from(group.querySelectorAll('a[data-page]')).some((a) => !a.hidden);
    group.hidden = !anyVisible;
  });
}

function syncExpandButton() {
  const groups = Array.from(document.querySelectorAll('.nav-group')).filter((g) => !g.hidden);
  const allOpen = groups.every((g) => g.classList.contains('open'));
  const btn = $('#toggle-all-groups');
  if (!btn) return;
  btn.querySelector('span:first-child').textContent = allOpen ? 'Collapse All' : 'Expand All';
  $('#expand-icon').textContent = allOpen ? '−' : '+';
}

document.querySelectorAll('.nav-group-toggle').forEach((btn) => {
  btn.onclick = () => {
    btn.closest('.nav-group').classList.toggle('open');
    syncExpandButton();
  };
});

if ($('#toggle-all-groups')) {
  $('#toggle-all-groups').onclick = () => {
    const groups = Array.from(document.querySelectorAll('.nav-group')).filter((g) => !g.hidden);
    const shouldOpen = !groups.every((g) => g.classList.contains('open'));
    groups.forEach((g) => g.classList.toggle('open', shouldOpen));
    syncExpandButton();
  };
}

async function refreshShellOverview() {
  try {
    const overview = await api('/overview');
    updateAiIndicator(overview.ai_configured, overview.ai_model);
    syncNavForRole(overview);
    syncExpandButton();
    return overview;
  } catch {
    return null;
  }
}

window.addEventListener('smartcampus:refresh-nav', () => {
  refreshShellOverview();
});

async function showApp() {
  setUser(await api('/auth/me'));
  $('#login').hidden = true;
  $('#shell').hidden = false;
  const idDisplay = user.student_id ? `${user.name} (${user.student_id})` : `${user.name} · ${user.role}`;
  $('#identity').textContent = idDisplay;
  const label = $('#workspace-label');
  if (label) label.textContent = ROLE_LABELS[user.role] || 'GCU / SmartCampus';
  const switcher = $('#demo-role-switch');
  if (switcher) switcher.value = user.username;
  await render();
}

export async function render() {
  closeModal();
  const allowed = ROLE_PAGES[user.role] || ROLE_PAGES.student;
  let page = location.hash.slice(1) || 'home';
  if (!allowed.includes(page)) {
    page = 'home';
    if (location.hash !== '#home') location.hash = 'home';
  }

  document.querySelectorAll('#nav a').forEach((link) => {
    link.classList.toggle('active', link.hash === '#' + page);
  });

  $('#content').innerHTML = '<div class="pending">Loading workspace…</div>';
  try {
    if (page === 'home') {
      await home();
      return;
    }
    refreshShellOverview();
    const module = await import('/modules/' + page + '.js');
    await module.render($('#content'));
  } catch (err) {
    $('#content').innerHTML =
      heading('WORKSPACE', 'Unable to open this page', 'Use the left navigation menu to choose another service.') +
      `<div class="notice warn">${esc(err.message)}</div>`;
  }
}

function buildMetrics(role, stats) {
  if (role === 'student') {
    return [
      [stats.conversations, 'AI Conversations'],
      [`${stats.plan_credits} / 12`, 'Planned Term Credits'],
      [stats.active_bookings, 'Active Room Bookings'],
      [stats.total_applications, `Applications (${stats.unread_notifications} unread)`],
    ];
  }
  if (role === 'admin') {
    return [
      [stats.pending_applications, 'Pending Staff Decisions'],
      [stats.approved_applications, 'Approved Applications'],
      [stats.returned_applications, 'Returned for Revision'],
      [stats.open_tickets, 'Active Campus Repairs'],
    ];
  }
  return [
    [stats.open_tickets, 'Open Fault Tickets'],
    [stats.in_progress_tickets, 'Repairs In Progress'],
    [stats.completed_tickets, 'Completed Tickets'],
    [`$${Number(stats.total_cost || 0).toFixed(2)}`, 'Recorded Repair Spend'],
  ];
}

async function home() {
  const overview = await api('/overview');
  updateAiIndicator(overview.ai_configured, overview.ai_model);
  syncNavForRole(overview);
  syncExpandButton();

  const allowed = ROLE_PAGES[user.role] || ROLE_PAGES.student;
  const stats = overview.stats || {};
  const inbox = overview.inbox || [];
  const unreadCount = inbox.filter((item) => item.unread).length;
  const metricPairs = buildMetrics(user.role, stats);

  const activeBadges = resolveActiveBadges(overview);
  const tiles = [
    ['assistant', 'AI Study Assistant', 0],
    ['learning', 'Learning Path & Risk', activeBadges.learning?.count || 0],
    ['facilities', 'Book a Space', 0],
    ['maintenance', 'Energy & Repairs', activeBadges.maintenance?.count || 0],
    ['reviews', 'AI Pre-review', 0],
    ['applications', 'Service Portal', activeBadges.applications?.count || 0],
  ].filter(([id]) => allowed.includes(id));

  let inboxTab = sessionStorage.getItem('home-inbox-tab') || 'mail';

  const renderInboxBody = () => {
    if (inboxTab === 'system') {
      return (
        `<div class="sols-info-box">` +
        `<div class="sols-info-title"><span class="info-dot">i</span> ABOUT SMARTCAMPUS ARCHITECTURE (CSIT883)</div>` +
        `<ul>` +
        `<li><strong>Three integrated subsystems:</strong> Intelligent Learning Support (M1.1–M1.2), Facility &amp; Resource Management (M2.1–M2.2), and Administrative Services (M3.1–M3.2).</li>` +
        `<li><strong>One shared grounded AI core:</strong> DeepSeek (${esc(overview.ai_model || 'offline fallback')}) powers cited RAG Q&amp;A, pseudonymised study plans, fault classification, field extraction, and evidence-checked pre-review.</li>` +
        `<li><strong>Human-in-the-loop governance:</strong> AI never approves applications, books rooms, or invents campus rules; every critical transition is validated server-side with automatic fallback.</li>` +
        `</ul>` +
        `</div>`
      );
    }

    const rowsHtml = inbox.length
      ? inbox
          .map(
            (item) =>
              `<tr class="${item.unread ? 'unread-row' : ''}">` +
              `<td><strong>${esc(item.category)}</strong>${item.unread ? badge('New', 'danger', 'NEW') : ''}</td>` +
              `<td class="compact-meta">${item.created ? esc(dateText(item.created)) : 'Active notice'}</td>` +
              `<td>` +
              `<div><strong>TITLE:</strong> ${esc(item.title)}</div>` +
              `<div class="mt-8"><strong>MESSAGE:</strong> ${esc(item.message)}</div>` +
              `</td>` +
              `<td><a class="sols-action-btn" href="#${esc(item.page)}">${esc(item.action)}</a></td>` +
              `</tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="empty">No active notices or pending actions.</td></tr>`;

    return (
      `<div class="sols-info-box">` +
      `<div class="sols-info-title"><span class="info-dot">i</span> INFORMATION ABOUT CAMPUSMAIL &amp; ACTION INBOX:</div>` +
      `<ul>` +
      `<li>Your academic alerts, application status updates, active bookings, and priority queue tasks are aggregated here automatically.</li>` +
      `<li>Click <strong>SEE DETAILS</strong> on any row to jump directly into the relevant module and complete your next step.</li>` +
      `<li>Use the top-right account switcher anytime to preview Student, Administrative Staff, and Maintenance Staff perspectives.</li>` +
      `</ul>` +
      `</div>` +
      `<div class="sols-table-wrap">` +
      `<table class="sols-table">` +
      `<thead><tr><th>Category</th><th>Date / Time</th><th>Message</th><th>Action</th></tr></thead>` +
      `<tbody>${rowsHtml}</tbody>` +
      `</table>` +
      `</div>`
    );
  };

  const aiTag = overview.ai_configured ? `Live AI · ${overview.ai_model}` : 'Offline fallback';
  const idLabel = user.student_id ? `${user.name} (${user.student_id})` : `${user.name} (${user.role})`;

  $('#content').innerHTML =
    heading(
      'STUDENT & STAFF ONLINE SERVICES',
      `Good to see you, ${esc(user.name.split(' ')[0])}.`,
      'Select a quick service tile below or respond to priority items in your CampusMail inbox.',
      aiTag
    ) +
    `<div class="sols-tiles">` +
    tiles
      .map(
        ([id, title, count]) =>
          `<a class="sols-tile" href="#${id}">` +
          (count ? `<span class="sols-tile-badge">${count}</span>` : '') +
          TILE_ICONS[id] +
          `<span class="sols-tile-label">${esc(title)}</span>` +
          `</a>`
      )
      .join('') +
    `</div>` +
    `<div class="metrics">` +
    metricPairs
      .map(
        ([value, label]) =>
          `<div class="metric"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`
      )
      .join('') +
    `</div>` +
    `<div class="sols-inbox-tabs">` +
    `<button type="button" class="sols-inbox-tab ${inboxTab === 'mail' ? 'active' : ''}" data-itab="mail">` +
    `<span class="sols-red-count">${unreadCount}</span> CampusMail &amp; Action Inbox` +
    `</button>` +
    `<button type="button" class="sols-inbox-tab ${inboxTab === 'system' ? 'active' : ''}" data-itab="system">` +
    `System Overview &amp; AI Core` +
    `</button>` +
    `</div>` +
    `<div class="sols-inbox-card" id="sols-inbox-body">${renderInboxBody()}</div>` +
    `<div class="sols-login-meta">Signed in as <strong>${esc(idLabel)}</strong> · AI Service: <strong>${esc(aiTag)}</strong> · Synthetic CSIT883 Data</div>`;

  document.querySelectorAll('.sols-inbox-tab').forEach((btn) => {
    btn.onclick = () => {
      inboxTab = btn.dataset.itab;
      sessionStorage.setItem('home-inbox-tab', inboxTab);
      document.querySelectorAll('.sols-inbox-tab').forEach((t) => {
        t.classList.toggle('active', t.dataset.itab === inboxTab);
      });
      $('#sols-inbox-body').innerHTML = renderInboxBody();
    };
  });
}

document.querySelectorAll('.role-chip').forEach((chip) => {
  chip.onclick = () => {
    $('#signin [name=username]').value = chip.dataset.user;
    $('#signin [name=password]').value = 'Campus2026!';
    $('#signin').requestSubmit();
  };
});

$('#demo-role-switch').onchange = async (event) => {
  const username = event.target.value;
  try {
    await api('/auth/login', 'POST', { username, password: 'Campus2026!' });
    sessionStorage.removeItem('draft_id');
    toast(`Switched demo account to ${username}.`);
    await showApp();
  } catch (err) {
    toast(err.message);
  }
};

$('#signin').onsubmit = async (event) => {
  event.preventDefault();
  const button = event.target.querySelector('button[type="submit"], button:not([type])');
  button.disabled = true;
  $('#login-error').textContent = '';
  try {
    const form = new FormData(event.target);
    await api('/auth/login', 'POST', Object.fromEntries(form));
    location.hash = 'home';
    await showApp();
  } catch (err) {
    $('#login-error').textContent = err.message;
  } finally {
    button.disabled = false;
  }
};

$('#logout').onclick = async () => {
  try {
    await api('/auth/logout', 'POST');
    setUser(null);
    sessionStorage.removeItem('draft_id');
    showLogin();
  } catch (err) {
    toast(err.message);
  }
};

window.addEventListener('campusrefresh', () => {
  if (user) render();
});
window.addEventListener('signedout', showLogin);
window.addEventListener('hashchange', () => {
  if (user) render();
});

try {
  await showApp();
} catch {
  showLogin();
}
