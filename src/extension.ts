/**
 * extension.ts
 * Main entry point for the DevResume Intelligence VS Code extension.
 *
 * Flow:
 *  1. First run → Profile setup form (one-time, connects GitHub too)
 *  2. Scans workspace + fetches GitHub repos
 *  3. Dashboard → "Add to Resume" per project
 *  4. Export → PDF-style formatted resume
 *
 * The user never manually updates their resume again.
 */

import * as vscode from "vscode";
import {
  UserProfile,
  SavedProject,
  ProjectAnalysis,
  ATSHistoryEntry,
} from "./types";
import { analyzeWorkspace } from "./analyzer";
import { generateAnalyses } from "./resumeEngine";
import { showSetupForm, showDashboard } from "./webview";
import {
  hasProfile,
  getSavedResume,
  saveProfile,
  addOrUpdateProject,
  removeProject,
} from "./storage";
import { openPdfResume } from "./resumePdf";
import { getGitHubUrl, getProjectDateRange } from "./gitService";
import {
  getGitHubToken,
  fetchAllRepos,
  mapLanguagesToTechStack,
  generateRepoDescription,
  formatGhDate,
  getRepoCommitCount,
  GitHubRepoData,
} from "./githubService";
import { analyzeATS } from "./atsEngine";
import {
  showATSInputForm,
  showATSReport,
  showAIResultPanel,
} from "./atsWebview";
import {
  analyzeATSWithAI,
  generateCoverLetter,
  tailorResumeForJob,
  generateInterviewPrep,
  generateAIBullets,
  AIATSResult,
} from "./aiService";
import {
  configureApiKey,
  getStoredApiKey,
  removeApiKey,
  testOpenAIConnection,
} from "./services/openaiService";

/** Cache the latest analyses so we can refresh the dashboard */
let cachedAnalyses: ProjectAnalysis[] = [];
/** Cache GitHub repos so we don't re-fetch on every dashboard open */
let cachedGitHubRepos: GitHubRepoData[] = [];
/** Cache the last JD text for AI tool callbacks */
let lastJobDescription = "";

/**
 * Called when the extension is activated.
 */
export function activate(context: vscode.ExtensionContext): void {
  void getStoredApiKey(context).then((key) => {
    if (!key) {
      void vscode.window
        .showWarningMessage(
          "Resume Intelligence requires your own OpenAI API key to use AI features.",
          "Configure API Key",
        )
        .then((choice) => {
          if (choice === "Configure API Key") {
            return configureApiKey(context);
          }
          return undefined;
        });
    }
  });

  // Main command: scan workspace + show dashboard
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.generateResume", async () => {
      await runPipeline(context);
    }),
  );

  // Import from GitHub command
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.importGitHub", async () => {
      await importFromGitHub(context);
    }),
  );

  // Edit profile command
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.editProfile", async () => {
      const existing = getSavedResume(context)?.profile;
      await showProfileSetup(context, existing);
    }),
  );

  // ATS Analyzer command
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.atsAnalyzer", async () => {
      await openATSAnalyzer(context);
    }),
  );

  // Configure OpenAI API Key command
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.configureApiKey", async () => {
      await configureApiKey(context, "configure");
    }),
  );

  // Update OpenAI API Key command
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.updateApiKey", async () => {
      await configureApiKey(context, "update");
    }),
  );

  // Remove OpenAI API Key command
  context.subscriptions.push(
    vscode.commands.registerCommand("devresume.removeApiKey", async () => {
      await removeApiKey(context);
    }),
  );

  // Test OpenAI Connection command
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "devresume.testOpenAIConnection",
      async () => {
        await testOpenAIConnection(context);
      },
    ),
  );
}

/**
 * Main pipeline: setup (if needed) → scan workspace + GitHub → dashboard.
 */
async function runPipeline(context: vscode.ExtensionContext): Promise<void> {
  try {
    // Step 1: Ensure user has a profile
    if (!hasProfile(context)) {
      await showProfileSetup(context);
    }

    // Step 2: Scan workspace + fetch GitHub in parallel
    const [analyses, ghRepos] = await Promise.all([
      scanWorkspace(),
      fetchGitHubReposSilently(context),
    ]);

    if (!analyses) {
      return;
    }
    cachedAnalyses = analyses;
    cachedGitHubRepos = ghRepos;

    // Step 3: Show dashboard
    openDashboard(context, analyses, ghRepos);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`DevResume Error: ${msg}`);
  }
}

