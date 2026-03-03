/**
 * analyzer.ts
 * Scans workspace folders, detects project types, and extracts metadata.
 * Skips heavy directories like node_modules, .git, dist, etc.
 */

import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import { promisify } from "util";
import { ProjectMetadata, ProjectType } from "./types";
import {
  getCommitCount,
  getRecentCommitMessages,
  isGitRepo,
  getContributorCount,
} from "./gitService";

const readFile = promisify(fs.readFile);
const readdir = promisify(fs.readdir);
const stat = promisify(fs.stat);

/** Directories to always skip when scanning */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "__pycache__",
  ".venv",
  "venv",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  "target",
  "bin",
  "obj",
  ".vs",
  ".idea",
  "coverage",
  ".tox",
  "env",
  ".env",
  ".mypy_cache",
  ".pytest_cache",
]);

/** File extensions we count as "source code" */
const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".java",
  ".cs",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".swift",
  ".kt",
  ".scala",
  ".vue",
  ".svelte",
  ".html",
  ".css",
  ".scss",
  ".less",
  ".sql",
  ".sh",
  ".bash",
  ".yaml",
  ".yml",
  ".json",
  ".xml",
  ".md",
  ".txt",
  ".toml",
  ".cfg",
  ".ini",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
]);

/**
 * Recursively walk a directory and collect file paths + line counts.
 * Uses an iterative approach with a stack to avoid stack overflow on large repos.
 */
async function walkDirectory(
  rootDir: string,
  token?: vscode.CancellationToken,
): Promise<{ files: string[]; totalLines: number }> {
  const files: string[] = [];
  let totalLines = 0;
  const stack: string[] = [rootDir];

  while (stack.length > 0) {
    // Respect cancellation
    if (token?.isCancellationRequested) {
      break;
    }

    const currentDir = stack.pop()!;
    let entries: string[];

    try {
      entries = await readdir(currentDir);
    } catch {
      continue; // Permission denied or deleted mid-scan
    }

    for (const entry of entries) {
      if (SKIP_DIRS.has(entry)) {
        continue;
      }

      const fullPath = path.join(currentDir, entry);
      let fileStat: fs.Stats;

      try {
        fileStat = await stat(fullPath);
      } catch {
        continue;
      }

      if (fileStat.isDirectory()) {
        stack.push(fullPath);
      } else if (fileStat.isFile()) {
        const ext = path.extname(entry).toLowerCase();
        if (SOURCE_EXTENSIONS.has(ext)) {
          files.push(fullPath);
          // Estimate lines: read file and count newlines
          try {
            const content = await readFile(fullPath, "utf-8");
            totalLines += content.split("\n").length;
          } catch {
            // Binary file or encoding issue – skip line count
          }
        }
      }
    }
  }

  return { files, totalLines };
}

/**
 * Detect project types by checking for marker files and dependencies.
 */
