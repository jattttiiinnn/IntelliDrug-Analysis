# IntelliDrug AI — Project Handoff for Claude

## What this project is

IntelliDrug AI is a Python web application for exploring drug-repurposing opportunities. A user enters a molecule and target disease; six specialist agents evaluate the opportunity from different perspectives, then a master agent combines those results into a `PROCEED`, `CAUTION`, or `REJECT` recommendation and generates a PDF report.

This is a portfolio/hackathon-style research tool. Its analysis is based on **local curated/mock datasets**, not live public or commercial data. Do not present its output as clinical advice, legal advice, or real-time intelligence.

## Current application architecture

```text
Browser workspace (web/)
        |
        v
FastAPI server (app.py -> server.py)
        |
        v
MasterAgent (master_agent.py)
        |
        +-- PatentAgent
        +-- ClinicalTrialsAgent
        +-- MarketAgent
        +-- WebIntelligenceAgent
        +-- EXIMAgent
        +-- InternalKnowledgeAgent
        |
        v
PDF report generator (agents/report_generator_agent.py)
```

### Frontend

- `web/index.html` — page structure.
- `web/styles.css` — responsive visual design.
- `web/app.js` — starts an analysis, polls job progress, renders results, and downloads the PDF.
- There is no Node, React, or bundler requirement; FastAPI serves these static assets directly.

### Backend

- `app.py` is a small ASGI entrypoint that exports `app` from `server.py`.
- `server.py` creates in-memory analysis jobs and exposes:
  - `GET /` — browser workspace
  - `GET /api/health` — health check
  - `POST /api/analyses` — starts a job
  - `GET /api/analyses/{job_id}` — progress and final result
  - `GET /api/analyses/{job_id}/report` — generated PDF download
- Jobs are intentionally in-memory for local single-process use. They disappear when the server restarts. A production deployment would need persistent jobs/storage.

## Agent responsibilities and local inputs

| Result key | Agent | Local input |
| --- | --- | --- |
| `patent_analysis` | `PatentAgent` | `data/patent_data.json` |
| `clinical_analysis` | `ClinicalTrialsAgent` | `data/clinical_trials.json` |
| `market_analysis` | `MarketAgent` | `data/market_data.json` |
| `web_analysis` | `WebIntelligenceAgent` | `data/pubmed_articles.json` |
| `exim_analysis` | `EXIMAgent` | `data/exim_trade_data.json` |
| `internal_analysis` | `InternalKnowledgeAgent` | `data/internal_docs/*.md` |

`MasterAgent` runs all six agents concurrently, catches individual-agent failures, synthesizes confidence-weighted results, and generates a report in `reports/`.

## AI provider: Gemini, not Groq

The current agents use the legacy Google Gemini SDK:

```python
import google.generativeai as genai
api_key = os.getenv("GEMINI_API_KEY")
genai.GenerativeModel("gemini-2.5-flash").generate_content(...)
```

There is no Groq integration. A `GROQ_API_KEY` will not work without deliberately replacing the Gemini client logic across the agents. Keep the current provider unchanged unless the user explicitly requests a provider migration.

Create a local `.env` file (never commit it):

```env
GEMINI_API_KEY=your_key_here
```

## Local development

Target interpreter: **Python 3.12.4 on Windows**.

```powershell
cd "C:\Users\Jatin\Downloads\IntelliDrug-Analysis"
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pip check
uvicorn app:app --reload
```

Open `http://127.0.0.1:8000`.

## Important dependency decisions

Do not revert these pins without resolving the whole dependency graph:

- `pandas==2.1.2`: provides the Windows CPython 3.12 wheel used by this project. `pandas==2.1.0` attempted a local source build and failed because Visual Studio build tooling was absent.
- `protobuf==5.26.1`: required by `grpcio-status==1.71.2` (`>=5.26.1,<6`). It also satisfies `google-ai-generativelanguage==0.6.15`, which requires `protobuf<6`.
- `grpcio-status==1.71.2` and `grpcio==1.76.0`: compatible with Python 3.12. Do not target Python 3.14 with this old Google SDK dependency set; it introduces an incompatible newer gRPC/protobuf requirement.
- `fastapi==0.115.12`, `uvicorn[standard]==0.34.2`, and `pydantic==2.12.3`: are the web layer for the replacement UI.

## Recent work already completed

1. Streamlit was removed as the active UI runtime.
2. A FastAPI + static frontend workspace replaced it.
3. Existing agent orchestration and PDF creation were preserved.
4. Report generation result keys were corrected to match the actual `MasterAgent` keys (`clinical_analysis`, `web_analysis`, `internal_analysis`).
5. Project documentation was updated to use `uvicorn app:app --reload`.

## Safeguards for future changes

- Do not alter agent result-key names without updating `master_agent.py`, `server.py`, the frontend, and the PDF generator together.
- Do not expose `GEMINI_API_KEY` or add `.env` to Git.
- Preserve agent errors in the API/UI instead of silently replacing them with successful-looking output.
- Keep the local dataset limitation clearly visible until live APIs are intentionally implemented.
- For live data, use official sources such as ClinicalTrials.gov and PubMed first. Patent FTO and commercial-market claims need authoritative/licensed data and should not be represented as legal or market certainty.

## Useful validation commands

```powershell
python -m pip check
python -m compileall -q app.py server.py agents
uvicorn app:app --reload
```

When working on the browser UI, manually verify:

1. A valid molecule/disease starts a job.
2. Six agent cards update during processing.
3. Completed results render without JavaScript errors.
4. Agent failures are displayed clearly.
5. The PDF download button returns the generated report.
