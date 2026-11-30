# SmartCampus — Professor Q&A Defense Sheet (Bilingual CN / EN)

> Prepared for CSIT883 Final Presentation (3 Dec. 2026) — Ready-to-use concise answers to the 10 toughest lecturer/tutor questions covering SAD, PM, AI guardrails, security, and honest scope.

---

### Q1. How does your system prevent AI hallucination or wrong academic/administrative decisions?
- **English Answer (30s)**:
  > *"We enforce three server-side guardrails. First, in M1.1 Study Assistant, every LLM response must cite retrieved campus knowledge IDs like `[K02]`; uncited replies automatically fall back to exact excerpts, and out-of-scope questions return `no_evidence`. Second, in M3.1 Pre-review, every AI finding must quote normalised verbatim text present in the applicant's material—fabricated findings are stripped server-side. Third, AI is strictly advisory: it can never approve an application, create a booking, or modify a draft without explicit user/staff confirmation."*
- **中文核心要点**：三层服务端硬守卫：① 问答无有效引用自动降级、超纲题直接拒答（`no_evidence`）；② 文档预审每条 AI 意见必须匹配原文证据否则服务端丢弃；③ AI 绝不越权审批、订房或改草稿（Human-in-the-loop）。

---

### Q2. What about student privacy when calling an external LLM API like DeepSeek?
- **English Answer (25s)**:
  > *"We apply data minimisation by design. Local TXT and text-PDF extraction happens completely in Python (`pypdf`) without calling AI. For M1.2 Study Advisor, only pseudonymised academic features—course codes, Week 7 quiz percentages, overdue lab counts, and free timetable slots—are sent; student name, student ID, and email are strictly stripped, and users can click 'Privacy check' to inspect the exact JSON sent. This is verified in our automated pytest suite."*
- **中文核心要点**：本地文件解析不调 AI；学业周计划仅传脱敏课程指标与空闲槽位，绝不发送姓名/学号/邮箱，页面可展开脱敏 JSON 自证，且有自动化单元测试兜底。

---

### Q3. How do you handle concurrent room bookings (two students clicking the same slot simultaneously)?
- **English Answer (20s)**:
  > *"Room creation and modification run inside an explicit SQLite `BEGIN IMMEDIATE` write transaction that acquires a reserved lock before checking overlapping active bookings. If two users submit simultaneously, the first commits with HTTP 200 and the second cleanly receives HTTP 409 Conflict along with alternative available spaces. We prove this with a multi-threaded `ThreadPoolExecutor` test in `pytest`."*
- **中文核心要点**：SQLite `BEGIN IMMEDIATE` 原子写锁确保并发预约必为一成一拒（`[200, 409]`），并自动推荐可用替代教室，已由多线程 `pytest` 验证。

---

### Q4. Why did you model Week 9 (20% Quiz graded, 80% remaining) and Technical Fail (TF) rules instead of a simple GPA average?
- **English Answer (25s)**:
  > *"Through domain analysis of real university assessment policies, we realised early warning only has value mid-semester while 80% of marks are still ahead. A student can score over 50% overall and still receive a Technical Fail if they fall below 40% in the Final Exam or miss mandatory weekly Moodle labs. Our two-slider Pass Planner and fixed Single/Dual degree audit make those hidden academic risks immediately visible."*
- **中文核心要点**：这是典型的系统分析（Domain Analysis）成果——真正有效的预警必须在第 9 周还有 80% 分数可挽回时发生，同时显性化期末 ≥ 40% TF 底线与每周 Moodle 实验必交门槛。

---

### Q5. Are your risk scores and Eco-Schedule energy charts using trained Machine Learning models or real IoT sensors?
- **English Answer (20s) — Crucial Academic Honesty**:
  > *"No—we label both transparently as explainable rule-based heuristics and deterministic simulated campus readings. For a 13-week CSIT883 project with synthetic data, transparent formulas (60% quiz + 40% attendance + TF checks, and low-occupancy standby waste rules) are more auditable and trustworthy than an overfitted toy ML model on fake data. Real IoT actuation and trained ML are explicitly scoped as Phase 2."*
