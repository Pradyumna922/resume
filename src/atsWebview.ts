/**
 * atsWebview.ts
 * Premium ATS Analysis Report UI.
 *
 * Features:
 *  - Animated score rings for each ATS sub-score
 *  - Keyword heatmap showing matched vs missing
 *  - Priority-sorted suggestion cards with severity badges
 *  - Industry keyword recommendations
 *  - Job description input form
 *  - ATS history list
 */

import * as vscode from "vscode";
import { ATSAnalysisResult, ATSKeyword, ATSHistoryEntry } from "./types";
import { AIATSResult, AITailoredResume, AIInterviewPrep } from "./aiService";

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Show the JD input form where the user pastes a job description.
 */
export function showATSInputForm(
  context: vscode.ExtensionContext,
  history: ATSHistoryEntry[],
  onAnalyze: (jobDescription: string) => void,
  onViewHistory: (id: string) => void,
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    "devresumeATS",
    "DevResume — ATS Analyzer",
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true },
  );

  panel.webview.html = getInputFormHtml(history);

  panel.webview.onDidReceiveMessage(
    (msg) => {
      if (msg.command === "analyze") {
        onAnalyze(msg.jobDescription);
      } else if (msg.command === "viewHistory") {
        onViewHistory(msg.id);
      }
    },
    undefined,
    context.subscriptions,
  );

  return panel;
}

/**
 * Show the full ATS analysis report.
 */
export function showATSReport(
  context: vscode.ExtensionContext,
  result: ATSAnalysisResult,
  onBackToInput: () => void,
  onApplySuggestions: () => void,
  aiResult?: AIATSResult | null,
  onGenerateCoverLetter?: () => void,
  onTailorResume?: () => void,
  onInterviewPrep?: () => void,
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    "devresumeATSReport",
    `ATS Report — ${result.jobTitle}`,
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true },
  );

  panel.webview.html = getReportHtml(result, aiResult || null);

  panel.webview.onDidReceiveMessage(
    (msg) => {
      switch (msg.command) {
        case "back":
          onBackToInput();
          panel.dispose();
          break;
        case "applySuggestions":
          onApplySuggestions();
          break;
        case "copyKeywords":
          vscode.env.clipboard.writeText(msg.text);
          vscode.window.showInformationMessage("Keywords copied to clipboard!");
          break;
        case "copyText":
          vscode.env.clipboard.writeText(msg.text);
          vscode.window.showInformationMessage("Copied to clipboard!");
          break;
        case "exportReport":
          exportReport(result);
          break;
        case "generateCoverLetter":
          if (onGenerateCoverLetter) {
            onGenerateCoverLetter();
          }
          break;
        case "tailorResume":
          if (onTailorResume) {
            onTailorResume();
          }
          break;
        case "interviewPrep":
          if (onInterviewPrep) {
            onInterviewPrep();
          }
          break;
      }
    },
    undefined,
    context.subscriptions,
  );

  return panel;
}

async function exportReport(result: ATSAnalysisResult): Promise<void> {
  const uri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(
      `ATS_Report_${result.jobTitle.replace(/\s+/g, "_")}.json`,
    ),
    filters: { JSON: ["json"] },
  });
  if (uri) {
    await vscode.workspace.fs.writeFile(
      uri,
      Buffer.from(JSON.stringify(result, null, 2), "utf-8"),
    );
    vscode.window.showInformationMessage(
      `ATS report exported to ${uri.fsPath}`,
    );
  }
}

