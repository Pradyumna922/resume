/**
 * aiService.ts
 * OpenAI integration service for DevResume Intelligence.
 *
 * Powers:
 *  - AI-generated resume bullet points
 *  - AI-enhanced ATS analysis & JD understanding
 *  - Resume tailoring suggestions
 *  - Cover letter drafting
 */

import * as vscode from "vscode";
import * as https from "https";
import { ProjectMetadata, SavedResume, ATSAnalysisResult } from "./types";

/** OpenAI models to try in order — if one fails, try the next */
const OPENAI_MODELS = ["gpt-4o-mini", "gpt-4o"];

/** Max retry attempts per model */
const MAX_RETRIES = 2;

/** Base delay in ms between retries (doubles each retry) */
const RETRY_BASE_DELAY = 2000;

/**
 * Get the OpenAI API key from VS Code settings.
 * Prompts user to set it if not configured.
 */
function getApiKey(): string {
  const key = vscode.workspace
    .getConfiguration("devresume")
    .get<string>("openaiApiKey", "")
    .trim();
  return key;
}

/**
 * Prompt user to enter their OpenAI API key and save it.
 */
export async function promptForApiKey(): Promise<string | undefined> {
  const key = await vscode.window.showInputBox({
    title: "OpenAI API Key",
    prompt:
      "Enter your OpenAI API key. Get one at https://platform.openai.com/api-keys",
    password: true,
    placeHolder: "sk-...",
    ignoreFocusOut: true,
  });
  if (key && key.trim()) {
    await vscode.workspace
      .getConfiguration("devresume")
      .update("openaiApiKey", key.trim(), vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage(
      "✅ OpenAI API key saved! AI features are now active.",
    );
    return key.trim();
  }
  return undefined;
}

// ─── Core API Call ───────────────────────────────────────────────────────────

/**
 * Make a single API call to OpenAI with a specific model.
 * Returns the raw text response or throws with error details.
 */
function callOpenAIOnce(
  prompt: string,
  apiKey: string,
  model: string,
): Promise<string> {
  const body = JSON.stringify({
    model,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
    max_tokens: 4096,
    top_p: 0.9,
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "api.openai.com",
        path: "/v1/chat/completions",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk: Buffer) => {
          data += chunk.toString();
        });
        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            if (json.error) {
              const code = res.statusCode || 0;
              const msg = json.error.message || "OpenAI API error";
              const err = new Error(msg) as any;
              err.statusCode = code;
              err.isRateLimit = code === 429;
              err.isAuthError = code === 403 || code === 401;
              err.isNotFound = code === 404;
              reject(err);
              return;
            }
            const text = json.choices?.[0]?.message?.content || "";
            if (!text) {
              reject(new Error("Empty response from OpenAI API"));
              return;
            }
            resolve(text);
          } catch (e) {
            reject(new Error("Failed to parse OpenAI response"));
          }
        });
      },
    );

    req.on("error", (e: Error) => {
      reject(new Error(`OpenAI API request failed: ${e.message}`));
    });

    req.setTimeout(60000, () => {
      req.destroy();
      reject(new Error("OpenAI API request timed out after 60s"));
    });

    req.write(body);
    req.end();
  });
}

/** Sleep helper */
function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Call OpenAI API with automatic retry, exponential backoff, and model fallback.
 * Tries each model in OPENAI_MODELS with MAX_RETRIES per model.
 */
