"""M2.2 AI Fault Classification, Maintenance Lifecycle, Eco-Schedule & Equipment Risk."""

from datetime import date, datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from .. import ai
from ..auth import roles
from ..db import connect, rows

router = APIRouter(prefix='/api/maintenance', tags=['M2.2 Maintenance'])

Category = Literal['electrical', 'hvac', 'it', 'plumbing', 'other']
Priority = Literal['low', 'normal', 'high']


class Classification(BaseModel):
    model_config = ConfigDict(extra='forbid')
    category: Category
    priority: Priority
    reason: str = Field(min_length=1, max_length=500)


class Description(BaseModel):
    description: str = Field(min_length=5, max_length=2000)


class Update(BaseModel):
    status: Literal['open', 'in_progress', 'completed'] | None = None
    cost: float | None = Field(default=None, ge=0, le=100000, allow_inf_nan=False)
    category: Category | None = None
    priority: Priority | None = None
    eta: datetime | None = None
    note: str = Field(default='', max_length=2000)


class Log(BaseModel):
    note: str = Field(min_length=3, max_length=2000)
    cost: float = Field(default=0, ge=0, le=100000, allow_inf_nan=False)


def _compute_energy_insights(energy_points: list[dict], single_room: bool) -> dict:
    """Flag low-occupancy standby waste and estimate occupancy-driven Eco-Schedule savings."""
    low_occ_threshold = 30 if single_room else 42
    baseline_total = 0.0
    eco_total = 0.0
    anomaly_hours = []
    recommendations = []

    for point in energy_points:
        kwh = float(point['kwh'])
        occ = float(point['occupancy'])
        if occ < low_occ_threshold:
            factor = 0.65
            anomaly = True
            tip = (
                f"{point['hour']:02d}:00 has low occupancy ({int(occ)}%) with {kwh} kWh load — "
                'apply HVAC setback & dim zone lighting (-35% est.).'
            )
            anomaly_hours.append(point['hour'])
            recommendations.append(tip)
        elif occ < 60:
            factor = 0.82
            anomaly = False
            tip = 'Moderate occupancy: trim unoccupied bays (-18% est.).'
        else:
            factor = 0.95
            anomaly = False
            tip = 'High occupancy: keep comfort levels with smart lighting trim (-5% est.).'

        eco_kwh = round(kwh * factor, 2)
        point['eco_kwh'] = eco_kwh
        point['saving_kwh'] = round(kwh - eco_kwh, 2)
        point['anomaly'] = anomaly
        point['recommendation'] = tip
        baseline_total += kwh
        eco_total += eco_kwh

    baseline_total = round(baseline_total, 2)
    eco_total = round(eco_total, 2)
    saving_kwh = round(baseline_total - eco_total, 2)
    saving_pct = round((saving_kwh / baseline_total) * 100, 1) if baseline_total > 0 else 0.0

    return {
        'baseline_kwh': baseline_total,
        'eco_kwh': eco_total,
        'estimated_saving_kwh': saving_kwh,
        'estimated_saving_pct': saving_pct,
        'anomaly_hours': anomaly_hours,
        'recommendations': recommendations,
        'policy_note': (
            'Simulated occupancy-driven Eco-Schedule model on persisted synthetic readings. '
            'No real HVAC or lighting hardware is controlled.'
        ),
    }


def _compute_equipment_risk(all_rooms: list[dict], all_tickets: list[dict]) -> dict:
    """Heuristic preventive-maintenance risk index derived from recorded ticket history."""
    by_room = {r['id']: {'room_id': r['id'], 'room': r['name'], 'tickets': []} for r in all_rooms}
    for t in all_tickets:
        if t['room_id'] in by_room:
            by_room[t['room_id']]['tickets'].append(t)

    ranked = []
    for entry in by_room.values():
        tlist = entry['tickets']
        if not tlist:
            continue
        total = len(tlist)
        open_cnt = sum(1 for t in tlist if t['status'] != 'completed')
        high_cnt = sum(1 for t in tlist if t['priority'] == 'high')
        spend = round(sum(float(t['cost']) for t in tlist), 2)
        score = min(100, total * 18 + open_cnt * 20 + high_cnt * 22 + (10 if spend >= 30 else 0))
        if score >= 60:
            level = 'high'
            action = 'Schedule preventive equipment inspection and spare-parts check.'
        elif score >= 30:
            level = 'medium'
            action = 'Monitor equipment during weekly maintenance rounds.'
        else:
            level = 'low'
            action = 'Routine servicing only.'
        ranked.append({
            'room_id': entry['room_id'],
            'room': entry['room'],
            'ticket_count': total,
            'open_count': open_cnt,
            'high_priority_count': high_cnt,
            'total_cost': spend,
            'risk_score': score,
            'risk_level': level,
            'action': action,
        })

    ranked.sort(key=lambda item: (-item['risk_score'], -item['ticket_count'], item['room']))
    return {
        'rooms': ranked,
        'method_note': (
            'Heuristic risk index derived from recorded ticket frequency, open work, priority '
            'and repair spend (transparent rule-based triage, not a trained ML failure model).'
        ),
    }