/**
 * Standalone GitHub import command.
 */
async function importFromGitHub(
  context: vscode.ExtensionContext,
): Promise<void> {
  try {
    if (!hasProfile(context)) {
      await showProfileSetup(context);
    }

    const ghRepos = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "DevResume — Connecting to GitHub",
        cancellable: false,
      },
      async (progress) => {
        const token = await getGitHubToken();
        if (!token) {
          vscode.window.showWarningMessage(
            "GitHub authentication was cancelled.",
          );
          return [];
        }
        return fetchAllRepos(token, progress);
      },
    );

    cachedGitHubRepos = ghRepos;

    if (ghRepos.length === 0) {
      vscode.window.showInformationMessage("No GitHub repositories found.");
      return;
    }

    vscode.window.showInformationMessage(
      `Found ${ghRepos.length} GitHub repositories! Opening dashboard...`,
    );

    openDashboard(context, cachedAnalyses, ghRepos);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`GitHub import error: ${msg}`);
  }
}

/**
 * Try to fetch GitHub repos silently (auto-login if already authorized).
 * Won't prompt user if not already authenticated.
 */
async function fetchGitHubReposSilently(
  _context: vscode.ExtensionContext,
): Promise<GitHubRepoData[]> {
  try {
    // Try to get session without forcing login
    const session = await vscode.authentication.getSession(
      "github",
      ["repo", "read:user"],
      { createIfNone: false },
    );
    if (!session) {
      return [];
    }

    return await fetchAllRepos(session.accessToken);
  } catch {
    return [];
  }
}

/**
 * Show the profile setup form and wait for the user to submit.
 */
function showProfileSetup(
  context: vscode.ExtensionContext,
  existing?: UserProfile,
): Promise<void> {
  return new Promise((resolve) => {
    const onSave = async (profile: UserProfile) => {
      await saveProfile(context, profile);
      vscode.window.showInformationMessage(
        `Profile saved for ${profile.fullName}!`,
      );
      resolve();
    };

    const panel = showSetupForm(context, existing, onSave);

    panel.onDidDispose(() => {
      resolve();
    });
  });
}

/**
 * Scan all workspace folders with a progress bar.
 */
async function scanWorkspace(): Promise<ProjectAnalysis[] | null> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "DevResume Intelligence",
      cancellable: true,
    },
    async (progress, token) => {
      progress.report({ message: "Scanning workspace...", increment: 0 });
      const metadata = await analyzeWorkspace(progress, token);

      if (token.isCancellationRequested) {
        return null;
      }

      progress.report({
        message: "Generating resume bullets...",
        increment: 80,
      });
      const results = generateAnalyses(metadata);

      progress.report({ message: "Done!", increment: 100 });
      return results;
    },
  );
}

/**
 * Open the main dashboard webview.
 */
