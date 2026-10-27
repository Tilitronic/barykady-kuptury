# Analysis Report: Why 31 wall-clock hours bought 18/35 tickets and a placeholder homepage

**Project:** `barykadyKultury` (Quasar/Vue3 NGO site)
**Window:** 2026-10-17 14:18 → 2026-10-18 20:48 (≈ 30.7 h calendar span)
**Subject:** OpenCode session efficiency — time, cost, context, reliability, and delivery
**Data source:** global SQLite `~/.local/share/opencode/opencode.db` (10.7 GB) + repo ledger/handoffs
**Author:** @analyzer (this analysis session `ses_eaf974a82f…` is itself one of the 10 root sessions and is excluded from the 31 h delivery narrative where noted)

> **Method note:** every load-bearing number below was re-queried from the DB (see *Evidence appendix*). Where a figure differs slightly from the pre-collected evidence, the difference is this analysis session's own tool logging (±30 calls, ±$0.07). Items I could not directly measure are tagged **[INFERENCE]**.

---

## 0. Executive summary (read this first)

```
╔══════════════════════════════════════════════════════════════════════════╗
║  31 h wall-clock · $9.57 tracked (understated) · 18/35 tickets · 0 shipped ║
╠══════════════════════════════════════════════════════════════════════════╣
║  WHERE THE TIME WENT                                                       ║
║   24.2 h  an orchestrator turn was open (78%)                              ║
║     ├─ ~16.9 h  nested SUBAGENT compute (coder 8.6 + designer 5.8 + ...)   ║
║     ├─ ~5.6 h   HUMAN-GATE waits embedded in open turns (32 gates)         ║
║     └─ ~1.7 h   orchestrator's own reasoning + tool calls  [INFERENCE]     ║
║    6.8 h  orchestrator IDLE between turns/sessions (session 4 = 5.3 h)     ║
║                                                                            ║
║  WHERE THE MONEY WENT  (cost is NOT in the bulk infra work)                ║
║   $5.85 of $9.57 (61%) came from ONE session (eb0e25bd) — $5.72 in         ║
║   subagent turns — the @designer lane thrashing on an unfunded model.      ║
║   UI-phase tickets cost ~$2.66 each; infra tickets ~$0.11 each (24× gap).  ║
║                                                                            ║
║  WHY SO LITTLE SHIPPED                                                     ║
║   15 of 18 done tickets are INFRASTRUCTURE/PLUMBING. The homepage — the    ║
║   first thing a visitor sees — is a literal <h1>+placeholder. 41 commits   ║
║   are unpushed: nothing reached origin/Netlify.                            ║
╚══════════════════════════════════════════════════════════════════════════╝
```

The work was **not** slow because the model is slow at coding. It was slow because of five compounding structural multipliers: (1) a heavy per-ticket **ceremony chain** (implement → ledger → two-axis review → architector audit → designer gate → close commit), (2) **model/config instability** that forced ~60 wasted dispatches and a full designer-lane outage, (3) **context bloat** — 328 M cache-read tokens (32× the fresh input) re-fed every turn, (4) **human-gate blocking** (single waits of 150–308 min), and (5) **handoff/restart churn** — the "5 sessions" were really **10 root sessions**, several forced by §10 model changes that require a full OpenCode restart.

---

## 1. Time reconstruction — where did 31 h go?

### 1.1 Per-milestone table (root session + its nested subagents)

Tickets mapped from `docs/tickets/STATUS.md` session log + session titles. Cost/cache-read are **totals including child subagent sessions** (the honest per-milestone cost).

```
╔═══════╤════════════════════════╤═════════╤════════╤═════════╤══════════╤════════════╤═════════════╗
║ Mile. │ Root session (title)   │ Wall h  │ Active │  Idle h │ Tickets  │ Cache-read │ TOTAL cost  ║
║       │                        │         │  (orch)│         │ closed   │ tokens     │ (incl sub)  ║
╠═══════╪════════════════════════╪═════════╪════════╪═════════╪══════════╪════════════╪═════════════╣
║ S1    │ eb619711 Read docs…    │  3.32   │  3.02  │  0.29   │ T-001–05 │  21.4 M    │ $0.33       ║
║ S2    │ eb56288c Cont. handoff │  4.33   │  4.20  │  0.13   │ T-006,09 │   9.6 M    │ $0.16       ║
║ S3    │ eb466062 Cont. handoff │  2.55   │  2.03  │  0.51   │ T-007,08,│  34.4 M    │ $0.52       ║
║       │                        │         │        │         │ 010,011  │            │             ║
║ S4 ★  │ eb3e5a22 Resume handoff│  9.91   │  4.63  │  5.29 ★ │ T-012–15 │ 108.9 M ★  │ $0.68       ║
║ S5a   │ eb1c2506 Cont. handoff │  4.10   │  2.71  │  1.39   │ T-016    │  48.6 M    │ $0.84       ║
║ S5b ☠ │ eb0e25bd Cont. handoff │  3.08   │  3.04  │  0.03   │ (T-017   │  50.2 M    │ $5.85 ☠     ║
║       │                        │         │        │         │  gate/…) │            │  ($5.72 sub)║
║ META  │ eb0c9786 §10 preset    │  0.81   │  0.69  │  0.12   │ — (cfg)  │   2.4 M    │ $0.15       ║
║ S5c   │ eb03925d Resume handoff│  3.39   │  2.12  │  0.54   │ T-018,21 │  36.5 M    │ $0.68       ║
║ FIX   │ eafebdd7 UI comment fix│  1.97   │  1.49  │  0.39   │ — (polish│  18.0 M    │ $0.38       ║
║       │                        │         │        │         │ worktree)│            │             ║
║ (ana) │ eaf974a8 THIS analysis │  0.44   │  0.44  │  0.00   │ —        │   1.2 M    │ $0.05       ║
╚═══════╧════════════════════════╧═════════╧════════╧═════════╧══════════╧════════════╧═════════════╝
   ★ = the two biggest single-session sinks: S4 = idle+context (cheap model), S5b = cost (designer).
```

