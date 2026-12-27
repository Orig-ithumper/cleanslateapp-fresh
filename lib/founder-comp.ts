import { Client } from "@notionhq/client";
import { serviceByType } from "./catalog.ts";
import { errorSummary } from "./error-summary.ts";
import {
  founderCompAuditLines,
  founderCompIdempotencyKey,
  founderCompOrderId,
  founderCompReason,
  intakeAlreadySettled,
  sendSettlementConfirmation,
  type SettlementDeps,
} from "./payment-settlement.ts";
import { paymentStatusIsWaived } from "./payment-status.ts";
import {
  savedIntakeFromNotionPage,
  type SavedIntakeSummary,
} from "./notion-intake.ts";
import { parseFounderLookupQuery } from "./founder-lookup.ts";

export type FounderCaseCard = {
  recordId: string;
  fullName: string;
  email: string;
  county: string;
  caseNumber: string;
  serviceType: string;
  paymentStatus: string;
  eligibilityStatus: string;
  standardFee: number;
  settled: boolean;
  waived: boolean;
};

export type FounderLookupResult =
  | { ok: true; matches: FounderCaseCard[] }
  | { ok: false; status: number; error: string };

export type FounderCompResult =
  | {
      ok: true;
      alreadySettled: false;
      case: FounderCaseCard;
      emailSent: boolean;
      chargedCents: 0;
    }
  | {
      ok: false;
      status: number;
      error: string;
      alreadySettled?: boolean;
      case?: FounderCaseCard;
    };

export type FounderCompStore = {
  loadById(recordId: string): Promise<SavedIntakeSummary | null>;
  findByEmail(email: string): Promise<SavedIntakeSummary[]>;
  markWaived(recordId: string): Promise<void>;
  appendAudit(recordId: string, lines: string[]): Promise<void>;
};

function standardFee(summary: SavedIntakeSummary): number {
  const service = serviceByType(summary.serviceType);
  return service?.fee ?? summary.serviceFee;
}

export function founderCaseCard(summary: SavedIntakeSummary): FounderCaseCard {
  return {
    recordId: summary.recordId,
    fullName: summary.fullName,
    email: summary.email,
    county: summary.county,
    caseNumber: summary.caseNumber,
    serviceType: summary.serviceType,
    paymentStatus: summary.paymentStatus || "Pending",
    eligibilityStatus: summary.eligibilityStatus,
    standardFee: standardFee(summary),
    settled: intakeAlreadySettled(summary),
    waived: paymentStatusIsWaived(summary.paymentStatus),
  };
}

