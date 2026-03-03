/**
 * resumeEngine.ts
 * Converts raw project metadata into strong, recruiter-ready resume bullet points
 * and computes a Resume Strength Score (0–100).
 */

import {
  ProjectMetadata,
  ResumeBullet,
  ResumeScore,
  ProjectAnalysis,
} from "./types";

// ─── Action verbs categorised by bullet type ─────────────────────────────────

const ACTION_VERBS = {
  development: [
    "Developed",
    "Built",
    "Engineered",
    "Implemented",
    "Designed",
    "Created",
    "Constructed",
    "Programmed",
    "Authored",
  ],
  architecture: [
    "Architected",
    "Structured",
    "Established",
    "Orchestrated",
    "Modularized",
    "Standardized",
    "Streamlined",
  ],
  performance: [
    "Optimized",
    "Enhanced",
    "Improved",
    "Accelerated",
    "Scaled",
    "Refined",
    "Boosted",
  ],
  collaboration: [
    "Maintained",
    "Managed",
    "Contributed to",
    "Delivered",
    "Led development of",
    "Shipped",
  ],
};

/**
 * Pick a random item from an array (deterministic seed optional).
 */
function pick<T>(arr: T[], seed: number = 0): T {
  return arr[Math.abs(seed) % arr.length];
}

/**
 * Format a number with commas for readability: 12345 → "12,345"
 */
function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/**
 * Describe the project scale in human-friendly terms.
 */
function describeScale(meta: ProjectMetadata): string {
  if (meta.linesOfCode > 50000) {
    return "large-scale";
  }
  if (meta.linesOfCode > 10000) {
    return "mid-scale";
  }
  if (meta.linesOfCode > 2000) {
    return "modular";
  }
  return "focused";
}

/**
 * Generate a technology phrase, e.g. "React, Node.js, and PostgreSQL"
 */
function techPhrase(stack: string[], max: number = 4): string {
  const selected = stack.slice(0, max);
  if (selected.length === 0) {
    return "modern technologies";
  }
  if (selected.length === 1) {
    return selected[0];
  }
  if (selected.length === 2) {
    return `${selected[0]} and ${selected[1]}`;
  }
  return `${selected.slice(0, -1).join(", ")}, and ${selected[selected.length - 1]}`;
}

/**
 * Generate resume bullet points for a single project.
 */
function generateBullets(meta: ProjectMetadata): ResumeBullet[] {
  const bullets: ResumeBullet[] = [];
  const scale = describeScale(meta);
  const tech = techPhrase(meta.techStack);
  const nameHash = meta.name.length; // Simple seed

  // ── Bullet 1: Core development bullet ──────────────────────────────────
  const verb1 = pick(ACTION_VERBS.development, nameHash);
  const typeLabel =
    meta.projectTypes.filter((t) => t !== "Unknown").join("/") || "software";

  let bullet1 = `${verb1} a ${scale} ${typeLabel} application using ${tech}`;
  if (meta.linesOfCode > 0) {
    bullet1 += `, encompassing ${formatNumber(meta.linesOfCode)}+ lines of production code`;
  }
  if (meta.fileCount > 0) {
    bullet1 += ` across ${formatNumber(meta.fileCount)} source files`;
  }
  bullet1 += ".";
  bullets.push({ text: bullet1, category: "development" });

  // ── Bullet 2: Architecture bullet ──────────────────────────────────────
  if (meta.techStack.length >= 2) {
    const verb2 = pick(ACTION_VERBS.architecture, nameHash + 1);
    const archTech = techPhrase(meta.techStack, 3);
    let bullet2 = `${verb2} a modular system architecture integrating ${archTech}`;

    // Mention testing if detected
    if (
      meta.techStack.some(
        (t) =>
          t.toLowerCase().includes("test") ||
          t.toLowerCase().includes("jest") ||
          t.toLowerCase().includes("pytest"),
      )
    ) {
      bullet2 += ", incorporating automated testing pipelines";
    }

    // Mention Docker / CI if detected
    if (meta.techStack.includes("Docker")) {
      bullet2 += ", containerized with Docker for consistent deployment";
    } else if (
      meta.techStack.includes("GitHub Actions") ||
      meta.techStack.includes("GitLab CI")
    ) {
      bullet2 += ", with CI/CD automation for continuous delivery";
    }

    bullet2 += ".";
    bullets.push({ text: bullet2, category: "architecture" });
  }

  // ── Bullet 3: Collaboration / git depth bullet ─────────────────────────
  if (meta.commitCount > 0) {
    const verb3 = pick(ACTION_VERBS.collaboration, nameHash + 2);
    let bullet3 = `${verb3} an actively maintained codebase with ${formatNumber(meta.commitCount)} commits`;
    bullet3 +=
      ", following version-controlled development workflows and code review practices.";
    bullets.push({ text: bullet3, category: "collaboration" });
  }

  // ── Bullet 4: Performance / scale bullet (only for larger projects) ────
  if (meta.linesOfCode > 5000 || meta.fileCount > 50) {
    const verb4 = pick(ACTION_VERBS.performance, nameHash + 3);
    let bullet4 = `${verb4} application performance and maintainability`;

    if (meta.dependencies.length > 20) {
      bullet4 += `, managing ${meta.dependencies.length}+ third-party dependencies`;
    }

    if (meta.linesOfCode > 20000) {
      bullet4 +=
        ", reducing technical debt through systematic refactoring and modular design patterns";
    } else {
      bullet4 +=
        ", ensuring clean separation of concerns and efficient resource utilization";
    }

    bullet4 += ".";
    bullets.push({ text: bullet4, category: "performance" });
  }

  // Ensure at least 2 bullets
  if (bullets.length < 2) {
    const verb = pick(ACTION_VERBS.development, nameHash + 5);
    const fallback = `${verb} a ${typeLabel} project leveraging ${tech}, demonstrating proficiency in modern software development practices.`;
    bullets.push({ text: fallback, category: "development" });
  }

  return bullets;
}

