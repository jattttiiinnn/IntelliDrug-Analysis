"""HTTP application for the IntelliDrug analysis workspace.

The research pipeline remains in ``master_agent.py``.  This module only
provides a browser-friendly API and serves the new frontend from ``web/``.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from master_agent import MasterAgent

ROOT_DIR = Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "web"
REPORTS_DIR = (ROOT_DIR / "reports").resolve()

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(title="IntelliDrug AI", version="1.0.0")
app.mount("/assets", StaticFiles(directory=WEB_DIR), name="assets")


class AnalysisRequest(BaseModel):
    molecule_name: str = Field(min_length=1, max_length=160)
    disease_name: str = Field(min_length=1, max_length=160)


class AnalysisJob:
    """In-memory job state for one analysis. Suitable for a single local instance."""

    def __init__(self, molecule_name: str, disease_name: str) -> None:
        self.molecule_name = molecule_name
        self.disease_name = disease_name
        self.agent: MasterAgent | None = None
        self.progress = {
            "patent_analysis": "Pending",
            "clinical_analysis": "Pending",
            "market_analysis": "Pending",
            "web_analysis": "Pending",
            "exim_analysis": "Pending",
            "internal_analysis": "Pending",
        }
        self.state = "queued"
        self.result: dict[str, Any] | None = None
        self.error: str | None = None
        self.task: asyncio.Task[None] | None = None

    def snapshot(self) -> dict[str, Any]:
        progress = self.agent.get_analysis_progress() if self.agent else self.progress
        total = len(progress)
        completed = sum(status in {"Complete", "Failed"} for status in progress.values())
        return {
            "status": self.state,
            "molecule_name": self.molecule_name,
            "disease_name": self.disease_name,
            "progress": progress,
            "progress_percent": 100 if self.state in {"complete", "failed"} else int(completed / total * 100) if total else 0,
            "result": self.result,
            "error": self.error,
        }

    async def run(self) -> None:
        self.state = "running"
        try:
            self.agent = MasterAgent()
            self.result = await self.agent.analyze_repurposing_async(self.molecule_name, self.disease_name)
            self.state = "complete"
        except Exception as exc:  # Final guard: individual agents are already handled by MasterAgent.
            logger.exception("Analysis failed")
            self.error = str(exc)
            self.state = "failed"


JOBS: dict[str, AnalysisJob] = {}


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/analyses", status_code=202)
async def start_analysis(payload: AnalysisRequest) -> dict[str, str]:
    molecule_name = payload.molecule_name.strip()
    disease_name = payload.disease_name.strip()
    if not molecule_name or not disease_name:
        raise HTTPException(status_code=422, detail="Molecule and disease are required.")

    job_id = uuid.uuid4().hex
    job = AnalysisJob(molecule_name, disease_name)
    JOBS[job_id] = job
    job.task = asyncio.create_task(job.run())
    return {"id": job_id, "status": "queued"}


@app.get("/api/analyses/{job_id}")
async def get_analysis(job_id: str) -> dict[str, Any]:
    job = JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Analysis job not found.")
    return job.snapshot()


@app.get("/api/analyses/{job_id}/report")
async def download_report(job_id: str) -> FileResponse:
    job = JOBS.get(job_id)
    if job is None or job.result is None:
        raise HTTPException(status_code=404, detail="Report not ready.")

    raw_path = job.result.get("pdf_report")
    if not raw_path:
        raise HTTPException(status_code=404, detail="Report was not generated.")
    report_path = Path(raw_path).resolve()
    if REPORTS_DIR not in report_path.parents or not report_path.is_file():
        raise HTTPException(status_code=404, detail="Report file is unavailable.")
    return FileResponse(report_path, media_type="application/pdf", filename=report_path.name)


@app.get("/")
async def home() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")
