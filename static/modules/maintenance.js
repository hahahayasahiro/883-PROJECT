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
  openModal,
  closeModal,
  humanLabel,
} from '/shared.js';

function renderEquipmentRisk(risk) {
  const rooms = risk?.rooms || [];
  return (
    `<section class="card">` +
    `<h3>Preventive maintenance risk watch</h3>` +
    `<p class="muted">Rooms ranked by recorded fault frequency, open tickets, priority and repair cost.</p>` +
    (rooms
      .map((item) => {
        const rTone =
          item.risk_level === 'high'
            ? 'danger'
            : item.risk_level === 'medium'
              ? 'warn'
              : 'ok';
        return (
          `<div class="risk-watch-row">` +
          `<div class="risk-row-head">` +
          `<strong>${esc(item.room)}</strong>` +
          `<span>${item.risk_score}/100 ${badge(item.risk_level, rTone)}</span>` +
          `</div>` +
          `<div class="bar-track"><div class="bar-fill ${esc(item.risk_level)}" data-pct="${item.risk_score}"></div></div>` +
          `<p class="compact-meta">${item.ticket_count} ticket(s) (${item.open_count} open, ${item.high_priority_count} high) · $${item.total_cost.toFixed(2)}</p>` +
          `<small>${esc(item.action)}</small>` +
          `</div>`
        );
      })
      .join('') || empty('No recorded fault history yet.')) +
    `<div class="notice mt-12">${esc(risk?.method_note || '')}</div>` +
    `</section>`
  );
}