function notionClient(): Client | null {
  const auth = process.env.NOTION_API_KEY;
  if (!auth) return null;
  return new Client({ auth });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

export function createNotionFounderStore(): FounderCompStore | null {
  const notion = notionClient();
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID?.trim();
  if (!notion) return null;

  return {
    async loadById(recordId) {
      const page = await notion.pages.retrieve({ page_id: recordId });
      return savedIntakeFromNotionPage(recordId, page);
    },
    async findByEmail(email) {
      if (!dataSourceId) {
        throw new Error("NOTION_DATA_SOURCE_ID is not configured");
      }
      const response = await notion.dataSources.query({
        data_source_id: dataSourceId,
        filter: { property: "Email", email: { equals: email } },
        result_type: "page",
        page_size: 20,
      });
      const matches: SavedIntakeSummary[] = [];
      for (const result of response.results) {
        const id = asRecord(result)?.id;
        if (typeof id !== "string") continue;
        const summary = savedIntakeFromNotionPage(id, result);
        if (summary) matches.push(summary);
      }
      return matches;
    },
    async markWaived(recordId) {
      await notion.pages.update({
        page_id: recordId,
        properties: {
          "Payment Status": { select: { name: "Waived" } },
        },
      });
    },
    async appendAudit(recordId, lines) {
      await notion.blocks.children.append({
        block_id: recordId,
        children: [
          {
            object: "block",
            type: "heading_2",
            heading_2: {
              rich_text: [{ type: "text", text: { content: "Founder comp" } }],
            },
          },
          ...lines.map((text) => ({
            object: "block" as const,
            type: "bulleted_list_item" as const,
            bulleted_list_item: {
              rich_text: [{ type: "text" as const, text: { content: text.slice(0, 2000) } }],
            },
          })),
        ],
      });
    },
  };
}

export async function lookupFounderCases(
  query: string,
  store: FounderCompStore
): Promise<FounderLookupResult> {
  const parsed = parseFounderLookupQuery(query);
  if (parsed.kind === "invalid") {
    return { ok: false, status: 400, error: parsed.error };
  }

  try {
    if (parsed.kind === "recordId") {
      const summary = await store.loadById(parsed.recordId);
      if (!summary) {
        return { ok: false, status: 404, error: "No intake matched that ID." };
      }
      return { ok: true, matches: [founderCaseCard(summary)] };
    }

    const matches = await store.findByEmail(parsed.email);
    if (matches.length === 0) {
      return { ok: false, status: 404, error: "No intake matched that email." };
    }
    return { ok: true, matches: matches.map(founderCaseCard) };
  } catch (err) {
    console.error("[founder-comp] Lookup failed", errorSummary(err));
    return { ok: false, status: 502, error: "We couldn't look up that case. Please try again." };
  }
}

export async function compFounderCase(
  params: { recordId: string; reason?: unknown; now?: Date },
  store: FounderCompStore,
  deps?: SettlementDeps
): Promise<FounderCompResult> {
  const recordId = params.recordId.trim().toLowerCase();
  if (!recordId) {
    return { ok: false, status: 400, error: "Choose a case before comping it." };
  }

  let summary: SavedIntakeSummary | null;
  try {
    summary = await store.loadById(recordId);
  } catch (err) {
    console.error("[founder-comp] Case load failed", errorSummary(err));
    return { ok: false, status: 502, error: "We couldn't load that case. Please try again." };
  }
  if (!summary) {
    return { ok: false, status: 404, error: "No intake matched that ID." };
  }

  const card = founderCaseCard(summary);
  if (card.settled) {
    return {
      ok: false,
      status: 409,
      alreadySettled: true,
      case: card,
      error: card.waived
        ? "This case is already comped. No second waiver or email was sent."
        : "This case is already paid. No second settlement or email was sent.",
    };
  }
  if (!summary.email) {
    return {
      ok: false,
      status: 422,
      case: card,
      error: "That intake does not have a customer email, so it cannot be comped.",
    };
  }
  if (!summary.serviceType) {
    return {
      ok: false,
      status: 422,
      case: card,
      error: "That intake does not have a service type, so it cannot be comped.",
    };
  }

  const reason = founderCompReason(params.reason);
  const at = params.now ?? new Date();

  try {
    await store.markWaived(summary.recordId);
  } catch (err) {
    console.error("[founder-comp] Could not mark the case waived", errorSummary(err));
    return { ok: false, status: 502, error: "We couldn't comp that case. Please try again." };
  }

  try {
    await store.appendAudit(summary.recordId, founderCompAuditLines({
      reason,
      at,
      standardFee: card.standardFee,
    }));
  } catch (err) {
    console.error("[founder-comp] Audit note was not saved", errorSummary(err));
  }

  const waivedSummary: SavedIntakeSummary = { ...summary, paymentStatus: "Waived" };
  const email = await sendSettlementConfirmation(
    {
      summary: waivedSummary,
      orderId: founderCompOrderId(summary.recordId),
      chargedCents: 0,
      paymentDate: at,
      idempotencyKey: founderCompIdempotencyKey(summary.recordId),
    },
    deps
  );

  if (!email.ok) {
    return {
      ok: false,
      status: 502,
      case: founderCaseCard(waivedSummary),
      error:
        "The case was marked waived, but the confirmation email did not send. Do not comp it again.",
    };
  }

  return {
    ok: true,
    alreadySettled: false,
    case: founderCaseCard(waivedSummary),
    emailSent: true,
    chargedCents: 0,
  };
}