async function callOpenAI(prompt: string): Promise<string> {
  let apiKey = getApiKey();
  if (!apiKey) {
    const newKey = await promptForApiKey();
    if (!newKey) {
      throw new OpenAIError(
        "NO_KEY",
        "OpenAI API key is required.\n\nSet it via: Settings → DevResume → OpenAI API Key\nOr run command: DevResume: Set API Key",
      );
    }
    apiKey = newKey;
  }

  let lastError: any = null;

  for (const model of OPENAI_MODELS) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        console.log(
          `[DevResume AI] Trying ${model} (attempt ${attempt + 1}/${MAX_RETRIES})...`,
        );
        const result = await callOpenAIOnce(prompt, apiKey, model);
        return result;
      } catch (err: any) {
        lastError = err;
        console.warn(
          `[DevResume AI] ${model} attempt ${attempt + 1} failed:`,
          err.message,
        );

        // Auth errors — no point retrying with same key
        if (err.isAuthError) {
          throw new OpenAIError(
            "AUTH",
            "API key is invalid or has been revoked (401/403).\n\nPlease get a new key at: https://platform.openai.com/api-keys\nThen set it via: Settings → DevResume → OpenAI API Key",
          );
        }

        // Model not found — skip to next model immediately
        if (err.isNotFound) {
          console.log(
            `[DevResume AI] Model ${model} not found, trying next...`,
          );
          break;
        }

        // Rate limit — wait and retry, then try next model
        if (err.isRateLimit) {
          if (attempt < MAX_RETRIES - 1) {
            const delay = RETRY_BASE_DELAY * Math.pow(2, attempt);
            console.log(
              `[DevResume AI] Rate limited, waiting ${delay}ms before retry...`,
            );
            await sleep(delay);
            continue;
          }
          // Exhausted retries for this model, try next
          console.log(
            `[DevResume AI] ${model} quota exhausted, trying next model...`,
          );
          break;
        }

        // Other errors — retry with backoff
        if (attempt < MAX_RETRIES - 1) {
          await sleep(RETRY_BASE_DELAY * Math.pow(2, attempt));
        }
      }
    }
  }

  // All models and retries exhausted
  if (lastError?.isRateLimit) {
    throw new OpenAIError(
      "RATE_LIMIT",
      "All AI models are rate-limited. Your API key has exceeded its quota.\n\n" +
        "Options:\n" +
        "1. Wait a few minutes and try again\n" +
        "2. Check your usage at https://platform.openai.com/usage\n" +
        "3. Upgrade your OpenAI plan for higher limits",
    );
  }

  throw new OpenAIError(
    "UNKNOWN",
    lastError?.message || "AI request failed after all retries.",
  );
}

/**
 * Custom error class for user-friendly OpenAI errors.
 */
class OpenAIError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "OpenAIError";
  }
}

// ─── AI Resume Bullet Generation ─────────────────────────────────────────────

/**
 * Generate AI-powered resume bullet points from project metadata.
 */
export async function generateAIBullets(
  meta: ProjectMetadata,
): Promise<string[]> {
  const prompt = `You are an expert resume writer for software engineers. Generate 4-5 powerful, ATS-optimized resume bullet points for this project.

PROJECT DETAILS:
- Name: ${meta.name}
- Types: ${meta.projectTypes.join(", ")}
- Tech Stack: ${meta.techStack.join(", ")}
- Files: ${meta.fileCount}
- Lines of Code: ${meta.linesOfCode.toLocaleString()}
- Git Commits: ${meta.commitCount}
- Dependencies: ${meta.dependencies.slice(0, 15).join(", ")}
${meta.readmeDescription ? `- Description: ${meta.readmeDescription}` : ""}

RULES:
1. Start each bullet with a strong action verb (Developed, Engineered, Architected, Implemented, etc.)
2. Include specific technologies from the tech stack
3. Quantify impact wherever possible (use the actual metrics provided)
4. Each bullet should be 1 sentence, 15-30 words
5. Focus on achievement and impact, not just tasks
6. Make bullets ATS-friendly with relevant keywords
7. Return ONLY the bullet points, one per line, prefixed with "• "
8. Do NOT include any explanations or headers`;

  try {
    const response = await callOpenAI(prompt);
    const bullets = response
      .split("\n")
      .map((line: string) => line.replace(/^[•\-*]\s*/, "").trim())
      .filter((line: string) => line.length > 20 && line.length < 200);

    return bullets.length > 0 ? bullets : [];
  } catch (error: any) {
    console.error("[DevResume AI] Bullet generation failed:", error);
    if (error instanceof OpenAIError) {
      vscode.window.showWarningMessage(
        `AI Bullets: ${error.code === "RATE_LIMIT" ? "API quota exceeded — check your usage at platform.openai.com/usage" : error.message}`,
      );
    }
    return [];
  }
}

// ─── AI ATS Deep Analysis ────────────────────────────────────────────────────

/**
 * Use AI to perform a deep analysis of resume vs job description.
 */
