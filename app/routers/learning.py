"""M1.2 Learning Path Recommender, Explainable Risk Scorecard, and AI Study Plan."""

from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from .. import ai
from ..auth import roles
from ..db import connect, rows

router = APIRouter(prefix='/api/learning', tags=['M1.2 Learning'])


class Preferences(BaseModel):
    interest: Literal['computing', 'ai', 'mathematics', 'management'] = 'computing'
    goal: str = Field(default='', max_length=500)


class PlanCourse(BaseModel):
    term: str = Field(default='2027 Semester 1', min_length=3, max_length=60)
    course_code: str = Field(max_length=20)


class StudyPlanRequest(BaseModel):
    term: str = Field(default='2027 Semester 1', min_length=3, max_length=60)
    weekly_hours: int = Field(default=15, ge=6, le=30)
    strategy: Literal['pass_rescue', 'balanced', 'high_grade'] = 'pass_rescue'


class CourseStrategy(BaseModel):
    model_config = ConfigDict(extra='ignore')
    course_code: str = Field(min_length=2, max_length=20)
    allocated_hours: float = Field(ge=0.5, le=24.0)
    priority: Literal['urgent', 'medium', 'steady'] = 'medium'
    target_benchmark: str = Field(min_length=4, max_length=160)
    key_action: str = Field(min_length=4, max_length=240)


