import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const TASK_ID_PATTERN = /^[a-f0-9-]{36}$/;
export const runtimeRoot = path.join(path.resolve(process.cwd()), ".runtime");
export const agentTasksRoot = path.join(runtimeRoot, "agent-tasks");

const requiredRoles = ["search", "detail", "chapters", "content"] as const;

interface TaskManifest {
  version: 1;
  taskId: string;
  siteUrl: string;
  testBook: string;
  createdAt: string;
  updatedAt: string;
}

interface CachedTaskResult {
  taskId?: string;
  siteUrl?: string;
  testBook?: string;
  result?: unknown;
  cost?: number;
  duration?: number;
}

interface TaskEvidencePage {
  role?: string;
  snapshot_path?: string;
}

interface TaskEvidence {
  site?: {
    requested_url?: string;
  };
  testBook?: string;
  search?: {
    external_discovery?: {
      query?: string;
    };
    successful?: {
      url?: string;
    };
  };
  pages?: TaskEvidencePage[];
  chain?: Record<string, string>;
}

export interface StoredTask {
  taskId: string;
  taskDir: string;
  status: "done" | "evidence_ready" | "collecting" | "not_found";
  siteUrl: string;
  testBook: string;
  updatedAt?: string;
  cached?: CachedTaskResult;
  evidence?: TaskEvidence;
}

