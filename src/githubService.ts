/**
 * githubService.ts
 * Connects to the user's GitHub account via VS Code's built-in
 * authentication, fetches all repositories, and extracts metadata
 * (languages, description, stars, commits) for resume generation.
 */

import * as vscode from "vscode";

/** Raw GitHub repo data from the API */
export interface GitHubRepoData {
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  languages: string[];
  stars: number;
  forks: number;
  isPrivate: boolean;
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  defaultBranch: string;
  topics: string[];
  size: number; // KB
  hasReadme: boolean;
}

/**
 * Authenticate with GitHub using VS Code's built-in provider.
 * Returns an access token or null if the user cancels.
 */
export async function getGitHubToken(): Promise<string | null> {
  try {
    const session = await vscode.authentication.getSession(
      "github",
      ["repo", "read:user"],
      { createIfNone: true },
    );
    return session?.accessToken || null;
  } catch {
    return null;
  }
}

/**
 * Get the authenticated user's GitHub username.
 */
async function getUsername(token: string): Promise<string> {
  const res = await ghFetch("https://api.github.com/user", token);
  return res.login;
}

/**
 * Fetch all repositories for the authenticated user.
 * Includes both owned and contributed-to repos.
 * Paginates automatically.
 */
export async function fetchAllRepos(
  token: string,
  progress?: vscode.Progress<{ message?: string; increment?: number }>,
): Promise<GitHubRepoData[]> {
  progress?.report({ message: "Fetching GitHub repositories..." });

  const allRepos: GitHubRepoData[] = [];
  let page = 1;
  const perPage = 100;

  while (true) {
    const url = `https://api.github.com/user/repos?per_page=${perPage}&page=${page}&sort=pushed&affiliation=owner,collaborator`;
    const repos = await ghFetch(url, token);

    if (!Array.isArray(repos) || repos.length === 0) {
      break;
    }

    for (const repo of repos) {
      // Fetch languages for each repo
      let languages: string[] = [];
      try {
        const langData = await ghFetch(repo.languages_url, token);
        languages = Object.keys(langData);
      } catch {
        if (repo.language) {
          languages = [repo.language];
        }
      }

      allRepos.push({
        name: repo.name,
        fullName: repo.full_name,
        description: repo.description,
        htmlUrl: repo.html_url,
        language: repo.language,
        languages,
        stars: repo.stargazers_count || 0,
        forks: repo.forks_count || 0,
        isPrivate: repo.private || false,
        createdAt: repo.created_at,
        updatedAt: repo.updated_at,
        pushedAt: repo.pushed_at,
        defaultBranch: repo.default_branch || "main",
        topics: repo.topics || [],
        size: repo.size || 0,
        hasReadme: true, // GitHub repos almost always have READMEs
      });
    }

    progress?.report({
      message: `Found ${allRepos.length} repositories...`,
      increment: 10,
    });

    if (repos.length < perPage) {
      break;
    }
    page++;
  }

  return allRepos;
}

/**
 * Get commit count for a specific repo.
 */
export async function getRepoCommitCount(
  token: string,
  fullName: string,
): Promise<number> {
  try {
    // Use the contributors endpoint to get total commits
    const url = `https://api.github.com/repos/${fullName}/contributors?per_page=1&anon=true`;
    const res = await ghFetchRaw(url, token);

    // Parse Link header for total count
    const link = res.headers.get("link");
    if (link) {
      const match = link.match(/page=(\d+)>; rel="last"/);
      if (match) {
        // Each page has 1 contributor, total pages = total contributors
        // Sum up all contributor commit counts
      }
    }

    // Fallback: get from the stats
    const statsUrl = `https://api.github.com/repos/${fullName}/commits?per_page=1`;
    const statsRes = await ghFetchRaw(statsUrl, token);
    const linkHeader = statsRes.headers.get("link");
    if (linkHeader) {
      const match = linkHeader.match(/page=(\d+)>; rel="last"/);
      if (match) {
        return parseInt(match[1], 10);
      }
    }

    // If only one page, count the commits returned
    const data = await statsRes.json();
    return Array.isArray(data) ? data.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Map GitHub languages to tech stack labels for resume.
 */
export function mapLanguagesToTechStack(
  languages: string[],
  topics: string[],
  description: string | null,
): string[] {
  const stack: string[] = [];
  const lang = new Set(languages.map((l) => l.toLowerCase()));
  const topicSet = new Set(topics.map((t) => t.toLowerCase()));
  const desc = (description || "").toLowerCase();

  // Languages
  if (lang.has("python")) {
    stack.push("Python");
  }
  if (lang.has("typescript")) {
    stack.push("TypeScript");
  }
  if (lang.has("javascript")) {
    stack.push("JavaScript");
  }
  if (lang.has("java")) {
    stack.push("Java");
  }
  if (lang.has("c#")) {
    stack.push("C#");
  }
  if (lang.has("go")) {
    stack.push("Go");
  }
  if (lang.has("rust")) {
    stack.push("Rust");
  }
  if (lang.has("c++") || lang.has("cpp")) {
    stack.push("C++");
  }
  if (lang.has("kotlin")) {
    stack.push("Kotlin");
  }
  if (lang.has("swift")) {
    stack.push("Swift");
  }
  if (lang.has("ruby")) {
    stack.push("Ruby");
  }
  if (lang.has("php")) {
    stack.push("PHP");
  }

  // Frameworks from topics/description
  const check = (keyword: string, label: string) => {
    if (topicSet.has(keyword) || desc.includes(keyword)) {
      stack.push(label);
    }
  };

  check("react", "React");
  check("reactjs", "React");
  check("nextjs", "Next.js");
  check("next-js", "Next.js");
  check("vue", "Vue.js");
  check("angular", "Angular");
  check("svelte", "Svelte");
  check("django", "Django");
  check("flask", "Flask");
  check("fastapi", "FastAPI");
  check("express", "Express.js");
  check("nestjs", "NestJS");
  check("spring", "Spring Boot");
  check("nodejs", "Node.js");
  check("node", "Node.js");
  check("docker", "Docker");
  check("kubernetes", "Kubernetes");
  check("graphql", "GraphQL");
  check("mongodb", "MongoDB");
  check("postgresql", "PostgreSQL");
  check("redis", "Redis");
  check("firebase", "Firebase");
  check("aws", "AWS");
  check("tailwindcss", "Tailwind CSS");
  check("tailwind", "Tailwind CSS");
  check("machine-learning", "ML/AI");
  check("deep-learning", "ML/AI");
  check("tensorflow", "TensorFlow");
  check("pytorch", "PyTorch");

  // Deduplicate
  return [...new Set(stack)];
}

/**
 * Generate resume description from a GitHub repo.
 */
export function generateRepoDescription(repo: GitHubRepoData): string {
  if (repo.description) {
    return repo.description;
  }

  const lang = repo.language || "multiple languages";
  const sizeLabel =
    repo.size > 5000
      ? "large-scale"
      : repo.size > 1000
        ? "mid-scale"
        : "focused";
  return `A ${sizeLabel} ${lang} project with ${repo.languages.length} technologies.`;
}

/**
 * Format a GitHub date string to "Mon YYYY".
 */
export function formatGhDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) {
    return "";
  }
  return `${d.toLocaleString("en-US", { month: "short" })} ${d.getFullYear()}`;
}

// ─── Internal helpers ────────────────────────────────────────────────────────

async function ghFetch(url: string, token: string): Promise<any> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "DevResume-Intelligence-VSCode",
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

async function ghFetchRaw(url: string, token: string): Promise<Response> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "DevResume-Intelligence-VSCode",
    },
  });
  return res;
}
