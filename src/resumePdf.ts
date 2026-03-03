/**
 * resumePdf.ts
 * Generates a professional PDF-style resume using an HTML template
 * that matches the classic blue-header resume format.
 * Opens in a webview with a print button for saving as PDF.
 */

import * as vscode from "vscode";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import { execFile } from "child_process";
import { SavedResume } from "./types";

/**
 * Open a print-ready resume in a webview panel.
 * User can Ctrl+P / Cmd+P or click the Print button to save as PDF.
 */
export function openPdfResume(
  context: vscode.ExtensionContext,
  resume: SavedResume,
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    "devresumePdf",
    `${resume.profile.fullName} — Resume`,
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true },
  );

  panel.webview.html = buildResumeHtml(resume);

  panel.webview.onDidReceiveMessage(
    async (msg) => {
      if (msg.command === "savePdf") {
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(
            `${resume.profile.fullName.replace(/\s+/g, "_")}_Resume.pdf`,
          ),
          filters: { PDF: ["pdf"] },
        });
        if (uri) {
          await generatePdf(resume, uri.fsPath);
        }
      } else if (msg.command === "saveHtml") {
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(
            `${resume.profile.fullName.replace(/\s+/g, "_")}_Resume.html`,
          ),
          filters: { HTML: ["html"] },
        });
        if (uri) {
          await vscode.workspace.fs.writeFile(
            uri,
            Buffer.from(buildResumeHtml(resume, true), "utf-8"),
          );
          vscode.window.showInformationMessage(
            `✅ Resume saved to ${uri.fsPath}`,
          );
        }
      }
    },
    undefined,
    context.subscriptions,
  );

  return panel;
}

/**
 * Find Chrome or Edge browser executable on the system.
 */
function findBrowser(): string | null {
  const candidates =
    process.platform === "win32"
      ? [
          path.join(
            process.env["PROGRAMFILES"] || "",
            "Google",
            "Chrome",
            "Application",
            "chrome.exe",
          ),
          path.join(
            process.env["PROGRAMFILES(X86)"] || "",
            "Google",
            "Chrome",
            "Application",
            "chrome.exe",
          ),
          path.join(
            process.env["LOCALAPPDATA"] || "",
            "Google",
            "Chrome",
            "Application",
            "chrome.exe",
          ),
          path.join(
            process.env["PROGRAMFILES(X86)"] || "",
            "Microsoft",
            "Edge",
            "Application",
            "msedge.exe",
          ),
          path.join(
            process.env["PROGRAMFILES"] || "",
            "Microsoft",
            "Edge",
            "Application",
            "msedge.exe",
          ),
        ]
      : process.platform === "darwin"
        ? [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
          ]
        : ["google-chrome", "chromium-browser", "microsoft-edge"];

  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) {
        return c;
      }
    } catch {
      /* skip */
    }
  }
  return null;
}

/**
 * Generate a PDF from the resume using headless Chrome/Edge.
 */
