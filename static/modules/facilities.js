import {
  api,
  esc,
  heading,
  wire,
  toast,
  user,
  empty,
  $,
  bind,
  dateText,
  badge,
  openModal,
  closeModal,
  humanLabel,
} from '/shared.js';

const MATRIX_HOURS = [8, 10, 12, 14, 16, 18];

export async function render(root) {
  const data = await api('/facilities');
  let activeTab = sessionStorage.getItem('facilities-tab') || 'matrix';
  if (user.role !== 'student' && activeTab === 'fault') activeTab = 'matrix';

  const toLocalInput = (dt) =>
    new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const toLocalDate = (dt) =>
    new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const tomorrow = new Date(Date.now() + 86400000);
  tomorrow.setHours(10, 0, 0, 0);
  let selectedDay = sessionStorage.getItem('facilities-day') || toLocalDate(tomorrow);
  let filterCapacity = 1;
  let filterKind = '';
  let filterEquipment = '';

  const roomKinds = [...new Set(data.all_rooms.map((r) => r.kind))];
  const roomOptions = data.all_rooms
    .map((r) => `<option value="${r.id}">${esc(r.name)} · ${r.capacity} seats</option>`)
    .join('');

  const activeBookingsCount = data.bookings.filter((b) => b.status === 'active').length;

  root.innerHTML =
    heading(
      'FACILITIES / 03',
      'Spaces & bookings',
      'Click any open slot on the grid to reserve in seconds, inspect alternatives on conflict, or report faults.',
      'Live Matrix'
    ) +
    `<div class="tab-bar">` +
    `<button type="button" class="tab-btn ${activeTab === 'matrix' ? 'active' : ''}" data-tab="matrix">Availability &amp; Book</button>` +
    `<button type="button" class="tab-btn ${activeTab === 'bookings' ? 'active' : ''}" data-tab="bookings">My Bookings (${activeBookingsCount})</button>` +
    (user.role === 'student'
      ? `<button type="button" class="tab-btn ${activeTab === 'fault' ? 'active' : ''}" data-tab="fault">Report a Fault</button>`
      : '') +
    `</div>` +
    `<div id="facilities-tab-panel"></div>`;

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      sessionStorage.setItem('facilities-tab', activeTab);
      render(root);
    };
  });

  const panel = $('#facilities-tab-panel');

  const openBookModal = (room, startDt) => {
    if (user.role !== 'student') {
      toast('Switch to a Student account in the top-right bar to book rooms.');
      return;
    }
    const end1h = new Date(startDt.getTime() + 3600000);
    const end2h = new Date(startDt.getTime() + 7200000);

    openModal(
      `Reserve ${room.name}`,
      `<p class="compact-meta">${room.capacity} seats · ${esc(room.kind)} · ${esc((room.equipment || []).join(', '))}</p>` +
        `<div class="chip-bar">` +
        `<button type="button" class="chip-btn active dur-chip" data-hours="1">1 hour</button>` +
        `<button type="button" class="chip-btn dur-chip" data-hours="2">2 hours (max)</button>` +
        `</div>` +
        `<form id="modal-book-form">` +
        `<div class="row">` +
        `<label>Start<input type="datetime-local" name="start" value="${toLocalInput(startDt)}" required></label>` +
        `<label>End<input type="datetime-local" name="end" value="${toLocalInput(end1h)}" required></label>` +
        `</div>` +
        `<div class="actions">` +
        `<button type="submit">Confirm booking</button>` +
        `<button type="button" class="secondary modal-cancel">Cancel</button>` +
        `</div>` +
        `</form>`,
      (bodyEl) => {
        bodyEl.querySelector('.modal-cancel').onclick = closeModal;
        bodyEl.querySelectorAll('.dur-chip').forEach((chip) => {
          chip.onclick = () => {
            bodyEl.querySelectorAll('.dur-chip').forEach((c) => c.classList.remove('active'));
            chip.classList.add('active');
            const hrs = Number(chip.dataset.hours);
            const s = new Date(bodyEl.querySelector('[name=start]').value);
            if (!Number.isNaN(s.getTime())) {
              bodyEl.querySelector('[name=end]').value = toLocalInput(
                new Date(s.getTime() + hrs * 3600000)
              );
            } else {
              bodyEl.querySelector('[name=end]').value = toLocalInput(hrs === 2 ? end2h : end1h);
            }
          };
        });
        wire(bodyEl.querySelector('#modal-book-form'), async (fd) => {
          await api('/facilities/bookings', 'POST', {
            room_id: room.id,
            start: new Date(fd.get('start')).toISOString(),
            end: new Date(fd.get('end')).toISOString(),
          });
          closeModal();
          toast(`Booked ${room.name}.`);
          await render(root);
        });
      }
    );
  };

  const openConflictModal = async (room, conflictSlot) => {
    const startIso = conflictSlot.start;
    const endIso = conflictSlot.end;
    const avail = await api(
      '/facilities?' + new URLSearchParams({ start: startIso, end: endIso })
    );
    const alternatives = avail.rooms || [];

    openModal(
      `${room.name} is already booked`,
      `<div class="notice warn">` +
        `<strong>Time slot conflict</strong>: ${esc(dateText(startIso))} – ${esc(dateText(endIso))}. ` +
        `Choose an available alternative room below to reserve immediately.` +
        `</div>` +
        `<div class="mt-12">` +
        (alternatives
          .map(
            (alt) =>
              `<div class="record">` +
              `<div class="risk-row-head">` +
              `<div><strong>${esc(alt.name)}</strong><p class="compact-meta">${alt.capacity} seats · ${esc(alt.kind)} · ${esc((alt.equipment || []).join(', '))}</p></div>` +
              (user.role === 'student'
                ? `<button type="button" class="small alt-book-btn" data-room="${alt.id}">Book instead</button>`
                : '') +
              `</div>` +
              `</div>`
          )
          .join('') || empty('No other rooms are available in this exact time window.')) +
        `</div>` +
        (user.role === 'student'
          ? `<div class="actions mt-12"><button type="button" class="small secondary test-conflict-btn">Test backend 409 conflict guard</button></div>`
          : ''),
      (bodyEl) => {
        bind(
          '.alt-book-btn',
          async (btn) => {
            await api('/facilities/bookings', 'POST', {
              room_id: Number(btn.dataset.room),
              start: startIso,
              end: endIso,
            });
            closeModal();
            toast('Booked alternative room.');
            await render(root);
          },
          bodyEl
        );
        const testBtn = bodyEl.querySelector('.test-conflict-btn');
        if (testBtn) {
          testBtn.onclick = async () => {
            try {
              await api('/facilities/bookings', 'POST', {
                room_id: room.id,
                start: startIso,
                end: endIso,
              });
            } catch (err) {
              toast('409 Guard verified: ' + err.message);
            }
          };
        }
      }
    );
  };

  if (activeTab === 'matrix') {
    panel.innerHTML =
      `<section class="card">` +
      `<div class="inline-filter-bar">` +
      `<label>Date (local)<input id="timetable-day" type="date" value="${esc(selectedDay)}"></label>` +
      `<label>Min seats<input id="f-cap" type="number" min="1" max="1000" value="${filterCapacity}"></label>` +
      `<label>Room type<select id="f-kind"><option value="">All types</option>` +
      roomKinds.map((k) => `<option>${esc(k)}</option>`).join('') +
      `</select></label>` +
      `<label>Equipment<select id="f-equip"><option value="">Any equipment</option>` +
      ['projector', 'computers', 'whiteboard', 'wifi'].map((e) => `<option>${e}</option>`).join('') +
      `</select></label>` +
      `</div>` +
      `<div class="matrix-legend">` +
      `<span><span class="legend-swatch free"></span>Free — click to book</span>` +
      `<span><span class="legend-swatch booked"></span>Booked — click for alternatives</span>` +
      `<span id="matrix-stats" class="muted"></span>` +
      `</div>` +
      `<div id="timetable" class="mt-12"></div>` +
      `</section>`;

    const drawMatrix = async () => {
      const latest = await api('/facilities');
      const [year, month, day] = selectedDay.split('-').map(Number);

      const filteredRooms = data.all_rooms.filter((r) => {
        if (r.capacity < filterCapacity) return false;
        if (filterKind && r.kind !== filterKind) return false;
        if (filterEquipment && !(r.equipment || []).includes(filterEquipment)) return false;
        return true;
      });

      if (!filteredRooms.length) {
        $('#matrix-stats').textContent = '0 matching rooms';
        $('#timetable').innerHTML = empty('No rooms match these filters. Try relaxing seats or equipment.');
        return;
      }

      let bookedCount = 0;
      const totalSlots = filteredRooms.length * MATRIX_HOURS.length;
      const headerCells = MATRIX_HOURS.map(
        (h) => `<th>${String(h).padStart(2, '0')}:00–${String(h + 2).padStart(2, '0')}:00</th>`
      ).join('');

      const slotLookup = new Map();
      const bodyRows = filteredRooms
        .map((room) => {
          const cells = MATRIX_HOURS.map((hour) => {
            const slotStart = new Date(year, month - 1, day, hour, 0, 0, 0);
            const slotEnd = new Date(year, month - 1, day, hour + 2, 0, 0, 0);
            const conflict = latest.availability.find(
              (b) =>
                b.room_id === room.id &&
                new Date(b.start) < slotEnd &&
                new Date(b.end) > slotStart
            );
            if (conflict) bookedCount += 1;
            const key = `${room.id}-${hour}`;
            slotLookup.set(key, { room, slotStart, conflict });
            return (
              `<td>` +
              `<button type="button" class="slot-btn ${conflict ? 'slot-booked' : 'slot-free'}" data-key="${key}">` +
              `${conflict ? 'Booked' : 'Free'}` +
              `</button>` +
              `</td>`
            );
          }).join('');

          return (
            `<tr>` +
            `<td><span class="matrix-room-name">${esc(room.name)}</span>` +
            `<span class="matrix-room-meta">${room.capacity} seats · ${esc((room.equipment || []).join(', '))}</span></td>` +
            `${cells}` +
            `</tr>`
          );
        })
        .join('');

      $('#matrix-stats').textContent = `${totalSlots - bookedCount} free · ${bookedCount} booked`;
      $('#timetable').innerHTML =
        `<div class="matrix-wrap"><table class="matrix-table">` +
        `<thead><tr><th>Campus space</th>${headerCells}</tr></thead>` +
        `<tbody>${bodyRows}</tbody>` +
        `</table></div>`;

      document.querySelectorAll('.slot-btn').forEach((btn) => {
        btn.onclick = () => {
          const entry = slotLookup.get(btn.dataset.key);
          if (!entry) return;
          if (entry.conflict) {
            openConflictModal(entry.room, entry.conflict).catch((err) => toast(err.message));
          } else {
            openBookModal(entry.room, entry.slotStart);
          }
        };
      });
    };

    $('#timetable-day').onchange = (e) => {
      selectedDay = e.target.value;
      sessionStorage.setItem('facilities-day', selectedDay);
      drawMatrix().catch((err) => toast(err.message));
    };
    $('#f-cap').oninput = (e) => {
      filterCapacity = Math.max(1, Number(e.target.value) || 1);
      drawMatrix().catch((err) => toast(err.message));
    };
    $('#f-kind').onchange = (e) => {
      filterKind = e.target.value;
      drawMatrix().catch((err) => toast(err.message));
    };
    $('#f-equip').onchange = (e) => {
      filterEquipment = e.target.value;
      drawMatrix().catch((err) => toast(err.message));
    };

    await drawMatrix();
    return;
  }

  if (activeTab === 'bookings') {
    panel.innerHTML =
      `<section class="card">` +
      `<h3>Your bookings</h3>` +
      (data.bookings
        .map(
          (b) =>
            `<article class="ticket-card">` +
            `<div class="ticket-head">` +
            `<div><strong>#${b.id} · ${esc(b.room)}</strong>${badge(b.status)}</div>` +
            `<span class="compact-meta">${esc(dateText(b.start))} – ${esc(dateText(b.end))}</span>` +
            `</div>` +
            (b.cancel_reason ? `<p class="compact-meta">Cancellation note: ${esc(b.cancel_reason)}</p>` : '') +
            (b.status === 'active'
              ? `<div class="ticket-actions">` +
                `<button type="button" class="small secondary edit-booking" data-id="${b.id}">Modify slot</button>` +
                `<button type="button" class="small secondary cancel-booking" data-id="${b.id}">Cancel reservation</button>` +
                `</div>`
              : '') +
            `</article>`
        )
        .join('') || empty('No bookings yet. Open "Availability & Book" to reserve a room.')) +
      `</section>`;

    bind('.edit-booking', async (btn) => {
      const existing = data.bookings.find((item) => item.id === Number(btn.dataset.id));
      openModal(
        `Modify booking #${existing.id}`,
        `<form id="modal-edit-booking">` +
          `<label>Room<select name="room_id">${roomOptions}</select></label>` +
          `<div class="row">` +
          `<label>From<input type="datetime-local" name="start" value="${toLocalInput(new Date(existing.start))}" required></label>` +
          `<label>To<input type="datetime-local" name="end" value="${toLocalInput(new Date(existing.end))}" required></label>` +
          `</div>` +
          `<div class="actions">` +
          `<button type="submit">Save changes</button>` +
          `<button type="button" class="secondary modal-cancel">Cancel</button>` +
          `</div>` +
          `</form>`,
        (bodyEl) => {
          bodyEl.querySelector('[name=room_id]').value = existing.room_id;
          bodyEl.querySelector('.modal-cancel').onclick = closeModal;
          wire(bodyEl.querySelector('#modal-edit-booking'), async (fd) => {
            await api('/facilities/bookings/' + existing.id, 'PUT', {
              room_id: Number(fd.get('room_id')),
              start: new Date(fd.get('start')).toISOString(),
              end: new Date(fd.get('end')).toISOString(),
            });
            closeModal();
            toast('Booking updated.');
            await render(root);
          });
        }
      );
    });

    bind('.cancel-booking', async (btn) => {
      const bid = Number(btn.dataset.id);
      openModal(
        `Cancel booking #${bid}`,
        `<form id="modal-cancel-booking">` +
          `<label>Reason for cancellation<input name="reason" value="Plans changed" minlength="3" maxlength="500" required></label>` +
          `<div class="actions">` +
          `<button type="submit" class="btn-reject">Confirm cancellation</button>` +
          `<button type="button" class="secondary modal-cancel">Keep booking</button>` +
          `</div>` +
          `</form>`,
        (bodyEl) => {
          bodyEl.querySelector('.modal-cancel').onclick = closeModal;
          wire(bodyEl.querySelector('#modal-cancel-booking'), async (fd) => {
            await api('/facilities/bookings/' + bid, 'DELETE', { reason: fd.get('reason') });
            closeModal();
            toast('Reservation cancelled.');
            await render(root);
          });
        }
      );
    });
    return;
  }

  // Tab: Report a Fault
  const FAULT_EXAMPLES = [
    {
      label: 'AC leaking (HVAC)',
      room: 'Seminar Room 1',
      text: 'The air conditioner in Seminar Room 1 is leaking water and blowing warm air during class.',
    },
    {
      label: 'Projector flickering (IT)',
      room: 'Computing Lab 1',
      text: 'The projector in Computing Lab 1 keeps flickering and loses HDMI signal.',
    },
    {
      label: 'Power socket sparking (Electrical)',
      room: 'Library Study A',
      text: 'A wall power socket in Library Study A sparked when plugging in a laptop charger.',
    },
  ];

  panel.innerHTML =
    `<section class="card">` +
    `<h3>Report an equipment or room fault</h3>` +
    `<p class="muted">Describe the issue in plain language, or click an example / "Ask AI to classify fault" directly to run with the sample.</p>` +
    `<form id="fault">` +
    `<label>Campus room<select name="room_id">${roomOptions}</select></label>` +
    `<label>What happened?` +
    `<textarea name="description" required minlength="5" maxlength="2000" placeholder="e.g. ${esc(FAULT_EXAMPLES[0].text)}"></textarea>` +
    `</label>` +
    `<div class="chip-bar">` +
    FAULT_EXAMPLES.map(
      (ex, i) =>
        `<button type="button" class="chip-btn fault-example-chip" data-idx="${i}">Try: ${esc(ex.label)}</button>`
    ).join('') +
    `</div>` +
    `<div class="actions">` +
    `<button type="button" id="classify" class="secondary">Ask AI to classify fault</button>` +
    `</div>` +
    `<div id="classification"></div>` +
    `<div class="row mt-16">` +
    `<label>Category<select name="category">` +
    ['electrical', 'hvac', 'it', 'plumbing', 'other'].map((c) => `<option>${c}</option>`).join('') +
    `</select></label>` +
    `<label>Priority<select name="priority"><option>normal</option><option>low</option><option>high</option></select></label>` +
    `</div>` +
    `<button type="submit">Submit fault ticket →</button>` +
    `</form>` +
    `</section>`;

  const selectRoomByName = (roomName) => {
    const match = data.all_rooms.find((r) => r.name === roomName);
    if (match) $('#fault [name=room_id]').value = String(match.id);
  };

  const runClassify = async () => {
    let desc = $('#fault textarea').value.trim();
    if (desc.length < 5) {
      const sample = FAULT_EXAMPLES[0];
      desc = sample.text;
      $('#fault textarea').value = desc;
      selectRoomByName(sample.room);
      toast('Loaded example fault and running AI classification…');
    }
    const button = $('#classify');
    button.disabled = true;
    $('#classification').innerHTML = '<div class="notice">Asking DeepSeek to classify fault…</div>';
    try {
      const result = await api('/maintenance/classify', 'POST', { description: desc });
      $('#classification').innerHTML =
        `<div class="notice">` +
        `${badge(result.mode, null, humanLabel(result.mode))} ` +
        `${esc(result.suggestion?.reason || result.notice)}` +
        (result.suggestion
          ? `<div class="mt-8"><button class="small secondary" type="button" id="apply-classification">Apply AI suggestion (${esc(result.suggestion.category)} · ${esc(humanLabel(result.suggestion.priority))})</button></div>`
          : '') +
        `</div>`;
      if (result.suggestion) {
        $('#apply-classification').onclick = () => {
          $('#fault [name=category]').value = result.suggestion.category;
          $('#fault [name=priority]').value = result.suggestion.priority;
          toast('AI suggestion applied. Review and submit.');
        };
      }
    } catch (err) {
      $('#classification').innerHTML = '';
      toast(err.message);
    } finally {
      button.disabled = false;
    }
  };

  $('#classify').onclick = runClassify;

  document.querySelectorAll('.fault-example-chip').forEach((chip) => {
    chip.onclick = () => {
      const ex = FAULT_EXAMPLES[Number(chip.dataset.idx)];
      if (!ex) return;
      selectRoomByName(ex.room);
      $('#fault textarea').value = ex.text;
      runClassify();
    };
  });

  wire('#fault', async (fd) => {
    const created = await api('/facilities/faults', 'POST', {
      ...Object.fromEntries(fd),
      room_id: Number(fd.get('room_id')),
    });
    toast(`Fault ticket #${created.id} submitted to Maintenance.`);
    sessionStorage.setItem('maintenance-tab', 'queue');
    location.hash = 'maintenance';
  });
}
