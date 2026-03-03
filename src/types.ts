/**
 * Shared type definitions for DevResume Intelligence
 */

/** Supported project types that can be auto-detected */
export type ProjectType =
  | "Node.js"
  | "Python"
  | "Java"
  | "C#"
  | "React"
  | "Next.js"
  | "FastAPI"
  | "Unknown";

/** Raw project metadata extracted from the workspace */
export interface ProjectMetadata {
  /** Display name of the project */
  name: string;
  /** Root path of the project on disk */
  rootPath: string;
  /** Auto-detected project types (can be multiple, e.g. React + Node.js) */
  projectTypes: ProjectType[];
  /** Deduplicated tech stack labels */
  techStack: string[];
  /** Total number of source files (excludes node_modules, etc.) */
  fileCount: number;
  /** Estimated total lines of code */
  linesOfCode: number;
  /** Total git commits on the current branch */
  commitCount: number;
  /** First paragraph of README if found */
  readmeDescription: string | null;
  /** Dependencies parsed from manifest files */
  dependencies: string[];
}

/** A single generated resume bullet point */
export interface ResumeBullet {
  text: string;
  category: "development" | "architecture" | "performance" | "collaboration";
}

/** Resume strength score breakdown */
export interface ResumeScore {
  /** Overall score 0-100 */
  total: number;
  /** Breakdown of sub-scores */
  breakdown: {
    projectSize: number; // 0-30
    commitDepth: number; // 0-30
    techDiversity: number; // 0-40
  };
  /** Actionable improvement suggestions when score < 60 */
  suggestions: string[];
}

/** Full analysis result for a single project */
export interface ProjectAnalysis {
  metadata: ProjectMetadata;
  bullets: ResumeBullet[];
  score: ResumeScore;
}

// ─── User Profile & Saved Resume ─────────────────────────────────────────────

/** User's personal info filled in the one-time setup form */
export interface UserProfile {
  fullName: string;
  title: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  summary: string;
  skills: SkillCategory[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  certifications: string[];
}

export interface SkillCategory {
  category: string;
  items: string[];
}

export interface ExperienceEntry {
  role: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  bullets: string[];
  technologies: string[];
}

export interface EducationEntry {
  degree: string;
  date: string;
  institution: string;
}

/** A project saved to the resume */
export interface SavedProject {
  id: string;
  name: string;
  displayName: string;
  techStack: string[];
  description: string;
  bullets: string[];
  githubUrl: string | null;
  startDate: string;
  endDate: string;
  addedAt: number;
  /** Whether this project was imported from GitHub (vs local scan) */
  source?: "local" | "github";
  /** GitHub-specific metadata */
  stars?: number;
  forks?: number;
  commitCount?: number;
}

/** Complete saved resume data (persisted in globalState) */
export interface SavedResume {
  profile: UserProfile;
  projects: SavedProject[];
  lastUpdated: number;
}

// ─── ATS (Applicant Tracking System) Types ───────────────────────────────────

/** A keyword extracted from a job description */
export interface ATSKeyword {
  /** The keyword/phrase text */
  text: string;
  /** How many times it appears in the JD */
  frequency: number;
  /** Keyword category */
  category: ATSKeywordCategory;
  /** Whether this keyword was found in the resume */
  matched: boolean;
  /** Importance weight 1-5 (higher = more critical) */
  weight: number;
}

export type ATSKeywordCategory =
  | "hard-skill"
  | "soft-skill"
  | "tool"
  | "certification"
  | "education"
  | "experience"
  | "action-verb"
  | "industry";

/** ATS score breakdown */
export interface ATSScoreBreakdown {
  /** Overall ATS compatibility score 0-100 */
  overall: number;
  /** Keyword match percentage */
  keywordMatch: number;
  /** Skills alignment score */
  skillsAlignment: number;
  /** Experience relevance score */
  experienceRelevance: number;
  /** Formatting & structure score */
  formatting: number;
  /** Action verbs strength score */
  actionVerbs: number;
}

/** A single optimization suggestion */
export interface ATSSuggestion {
  /** Priority: critical > high > medium > low */
  priority: "critical" | "high" | "medium" | "low";
  /** Short title */
  title: string;
  /** Detailed description */
  description: string;
  /** Category of improvement */
  category: "keyword" | "skills" | "experience" | "formatting" | "content";
  /** Specific fix example if applicable */
  example?: string;
}

/** Full ATS analysis result */
export interface ATSAnalysisResult {
  /** The job title extracted from the JD */
  jobTitle: string;
  /** Company name if detected */
  company: string;
  /** Overall ATS score breakdown */
  score: ATSScoreBreakdown;
  /** All extracted keywords with match status */
  keywords: ATSKeyword[];
  /** Missing critical keywords not found in resume */
  missingKeywords: ATSKeyword[];
  /** Matched keywords found in resume */
  matchedKeywords: ATSKeyword[];
  /** Optimization suggestions ordered by priority */
  suggestions: ATSSuggestion[];
  /** Detected required years of experience */
  requiredExperience: string | null;
  /** Detected required education level */
  requiredEducation: string | null;
  /** Role-specific keyword database suggestions */
  industryKeywords: string[];
  /** Timestamp of analysis */
  analyzedAt: number;
}

/** Saved ATS analyses (persisted in globalState) */
export interface SavedATSHistory {
  analyses: ATSHistoryEntry[];
}

export interface ATSHistoryEntry {
  id: string;
  jobTitle: string;
  company: string;
  score: number;
  analyzedAt: number;
  /** Truncated JD for reference */
  jobDescriptionPreview: string;
}
