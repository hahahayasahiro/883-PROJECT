import { api, esc, heading, empty, wire, bind, $, toast, user, badge, tone, humanLabel } from '/shared.js';

const ELECTIVE_AREAS = [
  ['computing', 'Computing Systems'],
  ['ai', 'Artificial Intelligence'],
  ['mathematics', 'Mathematics & Data'],
  ['management', 'Software & IS Management'],
];

const SEMESTERS = ['2027 Semester 1', '2027 Semester 2', '2028 Semester 1'];

function rolePill(role) {
  const isCore = role === 'Core';
  return `<span class="role-pill ${isCore ? 'core' : 'elective'}">${isCore ? 'Core' : 'Elective'}</span>`;
}

function evaluateRemainingPlan(course, projectPct, examPct) {
  const quizPts = Number(course.earned_so_far || 0);
  const projWeight = Number(course.project_weight || 30);
  const examWeight = Number(course.final_exam_weight || 50);
  const hurdle = Number(course.final_exam_hurdle || 40);

  const projPts = Math.round(projectPct * (projWeight / 100) * 10) / 10;
  const examPts = Math.round(examPct * (examWeight / 100) * 10) / 10;
  const projected = Math.round((quizPts + projPts + examPts) * 10) / 10;
  const equation = `Week 7 Quiz (${quizPts} / 20) + Group Project (${projPts} / ${projWeight}) + Final Exam (${examPts} / ${examWeight}) = ${projected} / 100`;

  if (examPct < hurdle) {
    return {
      tone: 'danger',
      equation,
      verdict: `Technical Fail (TF) · Projected total ${projected} / 100`,
      detail:
        projected >= 50
          ? `Even though your total reaches ${projected} / 100, scoring below ${hurdle}% in the Final Exam triggers a Technical Fail (TF) under university assessment policy.`
          : `Final Exam (${examPct}%) is below the mandatory ${hurdle}% minimum requirement and total (${projected} / 100) is below 50.`,
    };
  }
  if (projected < 50) {
    const gap = Math.round((50 - projected) * 10) / 10;
    return {
      tone: 'danger',
      equation,
      verdict: `Fail (F) · Projected total ${projected} / 100 (${gap} pts short of 50)`,
      detail: `You cleared the ${hurdle}% Final Exam minimum, but still need ${gap} more weighted points across Group Project and Final Exam to reach 50 / 100 overall.`,
    };
  }

  let band = 'Pass (P)';
  if (projected >= 85) band = 'High Distinction (HD)';
  else if (projected >= 75) band = 'Distinction (D)';
  else if (projected >= 65) band = 'Credit (C)';

  if (course.labs_missing >= 2) {
    return {
      tone: 'warn',
      equation,
      verdict: `${band} Score (${projected} / 100) — Must Clear ${course.labs_missing} Overdue Moodle Labs`,
      detail: `Your mark reaches ${projected} / 100, but you must still submit all ${course.labs_missing} overdue weekly Moodle lab exercises before cutoff to avoid a Technical Fail (TF).`,
    };
  }
  if (course.labs_missing === 1) {
    return {
      tone: 'ok',
      equation,
      verdict: `${band} · Projected total ${projected} / 100`,
      detail: `Meets overall pass (≥ 50) and the ${hurdle}% Final Exam minimum. Submit your 1 remaining weekly Moodle lab before Week 12 cutoff.`,
    };
  }
  return {
    tone: 'ok',
    equation,
    verdict: `${band} · Projected total ${projected} / 100`,
    detail: `Meets overall pass requirement, the ${hurdle}% Final Exam minimum, and full weekly Moodle lab compliance.`,
  };
}

function renderProgramBar(audit) {
  const gradBadge =
    audit.graduation_status === 'delay_risk'
      ? badge('Graduation Delay Risk', 'danger', 'Graduation Delay Risk')
      : audit.graduation_status === 'watch'
        ? badge('Elective Warning', 'warn', 'Elective Warning')
        : badge('Normal', 'ok', 'Normal');

  return (
    `<div class="program-bar">` +
    `<div>` +
    `<div class="program-bar-title">${esc(audit.program_name)} ${gradBadge}</div>` +
    `<small class="muted">Enrolled Student: <strong>${esc(user.name)}</strong> (${esc(audit.student_id || user.student_id || '')}) · ${esc(audit.intake || '')} · Degree Requirement: <strong>${audit.total_subjects_required} subjects (${audit.total_credits_required} credits)</strong></small>` +
    `</div>` +
    `<div class="program-bar-controls">` +
    `<span class="tag">${esc(audit.degree_label)}</span>` +
    `</div>` +
    `</div>`
  );
}

const CATEGORY_LABELS = {
  tf_rescue: 'TF Lab Rescue',
  project: 'Week 13 Project',
  exam_prep: 'Final Exam Prep',
  lab_prep: 'Lab Prep',
  review: 'Weekly Review',
};

const STRATEGY_OPTIONS = [
  ['pass_rescue', 'Clear TF & Pass All'],
  ['balanced', 'Balance All & Project'],
  ['high_grade', 'Aim for Distinction'],
];

const HOURS_OPTIONS = [
  [12, '12 hrs (Busy)'],
  [15, '15 hrs (Standard)'],
  [18, '18 hrs (Intensive)'],
];

