/**
 * webview.ts
 * Two-mode webview:
 *  1) Setup Form — first-time: user fills in their existing resume info
 *  2) Dashboard — shows scanned project, lets user add it to resume with one click
 */

import * as vscode from "vscode";
import {
  ProjectAnalysis,
  SavedResume,
  UserProfile,
  SavedProject,
} from "./types";
import { GitHubRepoData } from "./githubService";

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Show the one-time profile setup form.
 */
export function showSetupForm(
  context: vscode.ExtensionContext,
  existingProfile: UserProfile | undefined,
  onSaveProfile: (profile: UserProfile) => void,
): vscode.WebviewPanel {
  const panel = makePanel("DevResume — Profile Setup");
  panel.webview.html = getSetupHtml(existingProfile || null);

  panel.webview.onDidReceiveMessage(
    (msg) => {
      if (msg.command === "saveProfile") {
        onSaveProfile(msg.profile as UserProfile);
        panel.dispose();
      }
    },
    undefined,
    context.subscriptions,
  );

  return panel;
}

/**
 * Show the project dashboard with analysis results.
 * User can add/update the project in their resume with one click.
 */
export function showDashboard(
  context: vscode.ExtensionContext,
  analyses: ProjectAnalysis[],
  savedResume: SavedResume,
  ghRepos: GitHubRepoData[],
  onAddProject: (project: SavedProject) => void,
  onAddGitHubProject: (repoName: string) => void,
  onRemoveProject: (id: string) => void,
  onEditProfile: () => void,
  onExportResume: () => void,
  onConnectGitHub: () => void,
  onOpenATS: () => void,
  onAIBullets: (projectName: string) => void,
): vscode.WebviewPanel {
  const panel = makePanel("DevResume Intelligence");
  panel.webview.html = getDashboardHtml(analyses, savedResume, ghRepos);

  panel.webview.onDidReceiveMessage(
    async (msg) => {
      switch (msg.command) {
        case "copy":
          await vscode.env.clipboard.writeText(msg.text);
          vscode.window.showInformationMessage("Copied to clipboard!");
          break;
        case "addProject":
          onAddProject(msg.project as SavedProject);
          const updated = (await import("./storage")).getSavedResume(context);
          if (updated) {
            panel.webview.html = getDashboardHtml(analyses, updated, ghRepos);
          }
          break;
        case "addGitHubProject":
          onAddGitHubProject(msg.repoName);
          // Wait a moment then refresh
          setTimeout(async () => {
            const upd = (await import("./storage")).getSavedResume(context);
            if (upd) {
              panel.webview.html = getDashboardHtml(analyses, upd, ghRepos);
            }
          }, 1500);
          break;
        case "removeProject":
          onRemoveProject(msg.id);
          const upd2 = (await import("./storage")).getSavedResume(context);
          if (upd2) {
            panel.webview.html = getDashboardHtml(analyses, upd2, ghRepos);
          }
          break;
        case "editProfile":
          onEditProfile();
          break;
        case "exportResume":
          onExportResume();
          break;
        case "connectGitHub":
          onConnectGitHub();
          break;
        case "openATS":
          onOpenATS();
          break;
        case "aiGenerateBullets":
          onAIBullets(msg.projectName);
          break;
        case "exportJson":
          await exportJson(analyses);
          break;
      }
    },
    undefined,
    context.subscriptions,
  );

  return panel;
}

function makePanel(title: string): vscode.WebviewPanel {
  return vscode.window.createWebviewPanel(
    "devresumeIntelligence",
    title,
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true },
  );
}