async function readJson<T>(filePath: string): Promise<T | null> {
  if (!existsSync(filePath)) return null;
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function getTaskDir(taskId: string): string {
  return path.join(agentTasksRoot, taskId);
}

export function normalizeSiteUrl(value: string): string {
  const url = new URL(value);
  url.hash = "";
  if (url.pathname !== "/") {
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  }
  url.searchParams.sort();
  return url.href;
}

export function isSameSiteUrl(left: string, right: string): boolean {
  try {
    return normalizeSiteUrl(left) === normalizeSiteUrl(right);
  } catch {
    return left.trim() === right.trim();
  }
}

export function normalizeBook(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function inferLegacyTestBook(evidence: TaskEvidence | null): string {
  if (!evidence) return "";
  if (evidence.testBook?.trim()) return normalizeBook(evidence.testBook);

  const query = evidence.search?.external_discovery?.query || "";
  const quoted = query.match(/["“”]([^"“”]+)["“”]/)?.[1];
  if (quoted?.trim()) return normalizeBook(quoted);

  const searchUrl =
    evidence.search?.successful?.url || evidence.chain?.search || "";
  try {
    const url = new URL(searchUrl);
    const tagIndex = url.pathname.split("/").indexOf("tag");
    const tag = tagIndex >= 0 ? url.pathname.split("/")[tagIndex + 1] : "";
    return tag ? normalizeBook(decodeURIComponent(tag)) : "";
  } catch {
    return "";
  }
}

function isSnapshotPresentForRole(
  taskDir: string,
  evidence: TaskEvidence,
  role: (typeof requiredRoles)[number],
): boolean {
  if (!evidence.chain?.[role]) return false;

  const resolvedTaskDir = path.resolve(taskDir);
  const taskDirPrefix = `${resolvedTaskDir}${path.sep}`;

  if (Array.isArray(evidence.pages) && evidence.pages.length > 0) {
    const rolePages = evidence.pages.filter((page) => page?.role === role);
    if (rolePages.length > 0) {
      return rolePages.some((page) => {
        if (typeof page.snapshot_path !== "string" || !page.snapshot_path.trim()) {
          return false;
        }
        const resolved = path.isAbsolute(page.snapshot_path)
          ? path.resolve(page.snapshot_path)
          : path.resolve(resolvedTaskDir, page.snapshot_path);
        return resolved.startsWith(taskDirPrefix) && existsSync(resolved);
      });
    }
  }

  return existsSync(path.join(resolvedTaskDir, `${role}.html`));
}

export async function readStoredTask(taskId: string): Promise<StoredTask> {
  const taskDir = getTaskDir(taskId);
  const manifest = await readJson<TaskManifest>(path.join(taskDir, "task.json"));
  const cached = await readJson<CachedTaskResult>(
    path.join(taskDir, "result.json"),
  );
  const evidence = await readJson<TaskEvidence>(
    path.join(taskDir, "evidence.json"),
  );
  const siteUrl =
    cached?.siteUrl || manifest?.siteUrl || evidence?.site?.requested_url || "";
  const testBook =
    cached?.testBook || manifest?.testBook || inferLegacyTestBook(evidence);
  const updatedAt = manifest?.updatedAt || manifest?.createdAt;

  if (cached?.result) {
    return {
      taskId,
      taskDir,
      status: "done",
      siteUrl,
      testBook,
      updatedAt,
      cached,
      evidence: evidence || undefined,
    };
  }

  if (evidence) {
    const chainComplete = requiredRoles.every((role) =>
      isSnapshotPresentForRole(taskDir, evidence, role),
    );
    return {
      taskId,
      taskDir,
      status: chainComplete ? "evidence_ready" : "collecting",
      siteUrl,
      testBook,
      updatedAt,
      evidence,
    };
  }

  if (manifest) {
    return {
      taskId,
      taskDir,
      status: "collecting",
      siteUrl,
      testBook,
      updatedAt,
    };
  }

  return {
    taskId,
    taskDir,
    status: "not_found",
    siteUrl: "",
    testBook: "",
  };
}

export function isTaskMatchingInput(
  stored: StoredTask,
  requestedUrl: URL,
  testBook: string,
): boolean {
  if (stored.status === "not_found") return true;
  const normalizedUrl = normalizeSiteUrl(requestedUrl.href);
  const normalizedTestBook = normalizeBook(testBook);
  if (stored.siteUrl && !isSameSiteUrl(stored.siteUrl, normalizedUrl)) {
    return false;
  }
  if (
    stored.testBook &&
    normalizeBook(stored.testBook) !== normalizedTestBook
  ) {
    return false;
  }
  return true;
}

export async function findTaskBySiteUrl(
  siteUrl: string,
  testBook: string,
): Promise<StoredTask | null> {
  if (!existsSync(agentTasksRoot)) return null;
  let entries;
  try {
    entries = await readdir(agentTasksRoot, { withFileTypes: true });
  } catch {
    return null;
  }

  const normalizedTargetBook = normalizeBook(testBook);
  const priority: Record<StoredTask["status"], number> = {
    done: 3,
    evidence_ready: 2,
    collecting: 1,
    not_found: 0,
  };

  let best: StoredTask | null = null;
  for (const entry of entries) {
    if (!entry.isDirectory() || !TASK_ID_PATTERN.test(entry.name)) continue;
    const task = await readStoredTask(entry.name);
    if (task.status === "not_found" || !task.siteUrl) continue;
    if (!isSameSiteUrl(task.siteUrl, siteUrl)) continue;
    if (
      normalizedTargetBook &&
      (!task.testBook || normalizeBook(task.testBook) !== normalizedTargetBook)
    ) {
      continue;
    }

    if (!best) {
      best = task;
      continue;
    }
    const diff = priority[task.status] - priority[best.status];
    if (diff > 0) {
      best = task;
    } else if (diff === 0 && (task.updatedAt || "") > (best.updatedAt || "")) {
      best = task;
    }
  }

  return best;
}

export async function claimTaskInput(
  taskId: string,
  requestedUrl: URL,
  testBook: string,
): Promise<StoredTask> {
  if (!TASK_ID_PATTERN.test(taskId)) throw new Error("invalid taskId");

  const stored = await readStoredTask(taskId);
  const normalizedUrl = normalizeSiteUrl(requestedUrl.href);
  const normalizedTestBook = normalizeBook(testBook);

  if (stored.siteUrl && !isSameSiteUrl(stored.siteUrl, normalizedUrl)) {
    throw new Error("保存的任务属于另一个目标站点，不能复用该 taskId");
  }
  if (
    stored.testBook &&
    normalizeBook(stored.testBook) !== normalizedTestBook
  ) {
    throw new Error("保存的任务使用了不同的测试书名，不能复用该 taskId");
  }

  const manifestPath = path.join(stored.taskDir, "task.json");
  const previous = await readJson<TaskManifest>(manifestPath);
  const now = new Date().toISOString();
  await mkdir(stored.taskDir, { recursive: true });
  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        version: 1,
        taskId,
        siteUrl: normalizedUrl,
        testBook: normalizedTestBook,
        createdAt: previous?.createdAt || now,
        updatedAt: now,
      } satisfies TaskManifest,
      null,
      2,
    ),
    "utf8",
  );

  return stored;
}