- **中文核心要点**：诚实透明！明确说明是「可解释加权启发式规则 + 确定性模拟能耗」，在合成数据下比强行套黑盒玩具 ML 更可审计、更符合工程诚信；真实 IoT/ML 列入二期规划。

---

### Q6. What happens if the DeepSeek API key expires, times out, or classroom Wi-Fi disconnects?
- **English Answer (20s)**:
  > *"All 5 AI pathways go through one shared server-side adapter (`app/ai.py`) with a 30-second timeout and Pydantic schema validation. Any timeout, HTTP 401/500, or malformed JSON automatically degrades to deterministic offline modes—`retrieval_only`, `rules_only`, or `manual`—and the UI displays the exact mode transparently without ever crashing or returning canned fake AI answers."*
- **中文核心要点**：统一适配器 `app/ai.py` 具备 30 秒超时与 Pydantic 校验，任何断网/欠费/乱码都会无缝降级为离线确定性模式并在前端如实标注，核心业务 100% 离线可用。

---

### Q7. How did you manage scope, risks, and team collaboration across 6 members?
- **English Answer (25s)**:
  > *"Each member owned one vertical slice (one backend router + one frontend ES module) on a dedicated Git branch (`module/*`), with shared integration surfaces (`db.py`, `main.py`, `auth.py`, shared CSS) coordinated before merging into `main`. We used additive versioned SQLite migrations (`schema_versions`) so enhancements never broke existing data, and managed scope actively—deferring OCR, SMTP email, and public HTTPS while delivering 49/49 passing automated tests."*
- **中文核心要点**：6 人按垂直模块独立分支开发（`module/*`），共享接口协调合入 `main`；采用增量版本化数据库迁移保证平滑升级；主动控范围（不做 OCR/SMTP/IoT）换取高完成度与 49/49 测试绿灯。

---

### Q8. How did CSIT883 System Analysis & Design (SAD) techniques shape your implementation?
- **English Answer (25s)**:
  > *"Our Use Case and Activity models directly defined the role boundaries (`student`, `admin`, `maintenance`) and server-side state machines—for example, `draft → submitted → returned → revised (v2) → resubmitted → approved` in M3.1–M3.2, and `open → in_progress → completed` in M2.2 where illegal jumps (like `open → completed`) are rejected with HTTP 409. Domain modelling also drove our fixed student enrolment profiles and prerequisite blocking graph."*
- **中文核心要点**：直接挂钩 CSIT883 核心知识点——用例/活动图落地为服务端 RBAC 与严格状态机（如工单禁止 `open` 直接跳 `completed` 报 409、申请版本不可变留痕与退回重提），领域建模落地为固定学籍与先修依赖链。

---

### Q9. What security and quality controls are built into this web application?
- **English Answer (20s)**:
  > *"Passwords use salted PBKDF2-SHA256 (120,000 iterations), sessions use HttpOnly SameSite cookies with server-side expiry, mutating endpoints enforce Origin CSRF checks and server-side ownership checks (Student 2 gets HTTP 404/403 on Student 1's drafts, logs, and chats), and the app enforces a strict Content Security Policy (`style-src 'self'`, zero CDNs, zero inline styles)."*
- **中文核心要点**：加盐 PBKDF2 哈希、HttpOnly SameSite 会话、Origin CSRF 校验、严格服务端越权拦截（跨账号报 404/403）、严格 CSP（零内联样式、零外链 CDN）。

---

### Q10. Why does SmartCampus reject scanned PDFs instead of running OCR?
- **English Answer (15s)**:
  > *"Silent OCR failures on blurry scans introduce risky misreads in official transcript verification. Rather than failing silently, `app/documents.py` enforces strict boundaries—5 MB max, 20 pages max, UTF-8 TXT or text-layer PDF only—and rejects scan-only or encrypted PDFs cleanly with HTTP 422 and clear guidance, verified by 10 parametrized boundary tests."*
- **中文核心要点**：避免低质量扫描件 OCR 静默误读引发教务审批风险；后端严格把关 5MB / 20 页 / 纯文本层校验，扫描件与加密件直接返回 422 清晰提示，覆盖 10 项参数化边界测试。
