"""Reproducible end-to-end benchmark across all 5 SmartCampus AI pathways.

Uses an isolated temporary SQLite database so local demo data is untouched.
Reads DEEPSEEK_API_KEY / DEEPSEEK_MODEL from .env when present; transparently
reports live_ai vs fallback modes and latency per test case. Never prints API keys.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding='utf-8').splitlines():
        line = raw.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def login(client, username: str = 'student') -> None:
    res = client.post('/api/auth/login', json={'username': username, 'password': 'Campus2026!'})
    assert res.status_code == 200, f'Login failed for {username}: {res.text}'


def run_benchmark() -> dict:
    load_dotenv(ROOT / '.env')
    tmp_dir = Path(tempfile.mkdtemp(prefix='smartcampus_eval_'))
    os.environ['SMARTCAMPUS_DB'] = str(tmp_dir / 'bench.sqlite')

    from fastapi.testclient import TestClient
    from app import ai
    from app.main import app

    results = []

    def record(case_id: str, module: str, scenario: str, fn):
        t0 = time.perf_counter()
        outcome = fn()
        ms = round((time.perf_counter() - t0) * 1000)
        entry = {'id': case_id, 'module': module, 'scenario': scenario, 'latency_ms': ms, **outcome}
        results.append(entry)
        status = 'PASS' if entry['passed'] else 'FAIL'
        print(f"[{status}] {case_id} ({module}) · mode={entry['mode']} · {ms}ms · {entry['detail']}")

    try:
        with TestClient(app) as client:
            login(client, 'student')

            # 1-3: M1.1 Grounded Study Assistant (RAG + Out-of-scope Refusal)
            def rag_cs202():
                r = client.post('/api/assistant', json={'question': 'What are the prerequisites for CS202?'}).json()
                has_k02 = any(s['id'] == 'K02' for s in r['sources'])
                cited = '[K02]' in r['answer']
                ok = has_k02 and (cited if r['mode'] == 'live_ai' else True)
                return {'mode': r['mode'], 'passed': ok, 'detail': f"sources={[s['id'] for s in r['sources']]}, cited_K02={cited}"}

            def rag_lab_booking():
                r = client.post('/api/assistant', json={'question': 'How long can I reserve a computing lab and can bookings overlap?'}).json()
                has_k06 = any(s['id'] == 'K06' for s in r['sources'])
                has_link = any(l['page'] == 'facilities' for l in r['links'])
                cited = '[K06]' in r['answer']
                ok = has_k06 and has_link and (cited if r['mode'] == 'live_ai' else True)
                return {'mode': r['mode'], 'passed': ok, 'detail': f"sources={[s['id'] for s in r['sources']]}, link_facilities={has_link}, cited_K06={cited}"}

            def rag_privacy():
                r = client.post('/api/assistant', json={'question': 'How does SmartCampus handle AI privacy and local file extraction?'}).json()
                has_k15 = any(s['id'] == 'K15' for s in r['sources'])
                cited = '[K15]' in r['answer']
                ok = has_k15 and (cited if r['mode'] == 'live_ai' else True)
                return {'mode': r['mode'], 'passed': ok, 'detail': f"sources={[s['id'] for s in r['sources']]}, cited_K15={cited}"}

            def rag_out_of_scope():
                r = client.post('/api/assistant', json={'question': 'Who won the 2026 FIFA World Cup final?'}).json()
                ok = r['mode'] == 'no_evidence' and len(r['sources']) == 0
                return {'mode': r['mode'], 'passed': ok, 'detail': 'Correctly refused out-of-scope query without hallucinating'}

            record('A1', 'M1.1 Assistant', 'Prerequisite query (CS202)', rag_cs202)
            record('A2', 'M1.1 Assistant', 'Synonym retrieval + cross-module link (lab booking)', rag_lab_booking)
            record('A3', 'M1.1 Assistant', 'AI privacy & local extraction policy', rag_privacy)
            record('A4', 'M1.1 Assistant', 'Out-of-scope hallucination refusal', rag_out_of_scope)

            # 4-5: M1.2 Pseudonymised AI Weekly Study Advisor (Zero PII + Zero Class Conflicts)
            def study_plan_rescue():
                r = client.post('/api/learning/study-plan', json={'term': '2027 Semester 1', 'weekly_hours': 15, 'strategy': 'pass_rescue'}).json()
                payload_str = json.dumps(r['pseudonymised_payload'])
                zero_pii = all(tok not in payload_str for tok in ['Alex Morgan', 'S1001', 'student@gcu.example'])
                occupied = {(c['day'], c['period']) for c in r['timetable']['fixed_classes']}
                slots = [(t['day'], t['period']) for t in r['weekly_tasks']]
                no_conflict = r.get('conflict_free_verified') is True and all(s not in occupied for s in slots)
                has_rich = len(r.get('course_strategies', [])) == 3 and len(r.get('weekly_tasks', [])) >= 5
                ok = zero_pii and no_conflict and has_rich
                return {'mode': r['mode'], 'passed': ok, 'detail': f"zero_pii={zero_pii}, no_class_conflict={no_conflict}, tasks={len(r['weekly_tasks'])}"}

            def study_plan_intensive():
                r = client.post('/api/learning/study-plan', json={'term': '2027 Semester 1', 'weekly_hours': 18, 'strategy': 'balanced'}).json()
                payload_str = json.dumps(r['pseudonymised_payload'])
                zero_pii = all(tok not in payload_str for tok in ['Alex Morgan', 'S1001', 'student@gcu.example'])
                hrs_sum = round(sum(s['allocated_hours'] for s in r.get('course_strategies', [])), 1)
                ok = zero_pii and r.get('conflict_free_verified') is True and abs(hrs_sum - 18.0) <= 0.5
                return {'mode': r['mode'], 'passed': ok, 'detail': f"zero_pii={zero_pii}, allocated_hrs={hrs_sum}/18, conflict_free={r.get('conflict_free_verified')}"}

            record('L1', 'M1.2 Learning AI', '15h Pass-Rescue study plan (Zero PII + Zero Conflict)', study_plan_rescue)
            record('L2', 'M1.2 Learning AI', '18h Balanced study plan (Hour budget alignment)', study_plan_intensive)

            # 6-7: M2.2 Fault Classification
            def fault_hvac():
                r = client.post('/api/maintenance/classify', json={'description': 'Air conditioning in Seminar Room 1 is blowing warm air and leaking water onto the podium.'}).json()
                sug = r.get('suggestion') or r
                ok = sug.get('category') == 'hvac' and sug.get('priority') in ('high', 'normal')
                return {'mode': r['mode'], 'passed': ok, 'detail': f"category={sug.get('category')}, priority={sug.get('priority')}"}

            def fault_it():
                r = client.post('/api/maintenance/classify', json={'description': 'Projector in Computing Lab 1 displays no HDMI signal before lecture.'}).json()
                sug = r.get('suggestion') or r
                ok = sug.get('category') == 'it' and sug.get('priority') in ('high', 'normal')
                return {'mode': r['mode'], 'passed': ok, 'detail': f"category={sug.get('category')}, priority={sug.get('priority')}"}

            record('F1', 'M2.2 Fault AI', 'HVAC warm air + water leak classification', fault_hvac)
            record('F2', 'M2.2 Fault AI', 'IT projector HDMI failure classification', fault_it)

            # 8-12: M3.1 Document Extraction + Evidence-Checked Pre-review
            sample_dir = ROOT / 'deliverables' / 'sample-materials'

            def upload_and_extract():
                pdf_path = sample_dir / 'demo-transcript-conflict.pdf'
                up = client.post('/api/reviews/upload', files={'file': (pdf_path.name, pdf_path.read_bytes())})
                assert up.status_code == 200
                text = up.json()['text']
                ext = client.post('/api/reviews/extract', json={'text': text}).json()
                found_fields = {c['field']: c['value'] for c in ext['candidates']}
                ok = found_fields.get('student_id') == 'S9999' and 'Alex Morgan' in found_fields.get('full_name', '')
                return {'mode': ext['mode'], 'passed': ok, 'detail': f"extracted_fields={list(found_fields.keys())}, sid={found_fields.get('student_id')}"}

            def reject_scan_pdf():
                scan_path = sample_dir / 'demo-invalid-scan-rejected.pdf'
                up = client.post('/api/reviews/upload', files={'file': (scan_path.name, scan_path.read_bytes())})
                ok = up.status_code == 422
                return {'mode': 'local_guard', 'passed': ok, 'detail': f"HTTP {up.status_code} ({up.json().get('detail', '')})"}

            def prereview_transcript_conflict():
                material = (sample_dir / 'demo-transcript-conflict.txt').read_text(encoding='utf-8')
                aid = client.post('/api/applications', json={
                    'kind': 'transcript',
                    'fields': {
                        'student_id': 'S1001',
                        'full_name': 'Alex Morgan',
                        'email': 'student@gcu.example',
                        'purpose': 'Summer internship application at GlobalConnect AI Lab',
                    },
                    'material': material,
                }).json()['id']
                rev = client.post('/api/reviews', json={'application_id': aid}).json()
                caught_id = any('S9999' in i for i in rev['issues'])
                no_false_cert = not any('certificate_type' in str(c).lower() for c in rev['checks'])
                ok = caught_id and no_false_cert
                return {'mode': rev['mode'], 'passed': ok, 'detail': f"issues={len(rev['issues'])}, caught_S9999={caught_id}, checks={len(rev['checks'])}"}

            def prereview_transcript_clean():
                material = (sample_dir / 'demo-transcript-clean.txt').read_text(encoding='utf-8')
                aid = client.post('/api/applications', json={
                    'kind': 'transcript',
                    'fields': {
                        'student_id': 'S1001',
                        'full_name': 'Alex Morgan',
                        'email': 'student@gcu.example',
                        'purpose': 'Summer internship application at GlobalConnect AI Lab',
                    },
                    'material': material,
                }).json()['id']
                rev = client.post('/api/reviews', json={'application_id': aid}).json()
                ok = len(rev['issues']) == 0
                return {'mode': rev['mode'], 'passed': ok, 'detail': f"issues={len(rev['issues'])}, checks={len(rev['checks'])}"}

            def prereview_certificate_clean():
                material = (sample_dir / 'demo-certificate-clean.txt').read_text(encoding='utf-8')
                aid = client.post('/api/applications', json={
                    'kind': 'certificate',
                    'fields': {
                        'student_id': 'S1001',
                        'full_name': 'Alex Morgan',
                        'email': 'student@gcu.example',
                        'certificate_type': 'Enrolment Verification Letter',
                        'addressed_to': 'Department of Home Affairs',
                        'purpose': 'Student visa renewal and full-time enrolment verification',
                    },
                    'material': material,
                }).json()['id']
                rev = client.post('/api/reviews', json={'application_id': aid}).json()
                ok = len(rev['issues']) == 0
                return {'mode': rev['mode'], 'passed': ok, 'detail': f"issues={len(rev['issues'])}, checks={len(rev['checks'])}"}

            record('R1', 'M3.1 Extract AI', 'Local PDF extraction + AI field candidates (S9999)', upload_and_extract)
            record('R2', 'M3.1 File Guard', 'Scan-only PDF safely rejected (HTTP 422)', reject_scan_pdf)
            record('R3', 'M3.1 Pre-review AI', 'Transcript ID conflict caught (S9999 vs S1001)', prereview_transcript_conflict)
            record('R4', 'M3.1 Pre-review AI', 'Clean transcript passes with 0 issues', prereview_transcript_clean)
            record('R5', 'M3.1 Pre-review AI', 'Clean enrolment certificate passes with 0 issues', prereview_certificate_clean)

            summary = {
                'ai_configured': ai.is_configured(),
                'ai_model': ai.model_name() if ai.is_configured() else None,
                'total_cases': len(results),
                'passed_cases': sum(1 for r in results if r['passed']),
                'live_ai_cases': sum(1 for r in results if r['mode'] == 'live_ai'),
                'guardrail_cases': sum(1 for r in results if r['mode'] in ('no_evidence', 'local_guard')),
                'avg_live_ai_latency_ms': round(
                    sum(r['latency_ms'] for r in results if r['mode'] == 'live_ai')
                    / max(1, sum(1 for r in results if r['mode'] == 'live_ai'))
                ),
                'results': results,
            }
            print('\n=== SUMMARY ===')
            print(json.dumps({k: v for k, v in summary.items() if k != 'results'}, indent=2))
            return summary
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == '__main__':
    data = run_benchmark()
    out_path = ROOT / 'deliverables' / 'final-presentation-handoff' / 'benchmark-results.json'
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding='utf-8')
    print(f'Saved results to {out_path}')