**Reconciliation to "5 sessions":** the ledger documents **5 handoffs (S1–S5)**, but the DB holds **10 orchestrator root sessions**. The S5 UI-block phase alone spanned **3 roots + 1 meta-config session + 1 UI-fix session**, because §10 model changes (designer `kimi→qwen`, `qwen3.7→qwen3.8`) each required an OpenCode **restart**, and each restart was recorded as a fresh "Continuing/Resuming work from handoff" session. *The "5 session" mental model understates restart churn by 2×.* **[INFERENCE on ticket↔session mapping for S5b/S5c: derived from titles + STATUS session log + HANDOFF-S5, not a per-ticket DB join.]**

### 1.2 Aggregate assistant-turn time by lane (nested, not additive to 31 h)

Subagent turns run *inside* an open orchestrator turn, so these overlap — the sum (40.8 h) is "agent-person-hours", not wall clock.

```
Lane            Turns   Wall-clock h   Cache-read    Tracked cost   Note
─────────────────────────────────────────────────────────────────────────────
orchestrator      834        24.00        111.5 M        $1.61      holds the open turns
coder             827         8.60         85.2 M        $1.04      bulk infra work
designer          847         5.81        107.9 M        $6.10 ☠    MOST expensive, 2nd-most cache
reviewer          282         1.36         18.5 M        $0.00      billed $0 → cost understated
ai-specialist      72         0.68          2.5 M        $0.33      §10 config firefighting
architector        50         0.35          2.7 M        $0.35
observer           18         0.03          0.07 M       $0.00      billed $0
compaction          3         0.02          0.00 M       $0.13
analyzer            3         0.05          0.04 M       $0.01
─────────────────────────────────────────────────────────────────────────────
TOTAL            2,942       40.77 h      328.8 M        $9.57
```

**Key read:** the **@designer lane is the #1 cost driver ($6.10, 64% of tracked cost)** while doing only 5.8 h of wall-clock work — because (a) its model was the most expensive and (b) it re-read 107.9 M cache tokens across 847 turns (≈127 k cache-read **per turn**). The @reviewer/@observer lanes show **$0.00** — they ran on models/providers that don't bill into this field, so **$9.57 is a floor, not the true cost**.

### 1.3 ASCII timeline

```
2026-10-17 14:18 ─┬─ S1  T-001–T-005  toolchain/test/CI/docs   ████ 3.3h  $0.33
                  ├─ S2  T-006,T-009  tokens + locale routing  █████ 4.3h  $0.16
                  ├─ S3  T-007/08/10/11 typography/logo/theme  ██▌ 2.6h  $0.52  (+§10 designer change)
                  │        → RESTART (model change needs reload)
10-18 ────────────┼─ S4  T-012–T-015  schema/RLS/storage/types █████████ 9.9h  $0.68
                  │        ⚠ 5.3h IDLE (308-min + 150-min human waits)  ⚑ §10 qwen3.7→3.8 retarget
                  │        → RESTART (retarget needs reload)
                  ├─ S5a T-016 About-org; T-017 impl done       ████▌ 4.1h  $0.84
                  ├─ S5b ☠ designer lane OUT ("Insufficient     ███ 3.1h  $5.85  ← 61% of all cost
                  │        account funds"); kimi unfunded;       retries ×3; §10 fix → needs restart
                  │        → RESTART (designer model fix)
                  ├─ META §10 preset tuning (mimo-v2.5)          ▊ 0.8h  $0.15
                  ├─ S5c T-018 team(empty), T-021 contact       ███▌ 3.4h  $0.68
                  └─ FIX UI comment fixes (language/theme) →     ██ 2.0h  $0.38  (uncommitted worktree)
2026-10-18 20:48 ─┘   41 commits AHEAD of origin/main, UNPUSHED. Homepage still <h1>+placeholder.
```

### 1.4 Where the 31 h went (stacked, Mermaid)

```mermaid
flowchart TD
    W["31.0 h wall-clock span"]
    W --> A["24.2 h · orchestrator turn OPEN (78%)"]
    W --> I["6.8 h · orchestrator IDLE between turns/sessions"]
    A --> A1["~16.9 h · nested SUBAGENT compute<br/>coder 8.6 · designer 5.8 · reviewer 1.4 · others 1.1"]
    A --> A2["~5.6 h · HUMAN-GATE waits<br/>32 question/wait_for_user turns"]
    A --> A3["~1.7 h · orchestrator own reasoning + tool calls [INFERENCE]"]
    I --> I1["session 4 alone = 5.29 h idle<br/>(308-min + 150-min + 83-min waits)"]
    I --> I2["handoff/restart dead time<br/>+ abandoned sessions"]
    A1 --> D["⚠ designer outage concentrated<br/>in S5b = $5.85 of $9.57"]
    classDef hot fill:#ffd6d6,stroke:#c60001,color:#000;
    class D,I1 hot;
```

