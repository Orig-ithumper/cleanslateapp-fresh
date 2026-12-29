import { createHash, randomUUID } from "node:crypto";
import { Client } from "@notionhq/client";
import { del, head, put } from "@vercel/blob";
import { missingBlobConfigNames, missingEnvNames } from "./blob-auth";
import { deleteBlobWithRetry } from "./blob-delete";
import { protectionPathname, submissionLabel } from "./blob-ref";
import { CALIFORNIA, serviceByType } from "./catalog";
import {
  VETERAN_DISCOUNT_PROPERTY,
  checkboxIfPresent,
  notionSchemaProperties,
  screenEligibility,
  screeningBlocks,
  screeningNotionProperties,
  type ScreeningResult,
} from "./eligibility";
import { clientEligibilityView } from "./eligibility-offer";
import { errorSummary } from "./error-summary";
import { filingIntakeId } from "./filing-intake-id";
import { httpsServiceBase } from "./filing-url";
import { filingAnswers, intakeBlocks, type IntakeBlock } from "./intake-record";
import { decodeSignaturePng, type ValidIntake } from "./intake-validation";
import {
  MAX_UPLOAD_BYTES,
  isAllowedContentType,
  isPrivateBlobUrl,
  uploadUrlIsPublic,
} from "./uploads";

export type PersistSuccess = {
  ok: true;
  recordId: string;
  screening: ScreeningResult | null;
  intake: ValidIntake;
};

export type PersistFailure = {
  ok: false;
  status: number;
  error: string;
};

export type PersistResult = PersistSuccess | PersistFailure;

const savedIntakes = new Map<string, { recordId: string; screening: ScreeningResult | null; expires: number }>();

function getNotion(): Client {
  const auth = process.env.NOTION_API_KEY;
  if (!auth) throw new Error("NOTION_API_KEY is not configured");
  return new Client({ auth });
}

function serviceToken(): string | null {
  const primary = process.env.INTAKE_SERVICE_TOKEN?.trim();
  const legacy = process.env.CASE_MASTER_API_TOKEN?.trim();
  if (primary && legacy && primary !== legacy) {
    console.warn(
      "[intake] INTAKE_SERVICE_TOKEN and CASE_MASTER_API_TOKEN differ; using INTAKE_SERVICE_TOKEN"
    );
  }
  return primary || legacy || null;
}

