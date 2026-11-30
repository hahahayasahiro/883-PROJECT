import {
  api,
  esc,
  heading,
  toast,
  user,
  empty,
  wire,
  $,
  bind,
  dateText,
  badge,
  tone,
  humanLabel,
  openModal,
  closeModal,
} from '/shared.js';

function renderAnalytics(data) {
  const analytics = data.analytics || {};
  const total = Math.max(analytics.total || 0, 1);
  const byKind = analytics.by_kind || { transcript: 0, certificate: 0 };

  const statusRows = Object.entries(data.counts)
    .map(([status, count]) => {
      const pct = Math.round((count / total) * 100);
      return (
        `<div class="bar-row">` +
        `<span>${esc(humanLabel(status))}</span>` +
        `<div class="bar-track"><div class="bar-fill ${esc(status)}" data-pct="${pct}"></div></div>` +
        `<span class="bar-value">${count}</span>` +
        `</div>`
      );
    })
    .join('');

  const kindRows = Object.entries(byKind)
    .map(([kind, count]) => {
      const pct = Math.round((count / total) * 100);
      return (
        `<div class="bar-row">` +
        `<span>${esc(kind.charAt(0).toUpperCase() + kind.slice(1))}</span>` +
        `<div class="bar-track"><div class="bar-fill" data-pct="${pct}"></div></div>` +
        `<span class="bar-value">${count}</span>` +
        `</div>`
      );
    })
    .join('');

  return (
    `<div class="analytics-grid">` +
    `<section class="card">` +
    `<h3>${user.role === 'admin' ? 'Staff workload &amp; pipeline distribution' : 'Application status overview'}</h3>` +
    `<p class="compact-meta">Live breakdown across ${analytics.total ?? 0} tracked application(s).</p>` +
    `<div class="bar-list">${statusRows}</div>` +
    `</section>` +
    `<section class="card">` +
    `<h3>Document types &amp; quality rates</h3>` +
    `<div class="bar-list">${kindRows}</div>` +
    `<div class="notice mt-16">` +
    `Approval rate: <strong>${
      analytics.approval_rate === null || analytics.approval_rate === undefined
        ? '—'
        : analytics.approval_rate + '%'
    }</strong> · ` +
    `Revision rate: <strong>${
      analytics.return_rate === null || analytics.return_rate === undefined
        ? '—'
        : analytics.return_rate + '%'
    }</strong>` +
    `</div>` +
    `</section>` +
    `</div>`
  );
}

function renderPreReviewPill(rev) {
  if (!rev) return badge('Not pre-reviewed', 'muted', 'No AI Pre-review');
  if (rev.stale) return badge('Outdated review', 'warn', `Pre-review v${rev.version} (Outdated)`);
  if (rev.issue_count === 0) {
    return badge('pass', 'ok', `AI Pre-review Passed (v${rev.version})`);
  }
  return badge('fail', 'danger', `Pre-review: ${rev.issue_count} Issue(s)`);
}