async function exportJson(analyses: ProjectAnalysis[]): Promise<void> {
  const uri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file("devresume-analysis.json"),
    filters: { JSON: ["json"] },
  });
  if (uri) {
    await vscode.workspace.fs.writeFile(
      uri,
      Buffer.from(JSON.stringify(analyses, null, 2), "utf-8"),
    );
    vscode.window.showInformationMessage(`Exported to ${uri.fsPath}`);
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
function escAttr(t: string): string {
  return t
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n");
}
function fmtName(name: string): string {
  return name.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Tech brand colors and icons for badge rendering */
interface TechBadgeStyle {
  bg: string;
  fg: string;
  border: string;
  icon: string;
}

const TECH_COLORS: Record<string, TechBadgeStyle> = {
  Python: { bg: "#3776AB22", fg: "#5A9FD4", border: "#3776AB44", icon: "🐍" },
  JavaScript: { bg: "#F7DF1E18", fg: "#F7DF1E", border: "#F7DF1E33", icon: "" },
  TypeScript: { bg: "#3178C622", fg: "#5A9FE4", border: "#3178C644", icon: "" },
  React: { bg: "#61DAFB18", fg: "#61DAFB", border: "#61DAFB33", icon: "⚛️" },
  "Next.js": { bg: "#ffffff12", fg: "#ccc", border: "#ffffff22", icon: "▲" },
  "Node.js": { bg: "#33993322", fg: "#68D668", border: "#33993344", icon: "" },
  "Express.js": { bg: "#ffffff12", fg: "#ccc", border: "#ffffff22", icon: "" },
  NestJS: { bg: "#E0234E22", fg: "#E0234E", border: "#E0234E44", icon: "" },
  Django: { bg: "#092E2022", fg: "#44B78B", border: "#092E2044", icon: "" },
  Flask: { bg: "#ffffff12", fg: "#ccc", border: "#ffffff22", icon: "" },
  FastAPI: { bg: "#00968822", fg: "#00BFA5", border: "#00968844", icon: "⚡" },
  "Spring Boot": {
    bg: "#6DB33F22",
    fg: "#6DB33F",
    border: "#6DB33F44",
    icon: "",
  },
  "Tailwind CSS": {
    bg: "#06B6D422",
    fg: "#06B6D4",
    border: "#06B6D444",
    icon: "",
  },
  MongoDB: { bg: "#47A24822", fg: "#47A248", border: "#47A24844", icon: "🍃" },
  PostgreSQL: {
    bg: "#4169E122",
    fg: "#6E8EF0",
    border: "#4169E144",
    icon: "🐘",
  },
  Redis: { bg: "#DC382D22", fg: "#DC382D", border: "#DC382D44", icon: "" },
  Prisma: { bg: "#2D374822", fg: "#5A67D8", border: "#2D374844", icon: "" },
  SQLAlchemy: { bg: "#D71F0022", fg: "#E85D4A", border: "#D71F0044", icon: "" },
  Docker: { bg: "#2496ED22", fg: "#2496ED", border: "#2496ED44", icon: "🐳" },
  "GitHub Actions": {
    bg: "#ffffff12",
    fg: "#ccc",
    border: "#ffffff22",
    icon: "⚙️",
  },
  "GitLab CI": {
    bg: "#FC6D2622",
    fg: "#FC6D26",
    border: "#FC6D2644",
    icon: "",
  },
  GraphQL: { bg: "#E10098 22", fg: "#E10098", border: "#E1009844", icon: "" },
  WebSockets: { bg: "#ffffff12", fg: "#ccc", border: "#ffffff22", icon: "🔌" },
  Vite: { bg: "#646CFF22", fg: "#646CFF", border: "#646CFF44", icon: "⚡" },
  Webpack: { bg: "#8DD6F922", fg: "#8DD6F9", border: "#8DD6F944", icon: "" },
  "Testing Framework": {
    bg: "#15C21322",
    fg: "#15C213",
    border: "#15C21344",
    icon: "✅",
  },
  pytest: { bg: "#15C21322", fg: "#15C213", border: "#15C21344", icon: "✅" },
  "ML/AI": { bg: "#FF610022", fg: "#FF8C42", border: "#FF610044", icon: "🤖" },
  Pandas: { bg: "#150458 22", fg: "#6E6EB8", border: "#15045844", icon: "" },
  NumPy: { bg: "#4DABCF22", fg: "#4DABCF", border: "#4DABCF44", icon: "" },
  Java: { bg: "#ED8B0022", fg: "#ED8B00", border: "#ED8B0044", icon: "☕" },
  "C#": { bg: "#68217A22", fg: "#9B4DCA", border: "#68217A44", icon: "" },
  ".NET": { bg: "#512BD422", fg: "#7B61FF", border: "#512BD444", icon: "" },
  Maven: { bg: "#C71A3622", fg: "#C71A36", border: "#C71A3644", icon: "" },
  Gradle: { bg: "#02303A22", fg: "#4A9D6E", border: "#02303A44", icon: "" },
  Firebase: { bg: "#FFCA2818", fg: "#FFCA28", border: "#FFCA2833", icon: "🔥" },
  Celery: { bg: "#37814A22", fg: "#37814A", border: "#37814A44", icon: "" },
  Hibernate: { bg: "#59666C22", fg: "#8A9BA5", border: "#59666C44", icon: "" },
  HTML: { bg: "#E34F2622", fg: "#E34F26", border: "#E34F2644", icon: "" },
  CSS: { bg: "#1572B622", fg: "#42A5F5", border: "#1572B644", icon: "" },
  SCSS: { bg: "#CC669922", fg: "#CC6699", border: "#CC669944", icon: "" },
  Go: { bg: "#00ADD822", fg: "#00ADD8", border: "#00ADD844", icon: "" },
  Rust: { bg: "#DEA58422", fg: "#DEA584", border: "#DEA58444", icon: "🦀" },
  Ruby: { bg: "#CC342D22", fg: "#CC342D", border: "#CC342D44", icon: "💎" },
  PHP: { bg: "#777BB422", fg: "#777BB4", border: "#777BB444", icon: "🐘" },
  Swift: { bg: "#F0523822", fg: "#F05238", border: "#F0523844", icon: "" },
  Kotlin: { bg: "#7F52FF22", fg: "#7F52FF", border: "#7F52FF44", icon: "" },
  C: { bg: "#A8B9CC22", fg: "#A8B9CC", border: "#A8B9CC44", icon: "" },
  "C++": { bg: "#00599C22", fg: "#6E9FCF", border: "#00599C44", icon: "" },
  "Vue.js": { bg: "#4FC08D22", fg: "#4FC08D", border: "#4FC08D44", icon: "" },
  Svelte: { bg: "#FF3E0022", fg: "#FF3E00", border: "#FF3E0044", icon: "" },
  Dart: { bg: "#0175C222", fg: "#0175C2", border: "#0175C244", icon: "" },
  SQL: { bg: "#336791 22", fg: "#6E8EF0", border: "#33679144", icon: "" },
  Shell: { bg: "#4EAA2522", fg: "#4EAA25", border: "#4EAA2544", icon: "🐚" },
};

const DEFAULT_BADGE: TechBadgeStyle = {
  bg: "rgba(99,102,241,.14)",
  fg: "#a5b4fc",
  border: "rgba(99,102,241,.2)",
  icon: "",
};

function getTechBadge(name: string): TechBadgeStyle {
  return TECH_COLORS[name] || DEFAULT_BADGE;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SETUP FORM HTML
// ═══════════════════════════════════════════════════════════════════════════════

function getSetupHtml(existing: UserProfile | null): string {
  const p = existing || {
    fullName: "",
    title: "Software Developer",
    email: "",
    phone: "",
    location: "",
    linkedin: "",
    github: "",
    summary: "",
    skills: [
      { category: "Programming Languages", items: [] },
      { category: "Frontend & Frameworks", items: [] },
      { category: "Databases & Platforms", items: [] },
      { category: "Others", items: [] },
    ],
    experience: [],
    education: [],
    certifications: [],
  };

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>Profile Setup</title>
<style>${SHARED_CSS}
.setup-container{max-width:720px;margin:0 auto;padding:24px}
.step{display:none;animation:fadeIn .3s ease}
.step.active{display:block}
@keyframes fadeIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
.step-indicators{display:flex;gap:8px;justify-content:center;margin-bottom:28px}
.step-dot{width:10px;height:10px;border-radius:50%;background:#1e293b;transition:all .3s}
.step-dot.active{background:#6366f1;box-shadow:0 0 8px rgba(99,102,241,.4)}
.step-dot.done{background:#22c55e}
.step-title{font-size:22px;font-weight:700;margin-bottom:4px}
.step-desc{font-size:13px;color:#94a3b8;margin-bottom:20px}
.form-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.form-group{margin-bottom:14px}
.form-group label{display:block;font-size:11px;font-weight:600;color:#94a3b8;margin-bottom:4px;text-transform:uppercase;letter-spacing:.5px}
.form-group input,.form-group textarea{width:100%;padding:10px 12px;background:#0a0e17;border:1px solid #1e293b;border-radius:8px;color:#e2e8f0;font-size:13px;outline:none;transition:border .2s;font-family:inherit}
.form-group input:focus,.form-group textarea:focus{border-color:#6366f1}
.form-group textarea{resize:vertical;min-height:70px}
.skill-row{display:flex;gap:10px;align-items:center;margin-bottom:12px;background:#0d1321;border:1px solid #1e293b;border-radius:12px;padding:14px 16px;transition:all .2s}
.skill-row:hover{border-color:#6366f1;box-shadow:0 0 0 1px rgba(99,102,241,.15)}
.skill-row input{padding:10px 12px;background:#0a0e17;border:1px solid #1e293b;border-radius:8px;color:#e2e8f0;font-size:13px;outline:none;transition:border .2s;font-family:inherit}
.skill-row input:focus{border-color:#6366f1;box-shadow:0 0 0 2px rgba(99,102,241,.15)}
.skill-row input:first-child{width:200px;flex-shrink:0;font-weight:600;color:#a5b4fc}
.skill-row input:nth-child(2){flex:1}
.exp-card{background:#0a0e17;border:1px solid #1e293b;border-radius:10px;padding:16px;margin-bottom:12px}
.exp-card .form-row{margin-bottom:0}
.add-btn{background:transparent;border:2px dashed #1e293b;border-radius:12px;padding:14px;width:100%;color:#6366f1;font-size:14px;font-weight:600;cursor:pointer;transition:all .2s;margin-top:8px}
.add-btn:hover{border-color:#6366f1;background:rgba(99,102,241,.08);transform:translateY(-1px)}
.remove-btn{background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.2);color:#ef4444;cursor:pointer;font-size:14px;padding:6px 10px;border-radius:8px;transition:all .2s;line-height:1}
.remove-btn:hover{background:rgba(239,68,68,.18);border-color:#ef4444}
.nav-row{display:flex;justify-content:space-between;margin-top:24px;padding-top:16px;border-top:1px solid #1e293b}
.bullets-input{width:100%;padding:8px 10px;background:#0a0e17;border:1px solid #1e293b;border-radius:6px;color:#e2e8f0;font-size:12px;margin-bottom:4px;outline:none;font-family:inherit}
.bullets-input:focus{border-color:#6366f1}
.cert-row{display:flex;gap:8px;margin-bottom:6px}
.cert-row input{flex:1}
</style></head><body>
<div class="hero"><div class="hero-glow"></div><div class="hero-content">
  <h1>DevResume Intelligence</h1>
  <p class="tagline">One-time setup — fill in your existing resume details</p>
</div></div>

<div class="setup-container">
  <div class="step-indicators">
    <div class="step-dot active" id="dot0"></div>
    <div class="step-dot" id="dot1"></div>
    <div class="step-dot" id="dot2"></div>
    <div class="step-dot" id="dot3"></div>
    <div class="step-dot" id="dot4"></div>
  </div>

  <!-- STEP 0: Personal Info -->
  <div class="step active" id="step0">
    <div class="step-title">👤 Personal Information</div>
    <div class="step-desc">Basic contact info for your resume header</div>
    <div class="form-row">
      <div class="form-group"><label>Full Name *</label><input id="fullName" value="${esc(p.fullName)}" placeholder="e.g. Tanmay Goel"/></div>
      <div class="form-group"><label>Title</label><input id="title" value="${esc(p.title)}" placeholder="e.g. Software Engineer"/></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Email</label><input id="email" value="${esc(p.email)}" placeholder="your@email.com" type="email"/></div>
      <div class="form-group"><label>Phone</label><input id="phone" value="${esc(p.phone)}" placeholder="+91 9123456789"/></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Location</label><input id="location" value="${esc(p.location)}" placeholder="e.g. Bengaluru"/></div>
      <div class="form-group"><label>LinkedIn URL</label><input id="linkedin" value="${esc(p.linkedin)}" placeholder="https://linkedin.com/in/..."/></div>
    </div>
    <div class="form-group"><label>GitHub URL</label><input id="github" value="${esc(p.github)}" placeholder="https://github.com/..."/></div>
    <div class="form-group"><label>Professional Summary</label><textarea id="summary" rows="3" placeholder="Software engineer with 1+ year of experience...">${esc(p.summary)}</textarea></div>
    <div class="nav-row"><div></div><button class="btn btn-hero" onclick="nextStep()">Next →</button></div>
  </div>

  <!-- STEP 1: Technical Skills -->
  <div class="step" id="step1">
    <div class="step-title">🛠️ Technical Skills</div>
    <div class="step-desc">Add your skills by category (e.g. Languages, Frameworks)</div>
    <div id="skillsContainer">
      ${p.skills
        .map(
          (s, i) => `
        <div class="skill-row" data-skill-idx="${i}">
          <input class="skill-cat" value="${esc(s.category)}" placeholder="Category name"/>
          <input class="skill-items" value="${esc(s.items.join(", "))}" placeholder="Skills (comma-separated, e.g. Python, Java, C++)"/>
          <button class="remove-btn" onclick="removeSkill(${i})" title="Remove">✕</button>
        </div>
      `,
        )
        .join("")}
    </div>
    <button class="add-btn" onclick="addSkill()">+ Add Skill Category</button>
    <div class="nav-row"><button class="btn btn-ghost" onclick="prevStep()">← Back</button><button class="btn btn-hero" onclick="nextStep()">Next →</button></div>
  </div>

  <!-- STEP 2: Experience -->
  <div class="step" id="step2">
    <div class="step-title">💼 Professional Experience</div>
    <div class="step-desc">Add your work experience (skip if none)</div>
    <div id="expContainer">
      ${p.experience
        .map(
          (e, i) => `
        <div class="exp-card" data-exp-idx="${i}">
          <div style="display:flex;justify-content:space-between;margin-bottom:8px"><strong>Experience #${i + 1}</strong><button class="remove-btn" onclick="removeExp(${i})">✕</button></div>
          <div class="form-row">
            <div class="form-group"><label>Role</label><input class="exp-role" value="${esc(e.role)}"/></div>
            <div class="form-group"><label>Company</label><input class="exp-company" value="${esc(e.company)}"/></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Location</label><input class="exp-location" value="${esc(e.location)}"/></div>
            <div class="form-group" style="display:flex;gap:8px">
              <div style="flex:1"><label>Start</label><input class="exp-start" value="${esc(e.startDate)}" placeholder="Jul 2021"/></div>
              <div style="flex:1"><label>End</label><input class="exp-end" value="${esc(e.endDate)}" placeholder="Jun 2022"/></div>
            </div>
          </div>
          <div class="form-group"><label>Bullet Points (one per line)</label>
            <textarea class="exp-bullets" rows="3" placeholder="Built and maintained web server components...">${esc(e.bullets.join("\n"))}</textarea>
          </div>
          <div class="form-group"><label>Technologies Used</label><input class="exp-tech" value="${esc(e.technologies.join(", "))}" placeholder="Python, Django, SQL"/></div>
        </div>
      `,
        )
        .join("")}
    </div>
    <button class="add-btn" onclick="addExp()">+ Add Experience</button>
    <div class="nav-row"><button class="btn btn-ghost" onclick="prevStep()">← Back</button><button class="btn btn-hero" onclick="nextStep()">Next →</button></div>
  </div>

  <!-- STEP 3: Education -->
  <div class="step" id="step3">
    <div class="step-title">🎓 Education</div>
    <div class="step-desc">Add your degrees / qualifications</div>
    <div id="eduContainer">
      ${p.education
        .map(
          (e, i) => `
        <div class="exp-card" data-edu-idx="${i}">
          <div style="display:flex;justify-content:space-between;margin-bottom:8px"><strong>Education #${i + 1}</strong><button class="remove-btn" onclick="removeEdu(${i})">✕</button></div>
          <div class="form-group"><label>Degree</label><input class="edu-degree" value="${esc(e.degree)}" placeholder="Bachelor of Technology"/></div>
          <div class="form-row">
            <div class="form-group"><label>Date</label><input class="edu-date" value="${esc(e.date)}" placeholder="Jun 2022"/></div>
            <div class="form-group"><label>Institution</label><input class="edu-inst" value="${esc(e.institution)}" placeholder="GL Bajaj Institute..."/></div>
          </div>
        </div>
      `,
        )
        .join("")}
    </div>
    <button class="add-btn" onclick="addEdu()">+ Add Education</button>
    <div class="nav-row"><button class="btn btn-ghost" onclick="prevStep()">← Back</button><button class="btn btn-hero" onclick="nextStep()">Next →</button></div>
  </div>

  <!-- STEP 4: Certifications -->
  <div class="step" id="step4">
    <div class="step-title">📜 Certifications</div>
    <div class="step-desc">Add certifications (optional)</div>
    <div id="certContainer">
      ${p.certifications
        .map(
          (c, i) => `
        <div class="cert-row" data-cert-idx="${i}">
          <input class="cert-text" value="${esc(c)}" placeholder="Certificate name"/>
          <button class="remove-btn" onclick="removeCert(${i})">✕</button>
        </div>
      `,
        )
        .join("")}
    </div>
    <button class="add-btn" onclick="addCert()">+ Add Certification</button>
    <div class="nav-row"><button class="btn btn-ghost" onclick="prevStep()">← Back</button><button class="btn btn-hero btn-lg" onclick="submitProfile()">✅ Save Profile & Continue</button></div>
  </div>
</div>

<script>
const vscode = acquireVsCodeApi();
let currentStep = 0;
const totalSteps = 5;

function goToStep(n) {
  document.querySelectorAll('.step').forEach((el,i)=>{el.classList.toggle('active',i===n)});
  document.querySelectorAll('.step-dot').forEach((el,i)=>{
    el.classList.toggle('active',i===n);
    el.classList.toggle('done',i<n);
  });
  currentStep = n;
}
function nextStep(){ if(currentStep<totalSteps-1) goToStep(currentStep+1); }
function prevStep(){ if(currentStep>0) goToStep(currentStep-1); }

// ── Skills ──
let skillCount = ${p.skills.length};
function addSkill(){
  const c = document.getElementById('skillsContainer');
  const div = document.createElement('div');
  div.className='skill-row';
  div.innerHTML='<input class="skill-cat" placeholder="Category name"/><input class="skill-items" placeholder="Skills (comma-separated, e.g. Python, Java, C++)"/><button class="remove-btn" onclick="this.parentElement.remove()" title="Remove">✕</button>';
  c.appendChild(div);
}
function removeSkill(i){ document.querySelector('[data-skill-idx="'+i+'"]')?.remove(); }

// ── Experience ──
let expCount = ${p.experience.length};
function addExp(){
  const c = document.getElementById('expContainer');
  const div = document.createElement('div');
  div.className='exp-card';
  div.innerHTML='<div style="display:flex;justify-content:space-between;margin-bottom:8px"><strong>New Experience</strong><button class="remove-btn" onclick="this.closest(\\'.exp-card\\').remove()">✕</button></div><div class="form-row"><div class="form-group"><label>Role</label><input class="exp-role"/></div><div class="form-group"><label>Company</label><input class="exp-company"/></div></div><div class="form-row"><div class="form-group"><label>Location</label><input class="exp-location"/></div><div class="form-group" style="display:flex;gap:8px"><div style="flex:1"><label>Start</label><input class="exp-start" placeholder="Jul 2021"/></div><div style="flex:1"><label>End</label><input class="exp-end" placeholder="Jun 2022"/></div></div></div><div class="form-group"><label>Bullet Points (one per line)</label><textarea class="exp-bullets" rows="3"></textarea></div><div class="form-group"><label>Technologies Used</label><input class="exp-tech" placeholder="Python, Django, SQL"/></div>';
  c.appendChild(div);
}
function removeExp(i){ document.querySelector('[data-exp-idx="'+i+'"]')?.remove(); }

// ── Education ──
function addEdu(){
  const c = document.getElementById('eduContainer');
  const div = document.createElement('div');
  div.className='exp-card';
  div.innerHTML='<div style="display:flex;justify-content:space-between;margin-bottom:8px"><strong>New Education</strong><button class="remove-btn" onclick="this.closest(\\'.exp-card\\').remove()">✕</button></div><div class="form-group"><label>Degree</label><input class="edu-degree"/></div><div class="form-row"><div class="form-group"><label>Date</label><input class="edu-date" placeholder="Jun 2022"/></div><div class="form-group"><label>Institution</label><input class="edu-inst"/></div></div>';
  c.appendChild(div);
}
function removeEdu(i){ document.querySelector('[data-edu-idx="'+i+'"]')?.remove(); }

// ── Certifications ──
function addCert(){
  const c = document.getElementById('certContainer');
  const div = document.createElement('div');
  div.className='cert-row';
  div.innerHTML='<input class="cert-text" placeholder="Certificate name"/><button class="remove-btn" onclick="this.parentElement.remove()">✕</button>';
  c.appendChild(div);
}
function removeCert(i){ document.querySelector('[data-cert-idx="'+i+'"]')?.remove(); }

// ── Submit ──
function submitProfile(){
  const val = id => document.getElementById(id)?.value?.trim() || '';

  // Skills
  const skills = [];
  document.querySelectorAll('.skill-row').forEach(row=>{
    const cat = row.querySelector('.skill-cat')?.value?.trim();
    const items = row.querySelector('.skill-items')?.value?.trim();
    if(cat && items) skills.push({category:cat, items:items.split(',').map(s=>s.trim()).filter(Boolean)});
  });

  // Experience
  const experience = [];
  document.querySelectorAll('.exp-card').forEach(card=>{
    const role = card.querySelector('.exp-role')?.value?.trim()||'';
    const company = card.querySelector('.exp-company')?.value?.trim()||'';
    if(!role && !company) return;
    experience.push({
      role, company,
      location: card.querySelector('.exp-location')?.value?.trim()||'',
      startDate: card.querySelector('.exp-start')?.value?.trim()||'',
      endDate: card.querySelector('.exp-end')?.value?.trim()||'',
      bullets: (card.querySelector('.exp-bullets')?.value||'').split('\\n').map(s=>s.trim()).filter(Boolean),
      technologies: (card.querySelector('.exp-tech')?.value||'').split(',').map(s=>s.trim()).filter(Boolean),
    });
  });

  // Education
  const education = [];
  document.querySelectorAll('.exp-card').forEach(card=>{
    const degree = card.querySelector('.edu-degree')?.value?.trim();
    if(!degree) return;
    education.push({
      degree,
      date: card.querySelector('.edu-date')?.value?.trim()||'',
      institution: card.querySelector('.edu-inst')?.value?.trim()||'',
    });
  });

  // Certifications
  const certifications = [];
  document.querySelectorAll('.cert-text').forEach(inp=>{
    const v = inp.value?.trim();
    if(v) certifications.push(v);
  });

  const profile = {
    fullName: val('fullName'),
    title: val('title'),
    email: val('email'),
    phone: val('phone'),
    location: val('location'),
    linkedin: val('linkedin'),
    github: val('github'),
    summary: val('summary'),
    skills, experience, education, certifications
  };

  if(!profile.fullName){ alert('Please enter your full name'); goToStep(0); return; }

  vscode.postMessage({command:'saveProfile', profile});
}
</script></body></html>`;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  DASHBOARD HTML
// ═══════════════════════════════════════════════════════════════════════════════

function getScoreColor(s: number): string {
  if (s >= 80) return "#22c55e";
  if (s >= 60) return "#eab308";
  if (s >= 40) return "#f97316";
  return "#ef4444";
}
function getScoreLabel(s: number): string {
  if (s >= 80) return "Excellent";
  if (s >= 60) return "Good";
  if (s >= 40) return "Fair";
  return "Needs Work";
}

function getDashboardHtml(
  analyses: ProjectAnalysis[],
  resume: SavedResume,
  ghRepos: GitHubRepoData[] = [],
): string {
  const savedIds = new Set(resume.projects.map((p) => p.id));

  let totalFiles = 0,
    totalLoc = 0,
    totalCommits = 0;
  const allTech = new Set<string>();
  for (const a of analyses) {
    totalFiles += a.metadata.fileCount;
    totalLoc += a.metadata.linesOfCode;
    totalCommits += a.metadata.commitCount;
    a.metadata.techStack.forEach((t: string) => allTech.add(t));
  }
  const avgScore =
    analyses.length > 0
      ? Math.round(
          analyses.reduce((s, a) => s + a.score.total, 0) / analyses.length,
        )
      : 0;
  const avgColor = getScoreColor(avgScore);

  // Also include tech from GitHub repos and saved projects in allTech
  for (const repo of ghRepos) {
    repo.languages.forEach((l: string) => allTech.add(l));
  }
  for (const p of resume.projects) {
    p.techStack.forEach((t: string) => allTech.add(t));
  }

  const projectCards = analyses
    .map((a, idx) => {
      const m = a.metadata;
      const s = a.score;
      const col = getScoreColor(s.total);
      const isAdded = savedIds.has(m.name);
      const displayName = fmtName(m.name);

      const techs = m.techStack
        .map((t) => {
          const tc = getTechBadge(t);
          return `<span class="tbadge" style="background:${tc.bg};color:${tc.fg};border-color:${tc.border}">${tc.icon ? tc.icon + " " : ""}${esc(t)}</span>`;
        })
        .join("");
      const bullets = a.bullets
        .map(
          (b) =>
            `<div class="b-item" data-text="${esc(b.text)}">
        <span class="b-cat b-${b.category}">${b.category}</span>
        <span class="b-text">${esc(b.text)}</span>
        <span class="b-copy">📋</span>
      </div>`,
        )
        .join("");

      const suggest =
        s.suggestions.length > 0
          ? `
      <div class="suggest-box">
        <div class="suggest-head">💡 Improvement suggestions</div>
        ${s.suggestions.map((x) => `<div class="suggest-row">→ ${esc(x)}</div>`).join("")}
      </div>`
          : "";

      // Prepare project data for the add button
      const projData: SavedProject = {
        id: m.name,
        name: m.name,
        displayName,
        techStack: m.techStack,
        description: m.readmeDescription || a.bullets[0]?.text || "",
        bullets: a.bullets.map((b) => b.text),
        githubUrl: null, // Will be filled by extension.ts
        startDate: "",
        endDate: "",
        addedAt: Date.now(),
      };
      const projJson = JSON.stringify(projData)
        .replace(/'/g, "\\'")
        .replace(/"/g, "&quot;");

      return `
    <div class="card ${isAdded ? "card-added" : ""}">
      <div class="card-head">
        <div>
          <h2 class="card-name">${esc(displayName)}</h2>
          <div class="card-pills">
            ${m.projectTypes
              .filter((t) => t !== "Unknown")
              .map((t) => `<span class="pill">${esc(t)}</span>`)
              .join("")}
            ${isAdded ? '<span class="pill pill-green">✓ In Resume</span>' : ""}
          </div>
        </div>
        <div class="card-ring">
          <svg viewBox="0 0 80 80" width="56" height="56">
            <circle cx="40" cy="40" r="32" fill="none" stroke="#1e293b" stroke-width="5"/>
            <circle class="anim-ring" cx="40" cy="40" r="32" fill="none" stroke="${col}" stroke-width="5"
              stroke-dasharray="${(s.total / 100) * 201} 201" stroke-linecap="round" transform="rotate(-90 40 40)"/>
          </svg>
          <div class="card-ring-num" style="color:${col}">${s.total}</div>
        </div>
      </div>

      <div class="bars">
        <div class="bar-row"><span class="bar-lbl"><span class="dot" style="background:#3b82f6"></span>Size</span><div class="bar-track"><div class="bar-fill" style="width:${(s.breakdown.projectSize / 30) * 100}%;background:#3b82f6"></div></div><span class="bar-num">${s.breakdown.projectSize}/30</span></div>
        <div class="bar-row"><span class="bar-lbl"><span class="dot" style="background:#8b5cf6"></span>Commits</span><div class="bar-track"><div class="bar-fill" style="width:${(s.breakdown.commitDepth / 30) * 100}%;background:#8b5cf6"></div></div><span class="bar-num">${s.breakdown.commitDepth}/30</span></div>
        <div class="bar-row"><span class="bar-lbl"><span class="dot" style="background:#06b6d4"></span>Tech</span><div class="bar-track"><div class="bar-fill" style="width:${(s.breakdown.techDiversity / 40) * 100}%;background:#06b6d4"></div></div><span class="bar-num">${s.breakdown.techDiversity}/40</span></div>
      </div>

      <div class="mets">
        <div class="met"><div class="met-i">📄</div><div class="met-v">${m.fileCount.toLocaleString()}</div><div class="met-l">Files</div></div>
        <div class="met"><div class="met-i">💻</div><div class="met-v">${m.linesOfCode.toLocaleString()}</div><div class="met-l">Lines</div></div>
        <div class="met"><div class="met-i">📊</div><div class="met-v">${m.commitCount.toLocaleString()}</div><div class="met-l">Commits</div></div>
        <div class="met"><div class="met-i">📦</div><div class="met-v">${m.dependencies.length}</div><div class="met-l">Deps</div></div>
      </div>

      ${techs ? `<div class="tech-section"><div class="sec-label">TECH STACK</div><div class="tech-wrap">${techs}</div></div>` : ""}

      <div class="bullet-section">
        <div class="sec-label">RESUME BULLET POINTS</div>
        ${bullets}
      </div>

      <div class="card-btns">
        ${
          isAdded
            ? `<button class="btn btn-added" disabled>✓ Added to Resume</button>
             <button class="btn btn-outline btn-danger" onclick="removeProject('${esc(m.name)}')">Remove from Resume</button>`
            : `<button class="btn btn-hero" onclick="addProject('${projJson}')">⚡ Add to Resume</button>`
        }
        <button class="btn btn-outline" onclick="copyBullets(${idx})">📋 Copy Bullets</button>
        <button class="btn btn-outline btn-ai" onclick="aiGenBullets('${esc(m.name)}')">🤖 AI Bullets</button>
      </div>

      ${suggest}
    </div>`;
    })
    .join("");

  // Saved projects list
  const savedSection =
    resume.projects.length > 0
      ? `
    <div class="section-block">
      <div class="section-heading">📄 Projects in Your Resume (${resume.projects.length})</div>
      ${resume.projects
        .map(
          (p) => `
        <div class="saved-row">
          <div class="saved-info">
            <strong>${esc(p.displayName)}</strong>
            <div class="tech-wrap" style="margin-top:4px">${p.techStack
              .slice(0, 6)
              .map((t) => {
                const tc = getTechBadge(t);
                return `<span class="tbadge" style="background:${tc.bg};color:${tc.fg};border-color:${tc.border};font-size:10px;padding:2px 8px">${tc.icon ? tc.icon + " " : ""}${esc(t)}</span>`;
              })
              .join("")}</div>
            ${p.githubUrl ? `<a class="saved-link" href="${esc(p.githubUrl)}">${esc(p.githubUrl)}</a>` : ""}
          </div>
          <button class="btn btn-outline btn-sm btn-danger" onclick="removeProject('${esc(p.id)}')">✕ Remove</button>
        </div>
      `,
        )
        .join("")}
    </div>`
      : "";

  const perProjectBullets = analyses.map((a) =>
    a.bullets.map((b) => b.text).join("\n"),
  );

  // ── GitHub Repos Section ──
  const ghSection =
    ghRepos.length > 0
      ? `
    <div class="section-block">
      <div class="section-heading">🐙 GitHub Repositories (${ghRepos.length})</div>
      <p class="section-sub">Import projects from your GitHub account into your resume</p>
    </div>
    <div class="gh-grid">
      ${ghRepos
        .map((repo) => {
          const isAdded = savedIds.has("gh-" + repo.name);
          const displayName = repo.name
            .replace(/[-_]/g, " ")
            .replace(/\b\w/g, (c: string) => c.toUpperCase());
          const langBadges = repo.languages
            .slice(0, 5)
            .map((l: string) => {
              const tc = getTechBadge(l);
              return `<span class="tbadge" style="background:${tc.bg};color:${tc.fg};border-color:${tc.border}">${tc.icon ? tc.icon + " " : ""}${esc(l)}</span>`;
            })
            .join("");
          const topicBadges = repo.topics
            .slice(0, 4)
            .map((t: string) => `<span class="pill">${esc(t)}</span>`)
            .join("");

          return `
        <div class="gh-card ${isAdded ? "card-added" : ""}">
          <div class="gh-header">
            <div class="gh-name-row">
              <span class="gh-icon">📦</span>
              <h3 class="gh-name">${esc(displayName)}</h3>
              ${repo.isPrivate ? '<span class="pill pill-private">🔒 Private</span>' : '<span class="pill pill-public">🌐 Public</span>'}
              ${isAdded ? '<span class="pill pill-green">✓ In Resume</span>' : ""}
            </div>
            <div class="gh-stats-row">
              <span class="gh-stat">⭐ ${repo.stars}</span>
              <span class="gh-stat">🍴 ${repo.forks}</span>
              <span class="gh-stat">📏 ${(repo.size / 1024).toFixed(1)} MB</span>
            </div>
          </div>
          ${repo.description ? `<p class="gh-desc">${esc(repo.description)}</p>` : ""}
          ${langBadges ? `<div class="tech-wrap gh-techs">${langBadges}</div>` : ""}
          ${topicBadges ? `<div class="gh-topics">${topicBadges}</div>` : ""}
          <div class="gh-meta">
            <span>Created: ${new Date(repo.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
            <span>Last push: ${new Date(repo.pushedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
          </div>
          <div class="card-btns">
            ${
              isAdded
                ? `<button class="btn btn-added" disabled>✓ Added to Resume</button>
                 <button class="btn btn-outline btn-danger btn-sm" onclick="removeProject('gh-${esc(repo.name)}')">Remove</button>`
                : `<button class="btn btn-hero btn-sm" onclick="addGhProject('${esc(repo.name)}')">⚡ Add to Resume</button>`
            }
            <a class="btn btn-outline btn-sm" href="${esc(repo.htmlUrl)}" target="_blank">🔗 View on GitHub</a>
          </div>
        </div>`;
        })
        .join("")}
    </div>`
      : "";

  const connectGhBtn =
    ghRepos.length === 0
      ? `
    <button class="btn btn-ghost btn-sm" onclick="connectGitHub()">🐙 Connect GitHub</button>`
      : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>DevResume Intelligence</title>
<style>${SHARED_CSS}${DASH_CSS}</style></head><body>

<!-- Hero -->
<div class="hero"><div class="hero-glow"></div><div class="hero-content">
  <div class="logo-row">
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none"><rect width="44" height="44" rx="12" fill="url(#lg)"/><path d="M13 30V14h4.5l4 10.5L25.5 14H30v16h-3.5V19l-3.5 9.5h-2.5L17 19v11H13z" fill="#fff"/><defs><linearGradient id="lg" x1="0" y1="0" x2="44" y2="44"><stop stop-color="#6366f1"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs></svg>
    <div><h1>DevResume Intelligence</h1><p class="tagline">Hi ${esc(resume.profile.fullName)} — scan projects & auto-update your resume</p></div>
  </div>
</div></div>

<!-- Dashboard Bar -->
<div class="dash">
  <div class="dash-left">
    <div class="ring-wrap">
      <svg class="ring" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="50" fill="none" stroke="#1e293b" stroke-width="8"/>
        <circle class="ring-fg anim-ring" cx="60" cy="60" r="50" fill="none" stroke="${avgColor}" stroke-width="8"
          stroke-linecap="round" stroke-dasharray="${(avgScore / 100) * 314.16} 314.16" transform="rotate(-90 60 60)"/>
      </svg>
      <div class="ring-mid"><span class="ring-num" style="color:${avgColor}">${avgScore}</span><span class="ring-label">Score</span></div>
    </div>
  </div>
  <div class="dash-stats">
    <div class="stat-card"><div class="stat-num">${analyses.length}</div><div class="stat-name">Scanned</div></div>
    <div class="stat-card"><div class="stat-num">${resume.projects.length}</div><div class="stat-name">In Resume</div></div>
    <div class="stat-card"><div class="stat-num">${totalLoc.toLocaleString()}</div><div class="stat-name">Lines</div></div>
    <div class="stat-card"><div class="stat-num">${allTech.size}</div><div class="stat-name">Technologies</div></div>
  </div>
  <div class="dash-actions">
    <button class="btn btn-hero" onclick="exportResume()">📄 Export Resume File</button>
    <button class="btn btn-ats" onclick="openATS()">🎯 ATS Analyzer</button>
    <button class="btn btn-ghost" onclick="editProfile()">✏️ Edit Profile</button>
    ${connectGhBtn}
  </div>
</div>

<!-- All Tech Stack -->
<div class="section-block">
  <div class="section-heading">🛠️ Tech Stack Overview</div>
  <p class="section-sub">All technologies detected across your projects</p>
  <div class="tech-wrap" style="margin-top:8px">
    ${[...allTech]
      .map((t) => {
        const tc = getTechBadge(t);
        return `<span class="tbadge" style="background:${tc.bg};color:${tc.fg};border-color:${tc.border}">${tc.icon ? tc.icon + " " : ""}${esc(t)}</span>`;
      })
      .join("")}
  </div>
</div>

${savedSection}

${ghSection}

<!-- Scanned Projects -->
<div class="section-block">
  <div class="section-heading">🔍 Scanned Projects</div>
  <p class="section-sub">Click "Add to Resume" to automatically include a project in your resume</p>
</div>

${projectCards}

<div class="footer">DevResume Intelligence</div>

<script>
const vscode = acquireVsCodeApi();
const projBullets = ${JSON.stringify(perProjectBullets)};

function copyBullets(i){ vscode.postMessage({command:'copy',text:projBullets[i]}); }
function editProfile(){ vscode.postMessage({command:'editProfile'}); }
function exportResume(){ vscode.postMessage({command:'exportResume'}); }
function openATS(){ vscode.postMessage({command:'openATS'}); }
function aiGenBullets(name){ vscode.postMessage({command:'aiGenerateBullets', projectName: name}); }
function exportJson(){ vscode.postMessage({command:'exportJson'}); }

function addProject(jsonStr){
  const proj = JSON.parse(jsonStr.replace(/&quot;/g,'"'));
  vscode.postMessage({command:'addProject', project: proj});
}
function removeProject(id){
  vscode.postMessage({command:'removeProject', id});
}
function addGhProject(repoName){
  vscode.postMessage({command:'addGitHubProject', repoName});
}
function connectGitHub(){
  vscode.postMessage({command:'connectGitHub'});
}

document.querySelectorAll('.b-item').forEach(el=>{
  el.addEventListener('click',()=>{
    const t=el.getAttribute('data-text');
    if(t) vscode.postMessage({command:'copy',text:t});
  });
});

setTimeout(()=>document.querySelectorAll('.anim-ring').forEach(el=>el.classList.add('go')),150);
</script></body></html>`;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SHARED CSS
// ═══════════════════════════════════════════════════════════════════════════════

const SHARED_CSS = `
*{margin:0;padding:0;box-sizing:border-box}
:root{--bg:#080c14;--s1:#0f1729;--s2:#182038;--bdr:#1e293b;--t1:#e2e8f0;--t2:#94a3b8;--acc:#6366f1}
body{font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,sans-serif;background:var(--bg);color:var(--t1);line-height:1.6;overflow-x:hidden}
.hero{position:relative;padding:36px 24px 20px;text-align:center;overflow:hidden}
.hero-glow{position:absolute;top:-100px;left:50%;transform:translateX(-50%);width:700px;height:350px;background:radial-gradient(ellipse,rgba(99,102,241,.18)0%,transparent 70%);pointer-events:none}
.hero-content{position:relative;z-index:1}
.logo-row{display:inline-flex;align-items:center;gap:14px;text-align:left}
h1{font-size:28px;font-weight:800;background:linear-gradient(135deg,#818cf8,#c084fc);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
.tagline{color:var(--t2);font-size:13px;margin-top:2px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 16px;border:none;border-radius:10px;font-size:12.5px;font-weight:600;cursor:pointer;transition:all .2s;white-space:nowrap}
.btn:hover{transform:translateY(-1px);filter:brightness(1.08)}
.btn:active{transform:scale(.97)}
.btn-lg{padding:11px 22px;font-size:14px}
.btn-sm{padding:6px 12px;font-size:11px}
.btn-hero{background:linear-gradient(135deg,#6366f1,#a855f7);color:#fff;box-shadow:0 4px 20px rgba(99,102,241,.3)}
.btn-ats{background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff;box-shadow:0 4px 20px rgba(245,158,11,.3);position:relative;overflow:hidden}
.btn-ats::after{content:'';position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.15),transparent);transform:translateX(-100%);animation:atsShimmer 3s infinite}
@keyframes atsShimmer{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
.btn-green{background:linear-gradient(135deg,#22c55e,#16a34a);color:#fff}
.btn-outline{background:transparent;border:1px solid var(--bdr);color:var(--t2)}
.btn-outline:hover{border-color:var(--acc);color:var(--t1)}
.btn-ai{border-color:rgba(139,92,246,.3)!important;color:#a78bfa!important}
.btn-ai:hover{border-color:rgba(139,92,246,.5)!important;color:#c4b5fd!important;background:rgba(139,92,246,.08)!important}
.btn-ghost{background:var(--s2);color:var(--t2)}
.btn-ghost:hover{color:var(--t1)}
.btn-added{background:#22c55e22;color:#22c55e;cursor:default}
.btn-danger{color:#ef4444;border-color:#ef444433}
.btn-danger:hover{border-color:#ef4444;background:rgba(239,68,68,.08)}
.footer{text-align:center;padding:22px;font-size:11px;color:var(--t2);opacity:.4}
`;

const DASH_CSS = `
.dash{display:flex;align-items:center;gap:20px;max-width:980px;margin:0 auto 24px;background:var(--s1);border:1px solid var(--bdr);border-radius:16px;padding:20px 24px}
.dash-left{flex-shrink:0}
.ring-wrap{position:relative;width:76px;height:76px}
.ring{width:76px;height:76px}
.ring-fg{stroke-dashoffset:314.16;transition:stroke-dashoffset 1.4s cubic-bezier(.4,0,.2,1)}
.ring-fg.go{stroke-dashoffset:0}
.ring-mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.ring-num{font-size:22px;font-weight:800;line-height:1}
.ring-label{font-size:8px;text-transform:uppercase;letter-spacing:1px;color:var(--t2)}
.dash-stats{display:flex;gap:6px;flex:1;justify-content:center}
.stat-card{text-align:center;padding:8px 14px;background:var(--bg);border-radius:10px;min-width:68px}
.stat-num{font-size:17px;font-weight:700;color:#818cf8}
.stat-name{font-size:9px;text-transform:uppercase;letter-spacing:.6px;color:var(--t2)}
.dash-actions{display:flex;flex-direction:column;gap:6px;flex-shrink:0}

.section-block{max-width:980px;margin:0 auto 16px;padding:0 4px}
.section-heading{font-size:17px;font-weight:700;margin-bottom:4px}
.section-sub{font-size:12px;color:var(--t2);margin-bottom:12px}

.saved-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:var(--s1);border:1px solid var(--bdr);border-radius:10px;margin-bottom:6px}
.saved-info{display:flex;flex-direction:column;gap:2px}
.saved-tech{font-size:11px;color:var(--t2)}
.saved-link{font-size:11px;color:#818cf8;text-decoration:none}

.card{max-width:980px;margin:0 auto 18px;background:var(--s1);border:1px solid var(--bdr);border-radius:16px;padding:24px;transition:border-color .3s,box-shadow .3s}
.card:hover{border-color:rgba(99,102,241,.3);box-shadow:0 0 30px rgba(99,102,241,.04)}
.card-added{border-color:#22c55e33}
.card-head{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px}
.card-name{font-size:20px;font-weight:700}
.card-pills{display:flex;gap:5px;margin-top:4px;flex-wrap:wrap}
.pill{background:rgba(99,102,241,.12);color:#818cf8;padding:2px 9px;border-radius:999px;font-size:10px;font-weight:600}
.pill-green{background:rgba(34,197,94,.12);color:#22c55e}
.card-ring{position:relative;width:56px;height:56px;flex-shrink:0}
.card-ring-num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:800}
.anim-ring{stroke-dashoffset:201;transition:stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)}
.anim-ring.go{stroke-dashoffset:0}

.bars{display:flex;flex-direction:column;gap:6px;padding:12px 14px;background:var(--bg);border-radius:10px;margin-bottom:12px}
.bar-row{display:flex;align-items:center;gap:10px}
.bar-lbl{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--t2);min-width:74px}
.dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
.bar-track{flex:1;height:5px;background:#1e293b;border-radius:3px;overflow:hidden}
.bar-fill{height:100%;border-radius:3px;transition:width .8s cubic-bezier(.4,0,.2,1)}
.bar-num{font-size:10px;color:var(--t2);min-width:34px;text-align:right}

.mets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
.met{text-align:center;padding:10px 6px;background:var(--bg);border-radius:10px}
.met-i{font-size:16px;margin-bottom:2px}
.met-v{font-size:17px;font-weight:700;color:#818cf8}
.met-l{font-size:9px;text-transform:uppercase;letter-spacing:.5px;color:var(--t2)}

.tech-section{margin-bottom:12px}
.sec-label{font-size:10px;text-transform:uppercase;letter-spacing:1.2px;color:var(--t2);margin-bottom:7px;font-weight:700}
.tech-wrap{display:flex;flex-wrap:wrap;gap:5px}
.tbadge{padding:4px 12px;border-radius:7px;font-size:11px;font-weight:600;border:1px solid;transition:all .2s;display:inline-flex;align-items:center;gap:4px}
.tbadge:hover{transform:translateY(-1px);filter:brightness(1.15)}

.bullet-section{margin-bottom:12px}
.b-item{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;margin-bottom:4px;background:var(--bg);border-radius:8px;border:1px solid transparent;cursor:pointer;transition:all .2s}
.b-item:hover{border-color:rgba(99,102,241,.25);background:var(--s2)}
.b-cat{flex-shrink:0;padding:2px 6px;border-radius:5px;font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.3px;margin-top:2px}
.b-development{background:rgba(34,197,94,.12);color:#4ade80}
.b-architecture{background:rgba(59,130,246,.12);color:#60a5fa}
.b-performance{background:rgba(249,115,22,.12);color:#fb923c}
.b-collaboration{background:rgba(139,92,246,.12);color:#a78bfa}
.b-text{flex:1;font-size:12.5px;line-height:1.5}
.b-copy{flex-shrink:0;opacity:0;font-size:12px;transition:opacity .2s;color:var(--t2)}
.b-item:hover .b-copy{opacity:1}

.card-btns{display:flex;gap:6px;flex-wrap:wrap}

.suggest-box{margin-top:12px;padding:12px;background:rgba(249,115,22,.04);border:1px solid rgba(249,115,22,.12);border-radius:10px}
.suggest-head{font-size:12px;font-weight:600;margin-bottom:6px;color:#fb923c}
.suggest-row{font-size:11px;color:var(--t2);padding:2px 0}

@media(max-width:700px){
  .dash{flex-direction:column;text-align:center}
  .dash-stats{flex-wrap:wrap;justify-content:center}
  .mets{grid-template-columns:repeat(2,1fr)}
  .card-head{flex-direction:column;gap:10px}
  .gh-grid{grid-template-columns:1fr}
}

/* GitHub Repos */
.gh-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;max-width:980px;margin:0 auto 24px;padding:0 4px}
.gh-card{background:var(--s1);border:1px solid var(--bdr);border-radius:14px;padding:18px;transition:all .3s}
.gh-card:hover{border-color:rgba(99,102,241,.3);box-shadow:0 0 25px rgba(99,102,241,.05)}
.gh-card.card-added{border-color:#22c55e33}
.gh-header{margin-bottom:10px}
.gh-name-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.gh-icon{font-size:18px}
.gh-name{font-size:15px;font-weight:700;flex-shrink:0}
.pill-private{background:rgba(249,115,22,.12);color:#fb923c}
.pill-public{background:rgba(34,197,94,.08);color:#4ade80}
.gh-stats-row{display:flex;gap:12px}
.gh-stat{font-size:11px;color:var(--t2);display:flex;align-items:center;gap:3px}
.gh-desc{font-size:12px;color:var(--t2);margin-bottom:10px;line-height:1.5}
.gh-techs{margin-bottom:8px}
.gh-topics{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}
.gh-meta{display:flex;gap:14px;font-size:10px;color:var(--t2);margin-bottom:10px;opacity:.7}
`;