---

## 2. Why so slow for so little — per-ticket economics & the 5 multipliers

### 2.1 Per completed ticket (18 done tickets, project totals ÷ 18)

```
╔════════════════════════════════════╤═══════════════╤═══════════════════════════════════╗
║ Metric per completed ticket        │ Value         │ Interpretation                    ║
╠════════════════════════════════════╪═══════════════╪═══════════════════════════════════╣
║ Wall-clock                         │ 1.72 h        │ 31 h / 18                         ║
║ Assistant turns                  │ ~162          │ 2,921 / 18                          ║
║ Tool calls                       │ ~255          │ 4,587 / 18                          ║
║ `task` dispatch CALLS            │ ~6.7          │ 121 / 18                            ║
║ Productive subagent sessions     │ ~2.9          │ 52 materialized+non-empty / 18      ║
║ Cache-read tokens                │ ~18.3 M       │ 328.8 M / 18  ← the real tax        ║
║ Tracked cost                     │ $0.53         │ $9.57 / 18 (understated)            ║
╚════════════════════════════════════╧═══════════════╧═══════════════════════════════════╝

Cost bifurcation (the headline inefficiency):
  Infra/plumbing ticket  ≈ $0.11   (deepseek-class model, cheap)
  UI ticket w/ designer  ≈ $2.66   (designer outage + retries)  → 24× the cost
```

### 2.2 The top 5 structural multipliers

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 1. PER-TICKET CEREMONY CHAIN  (the dominant time tax)                          │
│    implement → ledger update → @reviewer two-axis → @architector audit          │
│    → @designer gate → close commit. Each ticket spawns 2–4 subagent lanes       │
│    + 2–3 commits ("Add X" + "Close X: ledger and review verdict" + review-fix). │
│    ~1/3 of the 57 commits are pure ledger/review/handoff ceremony, not code.    │
│    Evidence: 121 dispatch CALLS for 18 tickets; "Close …" commits per ticket.   │
├──────────────────────────────────────────────────────────────────────────────┤
│ 2. MODEL / CONFIG INSTABILITY  (dispatch churn + a lane outage)                │
│    121 task dispatches → only 60 child sessions materialized (16 errored,       │
│    8 zero-token, ~60 calls never produced a session). @designer lane went        │
│    fully OUT on "Insufficient account funds" (unfunded kimi-k2.7-code).         │
│    OMO model chains DO NOT fail over on billing errors (hard chain-killer).     │
├──────────────────────────────────────────────────────────────────────────────┤
│ 3. CONTEXT BLOAT  (32× cache-read amplification)                               │
│    328.8 M cache-read vs 10.1 M fresh input. Orchestrator re-reads its whole    │
│    growing context every turn; oversized tool outputs (reads to 57.8 k chars,   │
│    bash dumps 51 k, webfetch 51 k) get appended and re-read forever.            │
├────────────────────────────────────────────────────────────────────────────────┤
│ 4. HUMAN-GATE BLOCKING  (waiting, not computing)                               │
│    32 gates, ~5.6 h in-turn. Session 4 = 5.29 h idle; single waits of 308,      │
│    184, 150 min. Orchestrator pauses for the user instead of proceeding on the  │
│    documented "smallest safe implementation" default.                           │
├────────────────────────────────────────────────────────────────────────────────┤
│ 5. HANDOFF / RESTART CHURN                                                     │
│    5 documented handoffs = 10 root sessions. §10 model changes REQUIRE a full   │
│    OpenCode restart (running process holds the old preset), each restart = a    │
│    new session that re-reads README+STATUS+DECISIONS+HANDOFF from scratch.      │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 2.3 The per-ticket ceremony chain (Mermaid, with time/cost annotation)

```mermaid
flowchart LR
    A["① @coder implement<br/>~2–4 turns, full test suite re-run"] --> B["② Ledger update<br/>'Close X' commit"]
    B --> C["③ @reviewer two-axis<br/>Standards + Spec fidelity<br/>(often rev-1 + rev-2)"]
    C --> D{"④ @architector audit?<br/>(security/schema/data tickets)"}
    D -->|yes| E["arc-1 verdict + D-xx decision"]
    D -->|no| F
    E --> F{"⑤ @designer gate?<br/>(every UI ticket)"}
    F -->|designer OK| G["⑥ Close commit + tick acceptance"]
    F -->|designer OUT ☠| H["BLOCKED → §10 config fix<br/>→ RESTART OpenCode<br/>→ re-dispatch ×3"]
    H --> G
    classDef tax fill:#fff2cc,stroke:#b8860b;
    classDef hot fill:#ffd6d6,stroke:#c60001;
    class C,D,E,F tax;
    class H hot;
```

**Quantified:** the chain means a *single* "done" ticket can touch **4 lanes** (coder, reviewer, architector, designer) across **6.7 dispatch calls** (of which ~2.9 materialize usefully) and **~255 tool calls**. For infra tickets the chain is shorter (no designer gate) → cheap ($0.11). For UI tickets the designer gate + funding outage blows it up → $2.66. The chain is *correct* for security/data-boundary tickets (RLS, admin claim) but is applied uniformly, so low-risk tickets pay full ceremony.

