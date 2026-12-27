import { BlobNotFoundError, del, head, list } from "@vercel/blob";
import { Client } from "@notionhq/client";
import { NextRequest, NextResponse } from "next/server";
import {
  ABANDONED_AFTER_MS,
  abandonedGrantPathnames,
  abandonedIntakePathnames,
  collectStrings,
  paidSubmissionIdsFromText,
  type StoredObjectAge,
} from "../../../../lib/abandoned-uploads";
import { intakeSubmissionId, protectionPathname, submissionLabel } from "../../../../lib/blob-ref";
import { missingBlobConfigNames } from "../../../../lib/blob-auth";
import { deleteBlobWithRetry } from "../../../../lib/blob-delete";
import { cronAuthorized } from "../../../../lib/cron-auth";
import { errorSummary } from "../../../../lib/error-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_QUERY_PAGES = 40;
const MAX_BLOCK_PAGES = 20;
const MAX_BLOCK_DEPTH = 5;
const MAX_BLOB_PAGES = 100;

/**
 * Deletes intake uploads older than 7 days that are not on a paid Notion page
 * and not on a page created in that same 7-day window.
 * If the paid-record lookup or the file list does not finish, nothing is deleted.
 */

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

type PageFilter =
  | { property: "Payment Status"; select: { equals: "Paid" } }
  | { property: "Payment Status"; select: { equals: "Waived" } }
  | { timestamp: "created_time"; created_time: { on_or_after: string } };

async function pageIdsForQuery(
  notion: Client,
  dataSourceId: string,
  filter: PageFilter,
  inTrash: boolean
): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_QUERY_PAGES; page += 1) {
    const response = await notion.dataSources.query({
      data_source_id: dataSourceId,
      filter,
      in_trash: inTrash,
      result_type: "page",
      page_size: 100,
      start_cursor: cursor,
    });
    if (response.request_status?.type === "incomplete") {
      throw new Error("Notion page query was incomplete");
    }
    for (const result of response.results) {
      if (!result || typeof result !== "object" || typeof (result as { id?: unknown }).id !== "string") {
        throw new Error("Notion page id was missing");
      }
      ids.push((result as { id: string }).id);
    }
    if (!response.has_more) return ids;
    if (!response.next_cursor) throw new Error("Notion page query was incomplete");
    cursor = response.next_cursor;
  }
  throw new Error("Notion page query was incomplete");
}

async function protectedPageIds(notion: Client, dataSourceId: string, now: number): Promise<string[]> {
  const recent = new Date(now - ABANDONED_AFTER_MS).toISOString();
  const paid: PageFilter = { property: "Payment Status", select: { equals: "Paid" } };
  const waived: PageFilter = { property: "Payment Status", select: { equals: "Waived" } };
  const fresh: PageFilter = {
    timestamp: "created_time",
    created_time: { on_or_after: recent },
  };
  const ids = new Set<string>();
  for (const filter of [paid, waived, fresh]) {
    for (const inTrash of [false, true]) {
      for (const id of await pageIdsForQuery(notion, dataSourceId, filter, inTrash)) {
        ids.add(id);
      }
    }
  }
  return [...ids];
}

function blockHasChildren(block: unknown): boolean {
  return Boolean(
    block &&
      typeof block === "object" &&
      (block as { has_children?: unknown }).has_children === true
  );
}

function readBlockId(block: unknown): string | null {
  if (!block || typeof block !== "object") return null;
  const id = (block as { id?: unknown }).id;
  return typeof id === "string" ? id : null;
}

async function appendBlockText(
  notion: Client,
  blockId: string,
  chunks: string[],
  depth: number
): Promise<void> {
  if (depth > MAX_BLOCK_DEPTH) throw new Error("Notion block tree was too deep");
  let cursor: string | undefined;
  for (let page = 0; page < MAX_BLOCK_PAGES; page += 1) {
    const response = await notion.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
      page_size: 100,
    });
    for (const block of response.results) {
      chunks.push(...collectStrings(block));
      if (!blockHasChildren(block)) continue;
      const childId = readBlockId(block);
      if (!childId) throw new Error("Notion block id was missing");
      await appendBlockText(notion, childId, chunks, depth + 1);
    }
    if (!response.has_more) return;
    if (!response.next_cursor) throw new Error("Notion block list was incomplete");
    cursor = response.next_cursor;
  }
  throw new Error("Notion block list was incomplete");
}