function renderTimetableGrid(timetable, aiTasks = [], checkedSet = new Set()) {
  if (!timetable || !timetable.days || !timetable.periods) return '';
  const classMap = {};
  (timetable.fixed_classes || []).forEach((cls) => {
    classMap[`${cls.day}:${cls.period}`] = cls;
  });
  const studyMap = {};
  (aiTasks || []).forEach((t, idx) => {
    if (t.day && t.period) {
      studyMap[`${t.day}:${t.period}`] = { task: t, idx };
    }
  });

  const rowsHtml = timetable.periods
    .map((p) => {
      const cells = timetable.days
        .map((day) => {
          const key = `${day}:${p.key}`;
          const cls = classMap[key];
          const study = studyMap[key];
          if (cls) {
            return (
              `<td><div class="tt-class ${esc(cls.color || 'blue')}">` +
              `<strong>${esc(cls.course_code)} · ${esc(cls.kind)}</strong>` +
              `<div>${esc(cls.time)}</div>` +
              `<small>${esc(cls.room)}</small>` +
              `</div></td>`
            );
          }
          if (study) {
            const t = study.task;
            const done = checkedSet.has(study.idx);
            const cat = t.category || 'review';
            const catLabel = CATEGORY_LABELS[cat] || 'Study';
            return (
              `<td><div class="tt-study ${esc(cat)} ${done ? 'done' : ''}">` +
              `<strong>${done ? '✓ ' : 'AI · '}${esc(t.course)}</strong>` +
              `<div>${esc(catLabel)}</div>` +
              `<small>${t.duration_mins} min · Free slot</small>` +
              `</div></td>`
            );
          }
          return `<td><div class="tt-free">Free</div></td>`;
        })
        .join('');
      return (
        `<tr>` +
        `<td class="tt-period-cell"><strong>${esc(p.label)}</strong><small>${esc(p.window)}</small></td>` +
        cells +
        `</tr>`
      );
    })
    .join('');

  return (
    `<div class="mt-12">` +
    `<div class="risk-row-head">` +
    `<strong>Weekly Class &amp; AI Study Timetable (${esc(timetable.semester_label || 'Week 9')})</strong>` +
    `<small class="muted">${
      aiTasks.length
        ? 'AI study blocks are automatically placed in free windows around fixed classes.'
        : 'Fixed campus classes shown below. Click "Generate AI Study Plan →" to fill free windows.'
    }</small>` +
    `</div>` +
    `<div class="tt-legend">` +
    `<span><i class="tt-swatch amber"></i>MA101</span>` +
    `<span><i class="tt-swatch blue"></i>CS101</span>` +
    `<span><i class="tt-swatch purple"></i>PM101</span>` +
    `<span><i class="tt-swatch slate"></i>GC101 (Dual Core)</span>` +
    `<span><i class="tt-swatch ai"></i>AI Self-Study Block (Zero Class Conflicts)</span>` +
    `</div>` +
    `<div class="tt-wrap">` +
    `<table class="tt-table">` +
    `<thead><tr><th>Time Slot</th>${timetable.days.map((d) => `<th>${esc(d)}</th>`).join('')}</tr></thead>` +
    `<tbody>${rowsHtml}</tbody>` +
    `</table>` +
    `</div>` +
    `</div>`
  );
}

