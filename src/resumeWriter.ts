/**
 * resumeWriter.ts
 * Generates a professionally formatted resume Markdown file
 * from the user's saved profile + projects.
 * Auto-updates the file whenever a new project is added.
 */

import * as vscode from "vscode";
import { SavedResume } from "./types";

/**
 * Generate and save the resume file.
 * If a path is provided, overwrites that file. Otherwise prompts for location.
 */
export async function writeResumeFile(
  resume: SavedResume,
  existingPath?: vscode.Uri,
): Promise<vscode.Uri | null> {
  const content = buildResumeMarkdown(resume);

  let uri = existingPath;
  if (!uri) {
    const result = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(
        `${resume.profile.fullName.replace(/\s+/g, "_")}_Resume.md`,
      ),
      filters: { Markdown: ["md"] },
    });
    if (!result) {
      return null;
    }
    uri = result;
  }

  await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf-8"));
  return uri;
}

/**
 * Build the full resume Markdown content matching a professional template.
 */
function buildResumeMarkdown(resume: SavedResume): string {
  const { profile: p, projects } = resume;
  const lines: string[] = [];

  // ── Header ──
  lines.push(`# ${p.fullName}`);
  lines.push(`**${p.title}**`);
  const contactParts: string[] = [];
  if (p.phone) {
    contactParts.push(p.phone);
  }
  if (p.email) {
    contactParts.push(p.email);
  }
  if (p.location) {
    contactParts.push(p.location);
  }
  if (p.linkedin) {
    contactParts.push(`[LinkedIn](${p.linkedin})`);
  }
  if (p.github) {
    contactParts.push(`[GitHub](${p.github})`);
  }
  if (contactParts.length > 0) {
    lines.push(`${contactParts.join(" | ")}`);
  }
  lines.push("");

  // ── Professional Summary ──
  if (p.summary) {
    lines.push("---");
    lines.push("");
    lines.push("## Professional Summary");
    lines.push("");
    lines.push(p.summary);
    lines.push("");
  }

  // ── Technical Skills ──
  if (p.skills.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## Technical Skills");
    lines.push("");
    for (const cat of p.skills) {
      if (cat.items.length > 0) {
        lines.push(`**${cat.category}:** ${cat.items.join(", ")}  `);
      }
    }
    lines.push("");
  }

  // ── Professional Experience ──
  if (p.experience.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## Professional Experience");
    lines.push("");
    for (const exp of p.experience) {
      lines.push(`### ${exp.role}`);
      lines.push(
        `**${exp.company}** — ${exp.location} | ${exp.startDate} - ${exp.endDate}`,
      );
      lines.push("");
      for (const bullet of exp.bullets) {
        lines.push(`- ${bullet}`);
      }
      if (exp.technologies.length > 0) {
        lines.push("");
        lines.push(`*Technologies Used: ${exp.technologies.join(", ")}*`);
      }
      lines.push("");
    }
  }

  // ── Projects (auto-updated) ──
  if (projects.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## Projects");
    lines.push("");
    for (const proj of projects) {
      const titleParts = [proj.displayName];
      if (proj.githubUrl) {
        titleParts[0] = `[${proj.displayName}](${proj.githubUrl})`;
      }
      lines.push(`### ${titleParts[0]}`);
      lines.push(
        `*${proj.techStack.join(", ")}* | ${proj.startDate} - ${proj.endDate}`,
      );
      lines.push("");
      if (proj.description) {
        lines.push(proj.description);
        lines.push("");
      }
      for (const bullet of proj.bullets) {
        lines.push(`- ${bullet}`);
      }
      lines.push("");
    }
  }

  // ── Education ──
  if (p.education.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## Education");
    lines.push("");
    for (const edu of p.education) {
      lines.push(`**${edu.degree}** | ${edu.date} | ${edu.institution}`);
      lines.push("");
    }
  }

  // ── Certifications ──
  if (p.certifications.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## Certifications");
    lines.push("");
    for (const cert of p.certifications) {
      lines.push(`- ${cert}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}