async function detectProjectTypes(rootPath: string): Promise<{
  types: ProjectType[];
  techStack: string[];
  dependencies: string[];
}> {
  const types: Set<ProjectType> = new Set();
  const techStack: Set<string> = new Set();
  const dependencies: string[] = [];

  // --- Node.js / React / Next.js ---
  const packageJsonPath = path.join(rootPath, "package.json");
  if (fs.existsSync(packageJsonPath)) {
    types.add("Node.js");
    techStack.add("Node.js");

    try {
      const raw = await readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(raw);
      const allDeps = {
        ...(pkg.dependencies || {}),
        ...(pkg.devDependencies || {}),
      };
      const depNames = Object.keys(allDeps);
      dependencies.push(...depNames);

      // Detect React
      if (depNames.includes("react") || depNames.includes("react-dom")) {
        types.add("React");
        techStack.add("React");
      }
      // Detect Next.js
      if (depNames.includes("next")) {
        types.add("Next.js");
        techStack.add("Next.js");
      }
      // Common tech additions
      if (depNames.includes("express")) {
        techStack.add("Express.js");
      }
      if (depNames.includes("nestjs") || depNames.includes("@nestjs/core")) {
        techStack.add("NestJS");
      }
      if (depNames.includes("typescript")) {
        techStack.add("TypeScript");
      }
      if (depNames.includes("tailwindcss")) {
        techStack.add("Tailwind CSS");
      }
      if (depNames.includes("prisma") || depNames.includes("@prisma/client")) {
        techStack.add("Prisma");
      }
      if (depNames.includes("mongoose")) {
        techStack.add("MongoDB");
      }
      if (depNames.includes("pg") || depNames.includes("typeorm")) {
        techStack.add("PostgreSQL");
      }
      if (depNames.includes("redis") || depNames.includes("ioredis")) {
        techStack.add("Redis");
      }
      if (depNames.includes("graphql") || depNames.includes("apollo-server")) {
        techStack.add("GraphQL");
      }
      if (
        depNames.includes("jest") ||
        depNames.includes("mocha") ||
        depNames.includes("vitest")
      ) {
        techStack.add("Testing Framework");
      }
      if (
        depNames.includes("docker-compose") ||
        fs.existsSync(path.join(rootPath, "Dockerfile"))
      ) {
        techStack.add("Docker");
      }
      if (depNames.includes("socket.io")) {
        techStack.add("WebSockets");
      }
      if (depNames.includes("webpack")) {
        techStack.add("Webpack");
      }
      if (depNames.includes("vite")) {
        techStack.add("Vite");
      }
    } catch {
      // Malformed package.json – still counts as Node.js
    }
  }

  // --- Next.js config fallback ---
  if (
    fs.existsSync(path.join(rootPath, "next.config.js")) ||
    fs.existsSync(path.join(rootPath, "next.config.mjs")) ||
    fs.existsSync(path.join(rootPath, "next.config.ts"))
  ) {
    types.add("Next.js");
    techStack.add("Next.js");
  }

  // --- Python / FastAPI ---
  const requirementsPath = path.join(rootPath, "requirements.txt");
  const pyprojectPath = path.join(rootPath, "pyproject.toml");

  if (fs.existsSync(requirementsPath) || fs.existsSync(pyprojectPath)) {
    types.add("Python");
    techStack.add("Python");

    try {
      let content = "";
      if (fs.existsSync(requirementsPath)) {
        content = await readFile(requirementsPath, "utf-8");
      }
      if (fs.existsSync(pyprojectPath)) {
        content += "\n" + (await readFile(pyprojectPath, "utf-8"));
      }

      const lower = content.toLowerCase();
      if (lower.includes("fastapi")) {
        types.add("FastAPI");
        techStack.add("FastAPI");
      }
      if (lower.includes("django")) {
        techStack.add("Django");
      }
      if (lower.includes("flask")) {
        techStack.add("Flask");
      }
      if (lower.includes("sqlalchemy")) {
        techStack.add("SQLAlchemy");
      }
      if (lower.includes("celery")) {
        techStack.add("Celery");
      }
      if (lower.includes("pytest")) {
        techStack.add("pytest");
      }
      if (lower.includes("pandas")) {
        techStack.add("Pandas");
      }
      if (lower.includes("numpy")) {
        techStack.add("NumPy");
      }
      if (lower.includes("tensorflow") || lower.includes("torch")) {
        techStack.add("ML/AI");
      }
      if (lower.includes("redis")) {
        techStack.add("Redis");
      }

      // Extract dependency names from requirements.txt lines
      if (fs.existsSync(requirementsPath)) {
        const reqContent = await readFile(requirementsPath, "utf-8");
        const reqDeps = reqContent
          .split("\n")
          .map((line: string) =>
            line
              .trim()
              .split(/[=<>!~]/)[0]
              .trim(),
          )
          .filter((d: string) => d.length > 0 && !d.startsWith("#"));
        dependencies.push(...reqDeps);
      }
    } catch {
      // Ignore parse errors
    }
  }

  // --- Java ---
  if (fs.existsSync(path.join(rootPath, "pom.xml"))) {
    types.add("Java");
    techStack.add("Java");
    techStack.add("Maven");

    try {
      const pomContent = await readFile(
        path.join(rootPath, "pom.xml"),
        "utf-8",
      );
      if (pomContent.includes("spring")) {
        techStack.add("Spring Boot");
      }
      if (pomContent.includes("hibernate")) {
        techStack.add("Hibernate");
      }
    } catch {
      // Ignore
    }
  }
  if (
    fs.existsSync(path.join(rootPath, "build.gradle")) ||
    fs.existsSync(path.join(rootPath, "build.gradle.kts"))
  ) {
    types.add("Java");
    techStack.add("Java");
    techStack.add("Gradle");
  }

  // --- C# ---
  try {
    const rootEntries = await readdir(rootPath);
    for (const entry of rootEntries) {
      if (entry.endsWith(".csproj") || entry.endsWith(".sln")) {
        types.add("C#");
        techStack.add("C#");
        techStack.add(".NET");
        break;
      }
    }
  } catch {
    // Ignore
  }

  // Docker detection
  if (
    fs.existsSync(path.join(rootPath, "Dockerfile")) ||
    fs.existsSync(path.join(rootPath, "docker-compose.yml")) ||
    fs.existsSync(path.join(rootPath, "docker-compose.yaml"))
  ) {
    techStack.add("Docker");
  }

  // CI/CD detection
  if (fs.existsSync(path.join(rootPath, ".github", "workflows"))) {
    techStack.add("GitHub Actions");
  }
  if (fs.existsSync(path.join(rootPath, ".gitlab-ci.yml"))) {
    techStack.add("GitLab CI");
  }

  // Fallback
  if (types.size === 0) {
    types.add("Unknown");
  }

  return {
    types: Array.from(types),
    techStack: Array.from(techStack),
    dependencies,
  };
}