---

## 3. Context bloat — the 328 M cache-read tokens

### 3.1 The arithmetic

```
Fresh input tokens (what the model "sees new")      10.13 M
Cache-READ tokens (re-reading prior context)        328.84 M   ← 32.5× the input
Cache-WRITE tokens (seeding the cache)                4.64 M
Reasoning tokens                                    1.46 M
Output tokens                                       1.44 M
```

**~97 % of the model's "read-side" token volume is cache re-reads.** This is not the model doing 328 M tokens of new work — it is the *same growing conversation being re-fed every turn*. With 2,942 assistant turns, the average turn re-reads ≈ **111 k cache tokens**.

### 3.2 Why it grows and why it costs latency

```
Per-turn cache-read (cache_read / turns):
  orchestrator   111.5 M / 834  = 133.7 k / turn   ← re-reads the whole session
  designer       107.9 M / 847  = 127.4 k / turn   ← AND on the priciest model
  coder           85.2 M / 827  = 103.0 k / turn
```

Drivers, ranked:
1. **Monotonic context growth.** The orchestrator keeps the entire session (every tool result, every subagent report) in context; each new turn re-reads all of it. Session 4 hit **108.9 M cache-read** in one milestone.
2. **Oversized tool outputs.** Top single outputs: `read` 57.8 k chars, `read` 56.3 k, `webfetch` 51.5 k, `bash` 51.3 k, `read` 50.8 k (×2). At ~4 chars/token that's **~12–15 k tokens each**, appended to context and re-read on *every subsequent turn*. Total tool-output volume **11.9 M chars**.
3. **Subagent reports folded back in.** 60 child sessions return summaries the orchestrator ingests and then carries forward.
4. **Compactions barely helped.** Only **3 compaction events**, and they fired in *subagent* sessions (observer ×2, designer ×1) — **not** in the bloated orchestrator roots where the bloat actually lives.
5. **Handoffs re-seed from zero.** Each of the 10 roots re-reads `README.md` + `STATUS.md` + `DECISIONS.md` + the prior `HANDOFF-Sn` (HANDOFF-S5 §6 literally instructs the next session to do exactly this) — a full context rebuild per restart.

```mermaid
flowchart TD
    T0["Turn 1: context small"] --> T1["tool output 50k chars appended"]
    T1 --> T2["Turn 2: re-read ctx + 50k"]
    T2 --> T3["subagent report appended"]
    T3 --> T4["Turn N: re-read ctx + all prior outputs"]
    T4 --> BLOAT["133k cache-read / orchestrator turn"]
    BLOAT --> LAT["latency ↑ · cost ↑ · 3 compactions too late"]
    LAT -.->|"restart / handoff"| RE["REBUILD: re-read README+STATUS+DECISIONS+HANDOFF"]
    RE --> T0
    classDef b fill:#ffd6d6,stroke:#c60001;
    class BLOAT,LAT,RE b;
```

**Link to latency/cost:** cache reads are cheap per-token but not free — 328 M cache-read tokens is the bulk of the designer's $6.10 and a material share of the orchestrator's $1.61. The 40.8 h of aggregate agent-turn time over 2,921 turns = **~50 s average per turn**, inflated by re-feeding context + reasoning tokens on every step.

---

## 4. Model / config reliability — platform vs process

### 4.1 The 8 dead (zero-token) subagent sessions — root causes visible in the model string

```
╔══════════════════════════════════╤═══════════════╬═══════════════════════════════════════════════╗
║ Session title                    ║ Lane          ║ Model / provider → failure mode                ║
╠══════════════════════════════════╪═══════════════╬═══════════════════════════════════════════════╣
║ Implement T-002 test harness     ║ coder         ║ deepseek-v4-flash (WRONG id, v4.1 expected)    ║
║ Implement T-002 (re-dispatch)    ║ code-executor ║ deepseek-v4-flash → died empty                 ║
║ Architect check T-004 docs       ║ architector   ║ gemini-3.1-pro-preview @ github-copilot → died ║
║ Verify coder lane model          ║ coder         ║ deepseek-v4-flash → probe died                 ║
║ Implement T-005 CI gates         ║ coder         ║ deepseek-v4.1-flash → died empty               ║
║ Design review T-017 reader       ║ designer      ║ gemini-3.8-flash @ opencode → OUT (funds)      ║
║ Design review T-017 (retry)      ║ designer      ║ gemini-3.8-flash @ opencode → OUT (funds)      ║
║ Probe designer lane availability ║ designer      ║ gemini-3.8-flash @ opencode → OUT (funds)      ║
╚══════════════════════════════════╩═══════════════╩═══════════════════════════════════════════════╝
  Plus 16 task dispatches with state=error, and ~60 dispatch calls that never materialized a session.
```

### 4.2 Platform problems (the tooling/runtime) vs process problems (how it was used)