function openDashboard(
  context: vscode.ExtensionContext,
  analyses: ProjectAnalysis[],
  ghRepos: GitHubRepoData[] = [],
): void {
  const resume = getSavedResume(context);
  if (!resume) {
    vscode.window.showWarningMessage("Please set up your profile first.");
    return;
  }

  showDashboard(
    context,
    analyses,
    resume,
    ghRepos,

    // ── onAddProject (local workspace project) ──
    async (project: SavedProject) => {
      const rootPath =
        analyses.find((a) => a.metadata.name === project.id)?.metadata
          .rootPath || "";

      if (rootPath) {
        const [githubUrl, dateRange] = await Promise.all([
          getGitHubUrl(rootPath),
          getProjectDateRange(rootPath),
        ]);
        project.githubUrl = githubUrl;
        project.startDate = dateRange.start;
        project.endDate = dateRange.end;
      }

      project.source = "local";
      project.addedAt = Date.now();
      await addOrUpdateProject(context, project);
      vscode.window.showInformationMessage(
        `"${project.displayName}" added to your resume!`,
      );
    },

    // ── onAddGitHubProject ──
    async (repoName: string) => {
      const repo = ghRepos.find((r) => r.name === repoName);
      if (!repo) {
        return;
      }

      const techStack = mapLanguagesToTechStack(
        repo.languages,
        repo.topics,
        repo.description,
      );
      const description = generateRepoDescription(repo);

      // Generate bullets for this GitHub project
      const actionVerbs = [
        "Developed",
        "Built",
        "Engineered",
        "Designed",
        "Created",
      ];
      const verb = actionVerbs[repo.name.length % actionVerbs.length];
      const techPhrase =
        techStack.length > 0
          ? techStack.slice(0, 3).join(", ")
          : repo.language || "modern technologies";

      const bullets: string[] = [];
      bullets.push(
        `${verb} ${repo.description || "a software application"} using ${techPhrase}${repo.stars > 0 ? `, gaining ${repo.stars} GitHub stars` : ""}.`,
      );

      if (techStack.length >= 2) {
        bullets.push(
          `Architected a modular codebase integrating ${techStack.slice(0, 4).join(", ")}, following modern software engineering best practices.`,
        );
      }

      // Get commit count
      let commitCount = 0;
      try {
        const token = await getGitHubToken();
        if (token) {
          commitCount = await getRepoCommitCount(token, repo.fullName);
        }
      } catch {
        /* ignore */
      }

      if (commitCount > 0) {
        bullets.push(
          `Maintained an actively developed codebase with ${commitCount}+ commits, demonstrating consistent development practices.`,
        );
      }

      const displayName = repo.name
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());

      const project: SavedProject = {
        id: `gh-${repo.name}`,
        name: repo.name,
        displayName,
        techStack,
        description,
        bullets,
        githubUrl: repo.htmlUrl,
        startDate: formatGhDate(repo.createdAt),
        endDate: formatGhDate(repo.pushedAt),
        addedAt: Date.now(),
        source: "github",
        stars: repo.stars,
        forks: repo.forks,
        commitCount,
      };

      await addOrUpdateProject(context, project);
      vscode.window.showInformationMessage(
        `"${displayName}" imported from GitHub to your resume!`,
      );
    },

    // ── onRemoveProject ──
    async (id: string) => {
      await removeProject(context, id);
      vscode.window.showInformationMessage("Project removed from resume.");
    },

    // ── onEditProfile ──
    async () => {
      const existing = getSavedResume(context)?.profile;
      await showProfileSetup(context, existing);
      openDashboard(context, cachedAnalyses, cachedGitHubRepos);
    },

    // ── onExportResume ──
    async () => {
      const latestResume = getSavedResume(context);
      if (!latestResume) {
        return;
      }

      if (latestResume.projects.length === 0) {
        vscode.window.showWarningMessage(
          'No projects in your resume yet. Click "Add to Resume" on a project first.',
        );
        return;
      }

      openPdfResume(context, latestResume);
    },

    // ── onConnectGitHub ──
    async () => {
      await importFromGitHub(context);
    },

    // ── onOpenATS ──
    async () => {
      await openATSAnalyzer(context);
    },

    // ── onAIBullets ──
    async (projectName: string) => {
      const analyses = cachedAnalyses;
      const match = analyses.find((a) => a.metadata.name === projectName);
      if (!match) {
        vscode.window.showWarningMessage(
          `Project "${projectName}" not found in scan results.`,
        );
        return;
      }

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `AI — Generating bullets for ${projectName}...`,
        },
        async () => {
          const bullets = await generateAIBullets(context, match.metadata);
          if (bullets.length > 0) {
            const content = bullets.map((b) => `• ${b}`).join("\n");
            const choice = await vscode.window.showInformationMessage(
              `AI generated ${bullets.length} bullets for "${projectName}". Copy to clipboard?`,
              "Copy Bullets",
              "Show Full",
            );
            if (choice === "Copy Bullets") {
              await vscode.env.clipboard.writeText(content);
              vscode.window.showInformationMessage(
                "AI bullets copied to clipboard!",
              );
            } else if (choice === "Show Full") {
              const { showAIResultPanel: showPanel } =
                await import("./atsWebview");
              showPanel(context, `AI Bullets — ${projectName}`, content);
            }
          } else {
            vscode.window.showWarningMessage(
              "AI bullet generation failed. Please try again.",
            );
          }
        },
      );
    },
  );
}