export function intakeCacheKey(intake: ValidIntake): string | null {
  if (!intake.submissionId) return null;
  const {
    signature,
    serverSignature,
    ssn4,
    ssnFull,
    returnToken: _returnToken,
    ...rest
  } = intake;
  const signatureMark = createHash("sha256").update(signature).digest("hex").slice(0, 16);
  const serverMark = serverSignature
    ? createHash("sha256").update(serverSignature).digest("hex").slice(0, 16)
    : "";
  const ssnMark = createHash("sha256")
    .update(`${ssn4 ?? ""}\n${ssnFull ?? ""}`)
    .digest("hex")
    .slice(0, 16);
  return `${intake.submissionId}|${signatureMark}|${serverMark}|${ssnMark}|${JSON.stringify(rest)}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 4000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: "manual" });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Best-effort sync. County routing often returns 422 until real court data
 * is entered on the backend, and that must not block an unpaid intake.
 * The answers object can contain a Social Security number. Log only the error
 * name, code, or status so that value is never written to logs.
 */
export async function syncToFilingEngine(params: {
  recordId: string;
  intake: ValidIntake;
  signaturePath: string;
  serverSignaturePath: string;
  screening: ScreeningResult | null;
}): Promise<void> {
  const configuredUrl = process.env.CASE_MASTER_API_URL?.trim() ?? "";
  const token = serviceToken();
  if (!configuredUrl || !token) {
    console.warn(
      "[intake] CASE_MASTER_API_URL or service token is not configured; skipped filing sync"
    );
    return;
  }
  if (!configuredUrl.startsWith("https://")) {
    console.warn("[intake] CASE_MASTER_API_URL is not https; skipped filing sync");
    return;
  }
  const baseUrl = httpsServiceBase(configuredUrl);
  if (!baseUrl) {
    console.warn("[intake] CASE_MASTER_API_URL is not a usable https address; skipped filing sync");
    return;
  }

  const headers = {
    "Content-Type": "application/json",
    "X-Service-Token": token,
  };
  const { intake, recordId, signaturePath, serverSignaturePath, screening } = params;
  const answers = filingAnswers(intake, {
    notionRecordId: recordId,
    signaturePath,
    serverSignaturePath,
    screening,
  });

  let intakeId: string | number | null = null;
  try {
    const res = await fetchWithTimeout(`${baseUrl}/intake/`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: intake.fullName,
        email: intake.email,
        phone: intake.phone,
        answers,
      }),
    });
    if (res.status >= 300 && res.status < 400) {
      console.error("[intake] Refused redirect from filing engine /intake/");
      return;
    }
    if (!res.ok) {
      console.error(`[intake] Filing engine /intake/ failed (${res.status})`);
      return;
    }
    intakeId = filingIntakeId(await res.json());
    if (intakeId === null) {
      console.error("[intake] Filing engine /intake/ response had no id");
      return;
    }
  } catch (err) {
    console.error(
      "[intake] Filing engine /intake/ error:",
      err instanceof Error ? err.name : "unknown"
    );
    return;
  }

  try {
    const res = await fetchWithTimeout(`${baseUrl}/filing/`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        intake_id: intakeId,
        case_type: intake.serviceType,
        county: intake.county,
        court_filing_fee: CALIFORNIA.estimatedCourtFilingFee,
        fee_waiver_requested: false,
      }),
    });
    if (!res.ok) {
      console.warn(`[intake] Filing engine /filing/ was not created (${res.status})`);
    }
  } catch (err) {
    console.error(
      "[intake] Filing engine /filing/ error:",
      err instanceof Error ? err.name : "unknown"
    );
  }
}

function richText(value: string) {
  const content = (value.trim() || "Not provided").slice(0, 2000);
  return { rich_text: [{ text: { content } }] };
}

function suggestEligibility(intake: ValidIntake): ScreeningResult | null {
  try {
    return screenEligibility(intake);
  } catch (err) {
    console.error(
      "[intake] Eligibility screening failed",
      err instanceof Error ? err.name : "unknown"
    );
    return null;
  }
}

function pageBlocks(
  intake: ValidIntake,
  signaturePath: string,
  screening: ScreeningResult | null
): IntakeBlock[] {
  const body = intakeBlocks(intake, signaturePath);
  const view = clientEligibilityView(screening);
  const outcomeBlocks: IntakeBlock[] = [
    { type: "heading_2", text: "Client outcome" },
    { type: "bulleted_list_item", text: `Outcome: ${view.outcome}` },
    {
      type: "paragraph",
      text:
        view.outcome === "Qualified"
          ? "The client was told they appear likely eligible and may receive a personal payment link."
          : view.outcome === "Ineligible"
            ? "The client was told they do not currently appear eligible. No payment link was sent."
            : view.outcome === "Needs confirmation"
              ? "The client was told we need to confirm one detail. No payment link was sent."
              : "The client was given an attorney referral. No payment link was sent.",
    },
  ];
  if (!screening) return [...outcomeBlocks, ...body];
  return [...outcomeBlocks, ...screeningBlocks(screening), ...body];
}

const STAFF_COLUMN_BUDGET_MS = 2500;

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("deadline")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function staffColumnsForCreate(
  screening: ScreeningResult | null,
  veteranRequested: boolean
): Promise<ReturnType<typeof screeningNotionProperties>> {
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;
  if (!dataSourceId) return {};
  try {
    const source = await withDeadline(
      getNotion().dataSources.retrieve({ data_source_id: dataSourceId }),
      STAFF_COLUMN_BUDGET_MS
    );
    const schema = notionSchemaProperties(source);
    return {
      ...(screening
        ? screeningNotionProperties(schema, screening, clientEligibilityView(screening).outcome)
        : {}),
      ...checkboxIfPresent(schema, VETERAN_DISCOUNT_PROPERTY, veteranRequested),
    };
  } catch (err) {
    console.error(
      "[intake] Optional Notion columns were skipped",
      err instanceof Error ? err.name : "unknown"
    );
    return {};
  }
}

function notionRejectedProperty(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return code === "validation_error";
}

function notionBlock(block: IntakeBlock) {
  const rich_text = [{ type: "text" as const, text: { content: block.text } }];
  if (block.type === "heading_2") {
    return { object: "block" as const, type: "heading_2" as const, heading_2: { rich_text } };
  }
  if (block.type === "bulleted_list_item") {
    return {
      object: "block" as const,
      type: "bulleted_list_item" as const,
      bulleted_list_item: { rich_text },
    };
  }
  return { object: "block" as const, type: "paragraph" as const, paragraph: { rich_text } };
}

async function storedFileProblem(pathname: string): Promise<string | null> {
  try {
    const meta = await head(pathname);
    if (uploadUrlIsPublic(meta.url)) {
      const removed = await deleteBlobWithRetry(pathname, (target) => del(target));
      if (!removed) {
        console.error("[intake] Public upload is still stored", submissionLabel(pathname));
      }
      return "An uploaded file was not stored privately. Please upload it again.";
    }
    if (!isPrivateBlobUrl(meta.url) || meta.pathname !== pathname) {
      return "An uploaded file was not stored privately. Please upload it again.";
    }
    if (meta.size <= 0 || meta.size > MAX_UPLOAD_BYTES) {
      return "Each file must be 25 MB or smaller.";
    }
    if (!isAllowedContentType(meta.contentType)) {
      return "Use a PDF, JPG, PNG, or DOCX file.";
    }
    return null;
  } catch {
    return "We couldn't find an uploaded file. Please upload it again.";
  }
}

export async function persistIntake(intake: ValidIntake): Promise<PersistResult> {
  const service = serviceByType(intake.serviceType);
  if (!service || service.fee <= 0) {
    return { ok: false, status: 422, error: "That service is not available." };
  }

  const missing = [
    ...missingEnvNames(["NOTION_API_KEY", "NOTION_DATA_SOURCE_ID"]),
    ...missingBlobConfigNames(),
  ];
  if (missing.length > 0) {
    console.error(`[intake] Missing configuration: ${missing.join(", ")}`);
    return {
      ok: false,
      status: 503,
      error: "Intake submission is temporarily unavailable. Please try again later.",
    };
  }

  if (intake.submissionId) {
    const marker = protectionPathname(intake.submissionId);
    if (marker) {
      try {
        await put(marker, intake.submissionId.toLowerCase(), {
          access: "private",
          contentType: "text/plain; charset=utf-8",
          addRandomSuffix: false,
          allowOverwrite: true,
          cacheControlMaxAge: 60,
        });
      } catch (err) {
        console.error(
          "[intake] Could not mark submission in progress",
          submissionLabel(marker),
          errorSummary(err)
        );
      }
    }
  }

  const signature = decodeSignaturePng(intake.signature);
  if (!signature.ok) {
    return { ok: false, status: 422, error: signature.message };
  }
  const serverSignature = decodeSignaturePng(intake.serverSignature);
  if (!serverSignature.ok) {
    return {
      ok: false,
      status: 422,
      error: "The mailer's signature image could not be read. Please sign again.",
    };
  }

  const uploads = [
    ...intake.courtDocs,
    ...(intake.governmentId ? [intake.governmentId] : []),
    ...(intake.dd214 ? [intake.dd214] : []),
  ];
  for (const pathname of uploads) {
    const problem = await storedFileProblem(pathname);
    if (problem) return { ok: false, status: 422, error: problem };
  }

  const key = intakeCacheKey(intake);
  const saved = key ? savedIntakes.get(key) : undefined;
  if (saved && saved.expires > Date.now()) {
    return {
      ok: true,
      recordId: saved.recordId,
      screening: saved.screening,
      intake,
    };
  }

  const screening = suggestEligibility(intake);
  const staffColumns = await staffColumnsForCreate(screening, intake.veteran === "yes");
  const activeFlags = Object.entries(intake.flags)
    .filter(([, value]) => value)
    .map(([flag]) => flag)
    .join(", ");

  let signaturePath: string;
  try {
    const signatureKey = intake.submissionId ?? randomUUID();
    const blob = await put(`signatures/${signatureKey}.png`, signature.bytes, {
      access: "private",
      contentType: "image/png",
      addRandomSuffix: true,
    });
    if (!isPrivateBlobUrl(blob.url)) {
      const removed = await deleteBlobWithRetry(blob.pathname, (target) => del(target));
      if (!removed) {
        console.error("[intake] Public signature is still stored", submissionLabel(blob.pathname));
      }
      return {
        ok: false,
        status: 502,
        error: "We couldn't securely save your signature. Please try again.",
      };
    }
    signaturePath = blob.pathname;
  } catch (err) {
    console.error("[intake] Private signature upload failed", errorSummary(err));
    return {
      ok: false,
      status: 502,
      error: "We couldn't securely save your signature. Please try again.",
    };
  }

  let serverSignaturePath: string;
  try {
    const signatureKey = intake.submissionId ?? randomUUID();
    const blob = await put(`signatures/${signatureKey}-server.png`, serverSignature.bytes, {
      access: "private",
      contentType: "image/png",
      addRandomSuffix: true,
    });
    if (!isPrivateBlobUrl(blob.url)) {
      const removedPublic = await deleteBlobWithRetry(blob.pathname, (target) => del(target));
      const removedPetitioner = await deleteBlobWithRetry(signaturePath, (target) => del(target));
      if (!removedPublic) {
        console.error(
          "[intake] Public mailer signature is still stored",
          submissionLabel(blob.pathname)
        );
      }
      if (!removedPetitioner) {
        console.error(
          "[intake] Signature blob remains after a failed save",
          submissionLabel(signaturePath)
        );
      }
      return {
        ok: false,
        status: 502,
        error: "We couldn't securely save the mailer's signature. Please try again.",
      };
    }
    serverSignaturePath = blob.pathname;
  } catch (err) {
    const removedPetitioner = await deleteBlobWithRetry(signaturePath, (target) => del(target));
    if (!removedPetitioner) {
      console.error(
        "[intake] Signature blob remains after a failed save",
        submissionLabel(signaturePath)
      );
    }
    console.error("[intake] Private mailer signature upload failed", errorSummary(err));
    return {
      ok: false,
      status: 502,
      error: "We couldn't securely save the mailer's signature. Please try again.",
    };
  }

  const intakeProperties = {
    Name: { title: [{ text: { content: intake.fullName } }] },
    Email: { email: intake.email },
    Phone: { phone_number: intake.phone },
    State: { select: { name: intake.state } },
    DOB: { date: { start: intake.dob } },
    "Case Number": richText(intake.caseNumber),
    County: richText(intake.county),
    Year: richText(intake.year),
    Charge: richText(intake.recordType),
    Disposition: richText(""),
    "Service Type": { select: { name: intake.serviceType } },
    "Service Fee": { number: service.fee },
    "Filing Fee": { number: CALIFORNIA.estimatedCourtFilingFee },
    "Waiver Available": { checkbox: CALIFORNIA.waiverAvailable },
    Flags: { rich_text: [{ text: { content: activeFlags || "None" } }] },
    "Payment Status": { select: { name: "Pending" } },
  };
  const pageChildren = pageBlocks(intake, signaturePath, screening).map(notionBlock);

  let recordId: string;
  try {
    const notion = getNotion();
    const parent = { data_source_id: process.env.NOTION_DATA_SOURCE_ID! };
    try {
      const page = await notion.pages.create({
        parent,
        properties: { ...intakeProperties, ...staffColumns },
        children: pageChildren,
      });
      recordId = page.id;
    } catch (err) {
      if (Object.keys(staffColumns).length === 0 || !notionRejectedProperty(err)) throw err;
      console.error(
        "[intake] Optional Notion columns were rejected; saving without them",
        errorSummary(err)
      );
      const page = await notion.pages.create({
        parent,
        properties: intakeProperties,
        children: pageChildren,
      });
      recordId = page.id;
    }
  } catch (err) {
    console.error("[intake] Notion write failed", errorSummary(err));
    const removed = await deleteBlobWithRetry(signaturePath, (target) => del(target));
    const removedServer = await deleteBlobWithRetry(serverSignaturePath, (target) => del(target));
    if (!removed) {
      console.error(
        "[intake] Signature blob remains after a failed save",
        submissionLabel(signaturePath)
      );
    }
    if (!removedServer) {
      console.error(
        "[intake] Mailer signature blob remains after a failed save",
        submissionLabel(serverSignaturePath)
      );
    }
    return {
      ok: false,
      status: 502,
      error: "We couldn't save your intake. Please try again shortly.",
    };
  }

  if (key) {
    savedIntakes.set(key, {
      recordId,
      screening,
      expires: Date.now() + 15 * 60 * 1000,
    });
  }

  await syncToFilingEngine({
    recordId,
    intake,
    signaturePath,
    serverSignaturePath,
    screening,
  });

  return { ok: true, recordId, screening, intake };
}
