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
import { ProjectMetadata, SavedResume, ATSAnalysisResult } from "./types";
import {
  createChatCompletion,
  OpenAIServiceError,
} from "./services/openaiService";

const OpenAIError = OpenAIServiceError;

// ─── AI Resume Bullet Generation ─────────────────────────────────────────────

/**
 * Generate AI-powered resume bullet points from project metadata.
 */
export async function generateAIBullets(
  context: vscode.ExtensionContext,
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
    const response = await createChatCompletion(context, prompt);
    const bullets = response
      .split("\n")
      .map((line: string) => line.replace(/^[•\-*]\s*/, "").trim())
      .filter((line: string) => line.length > 20 && line.length < 200);

    return bullets.length > 0 ? bullets : [];
  } catch (error: any) {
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
  context: vscode.ExtensionContext,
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
    const response = await createChatCompletion(context, prompt);

    // Extract JSON from response (handle potential markdown wrapping)
    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }

    const parsed = JSON.parse(jsonStr) as AIATSResult;
    return parsed;
  } catch (error: any) {
    const errorMsg =
      error instanceof OpenAIError
        ? `AI analysis failed: ${error.code === "RATE_LIMIT" ? "API quota exceeded. Check your usage at https://platform.openai.com/usage" : error.message}`
        : "AI analysis failed. Use Resume Intelligence: Test OpenAI Connection to verify your BYOK setup.";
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
  context: vscode.ExtensionContext,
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
    const response = await createChatCompletion(context, prompt);

    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }

    return JSON.parse(jsonStr) as AITailoredResume;
  } catch (error: any) {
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
  context: vscode.ExtensionContext,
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
    return await createChatCompletion(context, prompt);
  } catch (error: any) {
    if (error instanceof OpenAIError) {
      return `⚠️ AI Cover Letter Error\n\n${error.message}`;
    }
    return "AI cover letter generation failed. Run Resume Intelligence: Test OpenAI Connection to verify your BYOK setup.";
  }
}

// ─── AI Interview Prep ───────────────────────────────────────────────────────

/**
 * Generate interview preparation questions and answers based on JD + resume.
 */
export async function generateInterviewPrep(
  context: vscode.ExtensionContext,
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
    const response = await createChatCompletion(context, prompt);

    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }

    return JSON.parse(jsonStr) as AIInterviewPrep[];
  } catch (error: any) {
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