function renderStudyPlanResult(plan, checkedSet = new Set()) {
  const payloadJson = plan.pseudonymised_payload
    ? JSON.stringify(plan.pseudonymised_payload, null, 2)
    : '';
  const totalBudget = Number(plan.weekly_hours || 15);
  const strategies = plan.course_strategies || [];
  const diagnosis = plan.priority_diagnosis || [];
  const tasks = plan.weekly_tasks || [];
  const totalTaskMins = tasks.reduce((s, t) => s + Number(t.duration_mins || 0), 0);
  const doneCount = tasks.filter((_, i) => checkedSet.has(i)).length;
  const doneMins = tasks.reduce((s, t, i) => s + (checkedSet.has(i) ? Number(t.duration_mins || 0) : 0), 0);
  const donePct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    `<div class="mt-12">` +
    `<div class="risk-row-head">` +
    `<div>` +
    `<span class="tag ${tone(plan.mode)}">${esc(humanLabel(plan.mode))}</span> ` +
    badge('Privacy-Safe · No Name/ID Sent', 'ok', 'Privacy-Safe · No Name/ID Sent') +
    (plan.conflict_free_verified ? ' ' + badge('Zero Class Conflicts ✓', 'ok', 'Zero Class Conflicts ✓') : '') +
    ` <span class="tag">${totalBudget} hrs/week plan</span>` +
    `</div>` +
    `<small class="muted">Focus: <strong>${(plan.focus_courses || []).map(esc).join(', ')}</strong></small>` +
    `</div>` +
    `<p class="answer mt-8">${esc(plan.summary)}</p>` +
    (diagnosis.length
      ? `<div class="mt-12">` +
        `<strong>1. Week 9 Priority Diagnosis</strong>` +
        `<div class="diagnosis-list">` +
        diagnosis.map((d) => `<div class="diagnosis-item">${esc(d)}</div>`).join('') +
        `</div></div>`
      : '') +
    (strategies.length
      ? `<div class="mt-12">` +
        `<strong>2. Subject Time Budget &amp; Assessment Strategy (${totalBudget} hrs/week)</strong>` +
        `<div class="strategy-grid">` +
        strategies
          .map((s) => {
            const pct = totalBudget ? Math.min(100, Math.round((Number(s.allocated_hours) / totalBudget) * 100)) : 33;
            const pTone = s.priority === 'urgent' ? 'danger' : s.priority === 'medium' ? 'warn' : 'ok';
            const pLabel = s.priority === 'urgent' ? 'Urgent' : s.priority === 'medium' ? 'Medium' : 'Steady';
            return (
              `<div class="strategy-card ${esc(s.priority)}">` +
              `<div class="risk-row-head">` +
              `<strong>${esc(s.course_code)}</strong>` +
              `<span><strong>${s.allocated_hours} hrs</strong> (${pct}%) ${badge(pLabel, pTone, pLabel)}</span>` +
              `</div>` +
              `<div class="progress-track"><div class="progress-fill" data-pct="${pct}"></div></div>` +
              `<p><strong>Target:</strong> ${esc(s.target_benchmark)}</p>` +
              `<p class="muted"><strong>Action:</strong> ${esc(s.key_action)}</p>` +
              `</div>`
            );
          })
          .join('') +
        `</div></div>`
      : '') +
    `<div class="schedule-header">` +
    `<strong>3. Actionable Weekly Timetable (Tick off as you finish)</strong>` +
    `<small id="schedule-progress-label"><strong>${doneCount} / ${tasks.length}</strong> blocks completed · ${(doneMins / 60).toFixed(1)} / ${(totalTaskMins / 60).toFixed(1)} hrs scheduled</small>` +
    `</div>` +
    `<div class="progress-track"><div class="progress-fill" id="schedule-progress-bar" data-pct="${donePct}"></div></div>` +
    `<div class="schedule-list">` +
    tasks
      .map((task, idx) => {
        const cat = task.category || 'review';
        const catLabel = CATEGORY_LABELS[cat] || 'Study Block';
        const isChecked = checkedSet.has(idx);
        return (
          `<label class="schedule-item ${isChecked ? 'checked' : ''}" data-idx="${idx}">` +
          `<input type="checkbox" class="schedule-check" data-idx="${idx}" ${isChecked ? 'checked' : ''}>` +
          `<div class="schedule-body">` +
          `<div class="study-task-head">` +
          `<span><strong>${esc(task.day_slot)} · ${esc(task.course)}</strong> <span class="cat-pill ${esc(cat)}">${esc(catLabel)}</span></span>` +
          badge(`${task.duration_mins} min`, 'muted', `${task.duration_mins} min`) +
          `</div>` +
          `<p class="schedule-task-text">${esc(task.task)}</p>` +
          (task.deliverable
            ? `<div class="schedule-deliverable"><strong>Deliverable:</strong> ${esc(task.deliverable)}</div>`
            : '') +
          `</div>` +
          `</label>`
        );
      })
      .join('') +
    `</div>` +
    (plan.milestone_check
      ? `<div class="milestone-box"><strong>4. End-of-Week 9 Milestone:</strong> ${esc(plan.milestone_check)}</div>`
      : '') +
    `<div class="advisor-links">` +
    `<a class="service-link" href="#facilities">Book a Quiet Study Room for These Blocks →</a>` +
    `<a class="service-link" href="#assistant">Ask Study Assistant (AI) about Course Rules →</a>` +
    `<a class="service-link" href="#reviews">Prepare Academic Consideration Docs →</a>` +
    `</div>` +
    (payloadJson
      ? `<details class="source mt-12">` +
        `<summary>Privacy check: View anonymised data sent to AI (no name, ID, or email)</summary>` +
        `<pre class="payload-pre">${esc(payloadJson)}</pre>` +
        `</details>`
      : '') +
    `</div>`
  );
}