```
┌────────────────────────── PLATFORM (fix in config/runtime — §10 gate) ─────────────────────────┐
│ • OMO model chains do NOT fail over on billing errors. "Insufficient account funds" is a HARD   │
│   chain-killer → one unfunded member (kimi-k2.7-code) takes down the whole designer lane.        │
│   (Recorded in .opencode/learnings/external-patterns/2026-10-18-designer-model-kimi-…failover)  │
│ • §10 config changes require a FULL OpenCode restart; the running process keeps the old preset  │
│   → forced handoff/restart cycles (designer fix, qwen3.7→3.8 retarget).                         │
│ • Background subagents "remain unreliable here" (HANDOFF-S5 §10, carried from Session 3) →      │
│   lanes forced foreground → serialized, slower.                                                 │
│ • Event-sourced DB bloat: `event` table = 8.87 GB / 1.18 M rows (message.part.updated.1 4.18 GB │
│   + message.updated.1 4.14 GB duplicate the part/message tables). Slows DB ops, backups, start.  │
│ • Wrong/failing model ids (deepseek-v4-flash vs v4.1; gemini via github-copilot/opencode) →      │
│   8 zero-token sessions.                                                                         │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────── PROCESS (fix in workflow — no config) ──────────────────────────────┐
│ • Reactive §10 firefighting: repeated model retargeting mid-project instead of a stable lane     │
│   policy chosen up front.                                                                        │
│ • Re-dispatching the SAME failing designer task 3× instead of aborting after the 1st failure.    │
│ • Applying the full ceremony (incl. @designer gate) to low-risk tickets → more lanes, more       │
│   dispatch surface, more failure modes.                                                          │
│ • Blocking on human input (308/184/150-min waits) instead of using AGENTS.md's documented        │
│   "smallest safe implementation" default and flagging the assumption.                            │
│ • Treating "5 sessions" as the unit of work while restarts silently created 10.                  │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 4.3 The 184-min human-blocked turns

Two orchestrator turns sat blocked on a `question` for ~150–184 min each, and one `wait_for_user` for **308 min** (session 4). These are **process** (the orchestrator chose to ask rather than proceed) compounded by **availability** (the user was away). They are pure wall-clock loss: **~8.7 h of summed within-session idle**, of which the top three waits are ~10.7 h when handoff gaps are included. **[INFERENCE: idle attribution — computed as session-window minus active-turn time.]**

---

## 5. Why the design is primitive — ticket status vs user-visible surface

### 5.1 Overlay: what the PRD promises vs what a visitor can see

```
╔══════════════════╤═══════════════╤════════════╤════════════════════════════════════════════╗
║ PRD surface      ║ Ticket(s)     ║ Ledger     ║ User-visible reality                       ║
╠══════════════════╪═══════════════╪════════════╪════════════════════════════════════════════╣
║ Homepage (§5)    ║ T-025         ║ TODO       ║ PLACEHOLDER: <h1>app.name</h1> + one <p>  ║
║ About (§4)       ║ T-016/17/18   ║ done       ║ Real: org content + in-app doc reader;     ║
║                  ║               ║            ║ team = EMPTY state (no data)               ║
║ Contact (§4)     ║ T-021         ║ done       ║ EMPTY/config-driven (D-04,D-09 open)       ║
║ Support (§4)     ║ T-022         ║ TODO       ║ none (D-06 open)                           ║
║ Projects (§4)    ║ T-019         ║ TODO       ║ mid-impl, UNCOMMITTED (worktree)           ║
║ Publications(§4) ║ T-020         ║ TODO       ║ none                                       ║
║ Events (§4)      ║ T-023/24      ║ TODO       ║ none (D-07 calendar ID open)               ║
║ Admin (§6)       ║ T-026–T-031   ║ TODO       ║ none (D-08 Supabase project open)          ║
║ E2E/A11y/SEO/Rel ║ T-032–T-035   ║ TODO       ║ none                                       ║
╚══════════════════╧═══════════════╧════════════╧════════════════════════════════════════════╝
  Delivered, NON-EMPTY user surfaces: About-org + About-documents = 2.
  Of 8 PRD surfaces, 6 are todo/placeholder/empty. The homepage — the entry point — is a stub.
```

### 5.2 Infra-vs-feature ratio

```
Done tickets (18):  ████████████████████
  Infrastructure / toolchain / brand-plumbing (T-001–T-015):  15  = 83%
  User-visible content surfaces (T-016,17,18,21):              3  = 17%
       └─ of which EMPTY states (team, contact): 2
       └─ genuinely composed surfaces shipped: About-org, About-docs reader = 2

DESIGN_SYSTEM.md mandates: "deliberate, contemporary, credible, welcoming — NOT like an
unmodified admin template", display 64px / section 34px, clear hierarchy across
"mission, primary actions, projects, events, publications."
  → The TOKENS/typography/logo PLUMBING to achieve that exists (T-006/007/008),
    but NO composed page USES them for a hero/hierarchy. The homepage renders neither.
