/**
 * GET /api/appeals/[id] — fetch the status and decision for a scan appeal
 *
 * Returns only public-facing status/decision fields. Internal review notes are
 * omitted. Operators resolve the underlying dispute through
 * POST /api/disputes/[id]/resolve, which updates this same record.
 */

import { NextRequest, NextResponse } from "next/server";
import type { ApiResponse } from "@stellarveriphy/shared/types";
import type { DisputeRecord, ScanAppealStatus } from "@/types/dispute";

declare global {
  // eslint-disable-next-line no-var
  var __disputeStore: DisputeRecord[] | undefined;
}

function getStore(): DisputeRecord[] {
  if (!globalThis.__disputeStore) globalThis.__disputeStore = [];
  return globalThis.__disputeStore;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } },
): Promise<NextResponse<ApiResponse<ScanAppealStatus>>> {
  const record = getStore().find(
    (d) => d.id === params.id && (d.trigger === "false_positive_scan" || d.scanAppeal),
  );
  if (!record) {
    return NextResponse.json(
      { success: false, error: `Appeal "${params.id}" not found.` },
      { status: 404 },
    );
  }

  const data: ScanAppealStatus = {
    id: record.id,
    status: record.status,
    recordType: record.scanAppeal?.recordType ?? "content_scan",
    certificateId: record.certificateId,
    contentHash: record.contentHash,
    ...(record.scanAppeal?.scanRecordId
      ? { scanRecordId: record.scanAppeal.scanRecordId }
      : {}),
    decision: record.resolutionOutcome ?? null,
    decisionSummary: record.resolutionSummary ?? null,
    submittedAt: record.createdAt,
    updatedAt: record.updatedAt,
    resolvedAt: record.resolvedAt ?? null,
    auditUrl: `/api/disputes/${record.id}/audit`,
  };

  return NextResponse.json({ success: true, data });
}