function renderBreakdownCard(course, allCourses, policies, formula) {
  if (!course) return '';
  const initProj = 60;
  const initExam = 50;
  const initialEval = evaluateRemainingPlan(course, initProj, initExam);

  const assessmentRows = (course.assessments || [])
    .map((task) => {
      const statusBadge =
        task.status === 'risk'
          ? badge('Needs Action', 'danger', 'Needs Action')
          : task.status === 'watch'
            ? badge('Pending', 'warn', 'Pending')
            : task.status === 'complete'
              ? badge('Complete', 'ok', 'Complete')
              : task.status === 'upcoming'
                ? badge('Upcoming', 'muted', 'Upcoming')
                : badge('Graded', 'ok', 'Graded');
      return (
        `<tr class="${task.status === 'risk' ? 'unread-row' : ''}">` +
        `<td><strong>${esc(task.name)}</strong><br><small>${esc(task.type)} · ${esc(task.due)}</small></td>` +
        `<td>${task.weight ? `${task.weight}%` : 'Mandatory'}</td>` +
        `<td><strong>${esc(task.score_display)}</strong><br>${statusBadge}</td>` +
        `<td>${esc(task.earned_display)}</td>` +
        `<td><small>${esc(task.policy_note)}</small></td>` +
        `</tr>`
      );
    })
    .join('');

  return (
    `<section class="card" id="assessment-breakdown-card">` +
    `<div class="risk-row-head">` +
    `<div>` +
    `<h3>Assessment details &amp; Remaining 80% Pass Planner · ${esc(course.course_code)} ${rolePill(course.program_role)}</h3>` +
    `<p class="compact-meta">${esc(course.name)} · Weekly classes: ${esc(course.classes || '')} · Graded so far (Week 7 Quiz): <strong>${course.earned_so_far} / ${course.completed_weight} pts</strong> · Remaining ungraded: <strong>${course.remaining_weight} pts</strong></p>` +
    `</div>` +
    `<div class="chip-bar">` +
    allCourses
      .map(
        (c) =>
          `<button type="button" class="chip-btn course-select-btn ${
            c.course_code === course.course_code ? 'active' : ''
          }" data-course="${esc(c.course_code)}">${esc(c.course_code)}</button>`
      )
      .join('') +
    `</div>` +
    `</div>` +
    `<div class="sols-table-wrap">` +
    `<table class="sols-table">` +
    `<thead><tr><th>Assessment Task</th><th>Weight</th><th>Week 9 Status</th><th>Weighted Points</th><th>Rule &amp; Deadline Note</th></tr></thead>` +
    `<tbody>${assessmentRows}</tbody>` +
    `</table>` +
    `</div>` +
    `<div class="sim-box">` +
    `<div class="sim-head">` +
    `<div>` +
    `<strong>Remaining 80% "What-If" Pass Planner (${esc(course.course_code)})</strong>` +
    `<p class="compact-meta">Only Week 7 Quiz (20%) is graded so far (${course.earned_so_far} / 20 pts banked). Plan your upcoming Group Project (30%, Due Week 13) and Final Exam (50%, ≥ ${course.final_exam_hurdle}% minimum rule).</p>` +
    `</div>` +
    `<div class="quick-actions-row">` +
    `<button type="button" class="small secondary sim-preset" data-proj="80" data-exam="35">Test TF Trap (80% + 35%)</button>` +
    `<button type="button" class="small secondary sim-preset" data-proj="60" data-exam="50">Realistic Pass (60% + 50%)</button>` +
    `<button type="button" class="small secondary sim-preset" data-proj="80" data-exam="75">Strong Finish (80% + 75%)</button>` +
    `</div>` +
    `</div>` +
    `<div class="sim-sliders-grid">` +
    `<div class="sim-slider-card">` +
    `<div class="sim-slider-label"><label for="project-slider">Group Project (30% · Due Week 13)</label><strong id="project-readout">${initProj}%</strong></div>` +
    `<input type="range" id="project-slider" class="sim-slider" min="0" max="100" step="1" value="${initProj}">` +
    `</div>` +
    `<div class="sim-slider-card">` +
    `<div class="sim-slider-label"><label for="final-exam-slider">Final Exam (50% · ≥ ${course.final_exam_hurdle}% TF Rule)</label><strong id="final-exam-readout">${initExam}%</strong></div>` +
    `<input type="range" id="final-exam-slider" class="sim-slider" min="0" max="100" step="1" value="${initExam}">` +
    `</div>` +
    `</div>` +
    `<div class="sim-equation" id="sim-equation">${esc(initialEval.equation)}</div>` +
    `<div class="sim-verdict ${initialEval.tone}" id="final-exam-verdict">` +
    `<strong>${esc(initialEval.verdict)}</strong>` +
    `<div>${esc(initialEval.detail)}</div>` +
    `</div>` +
    `</div>` +
    `<details class="mt-12">` +
    `<summary>University assessment &amp; early warning policies (Late Penalty, Technical Fail, Workload, Risk Index: ${course.score}/100)</summary>` +
    `<div class="policy-grid">` +
    `<div class="policy-card"><strong>Technical Fail (TF) Policy</strong>${esc(policies.tf_policy || '')}</div>` +
    `<div class="policy-card"><strong>Late Submission Penalty</strong>${esc(policies.late_penalty || '')}</div>` +
    `<div class="policy-card"><strong>Expected Weekly Workload</strong>${esc(policies.workload_policy || '')}</div>` +
    `<div class="policy-card"><strong>Academic Consideration (Extension)</strong>${esc(policies.consideration_policy || '')}</div>` +
    `</div>` +
    `<p class="compact-meta mt-8"><strong>${esc(course.course_code)} Early Warning Index: ${course.score} / 100</strong> · ${esc(formula)}</p>` +
    (sessionStorage.getItem('learning-alert-ack-' + user.id) === '1'
      ? `<p class="mt-8"><button type="button" class="link-btn" id="restore-alert-badge">Restore sidebar alert badge</button></p>`
      : '') +
    `</details>` +
    `</section>`
  );
}