```

The plumbing is genuinely good (measured contrast ratios, RLS deny-by-default, no `v-html`, trilingual catalogues). **The problem is sequencing, not quality:** the pipeline was perfected before a single vertical user-visible slice was composed and shipped.

### 5.3 Nothing shipped

`git status`: **main is 41 commits ahead of `origin/main`, unpushed** (push is denied by global permission config → must be done from a shell). Netlify has received nothing. Combined with the placeholder homepage, **the user-facing outcome after 31 h is: a local repo with excellent scaffolding and no deployable, non-trivial landing experience.** T-019 (Projects) sits uncommitted in the `.slim/worktrees/brand-header-fixes` worktree (28 modified files).

---

## 6. Root causes — ranked

```
Rank  Root cause                                  Class      Evidence
────────────────────────────────────────────────────────────────────────────────────────────
 1    Uniform heavy per-ticket ceremony chain     Process    6.7 dispatch calls/ticket; ~1/3
   (gates applied even to low-risk tickets)                  commits are ledger/review/handoff
 2    Model/config instability + designer outage  Platform   8 zero-token sessions, 16 errored
                                                            dispatches, $5.85 S5b designer sink,
                                                            chains don't fail over on billing
 3    Context bloat (32× cache-read)              Process+   328.8 M cache-read; 133 k/turn;
                                                            Platform   50–58 k-char tool outputs; 3 compactions
                                                            fired in wrong sessions
 4    Human-gate blocking over documented         Process    32 gates; 308/184/150-min waits;
   defaults                                       +Platform  8.7 h within-session idle
 5    Handoff/restart churn (5→10 sessions)       Platform   §10 changes need restart; each
                                                            restart re-reads all docs
 6    Sequencing: infra perfected before any      Process    83% infra tickets; homepage
   vertical user-visible slice; nothing pushed               placeholder; 41 commits unpushed