/**
 * Extract a short description from the README file if present.
 */
async function extractReadmeDescription(
  rootPath: string,
): Promise<string | null> {
  const readmeNames = [
    "README.md",
    "README.rst",
    "README.txt",
    "README",
    "readme.md",
  ];
  for (const name of readmeNames) {
    const readmePath = path.join(rootPath, name);
    if (fs.existsSync(readmePath)) {
      try {
        const content = await readFile(readmePath, "utf-8");
        // Get the first non-heading, non-empty paragraph
        const lines = content.split("\n");
        const paragraphs: string[] = [];
        let current = "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed === "") {
            if (current.length > 0) {
              paragraphs.push(current.trim());
              current = "";
            }
          } else if (
            !trimmed.startsWith("#") &&
            !trimmed.startsWith("=") &&
            !trimmed.startsWith("-")
          ) {
            current += " " + trimmed;
          }
        }
        if (current.length > 0) {
          paragraphs.push(current.trim());
        }

        // Return first meaningful paragraph (> 20 chars)
        for (const p of paragraphs) {
          if (p.length > 20) {
            return p.length > 300 ? p.substring(0, 300) + "..." : p;
          }
        }
      } catch {
        // Ignore read errors
      }
    }
  }
  return null;
}

/**
 * Detect languages/tech from source file extensions.
 * This catches projects that have no manifest files (package.json, etc.).
 */
function detectTechFromFiles(files: string[]): string[] {
  const extCounts = new Map<string, number>();
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    extCounts.set(ext, (extCounts.get(ext) || 0) + 1);
  }

  const detected: string[] = [];

  const map: [string[], string][] = [
    [[".html", ".htm"], "HTML"],
    [[".css"], "CSS"],
    [[".scss", ".sass"], "SCSS"],
    [[".js", ".jsx", ".mjs"], "JavaScript"],
    [[".ts", ".tsx"], "TypeScript"],
    [[".py"], "Python"],
    [[".java"], "Java"],
    [[".cs"], "C#"],
    [[".go"], "Go"],
    [[".rs"], "Rust"],
    [[".rb"], "Ruby"],
    [[".php"], "PHP"],
    [[".swift"], "Swift"],
    [[".kt", ".kts"], "Kotlin"],
    [[".c", ".h"], "C"],
    [[".cpp", ".hpp", ".cc"], "C++"],
    [[".vue"], "Vue.js"],
    [[".svelte"], "Svelte"],
    [[".dart"], "Dart"],
    [[".sql"], "SQL"],
    [[".sh", ".bash"], "Shell"],
  ];

  for (const [exts, label] of map) {
    const count = exts.reduce((sum, ext) => sum + (extCounts.get(ext) || 0), 0);
    if (count > 0) {
      detected.push(label);
    }
  }

  return detected;
}

/**
 * Analyse a single project folder and return its metadata.
 */
export async function analyzeProject(
  folderUri: vscode.Uri,
  progress?: vscode.Progress<{ message?: string; increment?: number }>,
  token?: vscode.CancellationToken,
): Promise<ProjectMetadata> {
  const rootPath = folderUri.fsPath;
  const projectName = path.basename(rootPath);

  progress?.report({ message: `Scanning ${projectName}...` });

  // Run independent tasks in parallel
  const [
    { types, techStack, dependencies },
    { files, totalLines },
    readmeDescription,
    isRepo,
  ] = await Promise.all([
    detectProjectTypes(rootPath),
    walkDirectory(rootPath, token),
    extractReadmeDescription(rootPath),
    isGitRepo(rootPath),
  ]);

  // Enrich tech stack from actual file extensions
  const fileTech = detectTechFromFiles(files);
  const mergedTech = new Set(techStack);
  for (const t of fileTech) {
    mergedTech.add(t);
  }

  // Git info (only if inside a repo)
  let commitCount = 0;
  if (isRepo) {
    commitCount = await getCommitCount(rootPath);
  }

  return {
    name: projectName,
    rootPath,
    projectTypes: types,
    techStack: Array.from(mergedTech),
    fileCount: files.length,
    linesOfCode: totalLines,
    commitCount,
    readmeDescription,
    dependencies,
  };
}

/**
 * Analyse all workspace folders and return metadata for each.
 */
export async function analyzeWorkspace(
  progress?: vscode.Progress<{ message?: string; increment?: number }>,
  token?: vscode.CancellationToken,
): Promise<ProjectMetadata[]> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    throw new Error(
      "No workspace folders are open. Please open a project folder first.",
    );
  }

  const results: ProjectMetadata[] = [];
  const incrementPerFolder = 80 / folders.length;

  for (const folder of folders) {
    if (token?.isCancellationRequested) {
      break;
    }
    const metadata = await analyzeProject(folder.uri, progress, token);
    results.push(metadata);
    progress?.report({ increment: incrementPerFolder });
  }

  return results;
}