function renderProgressTab(data, selectedCode, selectedHours, selectedStrategy) {
  const profile = data.risk_profile;
  const audit = data.degree_audit;
  const selectedCourse =
    profile.courses.find((c) => c.course_code === selectedCode) || profile.courses[0];

  const rowsHtml = profile.courses
    .map((c) => {
      const isRisk = c.level === 'high' || c.tf_risk === 'high';
      const isWatch = !isRisk && (c.level === 'medium' || c.tf_risk === 'watch');
      const statusPill = isRisk
        ? badge('At Risk · TF Alert', 'danger', 'At Risk · TF Alert')
        : isWatch
          ? badge('Lab Reminder', 'warn', 'Lab Reminder')
          : badge('Normal', 'ok', 'Normal');

      const labSummary =
        c.labs_missing > 0
          ? `${c.labs_submitted} / ${c.labs_due} labs · ${c.labs_missing} overdue`
          : `${c.labs_submitted} / ${c.labs_due} labs complete`;

      const remainingSub = (c.blocks || []).length
        ? `Avg ≥ ${c.remaining_avg_needed}% · Blocks ${c.blocks.join(', ')}`
        : `Avg ≥ ${c.remaining_avg_needed}% · ≥ ${c.final_exam_hurdle}% Exam TF rule`;

      return (
        `<tr class="${c.course_code === selectedCourse?.course_code ? 'selected-row' : isRisk ? 'unread-row' : ''}">` +
        `<td><strong>${esc(c.course_code)}</strong>${rolePill(c.program_role)}<br><small>${esc(c.name)}</small></td>` +
        `<td><strong>${c.earned_so_far} / ${c.completed_weight} pts</strong><br><small>Quiz: ${c.grade}%</small></td>` +
        `<td><strong>${esc(labSummary)}</strong><br><small>Attendance: ${c.attendance}%</small></td>` +
        `<td><strong>Need ${c.remaining_points_needed} / ${c.remaining_weight} pts</strong><br><small>${esc(remainingSub)}</small></td>` +
        `<td>${statusPill}</td>` +
        `<td><button type="button" class="small secondary course-select-btn" data-course="${esc(c.course_code)}">${
          c.course_code === selectedCourse?.course_code ? 'Viewing' : 'View'
        }</button></td>` +
        `</tr>`
      );
    })
    .join('');

  const totalOverdueLabs = profile.courses.reduce((sum, c) => sum + (c.labs_missing || 0), 0);

  return (
    `<div class="metrics">` +
    `<div class="metric"><strong>Week 9 / 12</strong><span>20% graded · 80% remaining</span></div>` +
    `<div class="metric"><strong>${audit.enrolled_count} subject${audit.enrolled_count === 1 ? '' : 's'}</strong><span>Enrolled this semester (${audit.enrolled_credits} credits)</span></div>` +
    `<div class="metric"><strong>${profile.at_risk_count} alert${profile.at_risk_count === 1 ? '' : 's'}</strong><span>${
      totalOverdueLabs
        ? `${totalOverdueLabs} overdue Moodle lab${totalOverdueLabs === 1 ? '' : 's'} total`
        : 'All weekly Moodle labs submitted'
    }</span></div>` +
    `<div class="metric"><strong>${esc(audit.enrolled_weekly_hours)}</strong><span>Recommended weekly study load</span></div>` +
    `</div>` +
    `<section class="card">` +
    `<div class="risk-row-head">` +
    `<h3>Enrolled subjects this semester (Week 9 · 20% graded, 80% remaining)</h3>` +
    `<div class="program-bar-controls">` +
    `<button type="button" class="small" id="jump-ai-plan">AI Study Plan ↓</button>` +
    `<a class="service-link" href="#reviews">Academic Consideration →</a>` +
    `</div>` +
    `</div>` +
    `<div class="sols-table-wrap mt-8">` +
    `<table class="sols-table">` +
    `<thead><tr><th>Subject</th><th>Week 7 Quiz (20%)</th><th>Weekly Labs &amp; Attendance</th><th>Remaining to Pass (80%)</th><th>Status</th><th>Details</th></tr></thead>` +
    `<tbody>${rowsHtml}</tbody>` +
    `</table>` +
    `</div>` +
    `</section>` +
    renderBreakdownCard(
      selectedCourse,
      profile.courses,
      data.academic_policies || {},
      profile.formula || ''
    ) +
    `<section class="card" id="ai-study-plan-card">` +
    `<h3>AI Study Advisor · Personalised Week 9 Plan</h3>` +
    `<p class="muted">Choose your available weekly hours and priority below. AI creates a structured diagnosis, subject hour split, and concrete deliverable checklist using anonymised metrics only (never your name, student ID, or email).</p>` +
    `<div class="advisor-controls">` +
    `<div class="advisor-group">` +
    `<span class="advisor-group-label">Available study hours this week</span>` +
    `<div class="chip-bar">` +
    HOURS_OPTIONS.map(
      ([hrs, label]) =>
        `<button type="button" class="chip-btn hours-chip ${
          selectedHours === hrs ? 'active' : ''
        }" data-hours="${hrs}">${esc(label)}</button>`
    ).join('') +
    `</div></div>` +
    `<div class="advisor-group">` +
    `<span class="advisor-group-label">Weekly priority strategy</span>` +
    `<div class="chip-bar">` +
    STRATEGY_OPTIONS.map(
      ([val, label]) =>
        `<button type="button" class="chip-btn strategy-chip ${
          selectedStrategy === val ? 'active' : ''
        }" data-strategy="${val}">${esc(label)}</button>`
    ).join('') +
    `</div></div>` +
    `<button type="button" id="generate-study-plan">Generate AI Study Plan →</button>` +
    `</div>` +
    `<div id="weekly-timetable-grid">${renderTimetableGrid(data.timetable)}</div>` +
    `<div id="study-plan-output"></div>` +
    `</section>`
  );
}