export async function render(root) {
  const defaultTab = user.role === 'maintenance' ? 'queue' : 'energy';
  let activeTab = sessionStorage.getItem('maintenance-tab') || defaultTab;
  const filter = JSON.parse(sessionStorage.getItem('maintenance-filter') || '{}');
  const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
  const data = await api('/maintenance?' + query);
  const ecoEnabled = sessionStorage.getItem('maintenance-eco') !== '0';
  const insights = data.energy_insights || {};
  const openCount = data.tickets.filter((t) => t.status !== 'completed').length;
  const waitingStartCount = data.tickets.filter((t) => t.status === 'open').length;
  const staffBadgeCount = user.role === 'maintenance' ? waitingStartCount : openCount;
  const staffBadgeGuide =
    user.role !== 'student' && staffBadgeCount > 0
      ? `<div class="badge-guide-bar" id="maintenance-badge-guide">` +
        `<div class="badge-guide-text">` +
        `<span class="nav-pill inline-pill">${staffBadgeCount}</span>` +
        `<span><strong>Sidebar badge active:</strong> ${
          user.role === 'maintenance'
            ? `${staffBadgeCount} open fault ticket(s) waiting to start — click "Start repair" in Repair Queue to clear.`
            : `${staffBadgeCount} active repair ticket(s) still open or in progress — clears automatically once completed.`
        }</span>` +
        `</div>` +
        `<div class="badge-guide-actions">` +
        `<button type="button" class="small secondary" id="jump-open-tickets">Show Open Tickets</button>` +
        `</div>` +
        `</div>`
      : '';

  const toLocalInput = (iso) =>
    iso
      ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16)
      : '';

  root.innerHTML =
    heading(
      'FACILITIES / 04',
      'Energy & maintenance',
      'Manage repair work in one click, detect low-occupancy energy waste, and monitor equipment risk.',
      'Eco + Risk'
    ) +
    staffBadgeGuide +
    `<div class="metrics">` +
    `<div class="metric"><strong>${openCount}</strong><span>Active tickets</span></div>` +
    `<div class="metric"><strong>$${data.total_cost.toFixed(2)}</strong><span>Recorded spend</span></div>` +
    `<div class="metric"><strong>-${insights.estimated_saving_pct ?? 0}%</strong><span>Eco-Schedule saving (${esc(data.day)})</span></div>` +
    `<div class="metric"><strong>${(insights.anomaly_hours || []).length}</strong><span>Low-occupancy waste slots</span></div>` +
    `</div>` +
    `<div class="tab-bar">` +
    `<button type="button" class="tab-btn ${activeTab === 'queue' ? 'active' : ''}" data-tab="queue">${
      user.role === 'student' ? 'My Reported Faults' : 'Repair Queue'
    } (${data.tickets.length})</button>` +
    `<button type="button" class="tab-btn ${activeTab === 'energy' ? 'active' : ''}" data-tab="energy">Energy &amp; Preventive Risk</button>` +
    `</div>` +
    `<div id="maintenance-panel"></div>`;

  if ($('#jump-open-tickets')) {
    $('#jump-open-tickets').onclick = async () => {
      sessionStorage.setItem('maintenance-tab', 'queue');
      sessionStorage.setItem('maintenance-filter', JSON.stringify({ status: 'open' }));
      await render(root);
    };
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      sessionStorage.setItem('maintenance-tab', activeTab);
      render(root);
    };
  });

  const panel = $('#maintenance-panel');

  if (activeTab === 'queue') {
    const statusChips = [
      ['', 'All states'],
      ['open', 'Open'],
      ['in_progress', 'In Progress'],
      ['completed', 'Completed'],
    ];

    panel.innerHTML =
      `<section class="card">` +
      `<div class="chip-bar">` +
      statusChips
        .map(
          ([val, label]) =>
            `<button type="button" class="chip-btn status-chip ${(filter.status || '') === val ? 'active' : ''}" data-status="${val}">${label}</button>`
        )
        .join('') +
      `</div>` +
      `<form id="queue-filters" class="inline-filter-bar">` +
      `<label>Priority<select name="priority"><option value="">All priorities</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></label>` +
      `<label>Room<select name="room_id"><option value="">All rooms</option>` +
      data.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('') +
      `</select></label>` +
      `<button type="submit" class="small secondary">Apply</button>` +
      `</form>` +
      (data.tickets
        .map(
          (t) =>
            `<article class="ticket-card">` +
            `<div class="ticket-head">` +
            `<div>` +
            `<strong>#${t.id} · ${esc(t.room)}</strong>` +
            badge(t.status) +
            badge(t.priority, t.priority === 'high' ? 'danger' : 'muted', humanLabel(t.priority) + ' Priority') +
            badge(t.category, 'muted', t.category.toUpperCase()) +
            `</div>` +
            `<span class="compact-meta">Cost: <strong>$${t.cost.toFixed(2)}</strong> · ETA: ${esc(dateText(t.eta))}</span>` +
            `</div>` +
            `<p>${esc(t.description)}</p>` +
            `<div class="ticket-actions">` +
            (user.role === 'maintenance' && t.status === 'open'
              ? `<button type="button" class="small start-ticket" data-id="${t.id}">Start repair →</button>`
              : '') +
            (user.role === 'maintenance' && t.status === 'in_progress'
              ? `<button type="button" class="small log-expense-btn" data-id="${t.id}">+ Log work &amp; expense</button>` +
                `<button type="button" class="small btn-approve complete-ticket" data-id="${t.id}">Mark completed ✓</button>`
              : '') +
            (user.role === 'maintenance' && t.status !== 'completed'
              ? `<button type="button" class="small secondary edit-ticket-btn" data-id="${t.id}">Edit details</button>`
              : '') +
            `<button type="button" class="small secondary logs" data-id="${t.id}">Work history</button>` +
            `</div>` +
            `<div id="history-${t.id}" class="mt-8"></div>` +
            `</article>`
        )
        .join('') || empty('No matching tickets in this view.')) +
      `</section>`;

    if (filter.priority) $('#queue-filters [name=priority]').value = filter.priority;
    if (filter.room_id) $('#queue-filters [name=room_id]').value = filter.room_id;

    document.querySelectorAll('.status-chip').forEach((chip) => {
      chip.onclick = async () => {
        const next = { ...filter, status: chip.dataset.status };
        sessionStorage.setItem('maintenance-filter', JSON.stringify(next));
        await render(root);
      };
    });

    wire('#queue-filters', async (fd) => {
      const next = { ...filter, ...Object.fromEntries(fd) };
      sessionStorage.setItem('maintenance-filter', JSON.stringify(next));
      await render(root);
    });

    bind('.start-ticket', async (btn) => {
      await api('/maintenance/tickets/' + btn.dataset.id, 'PATCH', {
        status: 'in_progress',
        note: 'Repair work started',
      });
      toast(`Ticket #${btn.dataset.id} moved to In Progress.`);
      window.dispatchEvent(new Event('smartcampus:refresh-nav'));
      await render(root);
    });

    bind('.complete-ticket', async (btn) => {
      await api('/maintenance/tickets/' + btn.dataset.id, 'PATCH', {
        status: 'completed',
        note: 'Repair verified and completed',
      });
      toast(`Ticket #${btn.dataset.id} marked completed.`);
      window.dispatchEvent(new Event('smartcampus:refresh-nav'));
      await render(root);
    });

    bind('.log-expense-btn', async (btn) => {
      const tid = Number(btn.dataset.id);
      openModal(
        `Log work & expense · Ticket #${tid}`,
        `<form id="modal-log-form">` +
          `<label>Work performed<input name="note" required minlength="3" maxlength="2000" placeholder="e.g. Replaced HDMI cable and tested projector"></label>` +
          `<label>Additional expense ($)<input type="number" name="cost" value="0" min="0" max="100000" step="0.01"></label>` +
          `<div class="actions">` +
          `<button type="submit">Save log &amp; expense</button>` +
          `<button type="button" class="secondary modal-cancel">Cancel</button>` +
          `</div>` +
          `</form>`,
        (bodyEl) => {
          bodyEl.querySelector('.modal-cancel').onclick = closeModal;
          wire(bodyEl.querySelector('#modal-log-form'), async (fd) => {
            await api('/maintenance/tickets/' + tid + '/logs', 'POST', {
              note: fd.get('note'),
              cost: Number(fd.get('cost')),
            });
            closeModal();
            toast('Work log & expense recorded.');
            window.dispatchEvent(new Event('smartcampus:refresh-nav'));
            await render(root);
          });
        }
      );
    });

    bind('.edit-ticket-btn', async (btn) => {
      const t = data.tickets.find((x) => x.id === Number(btn.dataset.id));
      openModal(
        `Edit ticket #${t.id} · ${t.room}`,
        `<form id="modal-edit-ticket">` +
          `<div class="row">` +
          `<label>Category<select name="category">` +
          ['electrical', 'hvac', 'it', 'plumbing', 'other']
            .map((c) => `<option ${c === t.category ? 'selected' : ''}>${c}</option>`)
            .join('') +
          `</select></label>` +
          `<label>Priority<select name="priority">` +
          ['low', 'normal', 'high']
            .map((p) => `<option ${p === t.priority ? 'selected' : ''}>${p}</option>`)
            .join('') +
          `</select></label>` +
          `</div>` +
          `<label>Estimated completion (ETA)<input type="datetime-local" name="eta" value="${toLocalInput(t.eta)}"></label>` +
          `<label>Update note<input name="note" maxlength="2000" value="Updated ticket details"></label>` +
          `<div class="actions">` +
          `<button type="submit">Save changes</button>` +
          `<button type="button" class="secondary modal-cancel">Cancel</button>` +
          `</div>` +
          `</form>`,
        (bodyEl) => {
          bodyEl.querySelector('.modal-cancel').onclick = closeModal;
          wire(bodyEl.querySelector('#modal-edit-ticket'), async (fd) => {
            const payload = Object.fromEntries(fd);
            if (payload.eta) payload.eta = new Date(payload.eta).toISOString();
            else delete payload.eta;
            await api('/maintenance/tickets/' + t.id, 'PATCH', payload);
            closeModal();
            toast('Ticket details updated.');
            window.dispatchEvent(new Event('smartcampus:refresh-nav'));
            await render(root);
          });
        }
      );
    });

    bind('.logs', async (btn) => {
      const target = $('#history-' + btn.dataset.id);
      if (target.innerHTML.trim()) {
        target.innerHTML = '';
        return;
      }
      const list = await api('/maintenance/tickets/' + btn.dataset.id + '/logs');
      target.innerHTML =
        list
          .map(
            (entry) =>
              `<div class="source">` +
              `<strong>${esc(entry.actor)}</strong>${badge(entry.status)}` +
              `<p>${esc(entry.note)}</p>` +
              `<small>${esc(dateText(entry.created))} · expense $${entry.cost.toFixed(2)}</small>` +
              `</div>`
          )
          .join('') || empty('No recorded work logs yet.');
    });
    return;
  }

  // Tab: Energy & Preventive Risk
  panel.innerHTML =
    `<section class="card">` +
    `<form id="energy-filters" class="inline-filter-bar">` +
    `<label>Campus space<select name="room_id"><option value="">All rooms (Campus total)</option>` +
    data.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('') +
    `</select></label>` +
    `<label>Date (rolling 7 days)<select name="day">` +
    data.days.map((day) => `<option>${day}</option>`).join('') +
    `</select></label>` +
    `<button type="submit" class="small">Update chart</button>` +
    `<button type="button" id="toggle-eco" class="small secondary">` +
    `${ecoEnabled ? 'Eco-Schedule: ON' : 'Eco-Schedule: OFF'}` +
    `</button>` +
    `</form>` +
    `</section>` +
    `<div class="two-col">` +
    `<section class="card">` +
    `<h3>Energy profile · ${esc(data.day)}</h3>` +
    `<div class="eco-kpis">` +
    `<div class="eco-kpi"><strong>${insights.baseline_kwh ?? 0} kWh</strong><span>Baseline load</span></div>` +
    `<div class="eco-kpi"><strong>${insights.eco_kwh ?? 0} kWh</strong><span>Eco-Schedule</span></div>` +
    `<div class="eco-kpi saving"><strong>-${insights.estimated_saving_kwh ?? 0} kWh (-${insights.estimated_saving_pct ?? 0}%)</strong><span>Est. saving</span></div>` +
    `</div>` +
    `<div class="eco-legend">` +
    `<span><span class="legend-swatch base"></span>Baseline</span>` +
    `<span><span class="legend-swatch anom"></span>Low-occupancy waste</span>` +
    (ecoEnabled ? `<span><span class="legend-swatch eco"></span>Eco target</span>` : '') +
    `</div>` +
    `<div class="energy">` +
    data.energy
      .map(
        (point) =>
          `<div class="energy-column">` +
          `<div class="energy-val">${
            ecoEnabled
              ? `<span>${point.kwh}</span><small class="eco-val">→ ${point.eco_kwh}</small>`
              : `<span>${point.kwh} kWh</span>`
          }</div>` +
          `<div class="energy-bars-pair">` +
          `<div class="energy-bar ${point.anomaly ? 'anomaly' : ''}" data-kwh="${point.kwh}" title="Baseline: ${point.kwh} kWh"></div>` +
          (ecoEnabled ? `<div class="energy-bar eco" data-kwh="${point.eco_kwh}" title="Eco target: ${point.eco_kwh} kWh"></div>` : '') +
          `</div>` +
          `<span class="energy-hour">${point.hour}:00</span>` +
          `<small>${point.occupancy}% occ</small>` +
          `<div class="anomaly-slot">${point.anomaly ? `<span class="anomaly-pill">Low occ</span>` : ''}</div>` +
          `</div>`
      )
      .join('') +
    `</div>` +
    ((insights.recommendations || []).length
      ? `<div class="notice">` +
        `<strong>Energy-saving recommendations (${insights.recommendations.length} flagged slot(s))</strong>` +
        `<ul class="eco-tips">` +
        insights.recommendations.map((tip) => `<li>${esc(tip)}</li>`).join('') +
        `</ul>` +
        `</div>`
      : `<div class="notice">No low-occupancy waste anomalies detected in this selection.</div>`) +
    `<div class="notice warn">${esc(insights.policy_note || data.energy_mode)}</div>` +
    `</section>` +
    renderEquipmentRisk(data.equipment_risk) +
    `</div>`;

  if (filter.room_id) $('#energy-filters [name=room_id]').value = filter.room_id;
  $('#energy-filters [name=day]').value = filter.day || data.day;

  const maxKwh = Math.max(...data.energy.map((x) => x.kwh), 1);
  document.querySelectorAll('.energy-bar').forEach((bar) => {
    bar.style.height = (Number(bar.dataset.kwh) / maxKwh) * 116 + 'px';
  });
  document.querySelectorAll('.bar-fill').forEach((bar) => {
    bar.style.width = bar.dataset.pct + '%';
  });

  $('#toggle-eco').onclick = async () => {
    sessionStorage.setItem('maintenance-eco', ecoEnabled ? '0' : '1');
    await render(root);
  };

  wire('#energy-filters', async (fd) => {
    const next = { ...filter, ...Object.fromEntries(fd) };
    sessionStorage.setItem('maintenance-filter', JSON.stringify(next));
    await render(root);
  });
}
