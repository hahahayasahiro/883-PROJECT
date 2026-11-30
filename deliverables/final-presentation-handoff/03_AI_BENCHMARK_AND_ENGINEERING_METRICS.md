# SmartCampus AI Benchmark & Engineering Verification Report

**Prepared for**: CSIT883 Group 10 Final Presentation (3 Dec. 2026) & Final Report  
**Test Date**: 30 Nov. 2026  
**Live LLM Model**: `deepseek-flash` via server-side adapter (`app/ai.py`)  
**Reproducible Scripts**:
- Automated unit & integration suite: `.\.venv\Scripts\python.exe -m pytest -q`
- Live 13-case AI benchmark (isolated temp DB, leaves demo data untouched): `.\.venv\Scripts\python.exe tools\eval-ai-benchmark.py`
- Raw machine-readable JSON: [`benchmark-results.json`](./benchmark-results.json)

---

## 1. Executive Summary Metrics (Ready for PPT Slide 6)

| Metric | Verified Result | Verification Method |
| --- | --- | --- |
| **Automated Backend & Security Tests** | **49 / 49 passed (100%)** | `pytest -q` (`test_workflows.py` + `test_enhancements.py`) |
| **Live DeepSeek AI End-to-End Cases** | **13 / 13 passed (100%)** | `tools/eval-ai-benchmark.py` (11 live LLM + 2 hard guardrails) |
| **Grounded RAG Citation Compliance** | **3 / 3 cited (`[K02]`, `[K06]`, `[K15]`)** | Live DeepSeek answers verified against KB IDs |
| **Out-of-Scope Hallucination Refusal** | **100% refused (`no_evidence`, 29 ms)** | World Cup query refused without LLM fabrication |
| **Zero-PII Study Plan Verification** | **100% clean (0 name / ID / email leaked)** | Server payload asserted + user-inspectable JSON drawer |
| **Conflict-Free AI Timetable Guardrail** | **100% zero class overlaps** | Deterministic `_ensure_conflict_free_tasks()` + unit test |
| **Atomic Booking Concurrency Guard** | **100% `[200, 409]` under parallel threads** | `BEGIN IMMEDIATE` + `ThreadPoolExecutor` test |
| **Strict Content Security Policy (CSP)** | **0 console errors · 0 CSP violations** | `style-src 'self'`, verified in Chromium desktop & 390px mobile |
| **Average Live DeepSeek Latency** | **4.02 s** (`2.1–2.5 s` Q&A / Fault, `3.3 s` Pre-review) | Live timing across all 11 `deepseek-flash` calls |

---

## 2. Live 13-Case AI Benchmark Breakdown

| Case | Module | Scenario | Mode | Latency | Verified Outcome |
| --- | --- | --- | --- | ---: | --- |
| **A1** | M1.1 Assistant | Prerequisite query (`CS202`) | `live_ai` | 2,075 ms | Retrieved `['K02', 'K03']`, cited `[K02]` |
| **A2** | M1.1 Assistant | Synonym retrieval + cross-module link (lab reserve) | `live_ai` | 2,502 ms | Retrieved `['K06']`, cited `[K06]`, linked `#facilities` |
| **A3** | M1.1 Assistant | AI privacy & local extraction policy | `live_ai` | 2,316 ms | Retrieved `['K15']`, cited `[K15]` |
| **A4** | M1.1 Assistant | Out-of-scope query (2026 FIFA World Cup) | `no_evidence` | 29 ms | Refused cleanly — zero hallucination |
| **L1** | M1.2 Learning AI | 15h Pass-Rescue study plan (Zero PII + Zero Conflict) | `live_ai` | 8,912 ms | `zero_pii=True`, `no_class_conflict=True`, 6 tasks |
| **L2** | M1.2 Learning AI | 18h Balanced study plan (Hour budget alignment) | `live_ai` | 9,682 ms | `zero_pii=True`, `allocated_hrs=18.0/18`, conflict-free |
| **F1** | M2.2 Fault AI | HVAC warm air + water leak classification | `live_ai` | 2,530 ms | `category=hvac`, `priority=high` |
| **F2** | M2.2 Fault AI | IT projector HDMI signal failure classification | `live_ai` | 2,437 ms | `category=it`, `priority=high` |
| **R1** | M3.1 Extract AI | Local PDF extraction + AI field candidates (`S9999`) | `live_ai` | 2,901 ms | Extracted `student_id=S9999` + 4 fields with evidence |
| **R2** | M3.1 File Guard | Scan-only PDF uploaded (no text layer) | `local_guard` | 10 ms | Safely rejected (`HTTP 422` — OCR unsupported) |
| **R3** | M3.1 Pre-review AI | Transcript ID mismatch (`S9999` vs `S1001`) | `live_ai` | 3,299 ms | Caught `S9999` conflict (2 issues, 6 checks) |
| **R4** | M3.1 Pre-review AI | Clean transcript matches applicant fields | `live_ai` | 3,295 ms | Passed cleanly (`0 issues`, 5 checks) |
| **R5** | M3.1 Pre-review AI | Clean enrolment certificate matches applicant fields | `live_ai` | 4,247 ms | Passed cleanly (`0 issues`, 6 checks) |

---

## 3. Honest Prototype Boundaries (Important for Academic Integrity & Q&A)

To maintain strict CSIT883 academic honesty, slides and presenters should explicitly note:
1. **Synthetic Data Only**: All accounts (`Alex Morgan S1001`, `Jamie Chen S1002`, `Taylor Reed`, `Sam Patel`), campus rules, timetables, and energy profiles belong to fictional GlobalConnect University (GCU).
2. **Explainable Heuristics, Not Black-Box ML**: Academic risk scoring (60% quiz + 40% attendance + Technical Fail hurdle checks), Eco-Schedule energy estimates, and preventive equipment risk scores are transparent, auditable heuristics — not trained machine learning models.
3. **Human-in-the-Loop AI Governance**: AI never auto-approves applications, never books rooms, never modifies user drafts without explicit confirmation, and automatically falls back to deterministic rules (`retrieval_only`, `rules_only`, `manual`) if the API key is absent or network fails.
4. **Declared Out-of-Scope Future Work**: Scanned-image OCR (intentionally rejected with `HTTP 422`), real IoT/HVAC hardware actuation, outbound SMTP email delivery, and production HTTPS/SSO deployment.