// ─── ATS Analyzer ────────────────────────────────────────────────────────────

/** Storage key for ATS analysis history */
const ATS_HISTORY_KEY = "devresume.atsHistory";

/**
 * Open the ATS Analyzer flow: input form → analysis → report.
 */
async function openATSAnalyzer(
  context: vscode.ExtensionContext,
): Promise<void> {
  try {
    // Check if user has a profile (needed for resume comparison)
    if (!hasProfile(context)) {
      const choice = await vscode.window.showWarningMessage(
        "ATS Analyzer needs your resume profile to compare against job descriptions. Set up your profile first?",
        "Set Up Profile",
        "Cancel",
      );
      if (choice === "Set Up Profile") {
        await showProfileSetup(context);
      } else {
        return;
      }
    }

    const resume = getSavedResume(context);
    if (!resume) {
      vscode.window.showWarningMessage("Please set up your profile first.");
      return;
    }

    // Load history
    const history = getATSHistory(context);

    // Show the input form
    showATSInputForm(
      context,
      history,

      // onAnalyze callback
      (jobDescription: string) => {
        lastJobDescription = jobDescription;

        vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: "DevResume — ATS Analysis",
            cancellable: false,
          },
          async (progress) => {
            progress.report({ message: "Parsing job description..." });

            // Run keyword-based + AI analysis in parallel
            const [result, aiResult] = await Promise.all([
              Promise.resolve(analyzeATS(jobDescription, resume)),
              analyzeATSWithAI(context, jobDescription, resume).catch(
                (): AIATSResult | null => null,
              ),
            ]);

            progress.report({ message: "Generating report..." });

            // Save to history
            const finalScore =
              aiResult && aiResult.overallScore > 0
                ? Math.round((result.score.overall + aiResult.overallScore) / 2)
                : result.score.overall;
            const historyEntry: ATSHistoryEntry = {
              id: `ats-${Date.now()}`,
              jobTitle: result.jobTitle,
              company: result.company,
              score: finalScore,
              analyzedAt: result.analyzedAt,
              jobDescriptionPreview: jobDescription.substring(0, 200),
            };
            await saveATSHistory(context, historyEntry);

            // Show the report with AI results
            showATSReport(
              context,
              result,
              () => openATSAnalyzer(context),
              () => {
                vscode.commands.executeCommand("devresume.generateResume");
              },
              aiResult,
              // onGenerateCoverLetter
              async () => {
                await vscode.window.withProgress(
                  {
                    location: vscode.ProgressLocation.Notification,
                    title: "AI — Generating Cover Letter...",
                  },
                  async () => {
                    const letter = await generateCoverLetter(
                      context,
                      lastJobDescription,
                      resume,
                    );
                    showAIResultPanel(context, "Cover Letter", letter);
                  },
                );
              },
              // onTailorResume
              async () => {
                await vscode.window.withProgress(
                  {
                    location: vscode.ProgressLocation.Notification,
                    title: "AI — Tailoring Resume...",
                  },
                  async () => {
                    const tailored = await tailorResumeForJob(
                      context,
                      lastJobDescription,
                      resume,
                    );
                    const content = formatTailoredResume(tailored);
                    showAIResultPanel(context, "Tailored Resume", content);
                  },
                );
              },
              // onInterviewPrep
              async () => {
                await vscode.window.withProgress(
                  {
                    location: vscode.ProgressLocation.Notification,
                    title: "AI — Preparing Interview Questions...",
                  },
                  async () => {
                    const prep = await generateInterviewPrep(
                      context,
                      lastJobDescription,
                      resume,
                    );
                    const content = formatInterviewPrep(prep);
                    showAIResultPanel(
                      context,
                      "Interview Preparation",
                      content,
                    );
                  },
                );
              },
            );
          },
        );
      },

      // onViewHistory callback
      (_id: string) => {
        vscode.window.showInformationMessage(
          "Run a new analysis to get updated results for this role.",
        );
      },
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`ATS Analyzer Error: ${msg}`);
  }
}

