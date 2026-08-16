const AGENTS = {
  patent_analysis: ["01", "Patent & FTO"],
  clinical_analysis: ["02", "Clinical evidence"],
  market_analysis: ["03", "Market landscape"],
  web_analysis: ["04", "Literature intelligence"],
  exim_analysis: ["05", "Sourcing & trade"],
  internal_analysis: ["06", "Internal knowledge"],
};

const form = document.querySelector("#analysis-form");
const moleculeInput = document.querySelector("#molecule");
const diseaseInput = document.querySelector("#disease");
const runButton = document.querySelector("#run-button");
const formError = document.querySelector("#form-error");
const workspace = document.querySelector("#workspace");
const grid = document.querySelector("#agent-grid");
const results = document.querySelector("#results");
let poller;

function escapeHtml(value) {
  return String(value ?? "—").replace(/[&<>'"]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[char]));
}
function readable(value) { return String(value ?? "—").replaceAll("_", " "); }
function displayValue(value) {
  if (Array.isArray(value)) return value.map(item => typeof item === "object" ? JSON.stringify(item) : item).join(", ");
  return typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "—");
}
function renderAgents(progress = {}) {
  grid.innerHTML = Object.entries(AGENTS).map(([key, [index, title]]) => {
    const status = progress[key] || "Pending";
    return `<article class="agent-card ${status.toLowerCase()}"><span class="agent-icon">${index}</span><h3>${title}</h3><span class="agent-state">${escapeHtml(status)}</span></article>`;
  }).join("");
}
function updateProgress(snapshot) {
  document.querySelector("#progress-value").textContent = `${snapshot.progress_percent}%`;
  document.querySelector("#progress-bar").style.width = `${snapshot.progress_percent}%`;
  document.querySelector("#run-label").textContent = snapshot.status === "complete" ? "Analysis complete" : "Analysis in progress";
  document.querySelector("#workspace-title").textContent = snapshot.status === "complete" ? "Your evidence map is ready" : `Reviewing ${snapshot.molecule_name} for ${snapshot.disease_name}`;
  renderAgents(snapshot.progress);
}
function renderFields(data) {
  return Object.entries(data || {}).filter(([key]) => !["confidence", "error", "timestamp"].includes(key)).slice(0, 5).map(([key, value]) => `<div class="field"><b>${escapeHtml(readable(key))}</b>${escapeHtml(displayValue(value))}</div>`).join("");
}
function renderResults(snapshot, jobId) {
  const data = snapshot.result || {};
  const synthesis = data.master_synthesis || {};
  const confidence = Number(synthesis.overall_confidence || 0);
  const factors = synthesis.key_factors || [];
  const risks = synthesis.risks || [];
  const details = Object.entries(AGENTS).map(([key, [, title]]) => {
    const result = data[key] || {};
    const confidenceText = result.confidence === undefined ? "N/A" : `${Math.round(Number(result.confidence) * 100)}% confidence`;
    return `<article class="detail-card"><header><h3>${title}</h3><span class="confidence-chip">${escapeHtml(confidenceText)}</span></header>${result.error ? `<p class="field">${escapeHtml(result.error)}</p>` : renderFields(result)}</article>`;
  }).join("");
  results.innerHTML = `<div class="decision"><section class="decision-main"><p class="eyebrow">Recommended path</p><h2 class="recommendation">${escapeHtml(synthesis.recommendation || "REVIEW")}</h2><p class="confidence">${Math.round(confidence * 100)}% synthesis confidence</p></section><section class="result-card"><h3>Decision drivers</h3><ul class="key-list">${factors.length ? factors.map(item => `<li>${escapeHtml(item)}</li>`).join("") : "<li>No decision drivers were returned.</li>"}${risks.filter(risk => risk !== "No major risks identified").map(risk => `<li>Risk: ${escapeHtml(risk)}</li>`).join("")}</ul></section></div><div class="detail-grid">${details}</div><a class="report-link" href="/api/analyses/${jobId}/report">Download full PDF report <span>→</span></a>`;
  results.classList.remove("hidden");
}
async function poll(jobId) {
  try {
    const response = await fetch(`/api/analyses/${jobId}`);
    if (!response.ok) throw new Error("Could not retrieve the analysis status.");
    const snapshot = await response.json();
    updateProgress(snapshot);
    if (snapshot.status === "complete") { clearInterval(poller); runButton.disabled = false; runButton.innerHTML = "<span>Run another scan</span><span class=\"arrow\">→</span>"; renderResults(snapshot, jobId); }
    if (snapshot.status === "failed") { clearInterval(poller); runButton.disabled = false; results.innerHTML = `<div class="error-panel"><strong>Analysis could not be completed.</strong><br>${escapeHtml(snapshot.error || "Please check the server log and try again.")}</div>`; results.classList.remove("hidden"); }
  } catch (error) { clearInterval(poller); runButton.disabled = false; formError.textContent = error.message; formError.style.display = "block"; }
}
form.addEventListener("submit", async event => {
  event.preventDefault(); clearInterval(poller); formError.style.display = "none"; results.classList.add("hidden");
  const molecule_name = moleculeInput.value.trim(); const disease_name = diseaseInput.value.trim();
  if (!molecule_name || !disease_name) { formError.textContent = "Enter both a molecule and a target indication."; formError.style.display = "block"; return; }
  runButton.disabled = true; runButton.innerHTML = "<span>Starting scan…</span>";
  try {
    const response = await fetch("/api/analyses", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({molecule_name, disease_name})});
    if (!response.ok) { const error = await response.json(); throw new Error(error.detail || "Unable to start analysis."); }
    const job = await response.json(); workspace.classList.remove("hidden"); renderAgents(); workspace.scrollIntoView({behavior:"smooth", block:"start"}); poll(job.id); poller = setInterval(() => poll(job.id), 650);
  } catch (error) { runButton.disabled = false; runButton.innerHTML = "<span>Run intelligence scan</span><span class=\"arrow\">→</span>"; formError.textContent = error.message; formError.style.display = "block"; }
});
document.querySelectorAll(".example").forEach(button => button.addEventListener("click", () => { moleculeInput.value = button.dataset.molecule; diseaseInput.value = button.dataset.disease; }));
renderAgents();