/**
 * Compute the Resume Strength Score (0–100) for a project.
 *
 * Scoring breakdown:
 * - Project Size (0-30): Based on lines of code and file count.
 * - Commit Depth (0-30): Based on number of commits.
 * - Tech Diversity (0-40): Based on variety of technologies detected.
 */
function computeScore(meta: ProjectMetadata): ResumeScore {
  // ── Project Size (0-30) ────────────────────────────────────────────────
  let projectSize = 0;
  if (meta.linesOfCode >= 50000) {
    projectSize = 30;
  } else if (meta.linesOfCode >= 20000) {
    projectSize = 25;
  } else if (meta.linesOfCode >= 10000) {
    projectSize = 20;
  } else if (meta.linesOfCode >= 5000) {
    projectSize = 15;
  } else if (meta.linesOfCode >= 1000) {
    projectSize = 10;
  } else if (meta.linesOfCode >= 200) {
    projectSize = 5;
  }

  // Bonus for file diversity
  if (meta.fileCount >= 100) {
    projectSize = Math.min(30, projectSize + 5);
  } else if (meta.fileCount >= 30) {
    projectSize = Math.min(30, projectSize + 3);
  }

  // ── Commit Depth (0-30) ────────────────────────────────────────────────
  let commitDepth = 0;
  if (meta.commitCount >= 500) {
    commitDepth = 30;
  } else if (meta.commitCount >= 200) {
    commitDepth = 25;
  } else if (meta.commitCount >= 100) {
    commitDepth = 20;
  } else if (meta.commitCount >= 50) {
    commitDepth = 15;
  } else if (meta.commitCount >= 20) {
    commitDepth = 10;
  } else if (meta.commitCount >= 5) {
    commitDepth = 5;
  }

  // ── Tech Diversity (0-40) ──────────────────────────────────────────────
  let techDiversity = 0;
  const techCount = meta.techStack.length;
  if (techCount >= 8) {
    techDiversity = 40;
  } else if (techCount >= 6) {
    techDiversity = 32;
  } else if (techCount >= 4) {
    techDiversity = 24;
  } else if (techCount >= 3) {
    techDiversity = 18;
  } else if (techCount >= 2) {
    techDiversity = 12;
  } else if (techCount >= 1) {
    techDiversity = 6;
  }

  // Bonus for specific high-value tech
  const highValue = [
    "Docker",
    "GraphQL",
    "Redis",
    "PostgreSQL",
    "MongoDB",
    "GitHub Actions",
    "GitLab CI",
    "ML/AI",
    "WebSockets",
    "Testing Framework",
  ];
  const hvMatches = meta.techStack.filter((t) => highValue.includes(t)).length;
  techDiversity = Math.min(40, techDiversity + hvMatches * 3);

  const total = projectSize + commitDepth + techDiversity;

  // ── Suggestions ────────────────────────────────────────────────────────
  const suggestions: string[] = [];
  if (total < 60) {
    if (projectSize < 15) {
      suggestions.push(
        "Increase project scope — add more features or modules to demonstrate depth.",
      );
    }
    if (commitDepth < 15) {
      suggestions.push(
        "Make more frequent, meaningful commits to show consistent development activity.",
      );
    }
    if (techDiversity < 20) {
      suggestions.push(
        "Integrate additional technologies (e.g., databases, CI/CD, testing) to show breadth.",
      );
    }
    if (!meta.readmeDescription) {
      suggestions.push(
        "Add a detailed README.md describing the project purpose, setup, and architecture.",
      );
    }
    if (meta.commitCount < 10) {
      suggestions.push(
        "Use git more actively — a deeper commit history signals sustained effort.",
      );
    }
    if (
      !meta.techStack.includes("Docker") &&
      !meta.techStack.includes("GitHub Actions")
    ) {
      suggestions.push(
        "Add Docker or CI/CD configuration to demonstrate DevOps awareness.",
      );
    }
    if (!meta.techStack.some((t) => t.toLowerCase().includes("test"))) {
      suggestions.push(
        "Add automated tests to show commitment to code quality.",
      );
    }
  }

  return {
    total,
    breakdown: { projectSize, commitDepth, techDiversity },
    suggestions,
  };
}

/**
 * Main entry: process an array of project metadata and return full analyses.
 */
export function generateAnalyses(
  projects: ProjectMetadata[],
): ProjectAnalysis[] {
  return projects.map((meta) => ({
    metadata: meta,
    bullets: generateBullets(meta),
    score: computeScore(meta),
  }));
}