class WeeklyTask(BaseModel):
    model_config = ConfigDict(extra='ignore')
    day_slot: str = Field(min_length=2, max_length=40)
    day: Literal['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] | None = None
    period: Literal['morning', 'afternoon', 'evening'] | None = None
    course: str = Field(min_length=2, max_length=20)
    task: str = Field(min_length=5, max_length=240)
    duration_mins: int = Field(ge=15, le=240)
    category: Literal['tf_rescue', 'project', 'exam_prep', 'lab_prep', 'review'] = 'review'
    deliverable: str = Field(default='', max_length=180)


class StudyPlanAdvice(BaseModel):
    model_config = ConfigDict(extra='ignore')
    summary: str = Field(min_length=10, max_length=600)
    focus_courses: list[str] = Field(min_length=1, max_length=4)
    priority_diagnosis: list[str] = Field(default_factory=list, max_length=4)
    course_strategies: list[CourseStrategy] = Field(default_factory=list, max_length=5)
    weekly_tasks: list[WeeklyTask] = Field(min_length=3, max_length=7)
    milestone_check: str = Field(default='', max_length=280)


ACADEMIC_POLICIES = {
    'late_penalty': (
        'Late submissions attract a 5% penalty per 24 hours (including weekends and holidays). '
        'Work submitted more than 4 calendar days late receives 0 marks. Email submissions are not accepted.'
    ),
    'tf_policy': (
        'Technical Fail (TF): Students must score at least 40% in the Final Exam AND submit '
        'all weekly Moodle lab exercises to be eligible for a Pass.'
    ),
    'workload_policy': (
        'Expected study workload: 1.5–2 hours per credit per week (lectures, tutorials/labs, '
        'self-directed study, and assessments).'
    ),
    'consideration_policy': (
        'Academic Consideration (Extension): Requests for extensions due to illness or '
        'extenuating circumstances must be lodged in advance of the due date with supporting documents.'
    ),
}


def build_assessment_breakdown(rec: dict, credits: int = 3) -> dict:
    """Derive a truthful Week 9 mid-semester breakdown: only Week 7 Quiz (20%) is graded; 80% lies ahead."""
    quiz_pct = float(rec['grade'])
    attendance = float(rec['attendance'])

    quiz_weight = 20
    project_weight = 30
    final_exam_weight = 50
    final_exam_hurdle = 40

    completed_weight = quiz_weight
    remaining_weight = project_weight + final_exam_weight  # 80% still ahead in Week 9
    earned_so_far = round(quiz_pct * (quiz_weight / 100.0), 1)
    remaining_points_needed = max(0.0, round(50.0 - earned_so_far, 1))
    remaining_avg_needed = round((remaining_points_needed / remaining_weight) * 100.0, 1)

    labs_due = 8  # Weeks 2 to 9 completed so far
    labs_submitted = (
        labs_due
        if attendance >= 88
        else min(labs_due - 1, max(0, round((attendance / 100.0) * labs_due)))
    )
    labs_missing = labs_due - labs_submitted
    tf_risk = 'high' if labs_missing >= 2 else 'watch' if labs_missing == 1 else 'clear'

    # Baseline exam target assuming 60% on the upcoming Week 13 Group Project (18 / 30 pts)
    raw_exam_if_proj_60 = max(
        0.0, round((50.0 - earned_so_far - project_weight * 0.60) / (final_exam_weight / 100.0), 1)
    )
    required_final_exam = max(float(final_exam_hurdle), raw_exam_if_proj_60)
    hurdle_bound = raw_exam_if_proj_60 < final_exam_hurdle

    assessments = [
        {
            'name': 'Weekly Moodle Labs (Weeks 2–12)',
            'weight': 0,
            'type': 'Mandatory Submission',
            'due': 'Weekly via Moodle',
            'status': 'complete' if labs_missing == 0 else ('risk' if labs_missing >= 2 else 'watch'),
            'score_display': (
                f'{labs_submitted} / {labs_due} submitted'
                + (f' ({labs_missing} overdue)' if labs_missing else ' (All up to date)')
            ),
            'earned_display': 'Required (TF Rule)',
            'policy_note': 'All weekly lab exercises must be submitted via Moodle or risk a Technical Fail (TF).',
        },
        {
            'name': 'In-Class Quiz (Closed-Book)',
            'weight': quiz_weight,
            'type': 'Individual',
            'due': 'Week 7 (Graded)',
            'status': 'risk' if quiz_pct < 50 else 'graded',
            'score_display': f'{quiz_pct:g}%',
            'earned_display': f'{earned_so_far:g} / {quiz_weight} pts',
            'policy_note': 'Only graded assessment so far in Week 9 (20% of final grade).',
        },
        {
            'name': 'Group Project / Coursework',
            'weight': project_weight,
            'type': 'Group / Coursework',
            'due': 'Due Week 13 (4 weeks left)',
            'status': 'upcoming',
            'score_display': 'In Progress',
            'earned_display': f'{project_weight} pts remaining',
            'policy_note': 'Late penalty: -5% per 24h; 0 marks after 4 calendar days. No email submissions.',
        },
        {
            'name': 'Final Exam',
            'weight': final_exam_weight,
            'type': 'Individual Exam',
            'due': 'Exam Week (Upcoming)',
            'status': 'upcoming',
            'score_display': f'Upcoming (≥ {final_exam_hurdle}% min)',
            'earned_display': f'{final_exam_weight} pts remaining',
            'policy_note': (
                f'Minimum {final_exam_hurdle}% Final Exam rule — scoring below {final_exam_hurdle}% '
                'triggers Technical Fail (TF) even if overall total reaches 50.'
            ),
        },
    ]

    return {
        'credits': credits,
        'expected_weekly_hours': f'{credits * 1.5:g}–{credits * 2:g} hrs/week',
        'quiz_pct': quiz_pct,
        'quiz_weight': quiz_weight,
        'project_weight': project_weight,
        'completed_weight': completed_weight,
        'remaining_weight': remaining_weight,
        'earned_so_far': earned_so_far,
        'remaining_points_needed': remaining_points_needed,
        'remaining_avg_needed': remaining_avg_needed,
        'labs_submitted': labs_submitted,
        'labs_due': labs_due,
        'labs_missing': labs_missing,
        'tf_risk': tf_risk,
        'final_exam_weight': final_exam_weight,
        'final_exam_hurdle': final_exam_hurdle,
        'raw_needed_for_pass': raw_exam_if_proj_60,
        'required_final_exam': required_final_exam,
        'hurdle_bound': hurdle_bound,
        'assessments': assessments,
    }


COURSE_CATALOG_META = {
    'CS101': {'offered': 'Semester 1', 'classes': '2h lecture, 2h lab'},
    'MA101': {'offered': 'Semester 1', 'classes': '2h lecture, 2h tutorial'},
    'PM101': {'offered': 'Semester 1', 'classes': '2h lecture, 2h tutorial/lab'},
    'CS102': {'offered': 'Semester 2', 'classes': '2h lecture, 2h lab'},
    'CS201': {'offered': 'Semester 2', 'classes': '2h lecture, 2h lab'},
    'CS203': {'offered': 'Semester 2', 'classes': '2h lecture, 2h lab'},
    'IS201': {'offered': 'Summer / Sem 2', 'classes': '2h lecture, 2h workshop'},
    'CS202': {'offered': 'Semester 3', 'classes': '2h lecture, 2h lab'},
    'ST201': {'offered': 'Winter / Sem 3', 'classes': '2h lecture, 1h tutorial'},
    'CS301': {'offered': 'Semester 4 (Capstone)', 'classes': '2h seminar, 3h capstone lab'},
}

DEGREE_PROGRAMS = {
    'computing': {
        'name': 'Master of Computer Science (CS)',
        'short': 'Computer Science',
        'core': ['CS101', 'MA101', 'PM101', 'CS102', 'CS201', 'CS203'],
        'electives': ['IS201', 'ST201', 'CS202', 'CS301'],
        'electives_required': 2,
        'capstone': 'CS301',
    },
    'ai': {
        'name': 'Master of Artificial Intelligence & Big Data (AI)',
        'short': 'Artificial Intelligence',
        'core': ['CS101', 'MA101', 'PM101', 'CS102', 'ST201', 'CS202', 'CS301'],
        'electives': ['CS201', 'CS203', 'IS201'],
        'electives_required': 2,
        'capstone': 'CS301',
    },
    'management': {
        'name': 'Master of Software Engineering & IS (SE)',
        'short': 'Software Engineering',
        'core': ['CS101', 'PM101', 'CS102', 'CS201', 'CS203', 'IS201'],
        'electives': ['MA101', 'ST201', 'CS202', 'CS301'],
        'electives_required': 2,
        'capstone': 'CS301',
    },
    'mathematics': {
        'name': 'Master of Data Science & Quantitative Computing (DS)',
        'short': 'Data Science & Math',
        'core': ['CS101', 'MA101', 'PM101', 'CS102', 'CS201', 'ST201', 'CS301'],
        'electives': ['CS202', 'CS203', 'IS201'],
        'electives_required': 2,
        'capstone': 'CS301',
    },
}

DUAL_DEGREE_MILESTONES = [
    {
        'title': 'General Core (Academic English & Engineering Ethics)',
        'credits': 6,
        'timing': 'Year 1 – Year 2',
        'status': 'In Progress',
        'note': 'Mandatory common core for dual-degree candidates.',
    },
    {
        'title': 'Industry Practice / Internship',
        'credits': 6,
        'timing': 'Year 2 – Year 3 (min. 1 year)',
        'status': 'Scheduled',
        'note': 'Supervised engineering or research practice assessed by faculty mentor.',
    },
    {
        'title': "Master's English Thesis & Oral Defence",
        'credits': 12,
        'timing': 'Year 3 (Annual)',
        'status': 'Locked until Core complete',
        'note': 'Written in English and defended before the joint degree committee.',
    },
]

# Fixed institutional enrolment profile per student (assigned by Registrar, not self-editable).
STUDENT_ENROLMENTS = {
    'S1001': {'major': 'ai', 'degree_mode': 'dual', 'intake': '2026 Autumn Intake'},
    'S1002': {'major': 'computing', 'degree_mode': 'single', 'intake': '2026 Autumn Intake'},
}


def get_student_enrolment(user: dict) -> dict:
    sid = user.get('student_id') or ''
    return STUDENT_ENROLMENTS.get(
        sid,
        {'major': 'computing', 'degree_mode': 'single', 'intake': '2026 Autumn Intake'},
    )


TIMETABLE_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
TIMETABLE_PERIODS = [
    {'key': 'morning', 'label': 'Morning', 'window': '08:30–12:00', 'study_time': '09:30–11:30'},
    {'key': 'afternoon', 'label': 'Afternoon', 'window': '14:00–17:50', 'study_time': '14:30–16:30'},
    {'key': 'evening', 'label': 'Evening', 'window': '18:30–21:00', 'study_time': '19:00–20:30'},
]
PERIOD_TIME_MAP = {p['key']: p['study_time'] for p in TIMETABLE_PERIODS}

# 100% synthetic GlobalConnect University (GCU) weekly class timetable using campus rooms.
COURSE_WEEKLY_SESSIONS = {
    'MA101': [
        {
            'day': 'Mon',
            'period': 'evening',
            'time': '18:30–21:00',
            'kind': 'Lecture + Tutorial',
            'room': 'Seminar Room 2',
            'weeks': 'Weeks 1–14',
            'color': 'amber',
        },
        {
            'day': 'Fri',
            'period': 'morning',
            'time': '10:10–11:50',
            'kind': 'Workshop',
            'room': 'Computing Lab 1',
            'weeks': 'Weeks 2–14',
            'color': 'amber',
        },
    ],
    'CS101': [
        {
            'day': 'Tue',
            'period': 'morning',
            'time': '10:10–11:50',
            'kind': 'Lab',
            'room': 'Computing Lab 1',
            'weeks': 'Weeks 2–14',
            'color': 'blue',
        },
        {
            'day': 'Wed',
            'period': 'afternoon',
            'time': '14:55–16:55',
            'kind': 'Lecture',
            'room': 'Seminar Room 2',
            'weeks': 'Weeks 1–15',
            'color': 'blue',
        },
    ],
    'PM101': [
        {
            'day': 'Wed',
            'period': 'morning',
            'time': '10:10–11:50',
            'kind': 'Lecture',
            'room': 'Seminar Room 1',
            'weeks': 'Weeks 1–15',
            'color': 'purple',
        },
        {
            'day': 'Thu',
            'period': 'afternoon',
            'time': '16:10–17:50',
            'kind': 'Tutorial / Lab',
            'room': 'Computing Lab 2',
            'weeks': 'Weeks 2–14',
            'color': 'purple',
        },
        {
            'day': 'Fri',
            'period': 'afternoon',
            'time': '14:55–15:40',
            'kind': 'Project Clinic',
            'room': 'Meeting Room',
            'weeks': 'Weeks 3–14',
            'color': 'purple',
        },
    ],
}

DUAL_CORE_SESSIONS = [
    {
        'course_code': 'GC101',
        'course_name': 'Academic English & Engineering Ethics',
        'day': 'Tue',
        'period': 'evening',
        'time': '18:30–20:05',
        'kind': 'Dual-Degree Core',
        'room': 'Seminar Room 1',
        'weeks': 'Weeks 1–16',
        'color': 'slate',
    },
    {
        'course_code': 'GC101',
        'course_name': 'Academic English & Engineering Ethics',
        'day': 'Thu',
        'period': 'evening',
        'time': '18:30–20:05',
        'kind': 'Dual-Degree Core',
        'room': 'Seminar Room 2',
        'weeks': 'Weeks 1–16',
        'color': 'slate',
    },
]

# Preferred staggered self-study order across the week so study blocks spread naturally around classes.
PREFERRED_STUDY_ORDER = [
    ('Mon', 'afternoon'),
    ('Tue', 'afternoon'),
    ('Wed', 'evening'),
    ('Thu', 'morning'),
    ('Fri', 'evening'),
    ('Sat', 'morning'),
    ('Sun', 'afternoon'),
    ('Mon', 'morning'),
    ('Sat', 'afternoon'),
    ('Sun', 'morning'),
    ('Tue', 'morning'),
    ('Wed', 'morning'),
    ('Thu', 'afternoon'),
    ('Fri', 'morning'),
]


def build_student_timetable(records: list[dict], degree_mode: str = 'single') -> dict:
    """Build the student's fixed weekly GCU class timetable and conflict-free self-study windows."""
    fixed_classes = []
    for rec in records:
        code = rec['course_code']
        for sess in COURSE_WEEKLY_SESSIONS.get(code, []):
            fixed_classes.append({
                'course_code': code,
                'course_name': rec['name'],
                **sess,
            })
    if degree_mode == 'dual':
        fixed_classes.extend(DUAL_CORE_SESSIONS)

    occupied = {(c['day'], c['period']) for c in fixed_classes}
    free_windows = []
    for day, period in PREFERRED_STUDY_ORDER:
        if (day, period) not in occupied:
            free_windows.append({
                'day': day,
                'period': period,
                'time': PERIOD_TIME_MAP[period],
                'label': f'{day} {PERIOD_TIME_MAP[period]}',
            })

    return {
        'semester_label': '2026 Semester 2 · Week 9 (Synthetic GCU Timetable)',
        'days': TIMETABLE_DAYS,
        'periods': TIMETABLE_PERIODS,
        'fixed_classes': fixed_classes,
        'free_windows': free_windows,
    }


def _infer_day_period(task: dict) -> tuple[str | None, str | None]:
    day = task.get('day')
    period = task.get('period')
    slot = str(task.get('day_slot') or '').lower()
    if not day:
        day_map = [
            ('mon', 'Mon'),
            ('tue', 'Tue'),
            ('wed', 'Wed'),
            ('thu', 'Thu'),
            ('fri', 'Fri'),
            ('sat', 'Sat'),
            ('sun', 'Sun'),
        ]
        for token, canonical in day_map:
            if token in slot:
                day = canonical
                break
    if not period:
        if any(k in slot for k in ['morning', '08:', '09:', '10:', '11:']):
            period = 'morning'
        elif any(k in slot for k in ['afternoon', '13:', '14:', '15:', '16:', '17:']):
            period = 'afternoon'
        elif any(k in slot for k in ['evening', 'night', '18:', '19:', '20:', '21:']):
            period = 'evening'
    return day, period


def _ensure_conflict_free_tasks(tasks: list[dict], timetable: dict) -> list[dict]:
    """Guarantee every AI/fallback study task sits in a free window with zero fixed-class overlaps."""
    occupied = {(c['day'], c['period']) for c in timetable['fixed_classes']}
    free_queue = list(timetable['free_windows'])
    used_study = set()
    cleaned = []

    for task in tasks:
        item = dict(task)
        day, period = _infer_day_period(item)
        if not day or not period or (day, period) in occupied or (day, period) in used_study:
            replacement = next(
                (w for w in free_queue if (w['day'], w['period']) not in used_study),
                None,
            )
            if replacement:
                day, period = replacement['day'], replacement['period']
                item['day_slot'] = replacement['label']
        if day and period:
            used_study.add((day, period))
            item['day'] = day
            item['period'] = period
            if not any(ch.isdigit() for ch in str(item.get('day_slot') or '')):
                item['day_slot'] = f'{day} {PERIOD_TIME_MAP[period]}'
        item['conflict_free'] = (day, period) not in occupied
        cleaned.append(item)
    return cleaned


def compute_degree_audit(
    records: list[dict],
    courses: list[dict],
    plan: list[dict],
    interest: str,
    degree_mode: str = 'single',
) -> dict:
    """Compute program-level graduation audit across Core, Electives, Capstone, and Dual-Degree milestones."""
    prog = DEGREE_PROGRAMS.get(interest, DEGREE_PROGRAMS['computing'])
    core_set = set(prog['core'])
    elective_set = set(prog['electives'])
    passed = {r['course_code'] for r in records if r['grade'] >= 50}
    at_risk_codes = {r['course_code'] for r in records if r['grade'] < 50}
    plan_codes = {c['code'] for c in plan}
    course_by_code = {c['code']: c for c in courses}

    core_passed = [c for c in prog['core'] if c in passed]
    core_at_risk = [c for c in prog['core'] if c in at_risk_codes]
    core_planned = [c for c in prog['core'] if c in plan_codes and c not in passed]
    electives_passed = [c for c in prog['electives'] if c in passed]
    electives_planned = [c for c in prog['electives'] if c in plan_codes and c not in passed]

    blocked_core = []
    for code in prog['core']:
        c = course_by_code.get(code)
        if c and c.get('prerequisite') in at_risk_codes:
            blocked_core.append(f"{code} · {c['name']} (needs {c['prerequisite']})")

    total_required = len(prog['core']) + prog['electives_required']
    counted_electives = min(len(electives_passed), prog['electives_required'])
    total_passed = len(core_passed) + counted_electives
    progress_pct = round(min(100.0, (total_passed / total_required) * 100)) if total_required else 0

    enrolled_credits = sum(int(course_by_code.get(r['course_code'], {}).get('credits') or 3) for r in records)
    enrolled_hours = f'{enrolled_credits * 1.5:g}–{enrolled_credits * 2:g} hrs/week'

    if core_at_risk or blocked_core:
        grad_status = 'delay_risk'
        if blocked_core:
            grad_msg = (
                f"Graduation delay risk: {', '.join(core_at_risk)} is a Core subject and currently blocks "
                f"Core downstream subject(s) ({'; '.join(blocked_core)}). Passing or retaking it protects your timeline."
            )
        else:
            grad_msg = (
                f"Core retake alert: {', '.join(core_at_risk)} is a Core compulsory subject in {prog['short']}. "
                'Clearing it is required for graduation.'
            )
    elif at_risk_codes:
        grad_status = 'watch'
        grad_msg = (
            f"Elective risk: {', '.join(sorted(at_risk_codes))} is an elective in {prog['short']}. "
            'Your Core sequence is intact, or you can switch to another elective from the pool.'
        )
    else:
        grad_status = 'on_track'
        grad_msg = f"All Core subjects in {prog['short']} are on track for on-time graduation."

    is_dual = degree_mode == 'dual'
    return {
        'major_key': interest,
        'program_name': prog['name'],
        'short_name': prog['short'],
        'degree_mode': 'dual' if is_dual else 'single',
        'degree_label': 'Dual Degree (3 Years · 6 Semesters)' if is_dual else 'Single Degree (2 Years · 4 Semesters)',
        'core_codes': prog['core'],
        'elective_codes': prog['electives'],
        'core_total': len(prog['core']),
        'core_passed': len(core_passed),
        'core_at_risk': core_at_risk,
        'core_planned': len(core_planned),
        'electives_required': prog['electives_required'],
        'electives_passed': len(electives_passed),
        'electives_planned': len(electives_planned),
        'capstone_code': prog['capstone'],
        'capstone_ready': prog['capstone'] in passed or (
            course_by_code.get(prog['capstone'], {}).get('prerequisite') in passed
        ),
        'total_subjects_required': total_required,
        'total_subjects_passed': total_passed,
        'total_credits_passed': total_passed * 3,
        'total_credits_required': total_required * 3,
        'progress_pct': progress_pct,
        'enrolled_count': len(records),
        'enrolled_credits': enrolled_credits,
        'enrolled_weekly_hours': enrolled_hours,
        'blocked_core_courses': blocked_core,
        'graduation_status': grad_status,
        'graduation_message': grad_msg,
        'dual_requirements': DUAL_DEGREE_MILESTONES if is_dual else [],
    }


def compute_risk_profile(
    records: list[dict],
    courses: list[dict] | None = None,
    interest: str = 'computing',
) -> dict:
    """Transparent weighted risk model: 60% assessment mark + 40% attendance, plus TF & curriculum checks."""
    all_courses = courses or []
    credits_by_code = {c['code']: int(c.get('credits') or 3) for c in all_courses}
    prog = DEGREE_PROGRAMS.get(interest, DEGREE_PROGRAMS['computing'])
    core_set = set(prog['core'])
    course_scores = []
    for rec in records:
        mark_risk = round(max(0.0, min(60.0, (70.0 - rec['grade']) / 40.0 * 60.0)), 1)
        attendance_risk = round(
            max(0.0, min(40.0, (85.0 - rec['attendance']) / 35.0 * 40.0)), 1
        )
        score = round(mark_risk + attendance_risk)
        level = 'high' if score >= 50 else 'medium' if score >= 20 else 'low'
        blocks = []
        if rec['grade'] < 50:
            blocks = [
                f"{c['code']} · {c['name']}"
                for c in all_courses
                if c.get('prerequisite') == rec['course_code']
            ]
        breakdown = build_assessment_breakdown(rec, credits_by_code.get(rec['course_code'], 3))
        meta = COURSE_CATALOG_META.get(rec['course_code'], {'offered': 'Semester 1', 'classes': '2h lecture, 2h lab'})
        course_scores.append({
            'course_code': rec['course_code'],
            'name': rec['name'],
            'grade': rec['grade'],
            'attendance': rec['attendance'],
            'mark_risk': mark_risk,
            'attendance_risk': attendance_risk,
            'score': score,
            'level': level,
            'blocks': blocks,
            'program_role': 'Core' if rec['course_code'] in core_set else 'Elective',
            'offered': meta['offered'],
            'classes': meta['classes'],
            **breakdown,
        })

    course_scores.sort(key=lambda item: (-item['score'], item['course_code']))
    overall_score = max((item['score'] for item in course_scores), default=0)
    overall_level = 'high' if overall_score >= 50 else 'medium' if overall_score >= 20 else 'low'
    avg_grade = round(sum(r['grade'] for r in records) / len(records), 1) if records else 0.0
    avg_att = round(sum(r['attendance'] for r in records) / len(records), 1) if records else 0.0

    return {
        'overall_score': overall_score,
        'overall_level': overall_level,
        'average_grade': avg_grade,
        'average_attendance': avg_att,
        'at_risk_count': sum(
            1 for item in course_scores if item['score'] >= 20 or item['tf_risk'] == 'high'
        ),
        'tf_risk_count': sum(1 for item in course_scores if item['tf_risk'] == 'high'),
        'courses': course_scores,
        'formula': (
            'Transparent weighted heuristic (0-100): 60% running mark risk (ramps below 70) + '
            '40% attendance risk (ramps below 85), combined with Technical Fail (TF) checks '
            '(missing weekly Moodle labs and the 40% Final Exam minimum rule). Not a black-box ML model.'
        ),
    }


def compute_roadmap(courses: list[dict], records: list[dict], interest: str, plan_codes: set[str]) -> list[dict]:
    """Build a 4-stage prerequisite progression roadmap with Core vs Elective roles for the chosen major."""
    rec_by_code = {r['course_code']: r for r in records}
    passed = {r['course_code'] for r in records if r['grade'] >= 50}
    prog = DEGREE_PROGRAMS.get(interest, DEGREE_PROGRAMS['computing'])
    core_set = set(prog['core'])

    def enrich(c, extra):
        meta = COURSE_CATALOG_META.get(c['code'], {'offered': 'Semester 2', 'classes': '2h lecture, 2h lab'})
        role = 'Core' if c['code'] in core_set else 'Elective'
        return {
            'code': c['code'],
            'name': c['name'],
            'area': c['area'],
            'credits': c['credits'],
            'program_role': role,
            'offered': meta['offered'],
            'classes': meta['classes'],
            'highlighted': role == 'Core',
            **extra,
        }

    completed = []
    ready_now = []
    ready_codes = set()
    for c in courses:
        rec = rec_by_code.get(c['code'])
        if c['code'] in passed:
            completed.append(enrich(c, {
                'grade': rec['grade'] if rec else None,
                'status': 'completed',
                'note': f"Week 7 Quiz {rec['grade']:g}% · on track" if rec else 'On track',
                'in_plan': False,
            }))
        elif not c['prerequisite'] or c['prerequisite'] in passed:
            at_risk_retake = bool(rec and rec['grade'] < 50)
            ready_codes.add(c['code'])
            ready_now.append(enrich(c, {
                'prerequisite': c['prerequisite'],
                'status': 'retake' if at_risk_retake else 'ready',
                'note': (
                    f"Retake priority (mark {rec['grade']:g}%)"
                    if at_risk_retake
                    else (f"Unlocked by {c['prerequisite']}" if c['prerequisite'] else 'Open entry')
                ),
                'highlighted': (c['code'] in core_set) or at_risk_retake,
                'in_plan': c['code'] in plan_codes,
            }))

    unlocks_next = []
    stage2_codes = set()
    for c in courses:
        if c['code'] in passed or c['code'] in ready_codes:
            continue
        if c['prerequisite'] in ready_codes:
            stage2_codes.add(c['code'])
            blocked_by_risk = bool(rec_by_code.get(c['prerequisite'], {}).get('grade', 100) < 50)
            unlocks_next.append(enrich(c, {
                'prerequisite': c['prerequisite'],
                'status': 'blocked' if blocked_by_risk else 'locked',
                'note': (
                    f"Blocked — pass {c['prerequisite']} first"
                    if blocked_by_risk
                    else f"Needs {c['prerequisite']}"
                ),
                'in_plan': False,
            }))

    advanced = []
    for c in courses:
        if c['code'] in passed or c['code'] in ready_codes or c['code'] in stage2_codes:
            continue
        advanced.append(enrich(c, {
            'prerequisite': c['prerequisite'],
            'status': 'locked',
            'note': f"Needs {c['prerequisite']}" if c['prerequisite'] else 'Advanced capstone',
            'in_plan': False,
        }))

    for bucket in (completed, ready_now, unlocks_next, advanced):
        bucket.sort(key=lambda x: (not x['highlighted'], x['code']))

    return [
        {'stage': 'Provisional Pass', 'subtitle': 'Week 7 Quiz on track · unlocks pre-enrolment', 'courses': completed},
        {'stage': 'Next Semester (Eligible)', 'subtitle': 'Ready for provisional enrolment', 'courses': ready_now},
        {'stage': 'Unlocks Next', 'subtitle': 'After completing Stage 2', 'courses': unlocks_next},
        {'stage': 'Advanced / Capstone', 'subtitle': 'Final-year specialist', 'courses': advanced},
    ]


def eligible(db, user, code: str):
    course = db.execute('SELECT * FROM courses WHERE code = ?', (code,)).fetchone()
    if not course:
        raise HTTPException(404, 'Course not found.')
    passed = {
        row[0]
        for row in db.execute(
            'SELECT course_code FROM records WHERE user_id = ? AND grade >= 50',
            (user['id'],),
        )
    }
    if code in passed:
        raise HTTPException(422, 'You have already passed this course.')
    if course['prerequisite'] and course['prerequisite'] not in passed:
        raise HTTPException(422, 'Pass the prerequisite first: ' + course['prerequisite'])
    return course


@router.get('')
def learning(
    term: str = Query(default='2027 Semester 1', min_length=3, max_length=60),
    user=Depends(roles('student')),
):
    enrolment = get_student_enrolment(user)
    major_key = enrolment['major']
    degree_mode = enrolment['degree_mode']

    records = rows(
        'SELECT records.*, courses.name FROM records '
        'JOIN courses ON code = course_code WHERE user_id = ?',
        (user['id'],),
    )
    pref_rows = rows(
        'SELECT interest, goal FROM learning_preferences WHERE user_id = ?',
        (user['id'],),
    )
    pref = pref_rows[0] if pref_rows else {'interest': major_key, 'goal': ''}
    passed = {r['course_code'] for r in records if r['grade'] >= 50}
    courses = rows('SELECT * FROM courses')

    recommendations = []
    for course in courses:
        if course['code'] in passed:
            continue
        if course['prerequisite'] and course['prerequisite'] not in passed:
            continue
        score = (2 if course['area'] == pref['interest'] else 0) + (
            1 if course['prerequisite'] else 0
        )
        reason = (
            ('Matches your interest. ' if course['area'] == pref['interest'] else '')
            + (
                'Prerequisite passed: ' + course['prerequisite']
                if course['prerequisite']
                else 'No prerequisite required'
            )
        )
        recommendations.append(dict(course, score=score, reason=reason))

    if pref['interest'] == 'ai':
        for course in recommendations:
            if course['code'] in ['CS102', 'MA101', 'ST201']:
                course['score'] += 2
                course['reason'] = 'Builds foundations for your AI interest. ' + course['reason']

    recommendations.sort(key=lambda c: (-c['score'], c['code']))

    risk_profile = compute_risk_profile(records, courses, major_key)
    risks = []
    for item in risk_profile['courses']:
        reasons = []
        if item['grade'] < 50:
            reasons.append(
                f"Week 7 Quiz {item['grade']:g}% ({item['earned_so_far']:g}/20 pts banked) is below 50%"
            )
        if item['labs_missing'] >= 2:
            reasons.append(
                f"{item['labs_missing']}/{item['labs_due']} weekly Moodle labs overdue (Technical Fail risk)"
            )
        if item['attendance'] < 75:
            reasons.append(f"Attendance {item['attendance']:g}% is below 75%")
        if reasons:
            risks.append({
                'course': item['course_code'],
                'name': item['name'],
                'program_role': item['program_role'],
                'reason': '; '.join(reasons),
                'remaining_points_needed': item['remaining_points_needed'],
                'required_final_exam': item['required_final_exam'],
                'labs_missing': item['labs_missing'],
                'action': (
                    f"Submit all {item['labs_missing']} overdue weekly Moodle lab(s) before cutoff, "
                    f"earn at least {item['remaining_points_needed']:g}/80 pts across Group Project (30%, Week 13) "
                    'and Final Exam (50%, ≥ 40% TF rule), and apply for Academic Consideration in advance if needed.'
                ),
            })

    plan = rows(
        'SELECT courses.* FROM learning_plans JOIN courses ON code = course_code '
        'WHERE user_id = ? AND term = ? ORDER BY code',
        (user['id'], term),
    )
    roadmap = compute_roadmap(courses, records, major_key, {c['code'] for c in plan})
    degree_audit = compute_degree_audit(records, courses, plan, major_key, degree_mode)
    degree_audit['intake'] = enrolment['intake']
    degree_audit['student_id'] = user.get('student_id') or ''
    timetable = build_student_timetable(records, degree_mode)
    planned_credits = sum(c['credits'] for c in plan)
    return {
        'records': records,
        'courses': courses,
        'recommendations': recommendations,
        'roadmap': roadmap,
        'degree_audit': degree_audit,
        'timetable': timetable,
        'risks': risks,
        'risk_profile': risk_profile,
        'academic_policies': ACADEMIC_POLICIES,
        'preferences': pref,
        'plan': plan,
        'term': term,
        'credits': planned_credits,
        'credit_limit': 12,
        'expected_weekly_hours': f'{planned_credits * 1.5:g}–{planned_credits * 2:g} hrs/week',
        'mode': (
            'Explainable rule-based scoring with weighted assessments, Technical Fail (TF) checks, '
            'fixed degree curriculum audit, and 12-credit synthetic term cap.'
        ),
    }


def _build_course_strategies(risk_profile: dict, weekly_hours: int, strategy: str) -> list[dict]:
    """Allocate weekly study hours cleanly across all enrolled courses matching the selected strategy."""
    courses = risk_profile.get('courses') or []
    if not courses:
        return []

    raw_weights = []
    for c in courses:
        if strategy == 'pass_rescue':
            w = 5.0 if (c['level'] == 'high' or c['tf_risk'] == 'high') else (3.0 if c['tf_risk'] == 'watch' else 2.0)
        elif strategy == 'high_grade':
            w = 4.0 if (c['level'] == 'high' or c['tf_risk'] == 'high') else 3.0
        else:  # balanced
            w = 4.0 if (c['level'] == 'high' or c['tf_risk'] == 'high') else (3.3 if c['tf_risk'] == 'watch' else 2.7)
        raw_weights.append(w)

    total_w = sum(raw_weights) or 1.0
    allocs = [max(0.5, round((w / total_w) * weekly_hours * 2) / 2) for w in raw_weights]
    diff = round((weekly_hours - sum(allocs)) * 2) / 2
    if allocs:
        allocs[0] = max(0.5, round((allocs[0] + diff) * 2) / 2)

    strategies = []
    for c, hrs in zip(courses, allocs):
        is_urgent = c['level'] == 'high' or c['tf_risk'] == 'high'
        is_watch = not is_urgent and (c['level'] == 'medium' or c['tf_risk'] == 'watch')
        if is_urgent:
            target = (
                f"Need {c['remaining_points_needed']:g}/80 pts (aim ≥ 65% Group Project + ≥ 50% Final Exam)"
            )
            action = (
                f"Clear all {c['labs_missing']} overdue Moodle labs first to lift TF risk, "
                'then book tutor review on weak Quiz topics.'
            )
        elif is_watch:
            target = (
                f"Need {c['remaining_points_needed']:g}/80 pts (aim ≥ 70% Project + ≥ 55% Exam; ≥ 40% TF min)"
            )
            action = (
                f"Submit the {c['labs_missing']} overdue Moodle lab this week and lock Week 13 Group Project milestones."
            )
        else:
            target = (
                'Aim ≥ 78% Project + ≥ 75% Final Exam for Distinction (75+)'
                if strategy == 'high_grade'
                else f"Need {c['remaining_points_needed']:g}/80 pts (maintain 100% lab compliance & ≥ 40% Exam min)"
            )
            action = 'Keep weekly Moodle labs on time and start structured Final Exam practice early.'

        strategies.append({
            'course_code': c['course_code'],
            'allocated_hours': hrs,
            'priority': 'urgent' if is_urgent else ('medium' if is_watch else 'steady'),
            'target_benchmark': target,
            'key_action': action,
        })
    return strategies


def _build_priority_diagnosis(risk_profile: dict, weekly_hours: int, strategy: str) -> tuple[list[str], str]:
    courses = risk_profile.get('courses') or []
    urgent = [c for c in courses if c['level'] == 'high' or c['tf_risk'] == 'high']
    watch = [c for c in courses if c not in urgent and (c['level'] == 'medium' or c['tf_risk'] == 'watch')]
    total_overdue = sum(c.get('labs_missing', 0) for c in courses)

    diag = []
    for c in urgent:
        blocks = f" (blocks {', '.join(c['blocks'])})" if c.get('blocks') else ''
        diag.append(
            f"{c['course_code']} ({c['program_role']}) is at immediate Technical Fail risk with "
            f"{c['labs_missing']} overdue Moodle labs and needs {c['remaining_points_needed']:g}/80 remaining points{blocks}."
        )
    if watch:
        names = ', '.join(f"{c['course_code']} ({c['labs_missing']} lab)" for c in watch)
        diag.append(
            f"Clear minor overdue lab reminders in {names} early so they do not escalate before Week 12 cutoff."
        )
    diag.append(
        f"With 80% of marks still remaining (Week 13 Group Project 30% + Final Exam 50%), "
        f"your {weekly_hours}h/week budget ({strategy.replace('_', ' ')}) is structured to clear TF hurdles first and protect your ≥ 40% Final Exam minimum."
    )

    milestone = (
        f"End-of-Week 9 Goal: 0 overdue Moodle labs remaining (clear all {total_overdue} overdue), "
        f"Week 13 Group Project draft milestone completed, and 2 timed Final Exam problem sets reviewed."
        if total_overdue
        else 'End-of-Week 9 Goal: Maintain 100% Moodle lab submission, advance Week 13 Group Project deliverables, and complete 1 timed past-paper review.'
    )
    return diag[:3], milestone


def _fallback_study_plan(
    risk_profile: dict,
    plan: list[dict],
    pref: dict,
    weekly_hours: int = 15,
    strategy: str = 'pass_rescue',
) -> dict:
    courses = risk_profile.get('courses') or []
    at_risk = [c for c in courses if c['score'] >= 20 or c['tf_risk'] == 'high']
    watch = [c for c in courses if c not in at_risk and c['tf_risk'] == 'watch']
    steady = [c for c in courses if c not in at_risk and c not in watch]

    focus = [c['course_code'] for c in (at_risk + watch + steady)[:3]]
    focus = (focus or [c['code'] for c in plan[:2]] or ['CS102'])[:4]
    primary_course = at_risk[0] if at_risk else (courses[0] if courses else None)
    primary = primary_course['course_code'] if primary_course else focus[0]
    second_course = watch[0] if watch else (courses[1] if len(courses) > 1 else primary_course)
    secondary = second_course['course_code'] if second_course else primary
    third_course = steady[0] if steady else (courses[-1] if courses else primary_course)
    tertiary = third_course['course_code'] if third_course else secondary

    strategies = _build_course_strategies(risk_profile, weekly_hours, strategy)
    diagnosis, milestone = _build_priority_diagnosis(risk_profile, weekly_hours, strategy)

    tasks = [
        {
            'day_slot': 'Mon Evening',
            'course': primary,
            'category': 'tf_rescue' if primary_course and primary_course['labs_missing'] > 0 else 'review',
            'task': (
                f"Complete and upload overdue Moodle lab exercises for {primary} to clear Technical Fail risk."
                if primary_course and primary_course['labs_missing'] > 0
                else f"Review weak Week 7 Quiz concepts and worked solutions for {primary}."
            ),
            'deliverable': (
                f"Upload {min(2, primary_course['labs_missing'])} overdue {primary} lab(s) on Moodle"
                if primary_course and primary_course['labs_missing'] > 0
                else f"Finish annotated {primary} Quiz error log"
            ),
            'duration_mins': 120,
        },
        {
            'day_slot': 'Tue Evening',
            'course': secondary,
            'category': 'tf_rescue' if second_course and second_course['labs_missing'] > 0 else 'project',
            'task': (
                f"Submit the overdue Moodle lab for {secondary} and align team tasks for the Week 13 Group Project (30%)."
                if second_course and second_course['labs_missing'] > 0
                else f"Draft core design artefacts for {secondary} Week 13 Group Project (30%)."
            ),
            'deliverable': f"{secondary} Moodle lab submitted + Group Project task checklist updated",
            'duration_mins': 90,
        },
        {
            'day_slot': 'Wed Afternoon',
            'course': primary,
            'category': 'exam_prep',
            'task': f"Attend tutor consultation for {primary} and finish any remaining overdue lab plus core Week 1–8 exercises.",
            'deliverable': f"All {primary} overdue Moodle labs cleared + 1 timed exam problem set",
            'duration_mins': 120,
        },
        {
            'day_slot': 'Fri Morning',
            'course': tertiary,
            'category': 'project',
            'task': f"Advance Week 13 Group Project implementation and weekly lab check-in for {tertiary}.",
            'deliverable': f"{tertiary} Week 9 Moodle lab submitted + project sprint commit",
            'duration_mins': 90,
        },
        {
            'day_slot': 'Sat / Sun Review',
            'course': primary,
            'category': 'exam_prep',
            'task': f"Complete a 90-minute closed-book practice set for {primary} targeting ≥ 50% (well above the 40% TF floor) and review next week's deadlines.",
            'deliverable': f"Graded self-mock for {primary} + zero late penalties (-5%/day avoided)",
            'duration_mins': 120,
        },
    ]

    summary = (
        f"Week 9 Recovery Plan ({weekly_hours}h/week · {strategy.replace('_', ' ')}): "
        f"Prioritise clearing overdue Moodle labs in {', '.join(c['course_code'] for c in at_risk)} to remove Technical Fail risk, "
        'lock Week 13 Group Project (30%) milestones early, and build exam readiness well above the 40% Final Exam minimum.'
        if at_risk
        else f"Week 9 Study Plan ({weekly_hours}h/week): Maintain 100% weekly Moodle lab compliance, advance Week 13 Group Projects (30%), and build toward strong Final Exam marks."
    )
    return {
        'summary': summary,
        'focus_courses': focus,
        'priority_diagnosis': diagnosis,
        'course_strategies': strategies,
        'weekly_tasks': tasks,
        'milestone_check': milestone,
    }


@router.post('/study-plan')
async def study_plan(body: StudyPlanRequest, user=Depends(roles('student'))):
    records = rows(
        'SELECT records.*, courses.name FROM records '
        'JOIN courses ON code = course_code WHERE user_id = ?',
        (user['id'],),
    )
    pref_rows = rows(
        'SELECT interest, goal FROM learning_preferences WHERE user_id = ?',
        (user['id'],),
    )
    pref = pref_rows[0] if pref_rows else {'interest': 'computing', 'goal': ''}
    plan = rows(
        'SELECT courses.code, courses.name, courses.area FROM learning_plans '
        'JOIN courses ON code = course_code WHERE user_id = ? AND term = ? ORDER BY code',
        (user['id'], body.term),
    )
    enrolment = get_student_enrolment(user)
    major_key = enrolment['major']
    courses = rows('SELECT * FROM courses')
    risk_profile = compute_risk_profile(records, courses, major_key)
    prog = DEGREE_PROGRAMS.get(major_key, DEGREE_PROGRAMS['computing'])
    timetable = build_student_timetable(records, enrolment['degree_mode'])

    # Privacy-preserving payload: pseudonymised academic features + class schedule windows only (no name, email, or student ID).
    pseudonymised = {
        'term': body.term,
        'week': 'Week 9 of 12',
        'program': prog['name'],
        'degree_mode': enrolment['degree_mode'],
        'weekly_hours_budget': body.weekly_hours,
        'strategy_preference': body.strategy,
        'elective_focus': pref['interest'],
        'goal': pref['goal'],
        'overall_risk_score': risk_profile['overall_score'],
        'enrolled_courses': [
            {
                'course_code': c['course_code'],
                'program_role': c['program_role'],
                'week7_quiz_pct': c['grade'],
                'earned_of_20': c['earned_so_far'],
                'remaining_weight_pct': c['remaining_weight'],
                'remaining_points_needed_to_pass': c['remaining_points_needed'],
                'attendance': c['attendance'],
                'labs_submitted': f"{c['labs_submitted']}/{c['labs_due']}",
                'labs_overdue': c['labs_missing'],
                'upcoming_project_weight': c['project_weight'],
                'final_exam_min_rule_pct': c['final_exam_hurdle'],
                'tf_risk': c['tf_risk'],
                'risk_score': c['score'],
                'level': c['level'],
            }
            for c in risk_profile['courses']
        ],
        'fixed_class_slots': [
            f"{c['day']} {c['period']} ({c['time']} · {c['course_code']} {c['kind']})"
            for c in timetable['fixed_classes']
        ],
        'available_free_windows': [
            {'day': w['day'], 'period': w['period'], 'time': w['time']}
            for w in timetable['free_windows'][:8]
        ],
        'next_semester_planned_courses': [c['code'] for c in plan],
    }

    result = await ai.structured(
        'You are an expert university academic advisor creating a concrete, conflict-free Week 9 study schedule '
        'from pseudonymised metrics (only Week 7 Quiz 20% is graded; Group Project 30% due Week 13 and Final Exam 50% with 40% TF minimum remain). '
        'IMPORTANT SCHEDULING RULES: '
        '(1) Schedule ONLY currently enrolled_courses (never schedule next_semester_planned_courses in Week 9). '
        '(2) Place EVERY study block ONLY in available_free_windows — NEVER overlap any slot in fixed_class_slots, and spread blocks across different days (morning, afternoon, evening, weekend). '
        'Return ONE JSON object with exact keys: '
        '"summary" (1-2 sharp sentences), '
        '"focus_courses" (enrolled course codes prioritised this week), '
        '"priority_diagnosis" (2-3 crisp bullets diagnosing overdue Moodle lab TF risks, remaining points needed, and graduation impact), '
        '"course_strategies" (array with one object per enrolled course: course_code, allocated_hours summing to weekly_hours_budget, priority in ["urgent","medium","steady"], target_benchmark, key_action), '
        '"weekly_tasks" (5-6 concrete Mon-Sun study blocks, each with day in ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], period in ["morning","afternoon","evening"], day_slot e.g. "Mon 14:30-16:30", course (from enrolled_courses), category in ["tf_rescue","project","exam_prep","lab_prep","review"], task, deliverable, duration_mins 60-150), '
        '"milestone_check" (one concrete End-of-Week 9 verification goal). '
        'Respect weekly_hours_budget and strategy_preference. Do not invent grades or policies.',
        pseudonymised,
        StudyPlanAdvice,
    )
    fallback_strategies = _build_course_strategies(risk_profile, body.weekly_hours, body.strategy)
    fallback_diag, fallback_milestone = _build_priority_diagnosis(
        risk_profile, body.weekly_hours, body.strategy
    )

    if result:
        advice = result.model_dump()
        if not advice.get('priority_diagnosis'):
            advice['priority_diagnosis'] = fallback_diag
        if not advice.get('course_strategies'):
            advice['course_strategies'] = fallback_strategies
        if not advice.get('milestone_check'):
            advice['milestone_check'] = fallback_milestone
        mode = 'live_ai'
    else:
        advice = _fallback_study_plan(
            risk_profile, plan, pref, body.weekly_hours, body.strategy
        )
        mode = 'rules_only'

    # Deterministic server-side guardrail: guarantee zero overlap with fixed class times.
    advice['weekly_tasks'] = _ensure_conflict_free_tasks(advice.get('weekly_tasks') or [], timetable)

    return {
        'mode': mode,
        'weekly_hours': body.weekly_hours,
        'strategy': body.strategy,
        'conflict_free_verified': all(t.get('conflict_free', True) for t in advice['weekly_tasks']),
        'timetable': timetable,
        'privacy': 'Pseudonymised feature payload only (no student name, ID, or email sent to AI).',
        'pseudonymised_payload': pseudonymised,
        'term': body.term,
        **advice,
    }


@router.put('/preferences')
def preferences(body: Preferences, user=Depends(roles('student'))):
    with connect() as db:
        db.execute(
            'INSERT INTO learning_preferences VALUES (?, ?, ?) '
            'ON CONFLICT(user_id) DO UPDATE SET interest = excluded.interest, goal = excluded.goal',
            (user['id'], body.interest, body.goal),
        )
    return body.model_dump()


@router.post('/plan')
def add(body: PlanCourse, user=Depends(roles('student'))):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        course = eligible(db, user, body.course_code)
        exists = db.execute(
            'SELECT 1 FROM learning_plans WHERE user_id = ? AND term = ? AND course_code = ?',
            (user['id'], body.term, body.course_code),
        ).fetchone()
        if exists:
            raise HTTPException(409, 'Course already in this plan.')
        total = db.execute(
            'SELECT coalesce(sum(credits), 0) FROM learning_plans '
            'JOIN courses ON code = course_code WHERE user_id = ? AND term = ?',
            (user['id'], body.term),
        ).fetchone()[0]
        if total + course['credits'] > 12:
            raise HTTPException(422, 'This demonstration plan allows at most 12 credits per term.')
        db.execute(
            'INSERT INTO learning_plans VALUES (?, ?, ?)',
            (user['id'], body.term, body.course_code),
        )
    return {'ok': True}


@router.delete('/plan/{code}')
def remove(
    code: str,
    term: str = Query(default='2027 Semester 1', min_length=3, max_length=60),
    user=Depends(roles('student')),
):
    with connect() as db:
        cur = db.execute(
            'DELETE FROM learning_plans WHERE user_id = ? AND term = ? AND course_code = ?',
            (user['id'], term, code),
        )
        if not cur.rowcount:
            raise HTTPException(404, 'Plan entry not found.')
    return {'ok': True}
