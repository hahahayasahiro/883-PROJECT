# SmartCampus — 7-Minute Live Demonstration Script (Group 10)

> **Presentation Slot**: **3 Dec. 2026 (Tutorial · Group 10 is #14 in line)**  
> **Time Split**: 3 min PPT + **7 min Live System Demo** (`0:00` to `7:00` sharp — keep a phone timer visible!)  
> **Local Server URL**: `http://127.0.0.1:8000`

---

## Pre-Stage 2-Minute Setup Checklist (Before Your Turn Begins)

1. **Start server**: Open PowerShell inside `smartcampus/` and run `.\start.cmd` (or `.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000`).
2. **Verify Live AI**: Open `http://127.0.0.1:8000` in Chrome/Edge at **100% zoom**, **turn OFF browser auto-translate** (present in original clean English!), sign in as `student` (`Alex Morgan`), and verify the top masthead pill displays green **`Live AI · deepseek-flash`**.
3. **Prepare Upload File**: Have Windows Explorer pointed to `deliverables/sample-materials/` (`demo-transcript-conflict.pdf` ready for Arc 3 — takes 2 seconds to select!).
4. **Optional Clean Reset (Day Before / Before Class)**: If you want a pristine fresh database before class, stop the server and run:
   ```powershell
   .\.venv\Scripts\python.exe manage.py --reset --yes
   ```
   *(Note: After reset, book 1 slot as `student2` on tomorrow's date `10:00–12:00` in `Computing Lab 1` so the Room Matrix immediately shows a `Booked` conflict slot!)*
5. **Demo Accounts Quick Card (All Password: `Campus2026!`, or use top-right 1-click switcher)**:
   - `student` — **Alex Morgan (`S1001`)** · Master of AI & Big Data (**Dual Degree, 3 Years** · At Risk on `MA101`)
   - `student2` — **Jamie Chen (`S1002`)** · Master of Computer Science (**Single Degree, 2 Years** · Good Standing)
   - `admin` — **Taylor Reed** · Administrative Staff (Service Portal Queue)
   - `maintenance` — **Sam Patel** · Maintenance Staff (Repair Queue & Eco-Schedule)

---

## Minute-by-Minute Live Demo Playbook (`7:00` Total)

### Arc 0 · Institutional SOLS Portal & Actionable Red-Badge Guide (`0:00–0:45` · 45s)
- **Screen**: `#home` (Signed in as **Alex Morgan · Student**)
- **Clicks**:
  1. Point briefly to the **Modernized SOLS interface**: top-right `Live AI · deepseek-flash` pill, 1-click Demo Role Switcher, 6 quick-action tiles, KPI cards, and `CampusMail & Action Inbox`.
  2. Click **`2 active badges · How to clear`** in the left sidebar (or click the red `1` pill) → opens the **Active Badges & Resolution Guide** modal.
  3. Close the modal (keep badges visible for Arc 1 & Arc 3!).
- **Talking Points (EN)**:
  > *"Here is SmartCampus running live on localhost. We styled it as a modernised university online services portal unifying all 3 subsystems. Notice the red badges on the left—clicking any badge opens our Actionable Resolution Guide showing exactly why each alert appeared and offering 1-click resolution across Student, Admin, and Maintenance roles."*

---

### Arc 1 · Subsystem 1: Intelligent Learning Support (`0:45–2:30` · 1m 45s)

#### Part 1A — Grounded RAG Study Assistant (`0:45–1:15` · 30s)
- **Clicks**:
  1. Open **`Study Assistant (AI)`** (`#assistant`).
  2. Click quick prompt or type: **`What are the prerequisites for CS202?`** → press Enter.
  3. Point to **`Live AI`** badge and click the **`[K02]`** citation chip → highlights the exact retrieved policy card.
  4. Type out-of-scope question: **`Who won the 2026 FIFA World Cup?`** → instant **`No evidence`** refusal (~30 ms, zero hallucination!).
- **Talking Points (EN)**:
  > *"First, M1.1 Study Assistant uses retrieval-augmented generation with DeepSeek. Every answer must cite verified campus policies—clicking `[K02]` expands the source excerpt. When asked an out-of-scope question like the World Cup, our guardrail refuses immediately with zero hallucination."*

#### Part 1B — Week 9 Early Warning, "TF Trap" & Conflict-Free AI Timetable (`1:15–2:30` · 1m 15s)
- **Clicks**:
  1. Open **`Learning Path & Risk`** (`#learning`).
  2. Point out Alex's **fixed Registrar enrolment**: `Master of AI & Big Data · Dual Degree (3 Years)` + **Week 9 / 12** reality (`20% graded · 80% remaining` — only Week 7 Quiz 20% has scores; Week 13 Group Project 30% & Final Exam 50% are ahead!).
  3. Scroll slightly to **`Remaining 80% "What-If" Pass Planner (MA101)`** and click **`Test TF Trap (80% + 35%)`**.
     - Point directly to the live equation: **`9/20 + 24/30 + 17.5/50 = 50.5 / 100`** → RED **`Technical Fail (TF)`**!
  4. Scroll to **`AI Study Advisor`**, keep `15 hrs (Standard)` + `Clear TF & Pass All`, click **`Generate AI Study Plan →`** (or show pre-generated timetable!).
     - Highlight **`Live AI`**, **`Privacy-Safe · No Name/ID Sent`** (briefly toggle `Privacy check` JSON!), **`Zero Class Conflicts ✓`**, and how AI study blocks slot ONLY into **Free windows** staggered around Alex's fixed `MA101`/`CS101`/`PM101`/`GC101` classes!
     - Tick 1 checkbox in the checklist → watch the Mon timetable card flip green (`✓ MA101`).
  5. *(Optional 10s contrast if ahead of pace)*: Switch top-right dropdown to **`Jamie Chen · Student`** → instantly flips to **`Master of CS · Single Degree (2 Years) · Normal`** with zero Dual-Degree milestones, then switch back to **`Alex Morgan`**.
- **Talking Points (EN)**:
  > *"In M1.2, we modelled authentic Week 9 university progression. Only the 20% Week 7 Quiz is graded, while 80% remains ahead. Watch our interactive Pass Planner: if Alex gets 80% on the Group Project and 35% on the Final Exam, the total hits 50.5/100—yet the system immediately flags Technical Fail because the Final Exam is below the 40% hurdle! Below that, Live DeepSeek builds a 15-hour weekly study plan using zero personal identifiers—you can inspect the exact anonymised JSON—and our backend conflict guard guarantees every AI study block fits into free windows around fixed campus classes."*

---

### Arc 2 · Subsystem 2: Smart Facilities & Sustainability (`2:30–4:15` · 1m 45s)

#### Part 2A — Room Matrix, Atomic 409 Conflict Guard & AI Fault Triage (`2:30–3:25` · 55s)
- **Clicks**:
  1. Open **`Room Matrix & Booking`** (`#facilities`).
  2. Click the dark teal **`Booked`** slot (`Computing Lab 1 · 10:00–12:00`) → opens **Conflict & Alternative Spaces Modal**.
  3. Click **`Test backend 409 conflict guard`** (confirms server-side atomic `BEGIN IMMEDIATE` rejection!), then click **`Book instead`** on an available alternative room (e.g. `Computing Lab 2`).
  4. Click **`Report a Fault`** tab → click **`Ask AI to classify fault`** (auto-fills Seminar Room 1 AC leak example → Live DeepSeek returns `hvac / high`) → click **`Apply suggestion`** → click **`Submit fault report`**.
- **Talking Points (EN)**:
  > *"Moving to Subsystem 2: M2.1 provides a live 8-by-6 Room Availability Matrix. Clicking an occupied slot lets us test our atomic SQLite `BEGIN IMMEDIATE` conflict guard—returning HTTP 409—and rebook an alternative lab in one click. On the Fault tab, Live AI triages an AC leak as high-priority HVAC before submitting to maintenance."*

#### Part 2B — Maintenance Lifecycle & Eco-Schedule Energy Insights (`3:25–4:15` · 50s)
- **Clicks**:
  1. Switch top-right dropdown to **`Sam Patel · Maintenance`**.
  2. Open **`Energy & Maintenance`** (`#maintenance`) → notice the slim red-badge resolution bar (`Show Open Tickets`).
  3. On the newly reported AC ticket, click **`Start repair →`** (watch sidebar red badge decrement live!), then click **`Mark completed ✓`**.
  4. Switch to **`Energy & Preventive Risk`** tab → toggle **`Eco-Schedule: ON / OFF`** to show low-occupancy standby waste anomalies (`14:00`, `16:00`) and estimated kWh savings alongside the **Preventive Maintenance Risk Watch**.
- **Talking Points (EN)**:
  > *"Switching instantly to Maintenance Staff Sam Patel: our AC ticket is already at the top of the queue. Starting and completing repairs updates the sidebar red badge in real time. On the Energy tab, toggling Eco-Schedule compares baseline load against standby savings during low-occupancy hours—transparently labelled as simulated campus data alongside equipment fault risk."*

---

### Arc 3 · Subsystem 3: Document Pre-review → Admin Approval Loop (`4:15–6:15` · 2m 00s)

#### Part 3A — Local PDF Extraction, Live AI Pre-review & 1-Click Quick Fix (`4:15–5:25` · 1m 10s)
- **Clicks**:
  1. Switch top-right dropdown back to **`Alex Morgan · Student`**.
  2. Open **`Document Pre-review (AI)`** (`#reviews`).
  3. Keep `Academic Transcript (Grades)` selected → click **`Import TXT / PDF`** and pick `deliverables/sample-materials/demo-transcript-conflict.pdf` (text extracted locally via `pypdf` without sending the raw file to AI!).
  4. Click **`Run AI Pre-review →`** → Live DeepSeek flags **`S9999` vs `S1001`** with exact quoted evidence and blocks careless submission.
  5. Click **`Fix S9999 → S1001 & Re-check`** → 1-click auto-correction creates immutable **Version 2**, re-runs AI pre-review, and turns **GREEN `Ready to Submit`**!
  6. Click **`Submit Application to Staff →`**.
- **Talking Points (EN)**:
  > *"Finally, Subsystem 3 closes the loop between students and administration. In M3.1, Alex uploads a real text-based PDF—extracted locally in Python; scan-only PDFs are safely rejected with HTTP 422. Live DeepSeek spots the `S9999` ID mismatch against Alex's `S1001` profile with exact quoted evidence. One click fixes the typo, records an immutable Version 2 diff, passes AI pre-review, and submits straight to staff."*

#### Part 3B — Staff Portal Decision & Live CampusMail Notification (`5:25–6:15` · 50s)
- **Clicks**:
  1. Switch top-right dropdown to **`Taylor Reed · Admin`**.
  2. Open **`Service Portal & Mail`** (`#applications`) → point to workload analytics bars, slim pending guide bar, and Alex's new application displaying the green inline **`AI Pre-review Passed (v2)`** pill!
  3. Click **`Approve ✓`** → confirm modal (watch admin sidebar badge decrement live!).
  4. Switch back to **`Alex Morgan · Student`** → open **`Service Portal & Mail`** → show the new **`Approved`** CampusMail notification and click **`Mark all read`** to clear the red badge cleanly!
- **Talking Points (EN)**:
  > *"As Admin Taylor Reed, the queue displays live approval analytics and an inline green `AI Pre-review Passed` badge—so staff verify faster while keeping final human authority. Approving updates the audit timeline and immediately notifies Alex, who can clear CampusMail in one click."*

---

### Wrap-Up & Transition to Q&A (`6:15–7:00` · 45s)
- **Screen**: Stay on clean `#home` or `#learning` (whichever looks strongest).
- **Closing Summary (EN)**:
  > *"To wrap up: SmartCampus connects all 6 modules across 3 roles with real SQLite persistence, strict CSP security, 49/49 passing automated tests, and 13/13 verified live DeepSeek cases—while strictly respecting privacy, zero-hallucination citations, and human-in-the-loop governance. Thank you—we welcome your questions!"*

---

## Emergency Plan B (If Classroom Wi-Fi / DeepSeek API Fails)

**Do NOT panic — turn it into a strength!** SmartCampus is engineered for graceful degradation:
1. If `Offline fallback` appears in the top masthead (or a call takes too long), simply state calmly:
   > *"Notice the header switched to `Offline fallback` because classroom network access to the LLM API is unavailable. By design, SmartCampus never crashes and never fabricates answers—every AI endpoint automatically degrades to deterministic retrieval (`retrieval_only`), rule-based pre-review (`rules_only`), or manual triage so core campus operations continue uninterrupted."*
2. All 6 workflows—citation excerpts, TF Trap simulator, conflict-free timetable, 409 booking guard, Eco-Schedule, local PDF extraction, rule-based `S9999` detection, and staff approval—work **100% locally offline**!