/**
 * Get ATS analysis history from globalState.
 */
function getATSHistory(context: vscode.ExtensionContext): ATSHistoryEntry[] {
  const data = context.globalState.get<{ analyses: ATSHistoryEntry[] }>(
    ATS_HISTORY_KEY,
  );
  return data?.analyses || [];
}

/**
 * Save an ATS analysis entry to history (keep last 20).
 */
async function saveATSHistory(
  context: vscode.ExtensionContext,
  entry: ATSHistoryEntry,
): Promise<void> {
  const history = getATSHistory(context);
  history.unshift(entry);
  // Keep only last 20
  if (history.length > 20) {
    history.length = 20;
  }
  await context.globalState.update(ATS_HISTORY_KEY, { analyses: history });
}

// ─── AI Formatting Helpers ───────────────────────────────────────────────────

import { AITailoredResume, AIInterviewPrep } from "./aiService";

function formatTailoredResume(t: AITailoredResume): string {
  if (!t.tailoredTitle && !t.tailoredSummary && t.tailoredSkills.length === 0) {
    return "⚠️ AI Resume Tailoring Failed\n\nYour OpenAI account may have exceeded its quota.\n\nTo fix this:\n1. Check your usage at https://platform.openai.com/usage\n2. Ensure your API key is valid at https://platform.openai.com/api-keys\n3. Run Resume Intelligence: Test OpenAI Connection\n4. Try again";
  }
  const lines: string[] = [];
  if (t.tailoredTitle) {
    lines.push(`📌 TAILORED TITLE\n${t.tailoredTitle}\n`);
  }
  if (t.tailoredSummary) {
    lines.push(`📝 TAILORED SUMMARY\n${t.tailoredSummary}\n`);
  }
  if (t.tailoredSkills.length > 0) {
    lines.push(`⚡ TOP SKILLS FOR THIS ROLE\n${t.tailoredSkills.join(", ")}\n`);
  }
  if (Object.keys(t.tailoredProjectBullets).length > 0) {
    lines.push("🎯 TAILORED PROJECT BULLETS");
    for (const [project, bullets] of Object.entries(t.tailoredProjectBullets)) {
      lines.push(`\n${project}:`);
      for (const b of bullets) {
        lines.push(`  • ${b}`);
      }
    }
    lines.push("");
  }
  if (t.suggestedKeywordsToAdd.length > 0) {
    lines.push(`🔑 KEYWORDS TO ADD\n${t.suggestedKeywordsToAdd.join(", ")}\n`);
  }
  if (t.coverLetterDraft) {
    lines.push(`📨 COVER LETTER DRAFT\n${t.coverLetterDraft}`);
  }
  return lines.join("\n");
}

function formatInterviewPrep(prep: AIInterviewPrep[]): string {
  if (prep.length === 0) {
    return "⚠️ AI Interview Prep Failed\n\nYour OpenAI account may have exceeded its quota.\n\nTo fix this:\n1. Check your usage at https://platform.openai.com/usage\n2. Ensure your API key is valid at https://platform.openai.com/api-keys\n3. Run Resume Intelligence: Test OpenAI Connection\n4. Try again";
  }
  const lines: string[] = ["🎤 INTERVIEW PREPARATION\n"];
  for (let i = 0; i < prep.length; i++) {
    const q = prep[i];
    const typeEmoji =
      q.type === "technical"
        ? "💻"
        : q.type === "behavioral"
          ? "🤝"
          : q.type === "system-design"
            ? "🏗️"
            : "📂";
    lines.push(`${typeEmoji} Q${i + 1}: ${q.question}`);
    lines.push(`\n💡 Suggested Answer:\n${q.suggestedAnswer}`);
    if (q.tips) {
      lines.push(`\n📌 Tip: ${q.tips}`);
    }
    lines.push("\n" + "─".repeat(50) + "\n");
  }
  return lines.join("\n");
}

/**
 * Called when the extension is deactivated.
 */
export function deactivate(): void {
  // Clean-up if needed
}