async function protectedSubmissionIds(
  notion: Client,
  dataSourceId: string,
  now: number
): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const pageId of await protectedPageIds(notion, dataSourceId, now)) {
    const chunks: string[] = [];
    await appendBlockText(notion, pageId, chunks, 0);
    for (const id of paidSubmissionIdsFromText(chunks.join("\n"))) ids.add(id);
  }
  return ids;
}

async function markedInProgress(submissionId: string): Promise<boolean> {
  const pathname = protectionPathname(submissionId);
  if (!pathname) return true;
  try {
    const meta = await head(pathname);
    const uploadedAt = meta.uploadedAt instanceof Date ? meta.uploadedAt.getTime() : Number.NaN;
    if (!Number.isFinite(uploadedAt)) return true;
    return Date.now() - uploadedAt < ABANDONED_AFTER_MS;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return false;
    throw err;
  }
}

async function listStored(prefix: string): Promise<StoredObjectAge[]> {
  const stored: StoredObjectAge[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_BLOB_PAGES; page += 1) {
    const result = await list({ prefix, cursor, limit: 1000 });
    for (const blob of result.blobs) {
      stored.push({ pathname: blob.pathname, uploadedAt: blob.uploadedAt });
    }
    if (!result.hasMore) return stored;
    if (!result.cursor) throw new Error("Blob list was incomplete");
    cursor = result.cursor;
  }
  throw new Error("Blob list was incomplete");
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim()) {
    console.error("[cron] CRON_SECRET is not configured; deleted nothing");
    return json({ error: "Unauthorized" }, 401);
  }
  if (!cronAuthorized(req.headers.get("authorization"), secret)) {
    return json({ error: "Unauthorized" }, 401);
  }

  if (!process.env.NOTION_API_KEY || !process.env.NOTION_DATA_SOURCE_ID) {
    console.error("[cron] Notion is not configured; deleted nothing");
    return json({ error: "Cleanup is not configured" }, 503);
  }
  const missingBlob = missingBlobConfigNames();
  if (missingBlob.length > 0) {
    console.error(`[cron] Missing configuration: ${missingBlob.join(", ")}`);
    return json({ error: "Cleanup is not configured" }, 503);
  }

  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;
  const notion = new Client({ auth: process.env.NOTION_API_KEY });
  let protectedIds: Set<string>;
  try {
    protectedIds = await protectedSubmissionIds(notion, dataSourceId, Date.now());
  } catch (err) {
    console.error("[cron] Paid intake lookup failed; deleted nothing", errorSummary(err));
    return json({ error: "Cleanup failed" }, 500);
  }

  let files: StoredObjectAge[];
  let grants: StoredObjectAge[];
  try {
    files = await listStored("intake-uploads/");
    grants = await listStored("intake-grants/");
  } catch (err) {
    console.error("[cron] Upload list failed; deleted nothing", errorSummary(err));
    return json({ error: "Cleanup failed" }, 500);
  }

  const now = Date.now();
  const filePaths = abandonedIntakePathnames(files, protectedIds, now, true);
  const deletedPaths: string[] = [];
  let deletedFiles = 0;
  for (const pathname of filePaths) {
    const submissionId = intakeSubmissionId(pathname);
    if (!submissionId) continue;
    try {
      if (protectedIds.has(submissionId) || (await markedInProgress(submissionId))) continue;
    } catch (err) {
      console.error(
        "[cron] Could not recheck protection; left the file in place",
        submissionLabel(pathname),
        errorSummary(err)
      );
      continue;
    }
    if (await deleteBlobWithRetry(pathname, (target) => del(target))) {
      deletedFiles += 1;
      deletedPaths.push(pathname);
    }
  }

  const grantPaths = abandonedGrantPathnames(
    grants,
    files,
    deletedPaths,
    protectedIds,
    now,
    true
  );
  let deletedGrants = 0;
  for (const pathname of grantPaths) {
    if (await deleteBlobWithRetry(pathname, (target) => del(target))) deletedGrants += 1;
  }

  console.log(
    `[cron] Deleted ${deletedFiles} abandoned intake files and ${deletedGrants} upload grants`
  );
  return json({ ok: true, deletedFiles, deletedGrants });
}
