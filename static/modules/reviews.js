import {
  api,
  esc,
  heading,
  wire,
  toast,
  user,
  $,
  bind,
  upload,
  empty,
  dateText,
  badge,
  tone,
  humanLabel,
} from '/shared.js';

const TRANSCRIPT_CONFLICT_SAMPLE =
  'Request: Official Academic Transcript (All completed sessions, Digital PDF)\n' +
  'Student ID: S9999\n' +
  'Full name: Alex Morgan\n' +
  'Email: student@gcu.example\n' +
  'Purpose: Summer internship application at GlobalConnect AI Lab';

const TRANSCRIPT_CLEAN_SAMPLE =
  'Request: Official Academic Transcript (All completed sessions, Digital PDF)\n' +
  'Student ID: S1001\n' +
  'Full name: Alex Morgan\n' +
  'Email: student@gcu.example\n' +
  'Purpose: Summer internship application at GlobalConnect AI Lab';

const CERT_CONFLICT_SAMPLE =
  'Request: Enrolment Verification Letter addressed to Department of Home Affairs\n' +
  'Student ID: S9999\n' +
  'Full name: Alex Morgan\n' +
  'Email: student@gcu.example\n' +
  'Purpose: Student visa renewal and full-time enrolment verification';

const CERT_CLEAN_SAMPLE =
  'Request: Enrolment Verification Letter addressed to Department of Home Affairs\n' +
  'Student ID: S1001\n' +
  'Full name: Alex Morgan\n' +
  'Email: student@gcu.example\n' +
  'Purpose: Student visa renewal and full-time enrolment verification';

const CERT_TYPES = [
  'Enrolment Verification Letter',
  'Expected Completion Letter',
  'Student Visa Support Letter',
  'Academic Standing Certificate',
];

function collectFields(formData, kind) {
  const base = {
    student_id: formData.get('student_id') || '',
    full_name: formData.get('full_name') || '',
    email: formData.get('email') || '',
    purpose: formData.get('purpose') || '',
  };
  if (kind === 'certificate') {
    base.certificate_type = formData.get('certificate_type') || '';
    base.recipient_org = formData.get('recipient_org') || '';
  } else {
    base.transcript_scope = formData.get('transcript_scope') || 'All completed semesters';
    base.delivery_format = formData.get('delivery_format') || 'Official Digital PDF';
  }
  return base;
}

function renderStepper(stepIndex) {
  const steps = [
    ['1', 'Choose Form & Material'],
    ['2', 'AI Check & Quick Fix'],
    ['3', 'Submit to Staff'],
  ];
  return (
    `<div class="stepper-3">` +
    steps
      .map(([num, label], i) => {
        const cls = i < stepIndex ? 'done' : i === stepIndex ? 'active' : '';
        return (
          `<div class="step ${cls}">` +
          `<span class="step-num">${i < stepIndex ? '✓' : num}</span>` +
          `<span>${label}</span>` +
          `</div>`
        );
      })
      .join('') +
    `</div>`
  );
}

function renderCheckList(checks) {
  const iconFor = (status) => (status === 'pass' ? '✓' : status === 'warning' ? '!' : '✕');
  return (
    `<div class="check-list">` +
    (checks || [])
      .map(
        (chk) =>
          `<div class="check-row ${esc(chk.status)}">` +
          `<span class="check-icon ${esc(chk.status)}">${iconFor(chk.status)}</span>` +
          `<div class="check-body">` +
          `<strong>${esc(chk.label)}</strong>` +
          badge(chk.source.toUpperCase(), 'muted', chk.source.toUpperCase()) +
          `<p><strong>Evidence:</strong> ${esc(chk.evidence)}</p>` +
          (chk.status !== 'pass' ? `<p><strong>Fix:</strong> ${esc(chk.suggestion)}</p>` : '') +
          `</div>` +
          `</div>`
      )
      .join('') +
    `</div>`
  );
}

