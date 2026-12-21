import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  insertPartnerInquiry,
  isNeonConfigured,
  listPartnerInquiries,
  type PartnerInquiryRecord,
} from '@/lib/storage/neon-db';

export const dynamic = 'force-dynamic';

const globalForInquiries = globalThis as unknown as {
  __printrPartnerInquiries?: PartnerInquiryRecord[];
};

function getMemoryInquiries(): PartnerInquiryRecord[] {
  if (!globalForInquiries.__printrPartnerInquiries) {
    globalForInquiries.__printrPartnerInquiries = [];
  }
  return globalForInquiries.__printrPartnerInquiries;
}

export async function GET() {
  try {
    const neonActive = isNeonConfigured();
    const inquiries = neonActive
      ? await listPartnerInquiries(50)
      : getMemoryInquiries();

    return NextResponse.json({
      ok: true,
      status: 'operational',
      storage: neonActive ? 'neon-postgres' : 'memory',
      recentCount: inquiries.length,
      count: inquiries.length,
      latestCreatedAt: inquiries[0]?.createdAt ?? null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to fetch partner inquiry status.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      contact?: string;
      company?: string;
      reason?: string;
    };

    const name = (body.name ?? '').trim().slice(0, 120);
    const contact = (body.contact ?? '').trim().slice(0, 160);
    const company = (body.company ?? '').trim().slice(0, 160);
    const reason = (body.reason ?? '').trim().slice(0, 1500);

    if (!name || !contact || !company || !reason) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'All fields are required: name, contact (TG handle or email), company, and reason.',
        },
        { status: 400 }
      );
    }

    const record: PartnerInquiryRecord = {
      id: `inq-${crypto.randomBytes(5).toString('hex')}`,
      name,
      contact,
      company,
      reason,
      createdAt: Date.now(),
    };

    let savedToNeon = false;
    if (isNeonConfigured()) {
      savedToNeon = await insertPartnerInquiry(record);
    }

    if (!savedToNeon) {
      const list = getMemoryInquiries();
      list.unshift(record);
      if (list.length > 200) {
        list.length = 200;
      }
    }

    return NextResponse.json(
      {
        ok: true,
        id: record.id,
        inquiry: record,
        storage: savedToNeon ? 'neon-postgres' : 'memory',
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to submit partner inquiry.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