function renderRoadmapTab(data, term) {
  const stages = data.roadmap || [];
  const audit = data.degree_audit;
  const interest = data.preferences.interest;
  const pct = Math.min(100, Math.round((data.credits / data.credit_limit) * 100));
  const corePct = audit.core_total ? Math.round((audit.core_passed / audit.core_total) * 100) : 0;
  const elecPct = audit.electives_required
    ? Math.min(100, Math.round((audit.electives_passed / audit.electives_required) * 100))
    : 0;
  const semOptions = SEMESTERS.includes(term) ? SEMESTERS : [term, ...SEMESTERS];

  const dualBlock = (audit.dual_requirements || []).length
    ? `<div class="mt-12">` +
      `<p class="compact-meta"><strong>Dual-Degree Additional Graduation Milestones (Year 1 – Year 3):</strong></p>` +
      `<div class="dual-grid">` +
      audit.dual_requirements
        .map(
          (m) =>
            `<div class="dual-card">` +
            `<strong>${esc(m.title)}</strong>` +
            `<div>${m.credits} credits · ${esc(m.timing)}</div>` +
            `<small class="muted">${esc(m.status)} — ${esc(m.note)}</small>` +
            `</div>`
        )
        .join('') +
      `</div>` +
      `</div>`
    : '';

  return (
    `<section class="card">` +
    `<div class="risk-row-head">` +
    `<div>` +
    `<h3>Degree curriculum audit · ${esc(audit.program_name)}</h3>` +
    `<p class="compact-meta">${esc(audit.graduation_message)}</p>` +
    `</div>` +
    `<span class="tag">${esc(audit.degree_label)}</span>` +
    `</div>` +
    `<div class="audit-grid">` +
    `<div class="audit-box">` +
    `<small class="muted">Core Compulsory Subjects</small>` +
    `<strong>${audit.core_passed} / ${audit.core_total} provisional pass</strong>` +
    `<div class="progress-track"><div class="progress-fill" data-pct="${corePct}"></div></div>` +
    `<small class="muted">${audit.core_at_risk.length ? `At risk: ${esc(audit.core_at_risk.join(', '))} · ` : ''}${audit.core_planned} in next-semester plan</small>` +
    `</div>` +
    `<div class="audit-box">` +
    `<small class="muted">Major Electives (Choose ${audit.electives_required})</small>` +
    `<strong>${audit.electives_passed} / ${audit.electives_required} provisional pass</strong>` +
    `<div class="progress-track"><div class="progress-fill" data-pct="${elecPct}"></div></div>` +
    `<small class="muted">Pool: ${esc(audit.elective_codes.join(', '))} · ${audit.electives_planned} planned</small>` +
    `</div>` +
    `<div class="audit-box">` +
    `<small class="muted">Provisional Degree Progress (if current pass)</small>` +
    `<strong>${audit.total_credits_passed} / ${audit.total_credits_required} credits (${audit.progress_pct}%)</strong>` +
    `<div class="progress-track"><div class="progress-fill" data-pct="${audit.progress_pct}"></div></div>` +
    `<small class="muted">Capstone: ${esc(audit.capstone_code)} (${audit.capstone_ready ? 'Ready' : 'Locked until Core prerequisites'})</small>` +
    `</div>` +
    `</div>` +
    dualBlock +
    `</section>` +
    `<section class="card">` +
    `<div class="risk-row-head">` +
    `<div>` +
    `<h3>Step 1 · My degree prerequisite roadmap (${esc(audit.short_name)})</h3>` +
    `<p class="compact-meta">Week 9–12 provisional pre-enrolment view: Core compulsory subjects are highlighted in teal. Click "+ Add to Plan" on any Eligible subject.</p>` +
    `</div>` +
    `<span class="tag">${audit.core_total} Core + ${audit.electives_required} Electives</span>` +
    `</div>` +
    `<div class="roadmap-grid">` +
    stages
      .map(
        (stage, idx) =>
          `<div class="roadmap-col">` +
          `<div class="roadmap-col-head">` +
          `<strong>${idx + 1}. ${esc(stage.stage)}${idx < stages.length - 1 ? ' →' : ''}</strong>` +
          `<small>${esc(stage.subtitle)}</small>` +
          `</div>` +
          (stage.courses
            .map((c) => {
              const cls = ['roadmap-node', c.highlighted ? 'highlighted' : '', c.status]
                .filter(Boolean)
                .join(' ');
              const pillTone =
                c.status === 'completed'
                  ? 'ok'
                  : c.status === 'retake' || c.status === 'blocked'
                    ? 'danger'
                    : c.status === 'ready'
                      ? 'warn'
                      : 'muted';
              const pillText =
                c.status === 'completed'
                  ? 'Provisional Pass'
                  : c.status === 'retake'
                    ? 'Backup Retake'
                    : c.status === 'blocked'
                      ? 'Conditional'
                      : c.status === 'ready'
                        ? 'Eligible'
                        : 'Locked';
              return (
                `<div class="${cls}">` +
                `<div class="roadmap-node-head">` +
                `<span><strong>${esc(c.code)}</strong>${rolePill(c.program_role)}</span>` +
                badge(pillText, pillTone, pillText) +
                `</div>` +
                `<p>${esc(c.name)}</p>` +
                `<small>Offered: ${esc(c.offered)} · ${c.credits} credits</small><br>` +
                `<small class="muted">${esc(c.note)} · ${esc(c.classes)}</small>` +
                (c.status === 'ready' || c.status === 'retake'
                  ? `<div class="mt-8"><button type="button" class="small add" data-code="${esc(c.code)}" ${
                      c.in_plan ? 'disabled' : ''
                    }>${c.in_plan ? 'In Plan ✓' : '+ Add to Plan'}</button></div>`
                  : '') +
                `</div>`
              );
            })
            .join('') || '<small class="muted">None in this stage.</small>') +
          `</div>`
      )
      .join('') +
    `</div>` +
    `</section>` +
    `<div class="two-col">` +
    `<section class="card">` +
    `<div class="risk-row-head">` +
    `<h3>Step 2 · Next-semester enrolment plan (${data.credits} / ${data.credit_limit} credits cap)</h3>` +
    `<select id="semester-select" class="compact-select" aria-label="Choose semester">` +
    semOptions.map((s) => `<option value="${esc(s)}" ${s === term ? 'selected' : ''}>${esc(s)}</option>`).join('') +
    `</select>` +
    `</div>` +
    `<div class="progress-track"><div class="progress-fill" data-pct="${pct}"></div></div>` +
    `<p class="compact-meta mb-12">Next-semester expected workload: <strong>${esc(data.expected_weekly_hours || '0 hrs/week')}</strong> (1.5–2 hours per credit per week).</p>` +
    (data.plan
      .map(
        (course) =>
          `<div class="record">` +
          `<div class="risk-row-head">` +
          `<div><strong>${esc(course.code)} · ${esc(course.name)}</strong>${rolePill(
            audit.core_codes.includes(course.code) ? 'Core' : 'Elective'
          )}<br><small>${course.credits} credits · ${esc(course.area)}</small></div>` +
          `<button type="button" class="small secondary remove" data-code="${esc(course.code)}">Remove</button>` +
          `</div>` +
          `</div>`
      )
      .join('') || empty('No subjects added yet. Click "+ Add to Plan" on any Eligible course in Stage 2 above.')) +
    `</section>` +
    `<section class="card">` +
    `<h3>My study goal &amp; elective focus</h3>` +
    `<p class="muted">Your enrolled major and degree mode are fixed by Registrar records. You may customise your elective focus and personal study goal below.</p>` +
    `<form id="preferences">` +
    `<label>Elective interest area<select name="interest">` +
    ELECTIVE_AREAS.map(
      ([val, label]) => `<option value="${val}" ${interest === val ? 'selected' : ''}>${esc(label)}</option>`
    ).join('') +
    `</select></label>` +
    `<label>Learning goal<textarea name="goal" maxlength="500" placeholder="e.g. Clear MA101 overdue labs, finish Week 13 project strong, and prepare for Capstone">${esc(
      data.preferences.goal
    )}</textarea></label>` +
    `<button type="submit" class="small">Save goal</button>` +
    `</form>` +
    `</section>` +
    `</div>`
  );
}

