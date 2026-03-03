/**
 * storage.ts
 * Persistent storage service using VS Code globalState.
 * Stores the user's profile and saved projects so the resume
 * auto-updates every time they scan a new project.
 */

import * as vscode from "vscode";
import { SavedResume, UserProfile, SavedProject } from "./types";

const STORAGE_KEY = "devresume.savedResume";

/**
 * Get the saved resume from persistent storage.
 * Returns null if no profile has been set up yet.
 */
export function getSavedResume(
  context: vscode.ExtensionContext,
): SavedResume | null {
  return context.globalState.get<SavedResume>(STORAGE_KEY) || null;
}

/**
 * Save the full resume data to persistent storage.
 */
export async function saveResume(
  context: vscode.ExtensionContext,
  resume: SavedResume,
): Promise<void> {
  resume.lastUpdated = Date.now();
  await context.globalState.update(STORAGE_KEY, resume);
}

/**
 * Save just the user profile (first-time setup or profile edit).
 * Preserves existing projects.
 */
export async function saveProfile(
  context: vscode.ExtensionContext,
  profile: UserProfile,
): Promise<void> {
  const existing = getSavedResume(context);
  const resume: SavedResume = {
    profile,
    projects: existing?.projects || [],
    lastUpdated: Date.now(),
  };
  await context.globalState.update(STORAGE_KEY, resume);
}

/**
 * Add or update a project in the saved resume.
 * If a project with the same id exists, it gets updated.
 */
export async function addOrUpdateProject(
  context: vscode.ExtensionContext,
  project: SavedProject,
): Promise<void> {
  const resume = getSavedResume(context);
  if (!resume) {
    throw new Error("No profile found. Please set up your profile first.");
  }

  const idx = resume.projects.findIndex((p) => p.id === project.id);
  if (idx >= 0) {
    resume.projects[idx] = project;
  } else {
    resume.projects.push(project);
  }

  resume.lastUpdated = Date.now();
  await context.globalState.update(STORAGE_KEY, resume);
}

/**
 * Remove a project from the saved resume.
 */
export async function removeProject(
  context: vscode.ExtensionContext,
  projectId: string,
): Promise<void> {
  const resume = getSavedResume(context);
  if (!resume) {
    return;
  }

  resume.projects = resume.projects.filter((p) => p.id !== projectId);
  resume.lastUpdated = Date.now();
  await context.globalState.update(STORAGE_KEY, resume);
}

/**
 * Check if the user has completed the initial profile setup.
 */
export function hasProfile(context: vscode.ExtensionContext): boolean {
  const resume = getSavedResume(context);
  return resume !== null && resume.profile.fullName.trim().length > 0;
}

/**
 * Clear all saved data (for reset).
 */
export async function clearAll(
  context: vscode.ExtensionContext,
): Promise<void> {
  await context.globalState.update(STORAGE_KEY, undefined);
}