function renderVerdict(review, draftId, canSubmit, materialText, expectedSid) {
  const issues = review.issues || [];
  const hasConflict = issues.length > 0;
  const wrongSidMatch = (materialText || '').match(/\bS\d{4,}\b/gi) || [];
  const mismatchedSid = wrongSidMatch.find((id) => id.toUpperCase() !== expectedSid.toUpperCase());

  const quickFixBtn =
    hasConflict && mismatchedSid && canSubmit
      ? `<button type="button" id="quick-fix-sid" class="small btn-return" data-wrong="${esc(mismatchedSid)}">` +
        `Fix ${esc(mismatchedSid)} → ${esc(expectedSid)} &amp; Re-check` +
        `</button>`
      : '';

  const submitArea = canSubmit
    ? `<div class="actions mt-12">` +
      (hasConflict
        ? quickFixBtn +
          `<button type="button" id="submit-direct" class="small secondary" data-id="${draftId}">Submit anyway →</button>`
        : `<button type="button" id="submit-direct" class="btn-approve" data-id="${draftId}">Submit Application to Staff →</button>`) +
      `</div>`
    : '';

  return (
    `<div class="verdict-banner ${hasConflict ? 'fail' : 'pass'}">` +
    `<div>` +
    `<strong>${
      hasConflict
        ? `${issues.length} Issue(s) Found — Action Needed`
        : 'All Checks Passed — Ready to Submit'
    }</strong>` +
    `<span class="compact-meta">${esc(review.analysis)}</span>` +
    `</div>` +
    `<span class="tag ${review.stale ? 'muted' : tone(review.mode)}">${esc(humanLabel(review.mode))} · v${review.version}${
      review.stale ? ' · Outdated' : ''
    }</span>` +
    `</div>` +
    renderCheckList(review.checks) +
    submitArea +
    `<p class="compact-meta mt-12">${esc(review.notice)}</p>`
  );
}