export async function analyzeATSWithAI(
  jobDescription: string,
  resume: SavedResume,
): Promise<AIATSResult> {
  const resumeText = buildResumeText(resume);

  const prompt = `You are an expert ATS (Applicant Tracking System) analyst and career coach. Analyze this resume against the job description and provide a detailed, actionable report.

JOB DESCRIPTION:
"""
${jobDescription.substring(0, 3000)}
"""

CANDIDATE'S RESUME:
"""
Name: ${resume.profile.fullName}
Title: ${resume.profile.title}
Summary: ${resume.profile.summary}
Skills: ${resume.profile.skills.map((s) => s.category + ": " + s.items.join(", ")).join(" | ")}
Experience: ${resume.profile.experience.map((e) => e.role + " at " + e.company + " - " + e.bullets.join("; ")).join(" | ")}
Education: ${resume.profile.education.map((e) => e.degree + " from " + e.institution).join(", ")}
Projects: ${resume.projects.map((p) => p.displayName + " (" + p.techStack.join(", ") + "): " + p.description).join(" | ")}
"""

Respond in this EXACT JSON format (no markdown, no code blocks, just raw JSON):
{
  "overallScore": <number 0-100>,
  "fitSummary": "<2-3 sentence assessment of overall fit>",
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "weaknesses": ["<weakness 1>", "<weakness 2>", "<weakness 3>"],
  "missingKeywords": ["<keyword 1>", "<keyword 2>", ...up to 10],
  "tailoredSummary": "<A rewritten professional summary tailored to this job>",
  "tailoredBullets": ["<rewritten bullet 1>", "<rewritten bullet 2>", "<rewritten bullet 3>", "<rewritten bullet 4>"],
  "interviewTips": ["<tip 1>", "<tip 2>", "<tip 3>"],
  "improvementPlan": ["<step 1>", "<step 2>", "<step 3>", "<step 4>"]
}`;

  try {
    const response = await callOpenAI(prompt);

    // Extract JSON from response (handle potential markdown wrapping)
    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }

    const parsed = JSON.parse(jsonStr) as AIATSResult;
    return parsed;
  } catch (error: any) {
    console.error("[DevResume AI] ATS analysis failed:", error);
    const errorMsg =
      error instanceof OpenAIError
        ? `AI analysis failed: ${error.code === "RATE_LIMIT" ? "API quota exceeded. Check your usage at https://platform.openai.com/usage" : error.message}`
        : "AI analysis failed. Check your API key in Settings → DevResume.";
    return {
      overallScore: 0,
      fitSummary: errorMsg,
      strengths: [],
      weaknesses: [],
      missingKeywords: [],
      tailoredSummary: "",
      tailoredBullets: [],
      interviewTips: [],
      improvementPlan: [],
    };
  }
}

// ─── AI Resume Tailoring ─────────────────────────────────────────────────────

/**
 * Generate a tailored resume version for a specific job description.
 */
export async function tailorResumeForJob(
  jobDescription: string,
  resume: SavedResume,
): Promise<AITailoredResume> {
  const prompt = `You are an expert resume writer. Rewrite this candidate's resume content to perfectly target this specific job.

JOB DESCRIPTION:
"""
${jobDescription.substring(0, 2500)}
"""

CURRENT RESUME:
- Name: ${resume.profile.fullName}
- Title: ${resume.profile.title}
- Summary: ${resume.profile.summary}
- Skills: ${resume.profile.skills.map((s) => s.category + ": " + s.items.join(", ")).join(" | ")}
- Experience Bullets: ${resume.profile.experience.flatMap((e) => e.bullets).join(" | ")}
- Projects: ${resume.projects.map((p) => p.displayName + ": " + p.bullets.join("; ")).join(" | ")}

Respond in this EXACT JSON format (no markdown, no code blocks, just raw JSON):
{
  "tailoredTitle": "<job-matching title>",
  "tailoredSummary": "<3-4 sentence summary using JD keywords>",
  "tailoredSkills": ["<skill 1>", "<skill 2>", ... up to 15 most relevant],
  "tailoredProjectBullets": {
    "<project name>": ["<bullet 1>", "<bullet 2>"]
  },
  "suggestedKeywordsToAdd": ["<kw1>", "<kw2>", ... up to 8],
  "coverLetterDraft": "<A 3-paragraph cover letter for this position>"
}`;

  try {
    const response = await callOpenAI(prompt);

    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }

    return JSON.parse(jsonStr) as AITailoredResume;
  } catch (error: any) {
    console.error("[DevResume AI] Resume tailoring failed:", error);
    if (error instanceof OpenAIError) {
      vscode.window.showErrorMessage(
        `AI Tailor Resume: ${error.code === "RATE_LIMIT" ? "API quota exceeded — check your usage at platform.openai.com/usage" : error.message}`,
      );
    }
    return {
      tailoredTitle: "",
      tailoredSummary: "",
      tailoredSkills: [],
      tailoredProjectBullets: {},
      suggestedKeywordsToAdd: [],
      coverLetterDraft: "",
    };
  }
}

// ─── AI Cover Letter ─────────────────────────────────────────────────────────

/**
 * Generate a professional cover letter with AI.
 */
