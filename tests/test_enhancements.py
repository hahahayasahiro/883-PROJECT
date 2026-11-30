import io,json,sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timedelta,timezone
import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import NameObject,DictionaryObject,DecodedStreamObject
from test_workflows import client,login,draft
from app import ai
from app.db import connect,initialize,ROOT
from app.main import app


def valid_body(material='My student ID is S1001.'):
    return {'kind':'transcript','fields':{'student_id':'S1001','full_name':'Alex Morgan','email':'student@gcu.example','purpose':'Internship'},'material':material}


def pdf_bytes(text=True,pages=1,encrypted=False):
    w=PdfWriter()
    for _ in range(pages):
        page=w.add_blank_page(612,792)
        if text:
            font=w._add_object(DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')}))
            page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
            stream=DecodedStreamObject();stream.set_data(b'BT /F1 12 Tf 20 700 Td (Student ID: S1001. Name: Alex Morgan.) Tj ET')
            page[NameObject('/Contents')]=w._add_object(stream)
    if encrypted:w.encrypt('secret')
    out=io.BytesIO();w.write(out);return out.getvalue()


def test_migration_idempotent(client):
    login(client)
    aid=draft(client)
    initialize();initialize()
    with connect() as db:
        assert db.execute('SELECT count(*) FROM schema_versions').fetchone()[0]==1
        assert db.execute('SELECT count(*) FROM application_versions WHERE application_id=?',(aid,)).fetchone()[0]==1
        assert db.execute('SELECT count(*) FROM energy_readings').fetchone()[0]==8*7*6
        assert db.execute('SELECT credits FROM courses LIMIT 1').fetchone()[0]==3


def test_real_old_database_migration(tmp_path,monkeypatch):
    source=ROOT/'data/pre-enhancement-backup.sqlite'
    if not source.exists():pytest.skip('Original local database backup is not distributed.')
    dest=tmp_path/'migrated.sqlite'
    src=sqlite3.connect(source);target=sqlite3.connect(dest);src.backup(target);src.close();target.close()
    monkeypatch.setenv('SMARTCAMPUS_DB',str(dest))
    raw=sqlite3.connect(dest)
    before={table:raw.execute(f'SELECT count(*) FROM {table}').fetchone()[0] for table in ['users','bookings','tickets','applications','reviews']}
    hashes=raw.execute('SELECT id,password_hash FROM users').fetchall();raw.close()
    initialize();initialize()
    with connect() as db:
        for table,n in before.items():assert db.execute(f'SELECT count(*) FROM {table}').fetchone()[0]==n
        assert [tuple(r) for r in db.execute('SELECT id,password_hash FROM users')]==hashes


def test_conversations_followup_isolation(client,monkeypatch):
    login(client);captured=[]
    async def answer(system,prompt,history=None):
        captured.append((prompt,history));return 'CS202 requires CS102 [K02].'
    monkeypatch.setattr(ai,'complete',answer)
    cid=client.post('/api/assistant/conversations').json()['id']
    first=client.post('/api/assistant',json={'question':'CS202 prerequisites','conversation_id':cid})
    assert first.json()['mode']=='live_ai'
    second=client.post('/api/assistant',json={'question':'What does it require?','conversation_id':cid})
    assert any(s['id']=='K02' for s in second.json()['sources'])
    assert len(captured[-1][1])==2
    assert len(client.get(f'/api/assistant/conversations/{cid}').json())==2
    login(client,'student2')
    assert client.get(f'/api/assistant/conversations/{cid}').status_code==404
    assert client.post('/api/assistant',json={'question':'Read this history','conversation_id':cid}).status_code==404


def test_context_capped_at_ten_turns(client,monkeypatch):
    login(client);histories=[]
    async def answer(system,prompt,history=None):histories.append(history);return 'CS202 requires CS102 [K02].'
    monkeypatch.setattr(ai,'complete',answer)
    cid=client.post('/api/assistant/conversations').json()['id']
    for i in range(12):assert client.post('/api/assistant',json={'question':f'CS202 prerequisites question {i}','conversation_id':cid}).status_code==200
    assert len(histories[-1])==20
    assert 'question 0' not in json.dumps(histories[-1])
    assert 'question 1"' in json.dumps(histories[-1])


def test_shortcuts_do_not_act(client):
    login(client)
    result=client.post('/api/assistant',json={'question':'I want to book a room and apply for a transcript'}).json()
    assert {l['page'] for l in result['links']}=={'facilities','reviews'}
    assert client.get('/api/facilities').json()['bookings']==[]


def test_learning_preferences_plan_and_limits(client):
    login(client)
    assert client.put('/api/learning/preferences',json={'interest':'mathematics','goal':'Improve maths'}).status_code==200
    r=client.get('/api/learning').json()
    assert r['recommendations'][0]['area']=='mathematics'
    assert client.post('/api/learning/plan',json={'course_code':'CS301'}).status_code==422
    for code in ['CS102','CS201','CS203','MA101']:assert client.post('/api/learning/plan',json={'course_code':code}).status_code==200
    assert client.post('/api/learning/plan',json={'course_code':'CS102'}).status_code==409
    assert client.post('/api/learning/plan',json={'course_code':'IS201'}).status_code==422
    assert client.get('/api/learning').json()['credits']==12
    login(client,'student2')
    assert client.get('/api/learning').json()['plan']==[]
    assert client.delete('/api/learning/plan/CS102').status_code==404
    login(client);assert client.delete('/api/learning/plan/CS102').status_code==200


def booking_payload(room=1,hour=0):
    start=datetime.now(timezone.utc)+timedelta(days=4,hours=hour)
    return {'room_id':room,'start':start.isoformat(),'end':(start+timedelta(hours=1)).isoformat()}


def test_room_filters_modify_and_alternatives(client):
    login(client);body=booking_payload(3)
    bid=client.post('/api/facilities/bookings',json=body).json()['id']
    r=client.get('/api/facilities',params={'capacity':25,'equipment':'projector','kind':'Laboratory'}).json()
    assert [r['id'] for r in r['rooms']]==[3]
    assert client.put(f'/api/facilities/bookings/{bid}',json=body).status_code==200
    conflict=client.post('/api/facilities/bookings',json=body)
    assert conflict.status_code==409
    assert all(x['id']!=3 for x in conflict.json()['detail']['alternatives'])
    filtered=client.get('/api/facilities',params={'start':body['start'],'end':body['end']}).json()
    assert 3 not in [r['id'] for r in filtered['rooms']]
    other=client.post('/api/facilities/bookings',json=booking_payload(4)).json()['id']
    assert client.put(f'/api/facilities/bookings/{other}',json=body).status_code==409
    assert next(b for b in client.get('/api/facilities').json()['bookings'] if b['id']==other)['room_id']==4
    assert client.request('DELETE',f'/api/facilities/bookings/{bid}',json={'reason':'Meeting cancelled'}).status_code==200
    assert any(b['cancel_reason']=='Meeting cancelled' for b in client.get('/api/facilities').json()['bookings'])


def test_concurrent_booking_modifications(client):
    login(client);cookie=dict(client.cookies)
    a=client.post('/api/facilities/bookings',json=booking_payload(1)).json()['id']
    b=client.post('/api/facilities/bookings',json=booking_payload(2)).json()['id']
    def move(bid):
        with TestClient(app,cookies=cookie) as c:return c.put(f'/api/facilities/bookings/{bid}',json=booking_payload(3,2)).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:assert sorted(pool.map(move,[a,b]))==[200,409]


def test_maintenance_history_cost_and_energy(client,monkeypatch):
    login(client)
    async def classified(system,data,model):return model.model_validate({'category':'it','priority':'high','reason':'Projector failure'})
    monkeypatch.setattr(ai,'structured',classified)
    assert client.post('/api/maintenance/classify',json={'description':'Projector fails'}).json()['mode']=='live_ai'
    tid=client.post('/api/facilities/faults',json={'room_id':3,'description':'Projector fails','category':'it','priority':'high'}).json()['id']
    assert client.post(f'/api/maintenance/tickets/{tid}/logs',json={'note':'Unauthorized'}).status_code==403
    login(client,'maintenance')
    assert client.patch(f'/api/maintenance/tickets/{tid}',json={'status':'in_progress','eta':(datetime.now(timezone.utc)+timedelta(days=1)).isoformat(),'note':'Investigating'}).status_code==200
    assert client.post(f'/api/maintenance/tickets/{tid}/logs',json={'note':'Replaced cable','cost':35}).status_code==200
    assert client.patch(f'/api/maintenance/tickets/{tid}',json={'status':'completed','note':'Checked display'}).status_code==200
    logs=client.get(f'/api/maintenance/tickets/{tid}/logs').json()
    assert len(logs)==4 and sum(x['cost'] for x in logs)==35
    r=client.get('/api/maintenance',params={'room_id':3,'priority':'high'}).json()
    assert r['tickets'][0]['cost']==35
    energy=client.get('/api/maintenance',params={'room_id':3,'day':r['days'][0]}).json()['energy']
    assert energy==client.get('/api/maintenance',params={'room_id':3,'day':r['days'][0]}).json()['energy']
    assert energy!=client.get('/api/maintenance',params={'room_id':3,'day':r['days'][1]}).json()['energy']
    login(client,'student2');assert client.get(f'/api/maintenance/tickets/{tid}/logs').status_code==404


@pytest.mark.parametrize('name,data,status',[('record.txt',b'Student ID: S1001',200),('record.pdf',pdf_bytes(),200),('scan.pdf',pdf_bytes(False),422),('large.pdf',pdf_bytes(pages=21),422),('secret.pdf',pdf_bytes(encrypted=True),422),('fake.pdf',b'fake',422),('binary.exe',b'hello',422),('empty.txt',b'',422),('big.txt',b'x'*(5*1024*1024+1),413),('bad.txt',b'\x00\x01',422)])
def test_upload_boundaries(client,name,data,status):
    login(client)
    response=client.post('/api/reviews/upload',files={'file':(name,data)})
    assert response.status_code==status
    if status==200:assert 'S1001' in response.json()['text']


def test_extract_requires_evidence_and_does_not_modify(client,monkeypatch):
    login(client);aid=draft(client)
    async def candidates(system,data,model):return model.model_validate({'candidates':[{'field':'student_id','value':'S1001','evidence':'Student ID: S1001'},{'field':'full_name','value':'Invented Name','evidence':'not in text'}]})
    monkeypatch.setattr(ai,'structured',candidates)
    result=client.post('/api/reviews/extract',json={'text':'Student ID: S1001'}).json()
    assert len(result['candidates'])==1
    assert client.get('/api/applications').json()['applications'][0]['version']==1


def test_versioned_return_and_notifications(client):
    login(client);aid=draft(client)
    assert client.post('/api/reviews',json={'application_id':aid}).status_code==200
    assert client.post(f'/api/applications/{aid}/submit').status_code==200
    login(client,'admin')
    assert client.patch(f'/api/applications/{aid}/decision',json={'status':'returned','note':'Correct the student ID in your material.'}).status_code==200
    login(client)
    assert client.post(f'/api/applications/{aid}/submit').status_code==409
    assert client.put(f'/api/applications/{aid}',json=valid_body()).json()['version']==2
    unchanged=valid_body();unchanged['fields']['certificate_type']=''
    assert client.put(f'/api/applications/{aid}',json=unchanged).json()['version']==2
    assert client.put(f'/api/applications/{aid}',json=valid_body()).json()['version']==2
    assert client.get(f'/api/reviews/{aid}').json()[0]['stale'] is True
    versions=client.get(f'/api/reviews/{aid}/versions').json()
    assert any(c['field']=='material' for c in versions[-1]['changes'])
    assert client.post('/api/reviews',json={'application_id':aid}).json()['version']==2
    assert client.post(f'/api/applications/{aid}/submit').status_code==200
    notifications=client.get('/api/applications/notifications').json()
    assert any('returned' in n['message'] for n in notifications)
    nid=notifications[0]['id']
    login(client,'student2')
    assert client.post(f'/api/applications/notifications/{nid}/read').status_code==404
    assert client.get(f'/api/reviews/{aid}/versions').status_code==404
    assert client.get(f'/api/applications/{aid}/timeline').status_code==404
    login(client,'admin')
    assert client.patch(f'/api/applications/{aid}/decision',json={'status':'approved','note':'Corrections verified'}).status_code==200
    login(client)
    actions=[e['action'] for e in client.get(f'/api/applications/{aid}/timeline').json()]
    assert actions==['draft_created','submitted','returned','revised','resubmitted','approved']
    assert client.post(f'/api/applications/notifications/{nid}/read').status_code==200
    assert client.get('/api/applications',params={'status':'approved','q':str(aid)}).json()['applications'][0]['id']==aid


def test_invalid_structured_ai_and_stale_review(client,monkeypatch):
    login(client);aid=draft(client)
    async def bad(*args):return 'not json'
    monkeypatch.setattr(ai,'complete',bad)
    assert client.post('/api/maintenance/classify',json={'description':'Broken projector'}).json()['mode']=='manual'
    assert client.post('/api/reviews',json={'application_id':aid}).json()['mode']=='rules_only'
    async def racing(system,data,model):
        with connect() as db:db.execute('UPDATE applications SET version=version+1 WHERE id=?',(aid,))
        return None
    monkeypatch.setattr(ai,'structured',racing)
    assert client.post('/api/reviews',json={'application_id':aid}).status_code==409


def test_overview_dashboard_by_role(client):
    assert client.get('/api/overview').status_code == 401
    login(client, 'student')
    st = client.get('/api/overview').json()
    assert st['role'] == 'student'
    assert st['stats']['risk_count'] >= 1
    assert any(h['page'] == 'learning' for h in st['highlights'])

    login(client, 'admin')
    ad = client.get('/api/overview').json()
    assert ad['role'] == 'admin'
    assert ad['stats']['pending_applications'] >= 1

    login(client, 'maintenance')
    mt = client.get('/api/overview').json()
    assert mt['role'] == 'maintenance'
    assert mt['stats']['open_tickets'] >= 1


def test_assistant_synonym_retrieval_and_out_of_scope(client):
    login(client)
    lab = client.post('/api/assistant', json={'question': 'How do I reserve a lab?'}).json()
    assert lab['mode'] == 'retrieval_only'
    assert any(s['id'] == 'K06' for s in lab['sources'])
    assert any(l['page'] == 'facilities' for l in lab['links'])

    hours = client.post('/api/assistant', json={'question': 'What are the library hours?'}).json()
    assert any(s['id'] == 'K07' for s in hours['sources'])

    privacy = client.post('/api/assistant', json={'question': 'How does AI privacy work?'}).json()
    assert any(s['id'] == 'K15' for s in privacy['sources'])

    unrelated = client.post('/api/assistant', json={'question': 'Who won the football world cup?'}).json()
    assert unrelated['mode'] == 'no_evidence'


def test_maintenance_cost_cannot_overwrite_downwards(client):
    login(client)
    tid = client.post('/api/facilities/faults', json={'room_id': 2, 'description': 'Broken screen'}).json()['id']
    login(client, 'maintenance')
    assert client.patch(f'/api/maintenance/tickets/{tid}', json={'status': 'in_progress'}).status_code == 200
    assert client.post(f'/api/maintenance/tickets/{tid}/logs', json={'note': 'Part replaced', 'cost': 40}).status_code == 200
    assert client.patch(f'/api/maintenance/tickets/{tid}', json={'cost': 10, 'note': 'Invalid lower cost'}).status_code == 422
    assert client.patch(f'/api/maintenance/tickets/{tid}', json={'status': 'completed', 'note': 'Done'}).status_code == 200
    logs = client.get(f'/api/maintenance/tickets/{tid}/logs').json()
    assert all(entry['cost'] >= 0 for entry in logs)


def test_review_evidence_normalization_and_kind_awareness(client, monkeypatch):
    login(client)
    body = valid_body('Student ID:  S9999\r\nFull name: Alex Morgan\r\nPurpose: Internship')
    aid = client.post('/api/applications', json=body).json()['id']
    seen_payload = {}

    async def mocked_review(system, data, model):
        seen_payload.update(data)
        return model.model_validate({
            'summary': 'Student ID mismatch found.',
            'checks': [
                {
                    'label': 'ID mismatch',
                    'status': 'fail',
                    'evidence': '"Student ID: S9999"',
                    'suggestion': 'Change S9999 to S1001.',
                },
                {
                    'label': 'Fabricated issue',
                    'status': 'warning',
                    'evidence': 'totally invented excerpt not anywhere',
                    'suggestion': 'Should be dropped.',
                },
            ],
        })

    monkeypatch.setattr(ai, 'structured', mocked_review)
    res = client.post('/api/reviews', json={'application_id': aid}).json()
    assert seen_payload['kind'] == 'transcript'
    assert 'certificate_type' not in seen_payload['required_fields']
    assert res['mode'] == 'live_ai'
    ai_labels = [c['label'] for c in res['checks'] if c['source'] == 'ai']
    assert ai_labels == ['ID mismatch']


def test_applications_analytics_metrics(client):
    login(client)
    aid = client.post('/api/applications', json=valid_body()).json()['id']
    assert client.post(f'/api/applications/{aid}/submit').status_code == 200
    login(client, 'admin')
    assert client.patch(f'/api/applications/{aid}/decision', json={'status': 'approved', 'note': 'Verified'}).status_code == 200
    listing = client.get('/api/applications').json()
    assert listing['analytics']['total'] >= 2
    assert listing['analytics']['by_kind']['transcript'] >= 2
    assert listing['analytics']['approval_rate'] == 100.0


def test_rolling_energy_refresh_updates_stale_dates(client):
    with connect() as db:
        db.execute("UPDATE energy_readings SET day = '2025-01-01' WHERE day = (SELECT max(day) FROM energy_readings)")
    initialize()
    with connect() as db:
        count = db.execute('SELECT count(*) FROM energy_readings').fetchone()[0]
        max_day = db.execute('SELECT max(day) FROM energy_readings').fetchone()[0]
    assert count == 8 * 7 * 6
    assert max_day == datetime.now().date().isoformat()


def test_learning_risk_scorecard_and_study_plan_privacy(client, monkeypatch):
    login(client)
    data = client.get('/api/learning').json()
    profile = data['risk_profile']
    assert profile['overall_level'] == 'high'
    assert profile['overall_score'] >= 50
    by_code = {c['course_code']: c for c in profile['courses']}
    assert by_code['MA101']['level'] == 'high'
    assert by_code['CS101']['level'] == 'low'

    # Offline fallback produces structured rule-based tasks
    fallback = client.post('/api/learning/study-plan', json={'term': '2027 Semester 1'}).json()
    assert fallback['mode'] == 'rules_only'
    assert 'MA101' in fallback['focus_courses']
    assert 3 <= len(fallback['weekly_tasks']) <= 5

    # Mocked AI verifies zero PII is sent in payload
    captured = {}

    async def fake_plan(system, payload, model):
        captured.update(payload)
        return model.model_validate({
            'summary': 'Focus on MA101 recovery and CS102 preparation.',
            'focus_courses': ['MA101', 'CS102'],
            'weekly_tasks': [
                {'day_slot': 'Mon 18:00', 'course': 'MA101', 'task': 'Review calculus problem sets.', 'duration_mins': 60},
                {'day_slot': 'Wed 16:00', 'course': 'MA101', 'task': 'Meet tutor on missed lectures.', 'duration_mins': 45},
                {'day_slot': 'Fri 10:00', 'course': 'CS102', 'task': 'Practice recursion and lists.', 'duration_mins': 60},
            ],
        })

    monkeypatch.setattr(ai, 'structured', fake_plan)
    live = client.post('/api/learning/study-plan', json={'term': '2027 Semester 1'}).json()
    assert live['mode'] == 'live_ai'
    serialized = json.dumps(captured)
    assert 'Alex Morgan' not in serialized
    assert 'S1001' not in serialized
    assert 'student@gcu.example' not in serialized


def test_maintenance_eco_insights_and_equipment_risk(client):
    login(client)
    client.post('/api/facilities/faults', json={'room_id': 3, 'description': 'Second projector fault', 'category': 'it', 'priority': 'high'})
    login(client, 'maintenance')
    res = client.get('/api/maintenance').json()
    insights = res['energy_insights']
    assert insights['baseline_kwh'] > insights['eco_kwh']
    assert insights['estimated_saving_pct'] > 0
    assert all('eco_kwh' in pt and 'anomaly' in pt for pt in res['energy'])
    risk_rooms = res['equipment_risk']['rooms']
    assert len(risk_rooms) >= 1
    assert risk_rooms[0]['room_id'] == 3
    assert risk_rooms[0]['risk_score'] >= 50


def test_learning_roadmap_and_downstream_blocking(client):
    login(client)
    data = client.get('/api/learning').json()
    roadmap = data['roadmap']
    assert len(roadmap) == 4
    stage_codes = [{c['code'] for c in stage['courses']} for stage in roadmap]
    assert 'CS101' in stage_codes[0]  # Completed
    assert 'CS102' in stage_codes[1] and 'MA101' in stage_codes[1]  # Ready / Retake
    assert 'CS202' in stage_codes[2] and 'ST201' in stage_codes[2]  # Unlocks Next
    assert 'CS301' in stage_codes[3]  # Advanced Track

    by_code = {c['course_code']: c for c in data['risk_profile']['courses']}
    assert any('ST201' in b for b in by_code['MA101']['blocks'])

    plan = client.post('/api/learning/study-plan', json={'term': '2027 Semester 1'}).json()
    payload_str = json.dumps(plan['pseudonymised_payload'])
    assert 'Alex Morgan' not in payload_str
    assert 'S1001' not in payload_str
    assert 'student@gcu.example' not in payload_str


def test_learning_assessment_breakdown_and_tf_hurdle(client):
    login(client)
    data = client.get('/api/learning').json()
    by_code = {c['course_code']: c for c in data['risk_profile']['courses']}

    # MA101 (Week 7 Quiz 45%, 68% attendance): 9.0/20 pts banked, 80% remaining, needs 41.0/80 + overdue Moodle labs
    ma = by_code['MA101']
    assert ma['completed_weight'] == 20
    assert ma['remaining_weight'] == 80
    assert ma['earned_so_far'] == 9.0
    assert ma['remaining_points_needed'] == 41.0
    assert ma['labs_missing'] >= 2
    assert ma['tf_risk'] == 'high'
    assert len(ma['assessments']) == 4
    assert ma['assessments'][2]['score_display'] == 'In Progress'

    # PM101 (Week 7 Quiz 65%, 83% attendance): 13.0/20 pts banked, needs 37.0/80 pts, 1 overdue lab
    pm = by_code['PM101']
    assert pm['earned_so_far'] == 13.0
    assert pm['remaining_points_needed'] == 37.0
    assert pm['labs_missing'] == 1

    # CS101 (Week 7 Quiz 78%, 90% attendance): 15.6/20 pts banked, 8/8 labs submitted, clear of TF risk
    cs = by_code['CS101']
    assert cs['earned_so_far'] == 15.6
    assert cs['remaining_points_needed'] == 34.4
    assert cs['labs_submitted'] == 8
    assert cs['labs_missing'] == 0
    assert cs['tf_risk'] == 'clear'

    # Academic policies included
    assert '40%' in data['academic_policies']['tf_policy']
    assert '5%' in data['academic_policies']['late_penalty']


def test_learning_degree_curriculum_audit_single_and_dual(client):
    # Alex Morgan (S1001) is institutionally enrolled in AI Dual Degree (3 Years)
    login(client, 'student')
    assert client.put('/api/learning/preferences', json={'interest': 'management', 'goal': 'SE electives'}).status_code == 200
    alex = client.get('/api/learning').json()['degree_audit']
    assert alex['major_key'] == 'ai'
    assert alex['degree_mode'] == 'dual'
    assert len(alex['dual_requirements']) == 3
    assert alex['graduation_status'] == 'delay_risk'
    assert 'MA101' in alex['core_at_risk']
    assert any('ST201' in b for b in alex['blocked_core_courses'])

    # Jamie Chen (S1002) is institutionally enrolled in Computer Science Single Degree (2 Years)
    login(client, 'student2')
    jamie = client.get('/api/learning').json()['degree_audit']
    assert jamie['major_key'] == 'computing'
    assert jamie['degree_mode'] == 'single'
    assert jamie['dual_requirements'] == []
    assert jamie['graduation_status'] == 'on_track'
    assert jamie['core_at_risk'] == []


def test_learning_rich_ai_study_advisor(client):
    login(client, 'student')
    res = client.post(
        '/api/learning/study-plan',
        json={'term': '2027 Semester 1', 'weekly_hours': 18, 'strategy': 'pass_rescue'},
    ).json()
    assert res['weekly_hours'] == 18
    assert res['strategy'] == 'pass_rescue'
    assert len(res['priority_diagnosis']) >= 2
    assert len(res['course_strategies']) == 3
    assert abs(sum(s['allocated_hours'] for s in res['course_strategies']) - 18.0) < 0.01
    assert res['course_strategies'][0]['course_code'] == 'MA101'
    assert res['course_strategies'][0]['priority'] == 'urgent'
    assert all(t.get('deliverable') and t.get('category') for t in res['weekly_tasks'])
    assert res['milestone_check']
    payload_str = json.dumps(res['pseudonymised_payload'])
    assert 'Alex Morgan' not in payload_str and 'S1001' not in payload_str


def test_learning_timetable_and_conflict_free_ai_guard(client, monkeypatch):
    login(client, 'student')
    tt = client.get('/api/learning').json()['timetable']
    occupied = {(c['day'], c['period']) for c in tt['fixed_classes']}
    assert ('Mon', 'evening') in occupied  # MA101 Lecture + Tutorial
    assert ('Tue', 'evening') in occupied  # GC101 Dual-Degree Core

    # Simulate an AI that tries to schedule colliding slots -> backend guardrail must stagger them into free windows
    async def colliding_ai(system, payload, model):
        return model.model_validate({
            'summary': 'Test colliding slots get staggered automatically.',
            'focus_courses': ['MA101', 'PM101', 'CS101'],
            'weekly_tasks': [
                {'day': 'Mon', 'period': 'evening', 'day_slot': 'Mon 19:00-20:30', 'course': 'MA101', 'category': 'tf_rescue', 'task': 'Clear overdue labs 1-2.', 'deliverable': 'Upload labs', 'duration_mins': 90},
                {'day': 'Tue', 'period': 'evening', 'day_slot': 'Tue 19:00-20:30', 'course': 'PM101', 'category': 'project', 'task': 'Draft project plan.', 'deliverable': 'Plan doc', 'duration_mins': 90},
                {'day': 'Wed', 'period': 'morning', 'day_slot': 'Wed 10:30-11:30', 'course': 'CS101', 'category': 'review', 'task': 'Review lecture notes.', 'deliverable': 'Summary', 'duration_mins': 60},
            ],
        })

    monkeypatch.setattr(ai, 'structured', colliding_ai)
    res = client.post('/api/learning/study-plan', json={'term': '2027 Semester 1', 'weekly_hours': 15}).json()
    assert res['mode'] == 'live_ai'
    assert res['conflict_free_verified'] is True
    slots = [(t['day'], t['period']) for t in res['weekly_tasks']]
    assert len(set(slots)) == len(slots)  # No duplicate study slots
    assert all(slot not in occupied for slot in slots)  # Zero fixed-class collisions


def test_notifications_mark_all_read(client):
    login(client, 'student')
    aid = draft(client)
    assert client.post('/api/reviews', json={'application_id': aid}).status_code == 200
    assert client.post(f'/api/applications/{aid}/submit').status_code == 200
    login(client, 'admin')
    assert client.patch(f'/api/applications/{aid}/decision', json={'status': 'returned', 'note': 'Fix ID'}).status_code == 200
    login(client, 'student')
    assert client.get('/api/applications').json()['unread'] >= 1
    res = client.post('/api/applications/notifications/read-all')
    assert res.status_code == 200 and res.json()['cleared'] >= 1
    assert client.get('/api/applications').json()['unread'] == 0


def test_overview_returns_actionable_badges_by_role(client):
    # Student: learning early warning badge with reason + how_to_clear
    login(client, 'student')
    st = client.get('/api/overview').json()
    assert 'learning' in st['badges']
    assert st['badges']['learning']['count'] >= 1
    assert 'MA101' in st['badges']['learning']['title']
    assert st['badges']['learning']['how_to_clear']
    assert st['badges']['learning']['dismissible'] is True

    # Admin: pending applications badge + active repairs badge
    login(client, 'admin')
    ad = client.get('/api/overview').json()
    assert 'applications' in ad['badges']
    assert ad['badges']['applications']['kind'] == 'queue'
    assert ad['badges']['applications']['how_to_clear']

    # Maintenance: open tickets badge
    login(client, 'maintenance')
    mt = client.get('/api/overview').json()
    assert 'maintenance' in mt['badges']
    assert mt['badges']['maintenance']['count'] >= 1
    assert mt['badges']['maintenance']['how_to_clear']