async function generatePdf(
  resume: SavedResume,
  outputPath: string,
): Promise<void> {
  const browser = findBrowser();
  if (!browser) {
    vscode.window.showErrorMessage(
      "Could not find Chrome or Edge. Please install one to save as PDF.",
    );
    return;
  }

  const tmpHtml = path.join(os.tmpdir(), `devresume_tmp_${Date.now()}.html`);
  fs.writeFileSync(tmpHtml, buildResumeHtml(resume, true), "utf-8");

  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--print-to-pdf=${outputPath}`,
    "--print-to-pdf-no-header",
    "--no-pdf-header-footer",
    "--run-all-compositor-stages-before-draw",
    tmpHtml,
  ];

  return new Promise((resolve) => {
    execFile(browser, args, { timeout: 30000 }, (err) => {
      // Clean up temp file
      try {
        fs.unlinkSync(tmpHtml);
      } catch {
        /* ignore */
      }

      if (err) {
        vscode.window.showErrorMessage(`PDF generation failed: ${err.message}`);
        resolve();
        return;
      }

      if (fs.existsSync(outputPath)) {
        vscode.window.showInformationMessage(
          `✅ Resume PDF saved to ${outputPath}`,
        );
      } else {
        vscode.window.showErrorMessage(
          "PDF file was not created. Try saving as HTML instead.",
        );
      }
      resolve();
    });
  });
}

/**
 * Build the professional resume HTML matching the blue-header template style.
 * @param standalone - If true, includes print instructions for standalone HTML file
 */
function buildResumeHtml(resume: SavedResume, standalone = false): string {
  const { profile: p, projects } = resume;

  // Contact line
  const contactParts: string[] = [];
  if (p.phone) {
    contactParts.push(p.phone);
  }
  if (p.email) {
    contactParts.push(p.email);
  }
  if (p.linkedin) {
    contactParts.push(`<a href="${esc(p.linkedin)}">LinkedIn</a>`);
  }
  if (p.github) {
    contactParts.push(`<a href="${esc(p.github)}">GitHub</a>`);
  }
  if (p.location) {
    contactParts.push(p.location);
  }
  const contactLine = contactParts.join(" | ");

  // Professional Summary
  const summaryHtml = p.summary
    ? `
    <div class="section">
      <div class="section-title">PROFESSIONAL SUMMARY</div>
      <div class="section-line"></div>
      <p class="summary-text">${esc(p.summary)}</p>
    </div>`
    : "";

  // Technical Skills
  const skillsHtml =
    p.skills.length > 0
      ? `
    <div class="section">
      <div class="section-title">TECHNICAL SKILLS</div>
      <div class="section-line"></div>
      <div class="skills-grid">
        ${p.skills
          .filter((s) => s.items.length > 0)
          .map(
            (s) =>
              `<div class="skill-row"><strong>${esc(s.category)}:</strong> ${esc(s.items.join(", "))}</div>`,
          )
          .join("")}
      </div>
    </div>`
      : "";

  // Professional Experience
  const expHtml =
    p.experience.length > 0
      ? `
    <div class="section">
      <div class="section-title">PROFESSIONAL EXPERIENCE</div>
      <div class="section-line"></div>
      ${p.experience
        .map(
          (e) => `
        <div class="entry">
          <div class="entry-header">
            <div class="entry-left">
              <div class="entry-role">${esc(e.role)}</div>
              <div class="entry-company">${esc(e.company)}${e.location ? " — " + esc(e.location) : ""}</div>
            </div>
            <div class="entry-date">${esc(e.startDate)} - ${esc(e.endDate)}</div>
          </div>
          <ul class="bullets">
            ${e.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}
          </ul>
          ${e.technologies.length > 0 ? `<div class="tech-used"><em>Technologies Used: ${esc(e.technologies.join(", "))}</em></div>` : ""}
        </div>
      `,
        )
        .join("")}
    </div>`
      : "";

  // Projects
  const projHtml =
    projects.length > 0
      ? `
    <div class="section">
      <div class="section-title">PROJECTS</div>
      <div class="section-line"></div>
      ${projects
        .map((proj) => {
          const nameHtml = proj.githubUrl
            ? `<a href="${esc(proj.githubUrl)}" class="proj-link">${esc(proj.displayName)}</a>`
            : esc(proj.displayName);
          return `
        <div class="entry">
          <div class="entry-header">
            <div class="entry-left">
              <div class="entry-role">${nameHtml}</div>
            </div>
            <div class="entry-date">${esc(proj.startDate)} - ${esc(proj.endDate)}</div>
          </div>
          ${proj.description ? `<p class="proj-desc">${esc(proj.description)}</p>` : ""}
          <ul class="bullets">
            ${proj.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}
          </ul>
          <div class="tech-used"><em>Technologies Used: ${esc(proj.techStack.join(", "))}</em></div>
        </div>`;
        })
        .join("")}
    </div>`
      : "";

  // Education
  const eduHtml =
    p.education.length > 0
      ? `
    <div class="section">
      <div class="section-title">EDUCATION</div>
      <div class="section-line"></div>
      ${p.education
        .map(
          (e) => `
        <div class="edu-row">
          <strong>${esc(e.degree)}</strong> | ${esc(e.date)} | ${esc(e.institution)}
        </div>
      `,
        )
        .join("")}
    </div>`
      : "";

  // Certifications
  const certHtml =
    p.certifications.length > 0
      ? `
    <div class="section">
      <div class="section-title">CERTIFICATIONS</div>
      <div class="section-line"></div>
      <p class="cert-text">${esc(p.certifications.join(" | "))}</p>
    </div>`
      : "";

  const printBar = standalone
    ? ""
    : `
    <div class="print-bar no-print">
      <div class="print-info">
        <strong>📄 Your Resume is Ready!</strong>
        <span>Click to save your resume</span>
      </div>
      <div class="print-actions">
        <button class="pbtn pbtn-primary" onclick="savePdf()">💾 Save as PDF</button>
        <button class="pbtn pbtn-secondary" onclick="saveHtml()">💾 Save as HTML</button>
      </div>
    </div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${esc(p.fullName)} — Resume</title>
<style>
  /* ─── Print Bar ─── */
  .print-bar {
    position: sticky; top: 0; z-index: 100;
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 24px;
    background: linear-gradient(135deg, #1e3a5f, #2563eb);
    color: #fff; font-family: 'Segoe UI', sans-serif;
    box-shadow: 0 2px 12px rgba(0,0,0,.2);
  }
  .print-info { display: flex; flex-direction: column; gap: 2px; }
  .print-info strong { font-size: 15px; }
  .print-info span { font-size: 12px; opacity: .8; }
  .print-actions { display: flex; gap: 8px; }
  .pbtn {
    padding: 8px 18px; border: none; border-radius: 8px;
    font-size: 13px; font-weight: 600; cursor: pointer;
    transition: all .2s;
  }
  .pbtn:hover { transform: translateY(-1px); filter: brightness(1.1); }
  .pbtn-primary { background: #fff; color: #1e3a5f; }
  .pbtn-secondary { background: rgba(255,255,255,.15); color: #fff; }

  /* ─── Resume Styles ─── */
  @page {
    size: A4;
    margin: 0;
  }

  @media print {
    .no-print { display: none !important; }
    body { background: #fff !important; margin: 0 !important; }
    .resume { box-shadow: none !important; margin: 0 !important; padding: 0.5in 0.6in !important; max-width: none !important; }
  }

  * { margin: 0; padding: 0; box-sizing: border-box; }

  body {
    font-family: 'Calibri', 'Segoe UI', Arial, sans-serif;
    background: #e5e7eb;
    color: #1a1a2e;
    line-height: 1.45;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .resume {
    max-width: 820px;
    margin: 0 auto;
    background: #fff;
    padding: 0.5in 0.6in;
    box-shadow: 0 4px 30px rgba(0,0,0,.12);
    min-height: 11in;
  }

  /* Header */
  .header { text-align: center; margin-bottom: 6px; }
  .name {
    font-size: 26px; font-weight: 800;
    color: #1a1a2e; letter-spacing: 0.5px;
    text-transform: uppercase;
  }
  .title {
    font-size: 14px; font-weight: 600;
    color: #2563eb; margin-top: 1px;
  }
  .contact {
    font-size: 11.5px; color: #4b5563;
    margin-top: 3px;
  }
  .contact a { color: #2563eb; text-decoration: none; }
  .contact a:hover { text-decoration: underline; }

  /* Section */
  .section { margin-top: 12px; }
  .section-title {
    font-size: 13px; font-weight: 800;
    color: #2563eb; letter-spacing: 1px;
    text-transform: uppercase;
  }
  .section-line {
    height: 2px;
    background: linear-gradient(90deg, #2563eb, #60a5fa);
    margin: 3px 0 8px;
    border-radius: 1px;
  }

  /* Skills */
  .skills-grid { }
  .skill-row {
    font-size: 12px; margin-bottom: 3px;
    line-height: 1.5;
  }
  .skill-row strong { color: #1a1a2e; }

  /* Entries (Experience & Projects) */
  .entry { margin-bottom: 12px; }
  .entry-header {
    display: flex; justify-content: space-between;
    align-items: flex-start;
  }
  .entry-role { font-size: 13px; font-weight: 700; color: #1a1a2e; }
  .entry-company { font-size: 12px; color: #4b5563; font-weight: 600; }
  .entry-date {
    font-size: 11.5px; color: #4b5563; font-weight: 600;
    white-space: nowrap; text-align: right;
  }

  .proj-link { color: #2563eb; text-decoration: none; font-weight: 700; }
  .proj-link:hover { text-decoration: underline; }
  .proj-desc { font-size: 12px; color: #374151; margin: 3px 0; }

  .bullets {
    list-style: disc;
    padding-left: 20px;
    margin-top: 4px;
  }
  .bullets li {
    font-size: 12px;
    margin-bottom: 3px;
    color: #374151;
    line-height: 1.45;
  }

  .tech-used {
    font-size: 11.5px; color: #4b5563;
    margin-top: 4px;
  }

  /* Summary */
  .summary-text {
    font-size: 12px; color: #374151;
    line-height: 1.5;
  }

  /* Education */
  .edu-row {
    font-size: 12px; margin-bottom: 4px;
    line-height: 1.5;
  }

  /* Certifications */
  .cert-text {
    font-size: 12px; color: #374151;
    line-height: 1.5;
  }
</style>
</head>
<body>

${printBar}

<div class="resume">
  <!-- Header -->
  <div class="header">
    <div class="name">${esc(p.fullName)}</div>
    <div class="title">${esc(p.title)}</div>
    <div class="contact">${contactLine}</div>
  </div>

  ${summaryHtml}
  ${skillsHtml}
  ${expHtml}
  ${projHtml}
  ${eduHtml}
  ${certHtml}
</div>

${
  standalone
    ? ""
    : `
<script>
  const vscode = acquireVsCodeApi();
  function savePdf() {
    vscode.postMessage({ command: 'savePdf' });
  }
  function saveHtml() {
    vscode.postMessage({ command: 'saveHtml' });
  }
</script>`
}

</body>
</html>`;
}

function esc(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