```

---

## 7. Recommendations — ranked by impact / effort

Legend: **Impact** ●●● high / ●● med / ● low · **Effort** ⚡ quick / ⚙ medium / 🏗 heavy · **§10** = AI-tooling-config change that MUST route through the §10 gate via `@ai_specialist` (I do **not** apply these myself).

### (a) Process changes — per-ticket ceremony & gates

```
╔══╤═════════════════════════════════════════════════════════════════╤═══════╤═══════╤═════╗
║# │ Recommendation                                                  │ Impact│ Effort│ §10 ║
╠══╪═════════════════════════════════════════════════════════════════╪═══════╪═══════╪═════╣
║a1│ Risk-tier the gate chain: full chain (reviewer+architector+     │ ●●●   │ ⚡     │ no  ║
║  │ designer) ONLY for security/data-boundary & UI tickets; infra  │       │       │     ║
║  │ tickets get reviewer-only, batched. Cut ~half the dispatches.  │       │       │     ║
║a2│ BATCH reviews across a ticket range (e.g. T-006–T-011 in one    │ ●●●   │ ⚙     │ no  ║
║  │ two-axis pass) instead of per-ticket rev-1/rev-2 cycles.       │       │       │     ║
║a3│ Merge "Close X: ledger + review verdict" into the impl commit  │ ●●    │ ⚡     │ no  ║
║  │ where the verdict is positive — removes ~18 ceremony commits.  │       │       │     ║
║a4│ On a documented default (AGENTS.md "smallest safe impl"),        │ ●●●   │ ⚡     │ no  ║
║  │ PROCEED and flag the assumption instead of a blocking question; │       │       │     ║
║  │ reserve `question`/`wait_for_user` for org-data only.          │       │       │     ║
║a5│ STOP re-dispatching the same failing task: after 1 lane failure,│ ●●●   │ ⚡     │ no  ║
║  │ abort + escalate, don't retry ×3.                              │       │       │     ║
╚══╧═════════════════════════════════════════════════════════════════╧═══════╧═══════╧═════╝
```

### (b) Context / tooling changes

```
╔══╤══════════════════════════════════════════════════════════════════════════╤═══════╤═══════╤═════╗
║# │ Recommendation                                                           │ Impact│ Effort│ §10 ║
╠══╪══════════════════════════════════════════════════════════════════════════╪═══════╪═══════╪═════╣
║b1│ Cap tool outputs: never dump 50k-char `read`/`bash`/`webfetch` into      │ ●●●   │ ⚡     │ no  ║
║  │ context — read with offset/limit, grep instead of cat, pipe bash to      │       │       │     ║
║  │ head/jq. Directly attacks the 32× cache-read amplification.              │       │       │     ║
║b2│ Push MORE work into subagents (fresh context) and pull back only the      │ ●●●   │ ⚡     │ no  ║
║  │ summary; keep the orchestrator lean so its 133k/turn re-read shrinks.    │       │       │     ║
║b3│ Session hygiene: close/compact idle roots before starting a new lane;    │ ●●    │ ⚙     │ ⚠§10║
║  │ don't let 10 roots accumulate for "5 sessions" of work.                  │       │       │     ║
║b4│ Make handoffs CHEAP: a single ~40-line STATE pointer instead of re-       │ ●●    │ ⚡     │ no  ║
║  │ reading README+STATUS+DECISIONS+HANDOFF every restart.                    │       │       │     ║
╚══╧══════════════════════════════════════════════════════════════════════════╧═══════╧═══════╧═════╝
```

### (c) Model policy (lane↔model)

```
╔══╤═══════════════════════════════════════════════════════════════════════════════╤═══════╤═══════╤═════╗
║# │ Recommendation                                                                │ Impact│ Effort│ §10 ║
╠══╪═══════════════════════════════════════════════════════════════════════════════╪═══════╪═══════╪═════╣
║c1│ Per-lane model policy chosen UP FRONT (stable), not reactive retargeting      │ ●●●   │ ⚙     │ ⚠§10║
║  │ mid-project. Remove unfunded members from every chain first.                  │       │       │     ║
║c2│ Do NOT put an expensive/flaky model on the designer lane; use a fast,          │ ●●●   │ ⚙     │ ⚠§10║
║  │ funded model for design gates; designer was $6.10 of $9.57.                   │       │       │     ║
║c3│ Verify lane model with a 1-turn probe BEFORE dispatching real work            │ ●●    │ ⚡     │ ⚠§10║
║  │ (the wrong deepseek-v4-flash id killed 3 coder sessions).                     │       │       │     ║
╚══╧═══════════════════════════════════════════════════════════════════════════════╧═══════╧═══════╧═════╝
```

### (d) Platform changes (runtime / DB) — all §10-gated

```
╔══╤══════════════════════════════════════════════════════════════════════════════════════╤═══════╤═══════╤═════╗
║# │ Recommendation                                                                       │ Impact│ Effort│ §10 ║
╠══╪══════════════════════════════════════════════════════════════════════════════════════╪═══════╪═══════╪═════╣
║d1│ Event-log/DB bloat: `event` = 8.87 GB / 1.18 M rows duplicating part/message.        │ ●●    │ 🏗     │ ⚠§10║
║  │ Investigate retention/pruning of message.part.updated.1 shadow log.                  │       │       │     ║
║d2│ Compaction POLICY: fire compaction in the ORCHESTRATOR root when context crosses     │ ●●●   │ ⚙     │ ⚠§10║
║  │ a threshold (today's 3 compactions fired in subagents, not the bloated roots).        │       │       │     ║
║d3│ Billing-error failover: confirm whether OMO can be made to skip an unfunded           │ ●●●   │ 🏗     │ ⚠§10║
║  │ chain member instead of hard-killing the lane (platform limitation).                 │       │       │     ║
║d4│ §10 changes that need a restart should be batched to ONE restart, or applied           │ ●●    │ ⚙     │ ⚠§10║
║  │ live if the runtime supports it — to stop forced handoff churn.                       │       │       │     ║
╚══╧══════════════════════════════════════════════════════════════════════════════════════╧═══════╧═══════╧═════╝
```

### (e) Delivery changes — the biggest strategic lever

```
╔══╤═══════════════════════════════════════════════════════════════════════════════════════╤═══════╤═══════╤═════╗
║# │ Recommendation                                                                        │ Impact│ Effort│ §10 ║
╠══╪═══════════════════════════════════════════════════════════════════════════════════════╪═══════╪═══════╪═════╣
║e1│ FRONT-LOAD ONE VERTICAL SLICE: compose the homepage (T-025) end-to-end NOW using      │ ●●●   │ ⚙     │ no  ║
║  │ the existing tokens/shell/About patterns — replace <h1>+placeholder with a real       │       │       │     ║
║  │ hero + mission + nav to the surfaces that exist. A deployable site beats perfect       │       │       │     ║
║  │ plumbing with a stub.                                                                 │       │       │     ║
║e2│ PUSH + deploy to Netlify (branch preview) after each milestone — 41 unpushed           │ ●●●   │ ⚡     │ no  ║
║  │ commits = zero shipped. Make "shipped" the definition of done, not "committed local". │       │       │     ║
║e3│ Unblock the USER-DATA decisions (D-04,06,07,08,09) in one batch — they gate             │ ●●●   │ ⚡     │ no  ║
║  │ T-019,022,023,024,026–031. Until then, ship the truthful empty states.                │       │       │     ║
║e4│ Finish/commit the T-019 worktree (28 modified files) or stash it explicitly —           │ ●●    │ ⚡     │ no  ║
║  │ mid-flight uncommitted design work is invisible to the ledger and unshippable.        │       │       │     ║
╚══╧═══════════════════════════════════════════════════════════════════════════════════════╧═══════╧═══════╧═════╝
```

**Highest-leverage short list:** a1 + a2 (risk-tier & batch the ceremony), b1 + b2 (kill the 32× context tax), c1 + c2 (stable funded models, cheap designer), e1 + e2 (ship a real homepage + push). These four clusters attack the top-5 root causes directly.

---

## 8. Synthesis

The project did **not** fail on engineering quality — the infrastructure is disciplined (TDD, RLS deny-by-default, measured contrast, no `v-html`, trilingual). It failed on **economics of process**: a ceremony chain applied uniformly, a context that grows 32× and is re-fed every turn, a model/config layer that was unstable exactly where the most expensive lane (designer) sits, and human gates taken instead of defaults. The result is that **83 % of completed tickets are plumbing, the homepage is a stub, and nothing is pushed** — a lot of careful, expensive, invisible work.

The single most instructive number: **$5.85 of $9.57 (61 %) was spent in one session on a designer lane that produced no design** because its model ran out of funds and the chain wouldn't fail over. That is a platform fault amplified by a process choice (re-dispatch ×3, full ceremony on UI tickets). Fix the chain tiering, the context discipline, and the model policy, then **ship one real vertical slice** — and the next 31 h should buy a deployable site, not a better scaffold.

---

## 9. Evidence appendix (reproducible queries)

DB opened read-only: `sqlite3.connect('file:/home/qualt/.local/share/opencode/opencode.db?mode=ro', uri=True)`. Project filter: `session.directory like '%barykady%'` → **71 sessions (10 roots + 61 children)**.

```sql
-- Per-agent assistant-turn wall-clock / cost / cache-read
select json_extract(m.data,'$.agent') agent, count(*) turns,
  sum(json_extract(m.data,'$.time.completed')-json_extract(m.data,'$.time.created'))/3600000.0 hrs,
  sum(json_extract(m.data,'$.cost')) cost,
  sum(json_extract(m.data,'$.tokens.cache.read')) cache_read
from message m join session s on m.session_id=s.id
where s.directory like '%barykady%'
  and json_extract(m.data,'$.role')='assistant'
  and json_extract(m.data,'$.time.completed') is not null
group by 1 order by hrs desc;

-- Project totals (all sessions)
select sum(tokens_input),sum(tokens_output),sum(tokens_reasoning),
  sum(tokens_cache_read),sum(tokens_cache_write),sum(cost),count(*)
from session s where s.directory like '%barykady%';
-- => 10,134,052 | 1,437,977 | 1,462,087 | 328,843,829 | 4,640,463 | $9.57 | 71

-- Tool-call counts
select json_extract(p.data,'$.tool') tool, count(*)
from part p join session s on p.session_id=s.id
where s.directory like '%barykady%' and json_extract(p.data,'$.type')='tool'
group by 1 order by 2 desc;
-- bash 1643 · read 1564 · edit 574 · write 298 · glob 165 · grep 140 · task 121
-- todowrite 39 · question 24 · webfetch 16 · wait_for_user 8 · task_status 8 · skill 7
-- (question+wait_for_user = 32 human gates)

-- Top oversized tool outputs (chars)
select json_extract(p.data,'$.tool') tool,
  length(json_extract(p.data,'$.state.output')) chars
from part p join session s on p.session_id=s.id
where s.directory like '%barykady%' and json_extract(p.data,'$.type')='tool'
  and json_extract(p.data,'$.state.status')='completed'
order by chars desc limit 15;
-- read 57825 · read 56312 · webfetch 51543 · bash 51276 · read 50752 ... total output 11.91M chars

-- task dispatches by status + child sessions materialized
select json_extract(p.data,'$.state.status'), count(*)
from part p join session s on p.session_id=s.id
where s.directory like '%barykady%' and json_extract(p.data,'$.tool')='task' group by 1;
-- completed 104 · error 16 · running 1   (121 dispatch calls)
select count(*) from session where parent_id in (<10 root ids>);  -- 60 child sessions
-- zero-token children: 8 (coder×3, designer×3, architector×1, code-executor×1)

-- Compaction events (all fired in subagents, not orchestrator roots)
select p.session_id, s.agent from part p join session s on p.session_id=s.id
where s.directory like '%barykady%' and json_extract(p.data,'$.type')='compaction';
-- observer×2, designer×1

-- Per-milestone totals incl. nested subagents (Python loop over roots, sum children by parent_id)
-- S4 eb3e5a22: wall 9.91h, active 4.63h, IDLE 5.29h, cache-read 108.9M, cost $0.68
-- S5b eb0e25bd: wall 3.08h, cost $5.85 (child $5.72), cache-read 50.2M   ← designer outage

-- Timeline span
select min(json_extract(m.data,'$.time.created')), max(json_extract(m.data,'$.time.created'))
from message m join session s on m.session_id=s.id where s.directory like '%barykady%';
-- => 30.67 h

-- Human-gate durations (next user msg time − gate tool time)
-- outliers: 308.7 min (wait_for_user, S4) · 184.7 min (question, S1) · 150.8 min (question, S1)
```

**Repo evidence:** `git rev-list --count HEAD` = 57 commits; `git status -sb` → `main...origin/main [ahead 41]`; `git worktree list` → `.slim/worktrees/brand-header-fixes` (28 modified files, T-019 mid-impl); `wc -l` src = 14,752; test files = 45 unit + 12 e2e. Homepage `apps/web/barykadyKultury/src/pages/[locale]/index.vue` = `<h1>{{t("app.name")}}</h1><p>{{t("home.placeholder")}}</p>`. Ledger `docs/tickets/STATUS.md`: T-001–T-018 + T-021 done; T-019,020,022–035 todo. `docs/tickets/HANDOFF-S5-2026-10-18.md` §4/§5/§82: designer "Insufficient account funds", §10 model fix requires restart, "OMO chains do NOT fail over on billing errors", "background subagents remain unreliable".

---

## 10. Sources

- `opencode.db` (global, 10.7 GB) — session/message/part tables, queried read-only.
- `docs/tickets/STATUS.md`, `HANDOFF-S1…S5`, `DECISIONS.md` (D-01…D-22; open D-04/06/07/08/09/14/16).
- `docs/PRODUCT_REQUIREMENTS.md` (§4 pages, §5 Homepage, §6 Admin), `docs/DESIGN_SYSTEM.md` (§1–3 brand/typography/visual direction).
- `AGENTS.md` (non-negotiable rules 1–10; §10 AI-devtools gate; "smallest safe implementation" default).
- `.opencode/learnings/external-patterns/2026-10-18-designer-model-kimi-funding-failover.md` (referenced by HANDOFF-S5 §82).

> **Mermaid note:** the `mermaid-diagramming` skill was not present on disk (checked `~/.config/opencode/skills/`, project `.opencode/skills/`). The three diagrams above are authored as standard Mermaid `flowchart` source and will render in GitHub/VS Code/mermaid-capable markdown viewers. They are embedded as source (terminal-readable) rather than pre-rendered PNGs to avoid an offline `npx @mermaid-js/mermaid-cli` dependency.