@router.post('/classify')
async def classify(body: Description, user=Depends(roles('student', 'maintenance'))):
    result = await ai.structured(
        'Suggest a maintenance category and priority, with a short reason. '
        'category must be electrical,hvac,it,plumbing,other; priority must be low,normal,high. '
        'These are advisory suggestions requiring human confirmation.',
        {'description': body.description},
        Classification,
    )
    return {
        'mode': 'live_ai' if result else 'manual',
        'suggestion': result.model_dump() if result else None,
        'notice': 'Confirm suggestions before saving. If AI is unavailable, choose the category manually.',
    }


@router.get('')
def overview(
    status: str = '',
    priority: str = '',
    room_id: int | None = None,
    day: date | None = None,
    user=Depends(roles('student', 'maintenance', 'admin')),
):
    all_tickets = rows(
        'SELECT tickets.*, rooms.name AS room FROM tickets '
        'JOIN rooms ON rooms.id = room_id'
        + (' WHERE user_id = ?' if user['role'] == 'student' else ''),
        (user['id'],) if user['role'] == 'student' else (),
    )
    tickets = list(all_tickets)
    if status:
        tickets = [t for t in tickets if t['status'] == status]
    if priority:
        tickets = [t for t in tickets if t['priority'] == priority]
    if room_id:
        tickets = [t for t in tickets if t['room_id'] == room_id]

    all_rooms = rows('SELECT id, name FROM rooms')
    days = [r['day'] for r in rows('SELECT DISTINCT day FROM energy_readings ORDER BY day DESC')]
    selected = day.isoformat() if day else (days[0] if days else date.today().isoformat())
    energy = rows(
        'SELECT hour, round(sum(kwh), 2) AS kwh, round(avg(occupancy)) AS occupancy '
        'FROM energy_readings WHERE day = ?'
        + (' AND room_id = ?' if room_id else '')
        + ' GROUP BY hour ORDER BY hour',
        (selected, room_id) if room_id else (selected,),
    )
    energy_insights = _compute_energy_insights(energy, single_room=room_id is not None)
    equipment_risk = _compute_equipment_risk(all_rooms, all_tickets)

    return {
        'tickets': tickets,
        'energy': energy,
        'energy_insights': energy_insights,
        'equipment_risk': equipment_risk,
        'day': selected,
        'days': days,
        'rooms': all_rooms,
        'energy_mode': 'Persisted synthetic readings only. No real equipment control.',
        'total_cost': round(sum(t['cost'] for t in tickets), 2),
    }


def ticket(db, tid: int, user):
    row = db.execute('SELECT * FROM tickets WHERE id = ?', (tid,)).fetchone()
    if not row or (user['role'] == 'student' and row['user_id'] != user['id']):
        raise HTTPException(404, 'Ticket not found.')
    return row


@router.get('/tickets/{tid}/logs')
def logs(tid: int, user=Depends(roles('student', 'maintenance', 'admin'))):
    with connect() as db:
        ticket(db, tid, user)
    return rows(
        'SELECT ticket_logs.*, users.name AS actor FROM ticket_logs '
        'JOIN users ON users.id = actor_id WHERE ticket_id = ? ORDER BY ticket_logs.id',
        (tid,),
    )


@router.post('/tickets/{tid}/logs')
def add_log(tid: int, body: Log, user=Depends(roles('maintenance'))):
    expense = round(body.cost, 2)
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        item = ticket(db, tid, user)
        if item['status'] == 'completed':
            raise HTTPException(409, 'Completed tickets are read-only.')
        db.execute(
            'INSERT INTO ticket_logs(ticket_id, actor_id, note, status, cost) '
            'VALUES (?, ?, ?, ?, ?)',
            (tid, user['id'], body.note, item['status'], expense),
        )
        db.execute('UPDATE tickets SET cost = round(cost + ?, 2) WHERE id = ?', (expense, tid))
    return {'ok': True}


@router.patch('/tickets/{tid}')
def update(tid: int, body: Update, user=Depends(roles('maintenance'))):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        item = ticket(db, tid, user)
        if item['status'] == 'completed':
            raise HTTPException(409, 'Completed tickets are read-only.')

        status = body.status or item['status']
        valid_next = {'open': 'in_progress', 'in_progress': 'completed'}
        if status != item['status'] and valid_next.get(item['status']) != status:
            raise HTTPException(409, 'Move open work to in_progress, then completed.')

        if body.eta:
            eta = (
                body.eta.astimezone(timezone.utc).isoformat()
                if body.eta.tzinfo
                else body.eta.replace(tzinfo=timezone.utc).isoformat()
            )
        else:
            eta = item['eta']

        if body.cost is None:
            new_cost = item['cost']
            cost_delta = 0.0
        else:
            new_cost = round(body.cost, 2)
            if new_cost < round(item['cost'], 2):
                raise HTTPException(
                    422,
                    'Total cost cannot be lower than previously recorded expenses. '
                    'Add incremental expenses via work logs.',
                )
            cost_delta = round(new_cost - item['cost'], 2)

        db.execute(
            'UPDATE tickets SET status = ?, cost = ?, category = ?, priority = ?, eta = ? '
            'WHERE id = ?',
            (
                status,
                new_cost,
                body.category or item['category'],
                body.priority or item['priority'],
                eta,
                tid,
            ),
        )
        db.execute(
            'INSERT INTO ticket_logs(ticket_id, actor_id, note, status, cost) '
            'VALUES (?, ?, ?, ?, ?)',
            (tid, user['id'], body.note or 'Ticket details updated', status, cost_delta),
        )
    return {'id': tid, 'status': status, 'cost': new_cost}