export async function generateCoverLetter(
  jobDescription: string,
  resume: SavedResume,
): Promise<string> {
  const prompt = `Write a professional, compelling cover letter for this candidate applying to this job.

JOB DESCRIPTION:
"""
${jobDescription.substring(0, 2000)}
"""

CANDIDATE:
- Name: ${resume.profile.fullName}
- Title: ${resume.profile.title}
- Summary: ${resume.profile.summary}
- Key Skills: ${resume.profile.skills
    .flatMap((s) => s.items)
    .slice(0, 15)
    .join(", ")}
- Experience: ${resume.profile.experience.map((e) => e.role + " at " + e.company).join(", ")}
- Projects: ${resume.projects.map((p) => p.displayName + " (" + p.techStack.slice(0, 3).join(", ") + ")").join(", ")}

RULES:
1. Keep it 3 paragraphs
2. Highlight relevant experience and skills
3. Show enthusiasm for the specific role and company
4. Include specific technical skills that match the JD
5. Professional but not robotic tone
6. Do NOT include placeholder text like [Company Name] — use what you can extract from the JD
7. End with a strong closing that invites further discussion`;

  try {
    return await callOpenAI(prompt);
  } catch (error: any) {
    console.error("[DevResume AI] Cover letter generation failed:", error);
    if (error instanceof OpenAIError) {
      return `⚠️ AI Cover Letter Error\n\n${error.message}`;
    }
    return "AI cover letter generation failed. Please check your API key in Settings → DevResume → OpenAI API Key.";
  }
}

// ─── AI Interview Prep ───────────────────────────────────────────────────────

/**
 * Generate interview preparation questions and answers based on JD + resume.
 */
export async function generateInterviewPrep(
  jobDescription: string,
  resume: SavedResume,
): Promise<AIInterviewPrep[]> {
  const prompt = `You are an expert technical interviewer. Based on this job description and the candidate's resume, generate 6 likely interview questions with suggested answers.

JOB DESCRIPTION:
"""
${jobDescription.substring(0, 2000)}
"""

CANDIDATE BACKGROUND:
- Title: ${resume.profile.title}
- Skills: ${resume.profile.skills
    .flatMap((s) => s.items)
    .slice(0, 12)
    .join(", ")}
- Experience: ${resume.profile.experience.map((e) => e.role + " at " + e.company).join(", ")}
- Projects: ${resume.projects.map((p) => p.displayName + " (" + p.techStack.slice(0, 3).join(", ") + ")").join(", ")}

Include a mix of:
- 2 technical questions
- 2 behavioral questions  
- 1 system design question
- 1 project-specific question

Respond in this EXACT JSON format (no markdown, no code blocks, just raw JSON):
[
  {
    "type": "technical|behavioral|system-design|project",
    "question": "<the question>",
    "suggestedAnswer": "<2-3 sentence model answer using the candidate's actual experience>",
    "tips": "<1 sentence tip>"
  }
]`;

  try {
    const response = await callOpenAI(prompt);

    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }

    return JSON.parse(jsonStr) as AIInterviewPrep[];
  } catch (error: any) {
    console.error("[DevResume AI] Interview prep generation failed:", error);
    if (error instanceof OpenAIError) {
      vscode.window.showErrorMessage(
        `AI Interview Prep: ${error.code === "RATE_LIMIT" ? "API quota exceeded — check your usage at platform.openai.com/usage" : error.message}`,
      );
    }
    return [];
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AIATSResult {
  overallScore: number;
  fitSummary: string;
  strengths: string[];
  weaknesses: string[];
  missingKeywords: string[];
  tailoredSummary: string;
  tailoredBullets: string[];
  interviewTips: string[];
  improvementPlan: string[];
}

export interface AITailoredResume {
  tailoredTitle: string;
  tailoredSummary: string;
  tailoredSkills: string[];
  tailoredProjectBullets: Record<string, string[]>;
  suggestedKeywordsToAdd: string[];
  coverLetterDraft: string;
}

export interface AIInterviewPrep {
  type: "technical" | "behavioral" | "system-design" | "project";
  question: string;
  suggestedAnswer: string;
  tips: string;
}

// ─── Utility ─────────────────────────────────────────────────────────────────

function buildResumeText(resume: SavedResume): string {
  const parts: string[] = [];
  const p = resume.profile;
  parts.push(p.fullName, p.title, p.summary);
  for (const cat of p.skills) {
    parts.push(cat.category, ...cat.items);
  }
  for (const exp of p.experience) {
    parts.push(exp.role, exp.company, ...exp.bullets, ...exp.technologies);
  }
  for (const edu of p.education) {
    parts.push(edu.degree, edu.institution);
  }
  parts.push(...p.certifications);
  for (const proj of resume.projects) {
    parts.push(
      proj.displayName,
      proj.description,
      ...proj.bullets,
      ...proj.techStack,
    );
  }
  return parts.filter(Boolean).join(" ");
}