export async function render(root) {
  const filter = JSON.parse(sessionStorage.getItem('application-filter-' + user.id) || '{}');
  const data = await api('/applications?' + new URLSearchParams(filter));
  const notifications = await api('/applications/notifications');

  const statusChips = [
    ['', `All (${data.analytics?.total ?? 0})`],
    ['submitted', `Pending (${data.counts.submitted || 0})`],
    ['returned', `Needs Revision (${data.counts.returned || 0})`],
    ['approved', `Approved (${data.counts.approved || 0})`],
    ['draft', `Draft (${data.counts.draft || 0})`],
    ['rejected', `Rejected (${data.counts.rejected || 0})`],
  ];

  const notificationsCard =
    `<section class="card">` +
    `<div class="risk-row-head">` +
    `<h3>Notifications &amp; CampusMail (${data.unread} unread)</h3>` +
    (data.unread
      ? `<button type="button" class="small secondary" id="mark-all-read">Mark all read</button>`
      : `<span class="tag ok">All caught up</span>`) +
    `</div>` +
    `<details id="notifications" ${data.unread ? 'open' : ''}>` +
    `<summary>${data.unread ? `View ${data.unread} unread message(s)` : 'View recent message history'}</summary>` +
    (notifications
      .slice(0, 12)
      .map(
        (n) =>
          `<div class="record">` +
          `<div class="risk-row-head">` +
          `<div><strong>Application #${n.application_id}</strong>${badge(n.is_read ? 'read' : 'unread', n.is_read ? 'muted' : 'warn', n.is_read ? 'Read' : 'Unread')}</div>` +
          (!n.is_read
            ? `<button type="button" class="small secondary mark-read" data-id="${n.id}">Mark read</button>`
            : '') +
          `</div>` +
          `<p>${esc(n.message)}</p>` +
          `<small>${esc(dateText(n.created))}</small>` +
          `</div>`
      )
      .join('') || empty('No notifications yet.')) +
    `</details>` +
    `</section>`;

  const adminPendingGuide =
    user.role === 'admin' && data.pending > 0
      ? `<div class="badge-guide-bar" id="admin-pending-guide">` +
        `<div class="badge-guide-text">` +
        `<span class="nav-pill inline-pill">${data.pending}</span>` +
        `<span><strong>Sidebar badge active:</strong> ${data.pending} submitted student application(s) waiting for review — Approve, Return, or Reject to clear.</span>` +
        `</div>` +
        `<div class="badge-guide-actions">` +
        `<button type="button" class="small secondary" id="filter-pending-now">Filter Pending Only</button>` +
        `</div>` +
        `</div>`
      : '';

  root.innerHTML =
    heading(
      'SERVICES / 06',
      'Service portal',
      user.role === 'admin'
        ? 'Review incoming student applications with inline AI pre-review summaries and workload analytics.'
        : 'Track every application from draft to decision, inspect notifications, and respond to feedback.',
      user.role === 'admin' ? 'Staff Queue' : 'Self-Service'
    ) +
    adminPendingGuide +
    `<div class="metrics">` +
    `<div class="metric"><strong>${data.pending}</strong><span>Pending staff decision</span></div>` +
    `<div class="metric"><strong>${data.unread}</strong><span>Unread notifications</span></div>` +
    `<div class="metric"><strong>${
      data.average_processing_hours === null ? '—' : data.average_processing_hours + 'h'
    }</strong><span>Avg cycle time</span></div>` +
    `<div class="metric"><strong>${data.analytics?.total ?? data.applications.length}</strong><span>Total applications</span></div>` +
    `</div>` +
    (data.unread ? notificationsCard : '') +
    renderAnalytics(data) +
    (!data.unread ? notificationsCard : '') +
    `<section class="card">` +
    `<div class="section-label">` +
    `<h2>${user.role === 'admin' ? 'Application work queue' : 'Your applications'}</h2>` +
    (user.role === 'student' ? `<a href="#reviews" id="new-application">+ New application ↗</a>` : '') +
    `</div>` +
    `<div class="chip-bar">` +
    statusChips
      .map(
        ([val, label]) =>
          `<button type="button" class="chip-btn app-status-chip ${(filter.status || '') === val ? 'active' : ''}" data-status="${val}">${label}</button>`
      )
      .join('') +
    `</div>` +
    `<form id="filters" class="inline-filter-bar">` +
    `<label>Search<input name="q" maxlength="200" placeholder="ID, applicant, or purpose" value="${esc(filter.q || '')}"></label>` +
    `<label>Document type<select name="kind"><option value="">All types</option><option value="transcript">Transcript</option><option value="certificate">Certificate</option></select></label>` +
    `<button type="submit" class="small secondary">Filter</button>` +
    `</form>` +
    (data.applications
      .map(
        (app) =>
          `<article class="ticket-card">` +
          `<div class="ticket-head">` +
          `<div>` +
          `<strong>#${app.id} · ${esc(app.kind.charAt(0).toUpperCase() + app.kind.slice(1))} · ${esc(app.applicant)} · v${app.version}</strong>` +
          badge(app.status) +
          renderPreReviewPill(app.latest_review) +
          `</div>` +
          `<span class="compact-meta">${esc(dateText(app.submitted_at || app.created))}</span>` +
          `</div>` +
          `<p>${esc(app.fields.purpose || 'No purpose provided')}</p>` +
          (app.latest_review?.summary && user.role === 'admin'
            ? `<p class="compact-meta"><strong>AI summary:</strong> ${esc(
                app.latest_review.summary.replace(/\*\*/g, '').slice(0, 180)
              )}</p>`
            : '') +
          `<details>` +
          `<summary>Inspect fields &amp; supporting material</summary>` +
          Object.entries(app.fields)
            .filter(([, v]) => v)
            .map(([k, v]) => `<p><strong>${esc(k)}</strong>: ${esc(v)}</p>`)
            .join('') +
          `<p class="answer mt-8">${esc(app.material)}</p>` +
          `</details>` +
          (app.decision_note
            ? `<div class="notice ${app.status === 'returned' ? 'warn' : ''}"><strong>Staff note:</strong> ${esc(app.decision_note)}</div>`
            : '') +
          `<div class="ticket-actions">` +
          (user.role === 'student' && ['draft', 'returned'].includes(app.status)
            ? `<button type="button" class="small ${app.status === 'returned' ? 'btn-return' : 'secondary'} revise" data-id="${app.id}">${
                app.status === 'returned' ? 'Revise & re-check →' : 'Edit & pre-review'
              }</button>`
            : '') +
          (user.role === 'student' && app.status === 'draft'
            ? `<button type="button" class="small submit" data-id="${app.id}">${
                app.was_returned ? 'Resubmit to staff →' : 'Submit to staff →'
              }</button>`
            : '') +
          (user.role === 'admin' && app.status === 'submitted'
            ? `<button type="button" class="small btn-approve decide-btn" data-id="${app.id}" data-decision="approved">Approve ✓</button>` +
              `<button type="button" class="small btn-return decide-btn" data-id="${app.id}" data-decision="returned">Return for revision ↩</button>` +
              `<button type="button" class="small btn-reject decide-btn" data-id="${app.id}" data-decision="rejected">Reject ✕</button>`
            : '') +
          `<button type="button" class="small secondary timeline" data-id="${app.id}">Timeline &amp; reviews</button>` +
          `</div>` +
          `<div id="timeline-${app.id}" class="mt-8"></div>` +
          `</article>`
      )
      .join('') || empty('No applications match this filter.')) +
    `</section>`;

  if (filter.kind) $('#filters [name=kind]').value = filter.kind;

  document.querySelectorAll('.bar-fill').forEach((bar) => {
    bar.style.width = bar.dataset.pct + '%';
  });

  document.querySelectorAll('.app-status-chip').forEach((chip) => {
    chip.onclick = async () => {
      const next = { ...filter, status: chip.dataset.status };
      sessionStorage.setItem('application-filter-' + user.id, JSON.stringify(next));
      await render(root);
    };
  });

  wire('#filters', async (formData) => {
    const next = { ...filter, ...Object.fromEntries(formData) };
    sessionStorage.setItem('application-filter-' + user.id, JSON.stringify(next));
    await render(root);
  });

  if ($('#filter-pending-now')) {
    $('#filter-pending-now').onclick = () => {
      sessionStorage.setItem('application-filter-' + user.id, JSON.stringify({ ...filter, status: 'submitted' }));
      render(root);
    };
  }

  if ($('#new-application')) {
    $('#new-application').onclick = () => sessionStorage.removeItem('draft_id');
  }

  bind('.revise', async (button) => {
    sessionStorage.setItem('draft_id', button.dataset.id);
    location.hash = 'reviews';
  });

  bind('.submit', async (button) => {
    await api('/applications/' + button.dataset.id + '/submit', 'POST');
    toast('Application sent to administrative staff.');
    window.dispatchEvent(new Event('smartcampus:refresh-nav'));
    await render(root);
  });

  if ($('#mark-all-read')) {
    bind('#mark-all-read', async () => {
      const res = await api('/applications/notifications/read-all', 'POST');
      toast(`Marked ${res.cleared || 0} notification(s) as read.`);
      window.dispatchEvent(new Event('smartcampus:refresh-nav'));
      await render(root);
    });
  }

  bind('.mark-read', async (button) => {
    await api('/applications/notifications/' + button.dataset.id + '/read', 'POST');
    window.dispatchEvent(new Event('smartcampus:refresh-nav'));
    await render(root);
  });

  bind('.decide-btn', async (button) => {
    const aid = Number(button.dataset.id);
    const decision = button.dataset.decision;
    const defaults = {
      approved: 'Application fields and supporting material verified; approved.',
      returned: 'Please clarify the host organisation in your purpose and resubmit.',
      rejected: 'Application does not meet institutional verification requirements.',
    };
    const titles = {
      approved: `Approve Application #${aid}`,
      returned: `Return Application #${aid} for revision`,
      rejected: `Reject Application #${aid}`,
    };
    const btnCls =
      decision === 'approved'
        ? 'btn-approve'
        : decision === 'returned'
          ? 'btn-return'
          : 'btn-reject';

    openModal(
      titles[decision],
      `<form id="modal-decide-form">` +
        `<label>Staff explanation (sent to student notification &amp; audit timeline)` +
        `<textarea name="note" required minlength="3" maxlength="1000">${esc(defaults[decision])}</textarea>` +
        `</label>` +
        `<div class="actions">` +
        `<button type="submit" class="${btnCls}">Confirm ${esc(humanLabel(decision))}</button>` +
        `<button type="button" class="secondary modal-cancel">Cancel</button>` +
        `</div>` +
        `</form>`,
      (bodyEl) => {
        bodyEl.querySelector('.modal-cancel').onclick = closeModal;
        wire(bodyEl.querySelector('#modal-decide-form'), async (fd) => {
          await api('/applications/' + aid + '/decision', 'PATCH', {
            status: decision,
            note: fd.get('note'),
          });
          closeModal();
          toast(`Application #${aid} marked ${humanLabel(decision)}.`);
          window.dispatchEvent(new Event('smartcampus:refresh-nav'));
          await render(root);
        });
      }
    );
  });

  bind('.timeline', async (button) => {
    const target = $('#timeline-' + button.dataset.id);
    if (target.innerHTML.trim()) {
      target.innerHTML = '';
      return;
    }
    const [events, reviews] = await Promise.all([
      api('/applications/' + button.dataset.id + '/timeline'),
      api('/reviews/' + button.dataset.id),
    ]);
    target.innerHTML =
      `<h3>Audit timeline</h3>` +
      events
        .map(
          (ev) =>
            `<div class="source">` +
            `<strong>${esc(humanLabel(ev.action))}</strong>${badge(`v${ev.version}`, 'muted', `v${ev.version}`)}` +
            `<p>${esc(ev.note)}</p>` +
            `<small>${esc(ev.actor)} · ${esc(dateText(ev.created))}</small>` +
            `</div>`
        )
        .join('') +
      `<h3>Saved pre-reviews</h3>` +
      (reviews
        .map(
          (rev) =>
            `<details class="source">` +
            `<summary>v${rev.version} · ${esc(humanLabel(rev.mode))}${
              rev.stale ? ' · Outdated' : ' · Current'
            }</summary>` +
            `<p class="answer">${esc(rev.analysis)}</p>` +
            rev.issues
              .map((issue) => `<p>${badge('fail', tone('fail'), 'Issue')} ${esc(issue)}</p>`)
              .join('') +
            `</details>`
        )
        .join('') || empty('No saved pre-reviews for this application.'));
  });
}
