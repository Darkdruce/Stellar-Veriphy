/**
 * POST /api/appeals — submit a content or provenance scan false-positive appeal
 *
 * Appeals are stored as content disputes with trigger `false_positive_scan` so
 * operators review them in the existing moderation queue, with the same
 * evidence, resolution, and audit-trail guarantees as `/api/disputes`.
 */

import { NextRequest, NextResponse } from "next/server";
import type { ApiResponse } from "@stellarveriphy/shared/types";
import type { DisputeAuditEntry, DisputeRecord } from "@/types/dispute";
import { legacyValidationError } from "@/lib/server/http";
import { validateScanAppeal } from "@/lib/server/validators";
import { appendAuditEntry } from "../disputes/route";

declare global {
  // eslint-disable-next-line no-var
  var __disputeStore: DisputeRecord[] | undefined;
}

function getStore(): DisputeRecord[] {
  if (!globalThis.__disputeStore) globalThis.__disputeStore = [];
  return globalThis.__disputeStore;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function POST(
  request: NextRequest,
): Promise<NextResponse<ApiResponse<DisputeRecord>>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Malformed JSON." }, { status: 400 });
  }

  const validation = validateScanAppeal(body);
  if (!validation.ok) return legacyValidationError(validation.errors);
  const b = validation.value;

  const now = new Date().toISOString();
  const appealId = makeId("apl");
  const evidence = b.evidence.map((ev) => ({
    ...ev,
    id: makeId("ev"),
    attachedAt: now,
    attachedBy: b.submittedBy,
  }));

  const record: DisputeRecord = {
    id: appealId,
    certificateId: b.recordId,
    contentHash: b.contentHash,
    status: "open",
    trigger: "false_positive_scan",
    summary: b.explanation,
    reportedBy: b.submittedBy,
    evidence,
    createdAt: now,
    updatedAt: now,
    escalationChain: [],
    scanAppeal: {
      recordType: b.recordType,
      ...(b.scanRecordId ? { scanRecordId: b.scanRecordId } : {}),
      submittedAt: now,
    },
  };

  getStore().push(record);

  const auditEntry: DisputeAuditEntry = {
    id: makeId("aud"),
    disputeId: appealId,
    action: "raised",
    actor: b.submittedBy ?? "anonymous",
    timestamp: now,
    description: `Scan false-positive appeal submitted (${b.recordType.replace(/_/g, " ")}) for record "${b.recordId}". ${evidence.length > 0 ? `${evidence.length} evidence item(s) attached.` : "No initial evidence."}`,
  };
  appendAuditEntry(auditEntry);

  return NextResponse.json({ success: true, data: record }, { status: 201 });
}