export async function render(root) {
  if (user.role !== 'student') {
    root.innerHTML =
      heading(
        'SERVICES / 05',
        'Document pre-review',
        'Administrative staff inspect submitted applications and AI pre-review summaries in the Service Portal.'
      ) + `<a href="#applications">Open Service Portal ↗</a>`;
    return;
  }

  const data = await api('/applications');
  let draft = data.applications.find(
    (item) =>
      item.id === Number(sessionStorage.getItem('draft_id')) &&
      ['draft', 'returned'].includes(item.status)
  );
  let fileName = draft?.file_name || '';
  let kind = draft?.kind || sessionStorage.getItem('review-kind') || 'transcript';
  const drafts = data.applications.filter((item) => ['draft', 'returned'].includes(item.status));

  let currentStep = 0;
  if (draft) {
    currentStep = draft.latest_review && !draft.latest_review.stale ? 2 : 1;
  }

  const isCert = kind === 'certificate';
  const defaultPurpose = isCert
    ? 'Student visa renewal and full-time enrolment verification'
    : 'Summer internship application at GlobalConnect AI Lab';
  const defaultMaterial = isCert ? CERT_CONFLICT_SAMPLE : TRANSCRIPT_CONFLICT_SAMPLE;

  const domainBanner = isCert
    ? '<strong>Official Certificate / Letter:</strong> Verify your enrolment status, expected completion, or academic standing for visas, scholarships, or employers.'
    : '<strong>Academic Transcript:</strong> Official grade &amp; credit record of completed subjects for internships, postgraduate admission, or credit transfer.';

  root.innerHTML =
    heading(
      'SERVICES / 05',
      'Document pre-review',
      'Choose a transcript or official letter form, verify supporting material with AI, and submit directly to staff.',
      'AI Pre-check'
    ) +
    `<div id="stepper-host">${renderStepper(currentStep)}</div>` +
    (draft?.status === 'returned' && draft.decision_note
      ? `<div class="notice warn"><strong>Staff requested revision:</strong> ${esc(draft.decision_note)}</div>`
      : '') +
    `<div class="two-col">` +
    `<div>` +
    `<section class="card">` +
    `<div class="risk-row-head">` +
    `<h3>1. Choose document type &amp; fill details</h3>` +
    (drafts.length
      ? `<select id="draft-selector" class="compact-select" aria-label="Switch editable draft">` +
        `<option value="">+ New application</option>` +
        drafts
          .map(
            (a) =>
              `<option value="${a.id}">#${a.id} · ${
                a.kind === 'certificate' ? 'Certificate' : 'Transcript'
              } · ${humanLabel(a.status)} (v${a.version})</option>`
          )
          .join('') +
        `</select>`
      : '') +
    `</div>` +
    `<div class="chip-bar">` +
    `<button type="button" class="chip-btn kind-chip ${!isCert ? 'active' : ''}" data-kind="transcript">Academic Transcript (Grades)</button>` +
    `<button type="button" class="chip-btn kind-chip ${isCert ? 'active' : ''}" data-kind="certificate">Official Certificate / Letter</button>` +
    `</div>` +
    `<div class="notice">${domainBanner}</div>` +
    `<form id="draft">` +
    `<input type="hidden" name="kind" value="${esc(kind)}">` +
    `<div class="identity-bar">` +
    `<span><strong>Applicant:</strong> ${esc(draft?.fields.full_name ?? user.name)} · ${esc(
      draft?.fields.student_id ?? user.student_id
    )} · ${esc(draft?.fields.email ?? user.email)}</span>` +
    `<button type="button" id="toggle-identity" class="link-btn">Edit</button>` +
    `</div>` +
    `<div id="identity-fields" hidden>` +
    `<div class="row">` +
    `<label>Student ID<input name="student_id" maxlength="200" value="${esc(draft?.fields.student_id ?? user.student_id)}"></label>` +
    `<label>Full name<input name="full_name" maxlength="200" value="${esc(draft?.fields.full_name ?? user.name)}"></label>` +
    `</div>` +
    `<label>University email<input name="email" type="email" maxlength="200" value="${esc(draft?.fields.email ?? user.email)}"></label>` +
    `</div>` +
    (!isCert
      ? `<div class="row">` +
        `<label>Semesters included<select name="transcript_scope">` +
        ['All completed semesters', 'Current semester only', 'Unofficial GPA summary']
          .map(
            (opt) =>
              `<option ${
                (draft?.fields.transcript_scope || 'All completed semesters') === opt ? 'selected' : ''
              }>${opt}</option>`
          )
          .join('') +
        `</select></label>` +
        `<label>Receiving method<select name="delivery_format">` +
        ['Official Digital PDF', 'Printed Copy (Campus Pickup)']
          .map(
            (opt) =>
              `<option ${
                (draft?.fields.delivery_format || 'Official Digital PDF') === opt ? 'selected' : ''
              }>${opt}</option>`
          )
          .join('') +
        `</select></label>` +
        `</div>`
      : `<label>Certificate / letter type (required)` +
        `<input name="certificate_type" maxlength="2000" value="${esc(
          draft?.fields.certificate_type ?? 'Enrolment Verification Letter'
        )}" placeholder="Choose below or type custom certificate">` +
        `</label>` +
        `<div class="chip-bar">` +
        CERT_TYPES.map(
          (ct) => `<button type="button" class="chip-btn cert-preset" data-cert="${esc(ct)}">${esc(ct)}</button>`
        ).join('') +
        `</div>` +
        `<label>Addressed to / recipient organisation` +
        `<input name="recipient_org" maxlength="200" value="${esc(
          draft?.fields.recipient_org ?? 'Department of Home Affairs'
        )}" placeholder="e.g. Department of Home Affairs or Employer">` +
        `</label>`) +
    `<label>Purpose of application<input name="purpose" maxlength="2000" value="${esc(
      draft?.fields.purpose ?? defaultPurpose
    )}" required></label>` +
    `<div class="upload-zone">` +
    `<div class="label-row">` +
    `<label for="material-box">Supporting material (paste text or import file)</label>` +
    `<div class="actions">` +
    `<button type="button" id="import-file-btn" class="small secondary">Import TXT / PDF</button>` +
    `<button type="button" id="extract-fields" class="link-btn">Auto-fill fields (AI)</button>` +
    `</div>` +
    `</div>` +
    `<input id="file" type="file" accept=".txt,.pdf" hidden>` +
    `<textarea id="material-box" name="material" maxlength="60000">${esc(
      draft?.material ?? defaultMaterial
    )}</textarea>` +
    `<div class="compact-meta" id="file-info">${esc(
      fileName
        ? `Imported from ${fileName} (extracted locally — edit text above if needed)`
        : 'Paste text directly above or click "Import TXT / PDF" (max 5 MB / 20 pages, extracted locally without storing originals).'
    )}</div>` +
    `<div class="chip-bar">` +
    `<button type="button" id="load-conflict" class="chip-btn">Sample: ID conflict (S9999)</button>` +
    `<button type="button" id="load-clean" class="chip-btn">Sample: Clean match (S1001)</button>` +
    `</div>` +
    `</div>` +
    `<div id="candidates"></div>` +
    `<div class="actions mt-12">` +
    `<button type="submit">Run AI Pre-review →</button>` +
    `<button type="button" id="save-only" class="link-btn">Save draft without AI</button>` +
    `</div>` +
    `</form>` +
    `</section>` +
    `</div>` +
    `<div>` +
    `<section class="card">` +
    `<h3>2. Pre-review verdict</h3>` +
    `<div id="review-result">` +
    `<div class="sols-info-box">` +
    `<div class="sols-info-title"><span class="info-dot">i</span> READY TO CHECK YOUR ${
      isCert ? 'OFFICIAL CERTIFICATE' : 'ACADEMIC TRANSCRIPT'
    } APPLICATION</div>` +
    `<ul>` +
    `<li><strong>Step 1:</strong> Review the ${
      isCert ? 'certificate type &amp; recipient' : 'transcript scope &amp; delivery format'
    }, or upload a TXT/PDF file.</li>` +
    `<li><strong>Step 2:</strong> Click <strong>Run AI Pre-review →</strong> to verify rules and DeepSeek evidence against your text.</li>` +
    `<li><strong>Step 3:</strong> Fix any conflict in one click and submit directly to staff.</li>` +
    `</ul>` +
    `</div>` +
    `</div>` +
    `<div id="versions-wrap" class="mt-16"></div>` +
    `</section>` +
    `</div>` +
    `</div>`;

  if ($('#draft-selector')) {
    $('#draft-selector').value = draft?.id || '';
    $('#draft-selector').onchange = async (event) => {
      if (event.target.value) sessionStorage.setItem('draft_id', event.target.value);
      else sessionStorage.removeItem('draft_id');
      await render(root);
    };
  }

  $('#toggle-identity').onclick = () => {
    const box = $('#identity-fields');
    box.hidden = !box.hidden;
    $('#toggle-identity').textContent = box.hidden ? 'Edit' : 'Hide';
  };

  document.querySelectorAll('.kind-chip').forEach((chip) => {
    chip.onclick = async () => {
      const nextKind = chip.dataset.kind;
      if (nextKind === kind) return;
      sessionStorage.setItem('review-kind', nextKind);
      if (draft && draft.kind !== nextKind) {
        sessionStorage.removeItem('draft_id');
      }
      await render(root);
    };
  });

  document.querySelectorAll('.cert-preset').forEach((btn) => {
    btn.onclick = () => {
      $('#draft [name=certificate_type]').value = btn.dataset.cert;
      toast(`Selected: ${btn.dataset.cert}`);
    };
  });

  const saveDraft = async () => {
    const formData = new FormData($('#draft'));
    const body = {
      kind,
      fields: collectFields(formData, kind),
      material: formData.get('material'),
      file_name: fileName,
    };
    const saved = await api(
      '/applications' + (draft ? '/' + draft.id : ''),
      draft ? 'PUT' : 'POST',
      body
    );
    draft = { ...draft, id: saved.id, version: saved.version, status: 'draft', kind };
    sessionStorage.setItem('draft_id', saved.id);
    return saved.id;
  };

  const wireVerdictActions = () => {
    const submitBtn = $('#submit-direct');
    if (submitBtn) {
      submitBtn.onclick = async () => {
        submitBtn.disabled = true;
        try {
          const aid = Number(submitBtn.dataset.id);
          await api('/applications/' + aid + '/submit', 'POST');
          sessionStorage.removeItem('draft_id');
          toast(`Application #${aid} submitted to administrative staff!`);
          location.hash = 'applications';
        } catch (err) {
          toast(err.message);
          submitBtn.disabled = false;
        }
      };
    }

    const fixBtn = $('#quick-fix-sid');
    if (fixBtn) {
      fixBtn.onclick = () => {
        const wrong = fixBtn.dataset.wrong;
        const box = $('#material-box');
        box.value = box.value.replace(new RegExp(wrong, 'gi'), user.student_id);
        toast(`Replaced ${wrong} with ${user.student_id} — re-running AI pre-review…`);
        runPreReview();
      };
    }
  };

  const loadHistories = async () => {
    if (!draft) return;
    const [versions, reviews] = await Promise.all([
      api('/reviews/' + draft.id + '/versions'),
      api('/reviews/' + draft.id),
    ]);
    const matNow = $('#material-box').value;
    if (reviews.length && !reviews[0].stale) {
      $('#review-result').innerHTML = renderVerdict(
        reviews[0],
        draft.id,
        draft.status === 'draft',
        matNow,
        user.student_id
      );
      wireVerdictActions();
    } else if (draft.status === 'draft') {
      $('#review-result').innerHTML =
        `<div class="review-ready-box warn">` +
        `<div><strong>Draft v${draft.version} saved</strong><p class="compact-meta">Click "Run AI Pre-review →" on the left, or submit directly.</p></div>` +
        `<button type="button" id="submit-direct" class="small secondary" data-id="${draft.id}">Submit draft →</button>` +
        `</div>`;
      wireVerdictActions();
    }

    const outdatedCount = reviews.filter((r) => r.stale).length;
    $('#versions-wrap').innerHTML =
      `<details class="source">` +
      `<summary>Revision history &amp; version diffs (v${draft.version}${
        outdatedCount ? ` · ${outdatedCount} outdated review` : ''
      })</summary>` +
      versions
        .map(
          (ver) =>
            `<div class="record">` +
            `<strong>Version ${ver.version}</strong> <small>${esc(dateText(ver.created))} · ${esc(
              ver.file_name || 'Text input'
            )}</small>` +
            (ver.changes
              .map(
                (chg) =>
                  `<p class="compact-meta"><strong>${esc(chg.field)}</strong>: “${esc(
                    chg.before
                  )}” → “${esc(chg.after)}”</p>`
              )
              .join('') || '<p class="compact-meta">Initial snapshot.</p>') +
            `</div>`
        )
        .join('') +
      reviews
        .filter((rev) => rev.stale)
        .map(
          (rev) =>
            `<div class="record">` +
            `<strong>Previous review (v${rev.version})</strong>${badge('Outdated', 'muted', 'Outdated')}` +
            `<p class="compact-meta">${esc(rev.analysis)}</p>` +
            `</div>`
        )
        .join('') +
      `</details>`;
  };

  const runPreReview = async () => {
    const submitBtn = $('#draft button[type="submit"]');
    submitBtn.disabled = true;
    try {
      const id = await saveDraft();
      $('#stepper-host').innerHTML = renderStepper(1);
      $('#review-result').innerHTML =
        '<div class="notice">Checking deterministic rules &amp; asking DeepSeek to verify evidence…</div>';
      const reviewResult = await api('/reviews', 'POST', { application_id: id });
      $('#stepper-host').innerHTML = renderStepper(2);
      $('#review-result').innerHTML = renderVerdict(
        reviewResult,
        id,
        true,
        $('#material-box').value,
        user.student_id
      );
      wireVerdictActions();
      await loadHistories();
      toast(`Pre-review complete for v${reviewResult.version}.`);
    } catch (err) {
      toast(err.message);
    } finally {
      submitBtn.disabled = false;
    }
  };

  await loadHistories();

  wire('#draft', runPreReview);

  bind('#save-only', async () => {
    await saveDraft();
    $('#stepper-host').innerHTML = renderStepper(1);
    await loadHistories();
    toast('Draft saved.');
  });

  $('#load-conflict').onclick = () => {
    $('#material-box').value = isCert ? CERT_CONFLICT_SAMPLE : TRANSCRIPT_CONFLICT_SAMPLE;
    $('#draft [name=purpose]').value = defaultPurpose;
    toast('Loaded S9999 conflict sample — click "Run AI Pre-review →".');
  };

  $('#load-clean').onclick = () => {
    $('#material-box').value = isCert ? CERT_CLEAN_SAMPLE : TRANSCRIPT_CLEAN_SAMPLE;
    $('#draft [name=purpose]').value = defaultPurpose;
    toast('Loaded clean S1001 sample — click "Run AI Pre-review →".');
  };

  $('#import-file-btn').onclick = () => {
    $('#file').value = '';
    $('#file').click();
  };

  $('#file').onchange = async () => {
    const file = $('#file').files[0];
    if (!file) return;
    try {
      const extracted = await upload(file);
      $('#material-box').value = extracted.text;
      fileName = extracted.file_name;
      $('#file-info').textContent = `Imported from ${extracted.file_name} (${extracted.pages} page, ${extracted.characters} chars — extracted locally).`;
      toast(`Imported text from ${extracted.file_name} into the box.`);
    } catch (err) {
      toast(err.message);
    }
  };

  bind('#extract-fields', async () => {
    $('#candidates').innerHTML = '<div class="notice">Asking DeepSeek to extract fields from material…</div>';
    const result = await api('/reviews/extract', 'POST', { text: $('#material-box').value });
    $('#candidates').innerHTML =
      `<div class="source">` +
      `<strong>AI Extracted Candidates</strong>${badge(result.mode, null, humanLabel(result.mode))}` +
      (result.candidates
        .map(
          (cand, idx) =>
            `<label class="candidate">` +
            `<input type="checkbox" data-candidate="${idx}" checked> ` +
            `<strong>${esc(cand.field)}</strong>: ${esc(cand.value)}` +
            `<small>Evidence: “${esc(cand.evidence)}”</small>` +
            `</label>`
        )
        .join('') || empty('No grounded fields detected in this text.')) +
      (result.candidates.length
        ? `<div class="actions mt-8"><button type="button" id="apply-fields" class="small">Apply checked fields</button></div>`
        : '') +
      `</div>`;

    if (result.candidates.length) {
      $('#apply-fields').onclick = () => {
        document.querySelectorAll('[data-candidate]:checked').forEach((box) => {
          const cand = result.candidates[Number(box.dataset.candidate)];
          const input = $('#draft [name=' + cand.field + ']');
          if (input) input.value = cand.value;
        });
        toast('Applied selected fields. Click "Run AI Pre-review →" to verify.');
      };
    }
  });
}
