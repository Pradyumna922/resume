/**
 * gitService.ts
 * Handles all git-related operations using child_process.
 * Gracefully handles cases where git is not installed.
 */

import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

/** Maximum buffer size for git output (10 MB) */
const MAX_BUFFER = 10 * 1024 * 1024;

/**
 * Check whether git is available on the system PATH.
 */
export async function isGitInstalled(): Promise<boolean> {
  try {
    await execAsync("git --version", { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Get the total number of commits on the current branch.
 * Returns 0 if git is unavailable or the folder is not a repo.
 */
export async function getCommitCount(cwd: string): Promise<number> {
  try {
    const { stdout } = await execAsync("git rev-list --count HEAD", {
      cwd,
      timeout: 30000,
      maxBuffer: MAX_BUFFER,
    });
    const count = parseInt(stdout.trim(), 10);
    return isNaN(count) ? 0 : count;
  } catch {
    return 0;
  }
}

/**
 * Get a list of recent commit messages (up to `limit`).
 * Useful for extracting feature keywords.
 */
export async function getRecentCommitMessages(
  cwd: string,
  limit: number = 50,
): Promise<string[]> {
  try {
    const { stdout } = await execAsync(
      `git log --oneline -n ${limit} --format="%s"`,
      { cwd, timeout: 30000, maxBuffer: MAX_BUFFER },
    );
    return stdout
      .trim()
      .split("\n")
      .filter((line: string) => line.length > 0);
  } catch {
    return [];
  }
}

/**
 * Check if the given directory is inside a git repository.
 */
export async function isGitRepo(cwd: string): Promise<boolean> {
  try {
    const { stdout } = await execAsync("git rev-parse --is-inside-work-tree", {
      cwd,
      timeout: 5000,
    });
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

/**
 * Get the number of unique contributors.
 */
export async function getContributorCount(cwd: string): Promise<number> {
  try {
    const { stdout } = await execAsync("git shortlog -sn --all --no-merges", {
      cwd,
      timeout: 30000,
      maxBuffer: MAX_BUFFER,
    });
    const lines = stdout
      .trim()
      .split("\n")
      .filter((l: string) => l.trim().length > 0);
    return lines.length;
  } catch {
    return 0;
  }
}

/**
 * Get the GitHub remote URL for a repository.
 * Converts SSH URLs to HTTPS format.
 * Returns null if no remote or not a GitHub repo.
 */
export async function getGitHubUrl(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await execAsync("git remote get-url origin", {
      cwd,
      timeout: 5000,
    });
    let url = stdout.trim();
    if (!url) {
      return null;
    }

    // Convert SSH to HTTPS: git@github.com:user/repo.git → https://github.com/user/repo
    if (url.startsWith("git@github.com:")) {
      url = url.replace("git@github.com:", "https://github.com/");
    }
    // Remove .git suffix
    if (url.endsWith(".git")) {
      url = url.slice(0, -4);
    }
    // Only return GitHub URLs
    if (url.includes("github.com")) {
      return url;
    }
    return url; // Return non-GitHub URLs too
  } catch {
    return null;
  }
}

/**
 * Get the date of the first and last commit (for project date range).
 */
export async function getProjectDateRange(
  cwd: string,
): Promise<{ start: string; end: string }> {
  const now = new Date();
  const defaultDate = `${now.toLocaleString("en-US", { month: "short" })} ${now.getFullYear()}`;
  try {
    // Oldest commit date
    const { stdout: firstOut } = await execAsync(
      'git log --reverse --format="%ai" | head -1',
      { cwd, timeout: 10000, shell: "cmd.exe" },
    );
    // Latest commit date
    const { stdout: lastOut } = await execAsync('git log -1 --format="%ai"', {
      cwd,
      timeout: 10000,
    });

    const parseDate = (s: string): string => {
      const d = new Date(s.trim());
      if (isNaN(d.getTime())) {
        return defaultDate;
      }
      return `${d.toLocaleString("en-US", { month: "short" })} ${d.getFullYear()}`;
    };

    // Fallback: use git log for first commit on Windows
    let firstDate = defaultDate;
    if (firstOut.trim()) {
      firstDate = parseDate(firstOut);
    } else {
      try {
        const { stdout: allOut } = await execAsync(
          'git log --reverse --format="%ai"',
          { cwd, timeout: 15000, maxBuffer: MAX_BUFFER },
        );
        const lines = allOut
          .trim()
          .split("\n")
          .filter((l: string) => l.trim());
        if (lines.length > 0) {
          firstDate = parseDate(lines[0]);
        }
      } catch {
        /* use default */
      }
    }

    const lastDate = lastOut.trim() ? parseDate(lastOut) : defaultDate;

    return { start: firstDate, end: lastDate };
  } catch {
    return { start: defaultDate, end: defaultDate };
  }
}
