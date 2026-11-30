"""FastAPI entry point, security headers, health and overview endpoints."""

from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from . import ai
from .auth import current_user, router as auth_router
from .db import ROOT, connect, initialize
from .routers import applications, assistant, facilities, learning, maintenance, reviews

load_dotenv(ROOT / '.env')


@asynccontextmanager
async def lifespan(app):
    initialize()
    yield


app = FastAPI(title='SmartCampus Prototype', version='0.2.0', lifespan=lifespan)


@app.middleware('http')
async def local_origin(request: Request, call_next):
    origin = request.headers.get('origin')
    if (
        request.method not in ('GET', 'HEAD', 'OPTIONS')
        and origin
        and origin != str(request.base_url).rstrip('/')
    ):
        return JSONResponse({'detail': 'Cross-origin requests are not allowed.'}, status_code=403)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'same-origin'
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Content-Security-Policy'] = (
        "default-src 'self'; script-src 'self'; style-src 'self'; "
        "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"
    )
    return response


@app.get('/api/health')
def health():
    configured = ai.is_configured()
    return {
        'status': 'ok',
        'prototype': True,
        'ai_configured': configured,
        'ai_model': ai.model_name() if configured else None,
    }


@app.get('/api/overview')
def overview(user=Depends(current_user)):
    configured = ai.is_configured()
    role = user['role']
    uid = user['id']
    highlights = []
    inbox = []
    badges = {}

    with connect() as db:
        if role == 'student':
            conversations = db.execute(
                'SELECT count(*) FROM conversations WHERE user_id = ?', (uid,)
            ).fetchone()[0]
            plan_credits = db.execute(
                'SELECT coalesce(sum(courses.credits), 0) FROM learning_plans '
                'JOIN courses ON courses.code = learning_plans.course_code '
                "WHERE user_id = ? AND term = '2027 Semester 1'",
                (uid,),
            ).fetchone()[0]
            risks = db.execute(
                'SELECT records.course_code, records.grade, records.attendance, courses.name '
                'FROM records JOIN courses ON courses.code = records.course_code '
                'WHERE user_id = ? AND (grade < 50 OR attendance < 75)',
                (uid,),
            ).fetchall()
            active_bookings = db.execute(
                "SELECT count(*) FROM bookings WHERE user_id = ? AND status = 'active'",
                (uid,),
            ).fetchone()[0]
            open_tickets = db.execute(
                "SELECT count(*) FROM tickets WHERE user_id = ? AND status != 'completed'",
                (uid,),
            ).fetchone()[0]
            apps = db.execute(
                'SELECT status, count(*) AS n FROM applications WHERE user_id = ? GROUP BY status',
                (uid,),
            ).fetchall()
            app_counts = {row['status']: row['n'] for row in apps}
            unread = db.execute(
                'SELECT count(*) FROM notifications WHERE user_id = ? AND is_read = 0',
                (uid,),
            ).fetchone()[0]

            for risk_row in risks:
                inbox.append({
                    'category': 'Academic Alert',
                    'created': '',
                    'title': f"ACTION RECOMMENDED: Academic support for {risk_row['course_code']}",
                    'message': (
                        f"{risk_row['course_code']} ({risk_row['name']}): Mark {risk_row['grade']:g}, "
                        f"attendance {risk_row['attendance']:g}%. Review your risk scorecard and "
                        'generate a personalised weekly study plan.'
                    ),
                    'page': 'learning',
                    'action': 'SEE DETAILS',
                    'unread': True,
                })

            notif_rows = db.execute(
                'SELECT id, application_id, message, is_read, created FROM notifications '
                'WHERE user_id = ? ORDER BY is_read ASC, id DESC LIMIT 4',
                (uid,),
            ).fetchall()
            for nrow in notif_rows:
                inbox.append({
                    'category': 'CampusMail',
                    'created': nrow['created'],
                    'title': f"Application #{nrow['application_id']} status update",
                    'message': nrow['message'],
                    'page': 'applications',
                    'action': 'SEE DETAILS',
                    'unread': not bool(nrow['is_read']),
                })

            next_booking = db.execute(
                'SELECT bookings.id, bookings.start, rooms.name AS room '
                'FROM bookings JOIN rooms ON rooms.id = bookings.room_id '
                "WHERE bookings.user_id = ? AND bookings.status = 'active' "
                'ORDER BY bookings.start DESC LIMIT 1',
                (uid,),
            ).fetchone()
            if next_booking:
                inbox.append({
                    'category': 'Room Booking',
                    'created': next_booking['start'],
                    'title': f"Active reservation: {next_booking['room']}",
                    'message': f"Booking #{next_booking['id']} is active. Inspect the live availability matrix or modify your time slot.",
                    'page': 'facilities',
                    'action': 'VIEW MATRIX',
                    'unread': False,
                })

            if risks:
                codes = ', '.join(r['course_code'] for r in risks)
                highlights.append({
                    'level': 'warn',
                    'text': f'Academic support reminder triggered for {codes}.',
                    'page': 'learning',
                    'cta': 'Open learning path',
                })
            if app_counts.get('returned', 0):
                highlights.append({
                    'level': 'warn',
                    'text': f"{app_counts['returned']} application(s) returned by staff for revision.",
                    'page': 'applications',
                    'cta': 'Review feedback',
                })
            if unread:
                highlights.append({
                    'level': 'info',
                    'text': f'You have {unread} unread application notification(s).',
                    'page': 'applications',
                    'cta': 'Open service portal',
                })

            if risks:
                codes = ', '.join(r['course_code'] for r in risks)
                badges['learning'] = {
                    'page': 'learning',
                    'label': 'Learning Path & Risk',
                    'count': len(risks),
                    'kind': 'alert',
                    'title': f'Academic early warning for {codes}',
                    'reason': (
                        f'{len(risks)} enrolled subject(s) ({codes}) flagged for Week 7 Quiz < 50% '
                        'or overdue weekly Moodle labs / low attendance.'
                    ),
                    'how_to_clear': (
                        'Open Learning Path & Risk to review the breakdown & AI recovery plan, '
                        'then click "Acknowledge & Clear Badge" for this session.'
                    ),
                    'action_label': 'Open Learning Path →',
                    'dismissible': True,
                }
            if unread:
                badges['applications'] = {
                    'page': 'applications',
                    'label': 'Service Portal & Mail',
                    'count': unread,
                    'kind': 'unread',
                    'title': f'{unread} unread CampusMail notification(s)',
                    'reason': 'Status updates from submitted, returned, or decided document applications.',
                    'how_to_clear': 'Click "Mark all read" right here or open Service Portal & Mail to read them.',
                    'action_label': 'Mark all read ✓',
                    'dismissible': True,
                }

            stats = {
                'conversations': conversations,
                'plan_credits': plan_credits,
                'risk_count': len(risks),
                'active_bookings': active_bookings,
                'open_tickets': open_tickets,
                'total_applications': sum(app_counts.values()),
                'returned_applications': app_counts.get('returned', 0),
                'unread_notifications': unread,
            }
        elif role == 'admin':
            apps = db.execute(
                'SELECT status, count(*) AS n FROM applications GROUP BY status'
            ).fetchall()
            app_counts = {row['status']: row['n'] for row in apps}
            unread = db.execute(
                'SELECT count(*) FROM notifications WHERE user_id = ? AND is_read = 0',
                (uid,),
            ).fetchone()[0]
            active_bookings = db.execute(
                "SELECT count(*) FROM bookings WHERE status = 'active'"
            ).fetchone()[0]
            open_tickets = db.execute(
                "SELECT count(*) FROM tickets WHERE status != 'completed'"
            ).fetchone()[0]

            pending_rows = db.execute(
                'SELECT applications.id, applications.kind, applications.submitted_at, '
                'applications.created, users.name AS applicant '
                'FROM applications JOIN users ON users.id = applications.user_id '
                "WHERE applications.status = 'submitted' ORDER BY applications.id DESC LIMIT 5"
            ).fetchall()
            for prow in pending_rows:
                inbox.append({
                    'category': 'Staff Queue',
                    'created': prow['submitted_at'] or prow['created'],
                    'title': f"ACTION REQUIRED: {prow['kind'].title()} Application #{prow['id']} ({prow['applicant']})",
                    'message': 'Submitted and awaiting administrative review. Check inline AI pre-review summary before deciding.',
                    'page': 'applications',
                    'action': 'REVIEW NOW',
                    'unread': True,
                })

            notif_rows = db.execute(
                'SELECT application_id, message, is_read, created FROM notifications '
                'WHERE user_id = ? ORDER BY id DESC LIMIT 3',
                (uid,),
            ).fetchall()
            for nrow in notif_rows:
                inbox.append({
                    'category': 'CampusMail',
                    'created': nrow['created'],
                    'title': f"Portal notice · Application #{nrow['application_id']}",
                    'message': nrow['message'],
                    'page': 'applications',
                    'action': 'SEE DETAILS',
                    'unread': not bool(nrow['is_read']),
                })

            pending = app_counts.get('submitted', 0)
            if pending:
                highlights.append({
                    'level': 'warn',
                    'text': f'{pending} submitted application(s) waiting for administrative decision.',
                    'page': 'applications',
                    'cta': 'Open work queue',
                })
            if unread:
                highlights.append({
                    'level': 'info',
                    'text': f'{unread} unread submission notification(s) in your queue.',
                    'page': 'applications',
                    'cta': 'View notifications',
                })

            if pending:
                badges['applications'] = {
                    'page': 'applications',
                    'label': 'Service Portal & Mail',
                    'count': pending,
                    'kind': 'queue',
                    'title': f'{pending} submitted application(s) waiting for decision',
                    'reason': 'Students have submitted transcript or certificate requests awaiting staff review.',
                    'how_to_clear': 'Open the Pending work queue and Approve, Return, or Reject each submitted application.',
                    'action_label': 'Filter Pending Queue →',
                    'dismissible': False,
                }
            if open_tickets:
                badges['maintenance'] = {
                    'page': 'maintenance',
                    'label': 'Energy & Maintenance',
                    'count': open_tickets,
                    'kind': 'queue',
                    'title': f'{open_tickets} active campus repair ticket(s)',
                    'reason': 'Reported room equipment faults that are still open or in progress.',
                    'how_to_clear': 'Track progress in Energy & Maintenance; the badge clears automatically once repairs complete.',
                    'action_label': 'Open Repair Queue →',
                    'dismissible': False,
                }

            stats = {
                'pending_applications': pending,
                'approved_applications': app_counts.get('approved', 0),
                'returned_applications': app_counts.get('returned', 0),
                'total_applications': sum(app_counts.values()),
                'unread_notifications': unread,
                'active_bookings': active_bookings,
                'open_tickets': open_tickets,
            }
        else:
            ticket_rows = db.execute(
                'SELECT status, count(*) AS n, coalesce(sum(cost), 0) AS cost '
                'FROM tickets GROUP BY status'
            ).fetchall()
            ticket_counts = {row['status']: row['n'] for row in ticket_rows}
            total_cost = round(sum(row['cost'] for row in ticket_rows), 2)
            active_bookings = db.execute(
                "SELECT count(*) FROM bookings WHERE status = 'active'"
            ).fetchone()[0]
            rooms_count = db.execute('SELECT count(*) FROM rooms').fetchone()[0]

            active_ticket_rows = db.execute(
                'SELECT tickets.id, tickets.description, tickets.status, tickets.priority, '
                'tickets.category, rooms.name AS room '
                'FROM tickets JOIN rooms ON rooms.id = tickets.room_id '
                "WHERE tickets.status != 'completed' ORDER BY tickets.id DESC LIMIT 5"
            ).fetchall()
            for trow in active_ticket_rows:
                inbox.append({
                    'category': 'Maintenance',
                    'created': '',
                    'title': f"[{trow['priority'].upper()}] Ticket #{trow['id']} · {trow['room']} ({trow['category']})",
                    'message': f"Status: {trow['status'].replace('_', ' ')} — {trow['description']}",
                    'page': 'maintenance',
                    'action': 'OPEN QUEUE',
                    'unread': trow['status'] == 'open',
                })

            open_count = ticket_counts.get('open', 0)
            in_prog = ticket_counts.get('in_progress', 0)
            if open_count:
                highlights.append({
                    'level': 'warn',
                    'text': f'{open_count} open fault ticket(s) waiting to be started.',
                    'page': 'maintenance',
                    'cta': 'Open repair queue',
                })
            if in_prog:
                highlights.append({
                    'level': 'info',
                    'text': f'{in_prog} repair ticket(s) currently in progress.',
                    'page': 'maintenance',
                    'cta': 'Track progress',
                })

            if open_count:
                badges['maintenance'] = {
                    'page': 'maintenance',
                    'label': 'Energy & Maintenance',
                    'count': open_count,
                    'kind': 'queue',
                    'title': f'{open_count} open fault ticket(s) waiting to start',
                    'reason': 'New room equipment faults reported by students or staff have not been started yet.',
                    'how_to_clear': 'Open Repair Queue and click "Start repair" on open tickets to clear this badge.',
                    'action_label': 'Open Repair Queue →',
                    'dismissible': False,
                }

            stats = {
                'open_tickets': open_count,
                'in_progress_tickets': in_prog,
                'completed_tickets': ticket_counts.get('completed', 0),
                'total_cost': total_cost,
                'active_bookings': active_bookings,
                'rooms_count': rooms_count,
            }

    return {
        'role': role,
        'ai_configured': configured,
        'ai_model': ai.model_name() if configured else None,
        'stats': stats,
        'badges': badges,
        'highlights': highlights,
        'inbox': inbox,
    }


for router in [
    auth_router,
    assistant.router,
    learning.router,
    facilities.router,
    maintenance.router,
    reviews.router,
    applications.router,
]:
    app.include_router(router)

app.mount('/', StaticFiles(directory=ROOT / 'static', html=True), name='web')