function esc(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ─── Input Form HTML ─────────────────────────────────────────────────────────

function getInputFormHtml(history: ATSHistoryEntry[]): string {
  const historyHtml =
    history.length > 0
      ? `
      <div class="history-section">
        <h2 class="section-title">
          <span class="section-icon">📋</span>
          Recent Analyses
        </h2>
        <div class="history-list">
          ${history
            .map(
              (h) => `
            <div class="history-card" onclick="vscode.postMessage({command:'viewHistory',id:'${h.id}'})">
              <div class="history-score ${getScoreClass(h.score)}">${h.score}</div>
              <div class="history-info">
                <div class="history-title">${esc(h.jobTitle)}</div>
                <div class="history-company">${esc(h.company)}</div>
                <div class="history-date">${new Date(h.analyzedAt).toLocaleDateString()}</div>
              </div>
              <div class="history-arrow">→</div>
            </div>
          `,
            )
            .join("")}
        </div>
      </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>ATS Analyzer</title>
<style>
  ${getSharedStyles()}

  .input-container {
    max-width: 800px;
    margin: 0 auto;
    padding: 40px 24px;
  }

  .hero {
    text-align: center;
    margin-bottom: 40px;
  }

  .hero-icon {
    font-size: 48px;
    margin-bottom: 16px;
    display: block;
  }

  .hero h1 {
    font-size: 28px;
    font-weight: 700;
    background: linear-gradient(135deg, #60a5fa, #a78bfa, #f472b6);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    margin: 0 0 8px;
  }

  .hero p {
    color: #94a3b8;
    font-size: 15px;
    max-width: 500px;
    margin: 0 auto;
    line-height: 1.6;
  }

  .form-card {
    background: rgba(30, 41, 59, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.1);
    border-radius: 16px;
    padding: 32px;
    backdrop-filter: blur(20px);
  }

  .form-label {
    display: block;
    font-size: 14px;
    font-weight: 600;
    color: #e2e8f0;
    margin-bottom: 10px;
  }

  .form-label span {
    color: #94a3b8;
    font-weight: 400;
    font-size: 13px;
  }

  .jd-textarea {
    width: 100%;
    min-height: 280px;
    background: rgba(15, 23, 42, 0.7);
    border: 1px solid rgba(148, 163, 184, 0.15);
    border-radius: 12px;
    color: #e2e8f0;
    font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 14px;
    line-height: 1.7;
    padding: 16px;
    resize: vertical;
    outline: none;
    transition: border-color 0.3s;
    box-sizing: border-box;
  }

  .jd-textarea:focus {
    border-color: rgba(96, 165, 250, 0.5);
    box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.1);
  }

  .jd-textarea::placeholder {
    color: #475569;
  }

  .char-count {
    text-align: right;
    font-size: 12px;
    color: #475569;
    margin-top: 6px;
  }

  .analyze-btn {
    width: 100%;
    padding: 14px;
    margin-top: 20px;
    background: linear-gradient(135deg, #3b82f6, #8b5cf6);
    border: none;
    border-radius: 12px;
    color: white;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.3s;
    letter-spacing: 0.3px;
  }

  .analyze-btn:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 25px rgba(59, 130, 246, 0.35);
  }

  .analyze-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
    transform: none;
    box-shadow: none;
  }

  .tips-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-top: 30px;
  }

  .tip-card {
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.08);
    border-radius: 10px;
    padding: 16px;
  }

  .tip-card .tip-icon {
    font-size: 20px;
    margin-bottom: 6px;
    display: block;
  }

  .tip-card h3 {
    font-size: 13px;
    font-weight: 600;
    color: #e2e8f0;
    margin: 0 0 4px;
  }

  .tip-card p {
    font-size: 12px;
    color: #64748b;
    margin: 0;
    line-height: 1.5;
  }

  .history-section {
    margin-top: 40px;
  }

  .history-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .history-card {
    display: flex;
    align-items: center;
    gap: 16px;
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.08);
    border-radius: 10px;
    padding: 14px 18px;
    cursor: pointer;
    transition: all 0.2s;
  }

  .history-card:hover {
    background: rgba(30, 41, 59, 0.7);
    border-color: rgba(96, 165, 250, 0.2);
  }

  .history-score {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 16px;
    flex-shrink: 0;
  }

  .history-score.score-high { background: rgba(34, 197, 94, 0.15); color: #4ade80; }
  .history-score.score-mid { background: rgba(250, 204, 21, 0.15); color: #facc15; }
  .history-score.score-low { background: rgba(239, 68, 68, 0.15); color: #f87171; }

  .history-info { flex: 1; }
  .history-title { font-size: 14px; font-weight: 600; color: #e2e8f0; }
  .history-company { font-size: 12px; color: #94a3b8; }
  .history-date { font-size: 11px; color: #475569; margin-top: 2px; }
  .history-arrow { color: #475569; font-size: 18px; }

  .section-title {
    font-size: 16px;
    font-weight: 600;
    color: #e2e8f0;
    margin: 0 0 16px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .section-icon { font-size: 18px; }
</style>
</head>
<body>
<div class="input-container">
  <div class="hero">
    <span class="hero-icon">🎯</span>
    <h1>ATS Resume Analyzer</h1>
    <p>Paste a job description below to analyze how well your resume matches. Get an ATS compatibility score, find missing keywords, and get optimization suggestions.</p>
  </div>

  <div class="form-card">
    <label class="form-label">
      Job Description <span>— paste the full JD text</span>
    </label>
    <textarea
      id="jdInput"
      class="jd-textarea"
      placeholder="Paste the job description here...&#10;&#10;Example:&#10;We are looking for a Senior Full Stack Developer with experience in React, Node.js, and PostgreSQL...&#10;&#10;Requirements:&#10;• 5+ years of experience in software development&#10;• Proficiency in TypeScript and React&#10;• Experience with cloud services (AWS/GCP)&#10;• Strong understanding of REST APIs and microservices"
      oninput="updateCharCount()"
    ></textarea>
    <div class="char-count" id="charCount">0 characters</div>

    <button class="analyze-btn" id="analyzeBtn" onclick="startAnalysis()" disabled>
      🔍 Analyze ATS Compatibility
    </button>
  </div>

  <div class="tips-grid">
    <div class="tip-card">
      <span class="tip-icon">📝</span>
      <h3>Full JD Text</h3>
      <p>Paste the complete job description including requirements, qualifications, and responsibilities.</p>
    </div>
    <div class="tip-card">
      <span class="tip-icon">🎯</span>
      <h3>Keyword Matching</h3>
      <p>The analyzer extracts 100+ keyword categories and checks them against your saved resume.</p>
    </div>
    <div class="tip-card">
      <span class="tip-icon">📊</span>
      <h3>Score Breakdown</h3>
      <p>Get detailed scores for keyword match, skills alignment, experience relevance, and more.</p>
    </div>
    <div class="tip-card">
      <span class="tip-icon">💡</span>
      <h3>Smart Suggestions</h3>
      <p>Receive prioritized, actionable tips to improve your ATS pass rate for each job.</p>
    </div>
  </div>

  ${historyHtml}
</div>

<script>
  const vscode = acquireVsCodeApi();

  function updateCharCount() {
    const textarea = document.getElementById('jdInput');
    const count = textarea.value.length;
    document.getElementById('charCount').textContent = count + ' characters';
    document.getElementById('analyzeBtn').disabled = count < 50;
  }

  function startAnalysis() {
    const jd = document.getElementById('jdInput').value.trim();
    if (jd.length < 50) return;

    const btn = document.getElementById('analyzeBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Analyzing...';

    vscode.postMessage({ command: 'analyze', jobDescription: jd });
  }
</script>
</body>
</html>`;
}

// ─── Report HTML ─────────────────────────────────────────────────────────────

function getReportHtml(
  result: ATSAnalysisResult,
  aiResult: AIATSResult | null,
): string {
  const s = result.score;
  const scoreColor =
    s.overall >= 70 ? "#4ade80" : s.overall >= 45 ? "#facc15" : "#f87171";
  const scoreLabel =
    s.overall >= 80
      ? "Excellent"
      : s.overall >= 65
        ? "Good"
        : s.overall >= 45
          ? "Fair"
          : "Needs Work";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>ATS Report</title>
<style>
  ${getSharedStyles()}

  .report-container {
    max-width: 900px;
    margin: 0 auto;
    padding: 30px 24px;
  }

  /* ── Top Bar ── */
  .top-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 30px;
  }

  .back-btn {
    background: rgba(30, 41, 59, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.1);
    border-radius: 10px;
    color: #94a3b8;
    padding: 8px 16px;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.2s;
  }

  .back-btn:hover {
    color: #e2e8f0;
    border-color: rgba(148, 163, 184, 0.2);
  }

  .export-btn {
    background: rgba(59, 130, 246, 0.15);
    border: 1px solid rgba(59, 130, 246, 0.2);
    border-radius: 10px;
    color: #60a5fa;
    padding: 8px 16px;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .export-btn:hover {
    background: rgba(59, 130, 246, 0.25);
  }

  /* ── Hero Score ── */
  .score-hero {
    text-align: center;
    padding: 40px 0 30px;
    margin-bottom: 30px;
    background: rgba(30, 41, 59, 0.5);
    border: 1px solid rgba(148, 163, 184, 0.08);
    border-radius: 20px;
    position: relative;
    overflow: hidden;
  }

  .score-hero::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at center, ${scoreColor}08, transparent 70%);
    pointer-events: none;
  }

  .score-ring-container {
    position: relative;
    width: 160px;
    height: 160px;
    margin: 0 auto 20px;
  }

  .score-ring svg {
    width: 160px;
    height: 160px;
    transform: rotate(-90deg);
  }

  .score-ring circle {
    fill: none;
    stroke-width: 10;
    stroke-linecap: round;
  }

  .score-ring .ring-bg {
    stroke: rgba(148, 163, 184, 0.08);
  }

  .score-ring .ring-progress {
    stroke: ${scoreColor};
    stroke-dasharray: ${Math.round(s.overall * 4.4)} 440;
    transition: stroke-dasharray 1.5s cubic-bezier(0.4, 0, 0.2, 1);
    filter: drop-shadow(0 0 8px ${scoreColor}40);
  }

  .score-ring .score-value {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    text-align: center;
  }

  .score-ring .score-number {
    font-size: 42px;
    font-weight: 800;
    color: ${scoreColor};
    line-height: 1;
  }

  .score-ring .score-max {
    font-size: 14px;
    color: #64748b;
  }

  .score-label {
    font-size: 18px;
    font-weight: 600;
    color: ${scoreColor};
    margin-bottom: 6px;
  }

  .job-meta {
    font-size: 13px;
    color: #94a3b8;
  }

  .job-meta strong {
    color: #e2e8f0;
  }

  /* ── Sub-score Cards ── */
  .subscores-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 10px;
    margin-bottom: 30px;
  }

  .subscore-card {
    background: rgba(30, 41, 59, 0.5);
    border: 1px solid rgba(148, 163, 184, 0.08);
    border-radius: 14px;
    padding: 18px 12px;
    text-align: center;
  }

  .subscore-value {
    font-size: 26px;
    font-weight: 700;
    margin-bottom: 4px;
  }

  .subscore-label {
    font-size: 11px;
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .subscore-bar {
    height: 4px;
    background: rgba(148, 163, 184, 0.1);
    border-radius: 2px;
    margin-top: 10px;
    overflow: hidden;
  }

  .subscore-bar-fill {
    height: 100%;
    border-radius: 2px;
    transition: width 1s cubic-bezier(0.4, 0, 0.2, 1);
  }

  /* ── Section Headers ── */
  .section {
    margin-bottom: 30px;
  }

  .section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .section-title {
    font-size: 16px;
    font-weight: 600;
    color: #e2e8f0;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
  }

  .section-icon { font-size: 18px; }

  .section-badge {
    font-size: 11px;
    padding: 4px 10px;
    border-radius: 20px;
    font-weight: 600;
  }

  /* ── Keywords Section ── */
  .keyword-stats {
    display: flex;
    gap: 16px;
    margin-bottom: 16px;
  }

  .keyword-stat {
    flex: 1;
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.06);
    border-radius: 10px;
    padding: 14px;
    text-align: center;
  }

  .keyword-stat .stat-value {
    font-size: 24px;
    font-weight: 700;
    color: #e2e8f0;
  }

  .keyword-stat .stat-label {
    font-size: 11px;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .keyword-stat.matched .stat-value { color: #4ade80; }
  .keyword-stat.missing .stat-value { color: #f87171; }

  .keywords-container {
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.06);
    border-radius: 14px;
    padding: 20px;
  }

  .keyword-group {
    margin-bottom: 16px;
  }

  .keyword-group:last-child {
    margin-bottom: 0;
  }

  .keyword-group-title {
    font-size: 12px;
    font-weight: 600;
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    margin-bottom: 10px;
  }

  .keywords-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .keyword-badge {
    padding: 5px 12px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    transition: all 0.2s;
  }

  .keyword-badge.matched {
    background: rgba(34, 197, 94, 0.12);
    color: #4ade80;
    border: 1px solid rgba(34, 197, 94, 0.2);
  }

  .keyword-badge.missing {
    background: rgba(239, 68, 68, 0.1);
    color: #f87171;
    border: 1px solid rgba(239, 68, 68, 0.15);
  }

  .keyword-badge .kw-icon {
    font-size: 10px;
  }

  .keyword-badge.matched .kw-icon::before { content: '✓'; }
  .keyword-badge.missing .kw-icon::before { content: '✗'; }

  /* ── Suggestions ── */
  .suggestion-card {
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.08);
    border-radius: 14px;
    padding: 20px;
    margin-bottom: 10px;
    transition: all 0.2s;
  }

  .suggestion-card:hover {
    background: rgba(30, 41, 59, 0.6);
  }

  .suggestion-header {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
  }

  .priority-badge {
    padding: 3px 10px;
    border-radius: 6px;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
  }

  .priority-badge.critical {
    background: rgba(239, 68, 68, 0.15);
    color: #f87171;
    border: 1px solid rgba(239, 68, 68, 0.2);
  }

  .priority-badge.high {
    background: rgba(251, 146, 60, 0.15);
    color: #fb923c;
    border: 1px solid rgba(251, 146, 60, 0.2);
  }

  .priority-badge.medium {
    background: rgba(250, 204, 21, 0.12);
    color: #facc15;
    border: 1px solid rgba(250, 204, 21, 0.2);
  }

  .priority-badge.low {
    background: rgba(96, 165, 250, 0.12);
    color: #60a5fa;
    border: 1px solid rgba(96, 165, 250, 0.2);
  }

  .suggestion-title {
    font-size: 14px;
    font-weight: 600;
    color: #e2e8f0;
  }

  .category-badge {
    font-size: 10px;
    padding: 2px 8px;
    border-radius: 4px;
    background: rgba(148, 163, 184, 0.1);
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-left: auto;
  }

  .suggestion-desc {
    font-size: 13px;
    color: #94a3b8;
    line-height: 1.7;
    margin: 0;
  }

  .suggestion-example {
    margin-top: 10px;
    padding: 10px 14px;
    background: rgba(15, 23, 42, 0.5);
    border-left: 3px solid rgba(96, 165, 250, 0.4);
    border-radius: 0 8px 8px 0;
    font-size: 12px;
    color: #94a3b8;
    font-family: 'Cascadia Code', 'Fira Code', monospace;
    line-height: 1.6;
  }

  /* ── Industry Keywords ── */
  .industry-keywords {
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.06);
    border-radius: 14px;
    padding: 20px;
  }

  .industry-desc {
    font-size: 13px;
    color: #64748b;
    margin-bottom: 14px;
    line-height: 1.6;
  }

  .industry-kw-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .industry-kw {
    padding: 5px 12px;
    border-radius: 20px;
    font-size: 12px;
    background: rgba(139, 92, 246, 0.1);
    color: #a78bfa;
    border: 1px solid rgba(139, 92, 246, 0.15);
    cursor: pointer;
    transition: all 0.2s;
  }

  .industry-kw:hover {
    background: rgba(139, 92, 246, 0.2);
  }

  /* ── Requirements ── */
  .req-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 30px;
  }

  .req-card {
    background: rgba(30, 41, 59, 0.4);
    border: 1px solid rgba(148, 163, 184, 0.06);
    border-radius: 12px;
    padding: 16px;
  }

  .req-label {
    font-size: 11px;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }

  .req-value {
    font-size: 14px;
    font-weight: 600;
    color: #e2e8f0;
  }

  /* ── Copy Bar ── */
  .copy-bar {
    display: flex;
    justify-content: center;
    gap: 10px;
    margin: 20px 0;
  }

  .copy-btn {
    background: rgba(30, 41, 59, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.1);
    border-radius: 8px;
    color: #94a3b8;
    padding: 8px 16px;
    font-size: 12px;
    cursor: pointer;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .copy-btn:hover {
    color: #e2e8f0;
    border-color: rgba(96, 165, 250, 0.3);
  }

  /* ── AI Deep Analysis ── */
  .ai-badge {
    font-size: 10px;
    padding: 3px 10px;
    border-radius: 20px;
    background: linear-gradient(135deg, rgba(96,165,250,0.15), rgba(139,92,246,0.15));
    color: #a78bfa;
    border: 1px solid rgba(139, 92, 246, 0.2);
    margin-left: 8px;
    font-weight: 600;
    letter-spacing: 0.5px;
  }

  .ai-card {
    background: rgba(30, 41, 59, 0.5);
    border: 1px solid rgba(139, 92, 246, 0.12);
    border-radius: 16px;
    padding: 24px;
    position: relative;
    overflow: hidden;
  }

  .ai-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, #60a5fa, #a78bfa, #f472b6);
  }

  .ai-score-row {
    display: flex;
    align-items: center;
    gap: 20px;
    margin-bottom: 24px;
  }

  .ai-score-ring {
    position: relative;
    width: 80px;
    height: 80px;
    flex-shrink: 0;
  }

  .ai-score-ring svg { transform: rotate(0deg); }

  .ai-score-num {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    font-size: 22px;
    font-weight: 800;
  }

  .ai-fit-summary { flex: 1; }
  .ai-fit-label {
    font-size: 13px;
    font-weight: 600;
    color: #a78bfa;
    margin-bottom: 6px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .ai-fit-text {
    font-size: 14px;
    color: #cbd5e1;
    line-height: 1.7;
    margin: 0;
  }

  .ai-columns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 20px;
  }

  .ai-col {
    background: rgba(15, 23, 42, 0.4);
    border-radius: 12px;
    padding: 16px;
  }

  .ai-col-title {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 10px;
  }

  .strengths-title { color: #4ade80; }
  .weaknesses-title { color: #facc15; }
  .plan-title { color: #60a5fa; }

  .ai-item {
    font-size: 13px;
    color: #94a3b8;
    line-height: 1.7;
    padding: 2px 0;
  }

  .strength-item { border-left: 2px solid rgba(34, 197, 94, 0.3); padding-left: 10px; margin-bottom: 6px; }
  .weakness-item { border-left: 2px solid rgba(250, 204, 21, 0.3); padding-left: 10px; margin-bottom: 6px; }

  .ai-tailored {
    background: rgba(15, 23, 42, 0.5);
    border: 1px solid rgba(139, 92, 246, 0.1);
    border-radius: 12px;
    padding: 18px;
    margin-bottom: 16px;
  }

  .ai-tailored-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 13px;
    font-weight: 600;
    color: #a78bfa;
    margin-bottom: 12px;
  }

  .ai-tailored-text {
    font-size: 13px;
    color: #cbd5e1;
    line-height: 1.8;
    margin: 0;
    font-style: italic;
  }

  .ai-bullet {
    font-size: 13px;
    color: #cbd5e1;
    line-height: 1.7;
    padding: 4px 0;
    border-left: 2px solid rgba(96, 165, 250, 0.3);
    padding-left: 12px;
    margin-bottom: 6px;
  }

  .ai-plan {
    background: rgba(15, 23, 42, 0.4);
    border-radius: 12px;
    padding: 16px;
  }

  .ai-plan-step {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 10px;
  }

  .step-num {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: linear-gradient(135deg, #3b82f6, #8b5cf6);
    color: white;
    font-size: 12px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .step-text {
    font-size: 13px;
    color: #94a3b8;
    line-height: 1.6;
    padding-top: 2px;
  }

  /* ── AI Tools Grid ── */
  .ai-tools-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }

  .ai-tool-card {
    background: rgba(30, 41, 59, 0.5);
    border: 1px solid rgba(148, 163, 184, 0.08);
    border-radius: 14px;
    padding: 22px 18px;
    text-align: center;
    cursor: pointer;
    transition: all 0.3s;
    position: relative;
    overflow: hidden;
  }

  .ai-tool-card::before {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, rgba(96,165,250,0.06), rgba(139,92,246,0.06));
    opacity: 0;
    transition: opacity 0.3s;
  }

  .ai-tool-card:hover {
    border-color: rgba(139, 92, 246, 0.25);
    transform: translateY(-3px);
    box-shadow: 0 8px 30px rgba(139, 92, 246, 0.15);
  }

  .ai-tool-card:hover::before { opacity: 1; }

  .ai-tool-icon { font-size: 28px; margin-bottom: 10px; }
  .ai-tool-title {
    font-size: 14px;
    font-weight: 600;
    color: #e2e8f0;
    margin-bottom: 6px;
  }
  .ai-tool-desc {
    font-size: 11px;
    color: #64748b;
    line-height: 1.5;
  }
</style>
</head>
<body>
<div class="report-container">

  <!-- Top Bar -->
  <div class="top-bar">
    <button class="back-btn" onclick="vscode.postMessage({command:'back'})">← New Analysis</button>
    <button class="export-btn" onclick="vscode.postMessage({command:'exportReport'})">
      📥 Export Report
    </button>
  </div>

  <!-- Hero Score -->
  <div class="score-hero">
    <div class="score-ring-container">
      <div class="score-ring">
        <svg viewBox="0 0 160 160">
          <circle class="ring-bg" cx="80" cy="80" r="70"/>
          <circle class="ring-progress" cx="80" cy="80" r="70"/>
        </svg>
        <div class="score-value">
          <div class="score-number">${s.overall}</div>
          <div class="score-max">/ 100</div>
        </div>
      </div>
    </div>
    <div class="score-label">${scoreLabel}</div>
    <div class="job-meta">
      <strong>${esc(result.jobTitle)}</strong>${result.company !== "Unknown Company" ? ` at ${esc(result.company)}` : ""}
    </div>
  </div>

  <!-- Sub-scores -->
  <div class="subscores-grid">
    ${renderSubscore("Keywords", s.keywordMatch, "🔑")}
    ${renderSubscore("Skills", s.skillsAlignment, "⚡")}
    ${renderSubscore("Experience", s.experienceRelevance, "💼")}
    ${renderSubscore("Format", s.formatting, "📋")}
    ${renderSubscore("Verbs", s.actionVerbs, "✍️")}
  </div>

  <!-- Job Requirements -->
  ${
    result.requiredExperience || result.requiredEducation
      ? `
  <div class="req-grid">
    ${
      result.requiredExperience
        ? `
    <div class="req-card">
      <div class="req-label">Required Experience</div>
      <div class="req-value">📅 ${esc(result.requiredExperience)}</div>
    </div>`
        : ""
    }
    ${
      result.requiredEducation
        ? `
    <div class="req-card">
      <div class="req-label">Required Education</div>
      <div class="req-value">🎓 ${esc(result.requiredEducation)}</div>
    </div>`
        : ""
    }
  </div>`
      : ""
  }

  <!-- Keywords Analysis -->
  <div class="section">
    <div class="section-header">
      <h2 class="section-title">
        <span class="section-icon">🔑</span>
        Keyword Analysis
      </h2>
    </div>

    <div class="keyword-stats">
      <div class="keyword-stat">
        <div class="stat-value">${result.keywords.length}</div>
        <div class="stat-label">Total Found</div>
      </div>
      <div class="keyword-stat matched">
        <div class="stat-value">${result.matchedKeywords.length}</div>
        <div class="stat-label">Matched</div>
      </div>
      <div class="keyword-stat missing">
        <div class="stat-value">${result.missingKeywords.length}</div>
        <div class="stat-label">Missing</div>
      </div>
      <div class="keyword-stat">
        <div class="stat-value">${result.keywords.length > 0 ? Math.round((result.matchedKeywords.length / result.keywords.length) * 100) : 0}%</div>
        <div class="stat-label">Match Rate</div>
      </div>
    </div>

    <div class="keywords-container">
      ${renderKeywordGroup(
        "Technical Skills",
        result.keywords.filter((k) => k.category === "hard-skill"),
      )}
      ${renderKeywordGroup(
        "Tools & Platforms",
        result.keywords.filter((k) => k.category === "tool"),
      )}
      ${renderKeywordGroup(
        "Soft Skills",
        result.keywords.filter((k) => k.category === "soft-skill"),
      )}
      ${renderKeywordGroup(
        "Certifications",
        result.keywords.filter((k) => k.category === "certification"),
      )}
      ${renderKeywordGroup(
        "Action Verbs",
        result.keywords.filter((k) => k.category === "action-verb"),
      )}
      ${renderKeywordGroup(
        "Education",
        result.keywords.filter((k) => k.category === "education"),
      )}
    </div>

    <div class="copy-bar">
      <button class="copy-btn" onclick="copyMissing()">
        📋 Copy Missing Keywords
      </button>
      <button class="copy-btn" onclick="copyAll()">
        📋 Copy All Keywords
      </button>
    </div>
  </div>

  <!-- Optimization Suggestions -->
  <div class="section">
    <div class="section-header">
      <h2 class="section-title">
        <span class="section-icon">💡</span>
        Optimization Suggestions
      </h2>
      <span class="section-badge" style="background:rgba(251,146,60,0.12);color:#fb923c;">
        ${result.suggestions.length} tips
      </span>
    </div>

    ${result.suggestions
      .map(
        (sug) => `
    <div class="suggestion-card">
      <div class="suggestion-header">
        <span class="priority-badge ${sug.priority}">${sug.priority}</span>
        <span class="suggestion-title">${esc(sug.title)}</span>
        <span class="category-badge">${sug.category}</span>
      </div>
      <p class="suggestion-desc">${esc(sug.description)}</p>
      ${sug.example ? `<div class="suggestion-example">${esc(sug.example)}</div>` : ""}
    </div>
    `,
      )
      .join("")}
  </div>

  <!-- Industry Keywords -->
  ${
    result.industryKeywords.length > 0
      ? `
  <div class="section">
    <div class="section-header">
      <h2 class="section-title">
        <span class="section-icon">🏭</span>
        Industry Keyword Suggestions
      </h2>
    </div>

    <div class="industry-keywords">
      <p class="industry-desc">
        Based on the detected role "<strong>${esc(result.jobTitle)}</strong>", these industry-standard keywords
        are commonly expected but missing from your resume. Click to copy.
      </p>
      <div class="industry-kw-wrap">
        ${result.industryKeywords
          .map(
            (kw) => `
          <span class="industry-kw" onclick="vscode.postMessage({command:'copyKeywords',text:'${esc(kw)}'})">
            + ${esc(kw)}
          </span>
        `,
          )
          .join("")}
      </div>
    </div>
  </div>`
      : ""
  }

  <!-- AI-Powered Deep Analysis -->
  ${
    aiResult && aiResult.overallScore > 0
      ? `
  <div class="section">
    <div class="section-header">
      <h2 class="section-title">
        <span class="section-icon">🤖</span>
        AI Deep Analysis
        <span class="ai-badge">OpenAI</span>
      </h2>
    </div>

    <div class="ai-card">
      <div class="ai-score-row">
        <div class="ai-score-ring">
          <svg viewBox="0 0 80 80" width="80" height="80">
            <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(148,163,184,0.08)" stroke-width="6"/>
            <circle cx="40" cy="40" r="34" fill="none" stroke="${aiResult.overallScore >= 70 ? "#4ade80" : aiResult.overallScore >= 45 ? "#facc15" : "#f87171"}"
              stroke-width="6" stroke-linecap="round" stroke-dasharray="${Math.round(aiResult.overallScore * 2.14)} 214" transform="rotate(-90 40 40)"/>
          </svg>
          <div class="ai-score-num" style="color:${aiResult.overallScore >= 70 ? "#4ade80" : aiResult.overallScore >= 45 ? "#facc15" : "#f87171"}">${aiResult.overallScore}</div>
        </div>
        <div class="ai-fit-summary">
          <div class="ai-fit-label">AI Fit Assessment</div>
          <p class="ai-fit-text">${esc(aiResult.fitSummary)}</p>
        </div>
      </div>

      <div class="ai-columns">
        <div class="ai-col">
          <div class="ai-col-title strengths-title">✅ Strengths</div>
          ${aiResult.strengths.map((s) => `<div class="ai-item strength-item">• ${esc(s)}</div>`).join("")}
        </div>
        <div class="ai-col">
          <div class="ai-col-title weaknesses-title">⚠️ Gaps</div>
          ${aiResult.weaknesses.map((w) => `<div class="ai-item weakness-item">• ${esc(w)}</div>`).join("")}
        </div>
      </div>

      ${
        aiResult.tailoredSummary
          ? `
      <div class="ai-tailored">
        <div class="ai-tailored-header">
          <span>✨ AI-Tailored Professional Summary</span>
          <button class="copy-btn" onclick="vscode.postMessage({command:'copyText',text:${JSON.stringify(aiResult.tailoredSummary)}})">📋 Copy</button>
        </div>
        <p class="ai-tailored-text">${esc(aiResult.tailoredSummary)}</p>
      </div>`
          : ""
      }

      ${
        aiResult.tailoredBullets.length > 0
          ? `
      <div class="ai-tailored">
        <div class="ai-tailored-header">
          <span>🎯 AI-Optimized Resume Bullets</span>
          <button class="copy-btn" onclick="vscode.postMessage({command:'copyText',text:${JSON.stringify(aiResult.tailoredBullets.join("\n"))}})">📋 Copy All</button>
        </div>
        ${aiResult.tailoredBullets.map((b) => `<div class="ai-bullet">• ${esc(b)}</div>`).join("")}
      </div>`
          : ""
      }

      ${
        aiResult.improvementPlan.length > 0
          ? `
      <div class="ai-plan">
        <div class="ai-col-title plan-title">📋 Improvement Plan</div>
        ${aiResult.improvementPlan
          .map(
            (step, i) => `
          <div class="ai-plan-step">
            <span class="step-num">${i + 1}</span>
            <span class="step-text">${esc(step)}</span>
          </div>
        `,
          )
          .join("")}
      </div>`
          : ""
      }
    </div>
  </div>`
      : ""
  }

  <!-- AI Action Buttons -->
  <div class="section">
    <div class="section-header">
      <h2 class="section-title">
        <span class="section-icon">⚡</span>
        AI-Powered Tools
      </h2>
    </div>

    <div class="ai-tools-grid">
      <div class="ai-tool-card" onclick="vscode.postMessage({command:'generateCoverLetter'})">
        <div class="ai-tool-icon">📝</div>
        <div class="ai-tool-title">Generate Cover Letter</div>
        <div class="ai-tool-desc">AI writes a tailored cover letter matching this specific job description</div>
      </div>
      <div class="ai-tool-card" onclick="vscode.postMessage({command:'tailorResume'})">
        <div class="ai-tool-icon">🎯</div>
        <div class="ai-tool-title">Tailor Resume</div>
        <div class="ai-tool-desc">Get AI-rewritten bullets, summary, and skills optimized for this role</div>
      </div>
      <div class="ai-tool-card" onclick="vscode.postMessage({command:'interviewPrep'})">
        <div class="ai-tool-icon">🎤</div>
        <div class="ai-tool-title">Interview Prep</div>
        <div class="ai-tool-desc">Generate likely interview questions with suggested answers based on your profile</div>
      </div>
    </div>
  </div>

</div>

<script>
  const vscode = acquireVsCodeApi();

  function copyMissing() {
    const missing = ${JSON.stringify(result.missingKeywords.map((k) => k.text))};
    vscode.postMessage({ command: 'copyKeywords', text: missing.join(', ') });
  }

  function copyAll() {
    const all = ${JSON.stringify(result.keywords.map((k) => k.text))};
    vscode.postMessage({ command: 'copyKeywords', text: all.join(', ') });
  }
</script>
</body>
</html>`;
}

// ─── Render Helpers ──────────────────────────────────────────────────────────

function renderSubscore(label: string, value: number, icon: string): string {
  const color = value >= 70 ? "#4ade80" : value >= 45 ? "#facc15" : "#f87171";
  return `
    <div class="subscore-card">
      <div style="font-size:18px;margin-bottom:6px">${icon}</div>
      <div class="subscore-value" style="color:${color}">${value}</div>
      <div class="subscore-label">${label}</div>
      <div class="subscore-bar">
        <div class="subscore-bar-fill" style="width:${value}%;background:${color}"></div>
      </div>
    </div>`;
}

function renderKeywordGroup(title: string, keywords: ATSKeyword[]): string {
  if (keywords.length === 0) {
    return "";
  }

  return `
    <div class="keyword-group">
      <div class="keyword-group-title">${title} (${keywords.length})</div>
      <div class="keywords-wrap">
        ${keywords
          .map(
            (k) => `
          <span class="keyword-badge ${k.matched ? "matched" : "missing"}" title="Freq: ${k.frequency} | Weight: ${k.weight}">
            <span class="kw-icon"></span>
            ${esc(k.text)}
          </span>
        `,
          )
          .join("")}
      </div>
    </div>`;
}

function getScoreClass(score: number): string {
  if (score >= 70) {
    return "score-high";
  }
  if (score >= 45) {
    return "score-mid";
  }
  return "score-low";
}

// ─── AI Result Panels ────────────────────────────────────────────────────────

/**
 * Show an AI-generated result in a new webview panel (cover letter, tailored resume, interview prep).
 */
export function showAIResultPanel(
  context: vscode.ExtensionContext,
  title: string,
  content: string,
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    "devresumeAIResult",
    `DevResume AI — ${title}`,
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true },
  );

  panel.webview.html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${e(title)}</title>
<style>
  ${getSharedStyles()}
  .ai-result-container {
    max-width: 800px;
    margin: 0 auto;
    padding: 30px 24px;
  }
  .ai-result-header {
    text-align: center;
    margin-bottom: 30px;
  }
  .ai-result-header h1 {
    font-size: 22px;
    font-weight: 700;
    background: linear-gradient(135deg, #60a5fa, #a78bfa, #f472b6);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    margin: 0 0 6px;
  }
  .ai-result-header p {
    color: #64748b;
    font-size: 13px;
  }
  .ai-badge-big {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 14px;
    border-radius: 20px;
    background: linear-gradient(135deg, rgba(96,165,250,0.12), rgba(139,92,246,0.12));
    color: #a78bfa;
    border: 1px solid rgba(139, 92, 246, 0.2);
    font-size: 11px;
    font-weight: 600;
    margin-bottom: 16px;
  }
  .ai-content-card {
    background: rgba(30, 41, 59, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.1);
    border-radius: 16px;
    padding: 28px;
    position: relative;
    overflow: hidden;
  }
  .ai-content-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, #60a5fa, #a78bfa, #f472b6);
  }
  .ai-content-text {
    font-size: 14px;
    color: #cbd5e1;
    line-height: 1.9;
    white-space: pre-wrap;
    font-family: 'Segoe UI', system-ui, sans-serif;
  }
  .ai-actions {
    display: flex;
    gap: 10px;
    margin-top: 20px;
    justify-content: center;
  }
  .ai-action-btn {
    padding: 10px 22px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
    border: none;
  }
  .ai-action-btn.primary {
    background: linear-gradient(135deg, #3b82f6, #8b5cf6);
    color: white;
  }
  .ai-action-btn.primary:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(59, 130, 246, 0.3);
  }
  .ai-action-btn.secondary {
    background: rgba(30, 41, 59, 0.6);
    color: #94a3b8;
    border: 1px solid rgba(148, 163, 184, 0.15);
  }
  .ai-action-btn.secondary:hover {
    color: #e2e8f0;
    border-color: rgba(96, 165, 250, 0.3);
  }
</style>
</head>
<body>
<div class="ai-result-container">
  <div class="ai-result-header">
    <span class="ai-badge-big">🤖 Powered by OpenAI</span>
    <h1>${e(title)}</h1>
    <p>Generated based on your resume profile and the job description</p>
  </div>
  <div class="ai-content-card">
    <div class="ai-content-text">${e(content)}</div>
  </div>
  <div class="ai-actions">
    <button class="ai-action-btn primary" onclick="copyContent()">📋 Copy to Clipboard</button>
    <button class="ai-action-btn secondary" onclick="saveContent()">💾 Save as File</button>
  </div>
</div>
<script>
  const vscode = acquireVsCodeApi();
  const fullContent = ${JSON.stringify(content)};
  function copyContent() {
    vscode.postMessage({ command: 'copy', text: fullContent });
  }
  function saveContent() {
    vscode.postMessage({ command: 'save', text: fullContent, title: ${JSON.stringify(title)} });
  }
</script>
</body>
</html>`;

  panel.webview.onDidReceiveMessage(
    async (msg) => {
      if (msg.command === "copy") {
        await vscode.env.clipboard.writeText(msg.text);
        vscode.window.showInformationMessage("Copied to clipboard!");
      } else if (msg.command === "save") {
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(`${msg.title.replace(/\s+/g, "_")}.txt`),
          filters: { "Text Files": ["txt", "md"] },
        });
        if (uri) {
          await vscode.workspace.fs.writeFile(
            uri,
            Buffer.from(msg.text, "utf-8"),
          );
          vscode.window.showInformationMessage(`Saved to ${uri.fsPath}`);
        }
      }
    },
    undefined,
    context.subscriptions,
  );

  return panel;
}

function e(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ─── Shared Styles ───────────────────────────────────────────────────────────

function getSharedStyles(): string {
  return `
    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }

    ::-webkit-scrollbar { width: 6px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb {
      background: rgba(148, 163, 184, 0.2);
      border-radius: 3px;
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .report-container > *, .input-container > * {
      animation: fadeIn 0.4s ease-out both;
    }

    .report-container > *:nth-child(2) { animation-delay: 0.1s; }
    .report-container > *:nth-child(3) { animation-delay: 0.2s; }
    .report-container > *:nth-child(4) { animation-delay: 0.3s; }
    .report-container > *:nth-child(5) { animation-delay: 0.4s; }
    .report-container > *:nth-child(6) { animation-delay: 0.5s; }

    .spinner {
      display: inline-block;
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255,255,255,0.3);
      border-top-color: white;
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
      vertical-align: middle;
      margin-right: 6px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  `;
}