export async function render(root) {
  const term = sessionStorage.getItem('learning-term-' + user.id) || '2027 Semester 1';
  let activeTab = sessionStorage.getItem('learning-tab') || 'progress';
  const data = await api('/learning?term=' + encodeURIComponent(term));
  const defaultCode = data.risk_profile.courses[0]?.course_code || '';
  let selectedCode = sessionStorage.getItem('learning-course-' + user.id) || defaultCode;
  if (!data.risk_profile.courses.some((c) => c.course_code === selectedCode)) {
    selectedCode = defaultCode;
  }
  let selectedHours = Number(sessionStorage.getItem('learning-hours-' + user.id) || 15);
  let selectedStrategy = sessionStorage.getItem('learning-strategy-' + user.id) || 'pass_rescue';

  const isAlertAcked = sessionStorage.getItem('learning-alert-ack-' + user.id) === '1';
  const flaggedList = data.risk_profile.courses.filter((c) => c.level === 'high' || c.tf_risk === 'high');
  const flaggedText = flaggedList
    .map((c) => `${c.course_code} (${c.labs_missing} overdue labs, need ${c.remaining_points_needed}/80 pts)`)
    .join(', ');
  const badgeGuideHtml =
    data.risk_profile.at_risk_count > 0 && !isAlertAcked
      ? `<div class="badge-guide-bar" id="learning-badge-guide">` +
        `<div class="badge-guide-text">` +
        `<span class="nav-pill inline-pill">${data.risk_profile.at_risk_count}</span>` +
        `<span><strong>Sidebar badge active:</strong> ${esc(flaggedText || 'Academic early warning triggered')}. Review details below or acknowledge to clear the badge.</span>` +
        `</div>` +
        `<div class="badge-guide-actions">` +
        `<button type="button" class="small secondary" id="ack-learning-badge">Acknowledge &amp; Clear Badge ✓</button>` +
        `</div>` +
        `</div>`
      : '';

  root.innerHTML =
    heading(
      'LEARNING / 02',
      'Learning path & early warning',
      'Monitor Week 7 Quiz results, overdue Moodle labs, remaining 80% pass targets, and provisional degree plans.',
      'Curriculum + Risk + AI'
    ) +
    renderProgramBar(data.degree_audit) +
    badgeGuideHtml +
    `<div class="tab-bar">` +
    `<button type="button" class="tab-btn ${activeTab === 'progress' ? 'active' : ''}" data-tab="progress">This Semester · Early Warning (${
      data.risk_profile.at_risk_count
        ? `${data.risk_profile.at_risk_count} ${data.risk_profile.at_risk_count === 1 ? 'alert' : 'alerts'}`
        : 'No alerts'
    })</button>` +
    `<button type="button" class="tab-btn ${activeTab === 'roadmap' ? 'active' : ''}" data-tab="roadmap">Degree Curriculum &amp; Next-Semester Plan</button>` +
    `</div>` +
    `<div id="learning-tab-panel">${
      activeTab === 'progress'
        ? renderProgressTab(data, selectedCode, selectedHours, selectedStrategy)
        : renderRoadmapTab(data, term)
    }</div>`;

  const applyProgressBars = (scope = document) => {
    scope.querySelectorAll('.progress-fill').forEach((bar) => {
      bar.style.width = bar.dataset.pct + '%';
    });
  };
  applyProgressBars();

  const planCacheKey = 'learning-ai-plan-' + user.id;
  const checkCacheKey = 'learning-ai-checks-' + user.id;

  const mountStudyPlan = (plan) => {
    const out = $('#study-plan-output');
    if (!out || !plan) return;
    let savedChecks = [];
    try {
      savedChecks = JSON.parse(sessionStorage.getItem(checkCacheKey) || '[]');
    } catch {
      savedChecks = [];
    }
    const checkedSet = new Set(savedChecks);
    const activeTimetable = plan.timetable || data.timetable;
    const tasks = plan.weekly_tasks || [];
    const ttHost = $('#weekly-timetable-grid');
    if (ttHost) {
      ttHost.innerHTML = renderTimetableGrid(activeTimetable, tasks, checkedSet);
    }
    out.innerHTML = renderStudyPlanResult(plan, checkedSet);
    applyProgressBars(out);

    const totalMins = tasks.reduce((s, t) => s + Number(t.duration_mins || 0), 0);
    out.querySelectorAll('.schedule-check').forEach((cb) => {
      cb.onchange = () => {
        const idx = Number(cb.dataset.idx);
        if (cb.checked) checkedSet.add(idx);
        else checkedSet.delete(idx);
        sessionStorage.setItem(checkCacheKey, JSON.stringify([...checkedSet]));
        const item = cb.closest('.schedule-item');
        if (item) item.classList.toggle('checked', cb.checked);
        if (ttHost) {
          ttHost.innerHTML = renderTimetableGrid(activeTimetable, tasks, checkedSet);
        }
        const doneCount = tasks.filter((_, i) => checkedSet.has(i)).length;
        const doneMins = tasks.reduce(
          (s, t, i) => s + (checkedSet.has(i) ? Number(t.duration_mins || 0) : 0),
          0
        );
        const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
        const lbl = $('#schedule-progress-label');
        if (lbl) {
          lbl.innerHTML = `<strong>${doneCount} / ${tasks.length}</strong> blocks completed · ${(doneMins / 60).toFixed(1)} / ${(totalMins / 60).toFixed(1)} hrs scheduled`;
        }
        const bar = $('#schedule-progress-bar');
        if (bar) {
          bar.dataset.pct = String(pct);
          bar.style.width = pct + '%';
        }
      };
    });
  };

  if ($('#study-plan-output')) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(planCacheKey) || 'null');
      if (cached) mountStudyPlan(cached);
    } catch {
      // ignore corrupted session cache
    }
  }

  document.querySelectorAll('.hours-chip').forEach((btn) => {
    btn.onclick = () => {
      selectedHours = Number(btn.dataset.hours);
      sessionStorage.setItem('learning-hours-' + user.id, String(selectedHours));
      document.querySelectorAll('.hours-chip').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
    };
  });

  document.querySelectorAll('.strategy-chip').forEach((btn) => {
    btn.onclick = () => {
      selectedStrategy = btn.dataset.strategy;
      sessionStorage.setItem('learning-strategy-' + user.id, selectedStrategy);
      document.querySelectorAll('.strategy-chip').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
    };
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      sessionStorage.setItem('learning-tab', activeTab);
      render(root);
    };
  });

  // Switch selected course in Assessment Details & Remaining 80% Pass Planner
  document.querySelectorAll('.course-select-btn').forEach((btn) => {
    btn.onclick = () => {
      sessionStorage.setItem('learning-course-' + user.id, btn.dataset.course);
      render(root);
    };
  });

  // Wire Two-Slider Remaining 80% "What-If" Pass Planner
  const selectedCourse =
    data.risk_profile.courses.find((c) => c.course_code === selectedCode) ||
    data.risk_profile.courses[0];
  const projSlider = $('#project-slider');
  const projReadout = $('#project-readout');
  const examSlider = $('#final-exam-slider');
  const examReadout = $('#final-exam-readout');
  const eqEl = $('#sim-equation');
  const verdictEl = $('#final-exam-verdict');

  const updateSimulator = (projVal, examVal) => {
    if (!selectedCourse || !verdictEl) return;
    const p = Math.min(100, Math.max(0, Number(projVal) || 0));
    const e = Math.min(100, Math.max(0, Number(examVal) || 0));
    if (projSlider) projSlider.value = String(p);
    if (projReadout) projReadout.textContent = `${p}%`;
    if (examSlider) examSlider.value = String(e);
    if (examReadout) examReadout.textContent = `${e}%`;
    const res = evaluateRemainingPlan(selectedCourse, p, e);
    if (eqEl) eqEl.textContent = res.equation;
    verdictEl.className = `sim-verdict ${res.tone}`;
    verdictEl.innerHTML = `<strong>${esc(res.verdict)}</strong><div>${esc(res.detail)}</div>`;
  };

  if (projSlider) {
    projSlider.oninput = () => updateSimulator(projSlider.value, examSlider ? examSlider.value : 50);
  }
  if (examSlider) {
    examSlider.oninput = () => updateSimulator(projSlider ? projSlider.value : 60, examSlider.value);
  }
  document.querySelectorAll('.sim-preset').forEach((btn) => {
    btn.onclick = () => updateSimulator(btn.dataset.proj, btn.dataset.exam);
  });

  if ($('#ack-learning-badge')) {
    $('#ack-learning-badge').onclick = () => {
      sessionStorage.setItem('learning-alert-ack-' + user.id, '1');
      window.dispatchEvent(new Event('smartcampus:refresh-nav'));
      toast('Alert acknowledged; sidebar red badge cleared.');
      render(root);
    };
  }

  if ($('#restore-alert-badge')) {
    $('#restore-alert-badge').onclick = () => {
      sessionStorage.removeItem('learning-alert-ack-' + user.id);
      window.dispatchEvent(new Event('smartcampus:refresh-nav'));
      toast('Sidebar alert badge restored.');
      render(root);
    };
  }

  if ($('#jump-ai-plan')) {
    $('#jump-ai-plan').onclick = () => {
      const card = $('#ai-study-plan-card');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  if ($('#generate-study-plan')) {
    bind('#generate-study-plan', async () => {
      $('#study-plan-output').innerHTML =
        `<div class="notice mt-12">Generating personalised ${selectedHours}h/week AI study strategy &amp; deliverable checklist from anonymised metrics…</div>`;
      const advice = await api('/learning/study-plan', 'POST', {
        term,
        weekly_hours: selectedHours,
        strategy: selectedStrategy,
      });
      sessionStorage.setItem(planCacheKey, JSON.stringify(advice));
      sessionStorage.setItem(checkCacheKey, '[]');
      mountStudyPlan(advice);
      toast('AI Week 9 study plan ready.');
    });
  }

  if ($('#semester-select')) {
    $('#semester-select').onchange = (e) => {
      sessionStorage.setItem('learning-term-' + user.id, e.target.value);
      render(root);
    };
  }

  wire('#preferences', async (formData) => {
    await api('/learning/preferences', 'PUT', Object.fromEntries(formData));
    toast('Study goal & elective focus saved.');
    await render(root);
  });

  bind('.add', async (button) => {
    await api('/learning/plan', 'POST', { term, course_code: button.dataset.code });
    toast(`Added ${button.dataset.code} to ${term}.`);
    await render(root);
  });

  bind('.remove', async (button) => {
    await api(
      '/learning/plan/' + button.dataset.code + '?term=' + encodeURIComponent(term),
      'DELETE'
    );
    toast(`Removed ${button.dataset.code}.`);
    await render(root);
  });
}
