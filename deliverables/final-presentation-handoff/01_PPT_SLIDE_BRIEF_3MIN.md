# SmartCampus — 3-Minute Final Presentation PPT Brief (Group 10)

> **Official Moodle Requirements (3 Dec. 2026 Tutorial · Group 10 is #14 in order)**
> - **Format**: **3 mins presentation + 7 mins live demonstration** (10 mins total — strict time control is graded!)
> - **Slide Submission Deadline**: Submit final slides to Moodle **by 13 Dec. 2026**
> - **Marking Criteria**: (1) Quality of oral delivery, (2) Quality of the project completed, (3) Time management, slides & overall polish
> - **Design Rule for 3 Minutes**: Keep to **7 content slides (+ 1 title slide = 8 slides max)**, **~20–25 seconds per slide**, **3–4 punchy bullets max per slide**, big readable screenshots from [`screenshots/`](./screenshots/).

---

## Visual Style Guide for PPT Designer

| Element | Recommendation (Matches SmartCampus Modernized SOLS UI) |
| --- | --- |
| **Aspect Ratio** | 16:9 widescreen (`1920×1080` or standard PowerPoint 16:9) |
| **Primary Navy / Charcoal** | `#1C232B` (masthead, cover header, dark accent bars) |
| **University Teal** | `#006D84` (primary headings, callouts, icons, KPI highlights) |
| **Alert Crimson** | `#C41230` (accent trim, Technical Fail / conflict callouts) |
| **Success Emerald** | `#1B8A62` (Live AI green pills, 49/49 tests, Eco-Schedule savings) |
| **Canvas Background** | `#F6F8FA` or crisp `#FFFFFF` with thin `#D8E2E8` card borders |
| **Typography** | Clean sans-serif (`Segoe UI` / `Calibri` / `Arial`); minimum **16 pt** body text, **28–34 pt** slide titles |

---

## Slide-by-Slide Content Blueprint (Total Spoken Time: `3:00`)

### Slide 1 — Cover Slide (`0:00–0:15` · 15s)
- **Title**: **SmartCampus: Unified AI-Powered University Services Platform**
- **Subtitle**: CSIT883 System Analysis & Project Management · Group 10 Final Presentation (3 Dec. 2026)
- **Footer**: GlobalConnect University (Fictional Prototype) · 3 Subsystems · 6 Connected Modules · 3 Roles · Live DeepSeek AI
- **Visual**: Clean hero crop of [`01_sols_home_dashboard.png`](./screenshots/01_sols_home_dashboard.png) on right half with dark `#1C232B` + `#C41230` trim on left.
- **Speaker Cue**: *"Good morning/afternoon everyone. We are Group 10 presenting SmartCampus—an integrated university online services platform built for CSIT883. We'll spend 3 minutes on architecture, roles, and innovations, followed by a 7-minute live demonstration."*

---

### Slide 2 — Problem Statement & Unified Architecture (`0:15–0:40` · 25s)
- **Title**: **Solving Campus Fragmentation with One Grounded AI Core**
- **Left Column (3 Campus Pain Points)**:
  - **Learning Silos**: Students miss early academic warnings (overdue labs, Technical Fail hurdles) and struggle to navigate degree prerequisites.
  - **Facility Friction**: Double-booked rooms, unstructured fault reports, and wasted energy in low-occupancy classrooms.
  - **Administrative Rework**: Applications submitted with ID/field mismatches bounce back and forth between students and staff.
- **Right Column (3-Tier Architecture Diagram)**:
  - **Presentation Layer**: Modernized SOLS institutional SPA (3 role workspaces + Actionable Red-Badge Guide, strict CSP, zero external CDNs).
  - **Application & AI Governance Layer**: FastAPI + 6 modular routers sharing **one server-side DeepSeek adapter** with strict schema validation & automatic deterministic fallback.
  - **Transactional Data Layer**: SQLite with versioned additive migrations (`schema_versions`) and `BEGIN IMMEDIATE` atomic locks.
- **Visual**: Clean 3-layer box diagram (or Mermaid diagram converted to PowerPoint shapes) + mini badge `Zero PII · Human-in-the-Loop`.

---

### Slide 3 — Team Job Distribution & PM Governance (`0:40–1:05` · 25s)
> *Directly satisfies Moodle required topic: "Project introduction (job distribution, brief descriptions of functions, etc.)"*
- **Title**: **Group 10 Job Distribution & Modular Git Workflow**
- **Clean 6-Row Table**:

| Team Member | Owned Module & Files | Core Responsibility |
| --- | --- | --- |
| **Rongkai Cheng** | M1.1 Study Assistant (`assistant.py/js`, `ai.py`) | Grounded RAG Q&A, citation checks & shared DeepSeek AI adapter |
| **Dequn Shang** | M1.2 Learning Path (`learning.py/js`) | Week 9 early warning, TF Pass Planner, degree audit & AI timetable |
| **Jun Yang** | M2.1 Facilities & Integration (`facilities.py/js`, `main.py`, `db.py`) | Live room matrix, atomic 409 conflict guard & main branch integration |
| **Lexi Shu** | M2.2 Maintenance & QA (`maintenance.py/js`) | Repair lifecycle, Eco-Schedule energy analytics, equipment risk & QA |
| **Zheyuan Huai** | M3.1 Pre-review & System Analysis (`reviews.py/js`) | System Analyst: requirements, scope control, AI pre-review & final handoff |
| **Shiran Yuan** | M3.2 Service Portal & UI (`applications.py/js`, shared CSS) | Staff queue, analytics, CampusMail notifications & SOLS design system |

- **Bottom Callout**: Isolated feature branches (`module/*`) → PR review → `main` integration on GitHub (`hahahayasahiro/883-PROJECT`).

---

### Slide 4 — Functional Overview: 3 Subsystems, 6 Connected Modules (`1:05–1:35` · 30s)
- **Title**: **End-to-End Coverage Across 3 Subsystems & 3 User Roles**
- **3 Side-by-Side Subsystem Cards**:
  1. **Subsystem 1 · Intelligent Learning Support (Student)**
     - **M1.1 Study Assistant**: Multi-turn RAG chat with clickable `[K01–K15]` citations & out-of-scope refusal.
     - **M1.2 Learning Path & Early Warning**: Week 9 standing (20% Quiz graded, 80% ahead), Technical Fail simulator, fixed Single/Dual degree audit, conflict-free AI weekly timetable.
  2. **Subsystem 2 · Campus Facilities & Sustainability (Student / Maintenance / Admin)**
     - **M2.1 Room Matrix & Booking**: Live 8×6 grid, 1-click booking modal, conflict alternatives & AI fault triage.
     - **M2.2 Energy & Maintenance**: 1-click repair workflow, expense logs, Eco-Schedule low-occupancy savings & preventive risk watch.
  3. **Subsystem 3 · Student Administrative Services (Student / Admin)**
     - **M3.1 Document Pre-review**: Local TXT/PDF extraction, AI field extraction, evidence-verified mismatch check & 1-click Quick Fix.
     - **M3.2 Service Portal & Mail**: Staff decision queue (`Approve / Return / Reject`), immutable version diffs, analytics & real-time notifications.
- **Visual**: 3 clean thumbnail screenshots across bottom (`03_ai_study_assistant_rag.png`, `08_facilities_room_matrix.png`, `10_document_prereview_ai.png`).

---

### Slide 5 — Innovation & Creativity Highlights (`1:35–2:10` · 35s)
> *Directly satisfies Moodle required topic: "Innovation/creativity of the project"*
- **Title**: **4 Standout Design & Engineering Innovations**
- **2×2 Innovation Grid with Crisp Visuals**:
  1. **Authentic University Early Warning + "TF Trap" Simulator**
     - Models real mid-semester mechanics (Week 7 Quiz 20%, Week 13 Project 30%, Final Exam 50% with **≥ 40% Technical Fail minimum** & mandatory weekly Moodle labs).
     - Interactive two-slider planner demonstrates `50.5 / 100` still triggering **Technical Fail** if Exam < 40%! (*Thumb*: [`05_learning_tf_trap_planner.png`](./screenshots/05_learning_tf_trap_planner.png))
  2. **Conflict-Free, Zero-PII AI Timetable Scheduler**
     - Slots Live DeepSeek study blocks strictly into **free windows staggered around fixed campus classes** (`Zero Class Conflicts ✓` server guard), with inspectable anonymised JSON proving zero student name/ID/email leaves the server. (*Thumb*: [`06_learning_ai_timetable.png`](./screenshots/06_learning_ai_timetable.png))
  3. **Evidence-Grounded, Zero-Hallucination AI Guardrails**
     - Every RAG reply must cite retrieved KB IDs; every pre-review warning must quote verbatim source evidence (normalized check); scan-only PDFs rejected cleanly (`HTTP 422`); automatic fallback if AI is offline.
  4. **Modernized SOLS UX + Actionable Red-Badge Guide**
     - Familiar university online-services shell upgraded with a 1-click **Active Badges & Resolution Guide** across Student, Admin, and Maintenance roles. (*Thumb*: [`02_badge_resolution_guide.png`](./screenshots/02_badge_resolution_guide.png))

---

### Slide 6 — Engineering Quality, AI Benchmark & Honest Scope (`2:10–2:40` · 30s)
- **Title**: **Verified Quality: 49 Automated Tests & 13/13 Live DeepSeek Cases**
- **Top 4 Big KPI Callout Boxes** (from [`03_AI_BENCHMARK_AND_ENGINEERING_METRICS.md`](./03_AI_BENCHMARK_AND_ENGINEERING_METRICS.md)):
  - **`49 / 49`** Automated Pytest Cases Passed (incl. concurrent booking threads & migration idempotency)
  - **`13 / 13`** Live DeepSeek AI Benchmark Passed (`deepseek-flash`, avg `4.0s` latency)
  - **`100%`** Guardrail Compliance (0 uncited answers, 0 PII leaked, 0 class overlaps, scan PDF → `422`)
  - **`0`** Console Errors · **`0`** CSP Violations · Mobile (`390px`) Ready
- **Bottom Box — Disciplined CSIT883 Scope Management (What We Built vs. Future Work)**:
  - **Delivered**: Full end-to-end persistence, role/ownership authorization, strict CSP, real PDF extraction, live DeepSeek + offline fallback.
  - **Honest Boundaries**: Synthetic GCU data, explainable heuristics (not black-box ML), simulated energy data; OCR, real IoT actuation & SMTP email explicitly scoped as Phase 2.

---

### Slide 7 — 7-Minute Live Demonstration Roadmap (`2:40–3:00` · 20s)
- **Title**: **Live Demonstration Plan (7 Minutes · 4 Connected Stories)**
- **Visual Horizontal Timeline (4 Numbered Steps)**:
  1. **0:00–0:45 · Portal & Red-Badge Guide**: Home CampusMail, 1-click role switcher & Actionable Badge Resolution Modal.
  2. **0:45–2:30 · Learning Support (M1.1 + M1.2)**: Live AI `[K02]` citations + out-of-scope refusal → Week 9 **TF Trap (`50.5 → TF`)** + Conflict-Free AI Timetable + Dual vs Single Degree contrast.
  3. **2:30–4:15 · Smart Facilities (M2.1 + M2.2)**: Room Matrix 409 conflict & alternative booking + AI fault triage → Maintenance live repair completion & Eco-Schedule energy savings.
  4. **4:15–6:15 · Document Pre-review → Staff Approval (M3.1 + M3.2)**: Upload real conflict PDF (`S9999`) → AI catches mismatch → 1-click Quick Fix → Submit → Admin approves → Student gets live CampusMail.
- **Speaker Cue**: *"Let's switch directly to our live running system at localhost:8000 to walk through all four end-to-end workflows!"*
