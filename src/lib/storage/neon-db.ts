import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import type { PrintrDatabase } from '@/lib/store/registry';

export interface PartnerInquiryRecord {
  id: string;
  name: string;
  contact: string;
  company: string;
  reason: string;
  createdAt: number;
}

export interface NeonHealthStatus {
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
  error?: string;
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let cachedDatabaseUrl: string | null = null;
let schemaInitPromise: Promise<void> | null = null;

/**
 * Check whether Neon Postgres is configured in the current environment.
 * Safe at build time when DATABASE_URL is absent.
 */
export function isNeonConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * Lazy Neon SQL client initializer.
 * Never invoked at module top level so Next.js static builds succeed without DATABASE_URL.
 */
function getSql(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return null;
  }

  if (!cachedSql || cachedDatabaseUrl !== url) {
    cachedSql = neon(url);
    cachedDatabaseUrl = url;
    schemaInitPromise = null;
  }

  return cachedSql;
}

/**
 * Idempotently creates the Printr persistence tables on first use.
 */
export async function ensureSchema(): Promise<void> {
  const sql = getSql();
  if (!sql) return;

  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS printr_state (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS partner_inquiries (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          contact TEXT NOT NULL,
          company TEXT NOT NULL,
          reason TEXT NOT NULL,
          created_at BIGINT NOT NULL
        )
      `;
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }

  await schemaInitPromise;
}

/**
 * Loads the persisted 'main' PrintrDatabase state from Neon Postgres.
 * Returns null if Neon is unconfigured, the row does not yet exist, or a transient error occurs.
 */
export async function loadStateFromNeon(): Promise<PrintrDatabase | null> {
  const sql = getSql();
  if (!sql) return null;

  try {
    await ensureSchema();
    const rows = (await sql`
      SELECT payload
      FROM printr_state
      WHERE id = 'main'
      LIMIT 1
    `) as Array<{ payload: PrintrDatabase | string }>;

    if (!rows || rows.length === 0) {
      return null;
    }

    const rawPayload = rows[0]?.payload;
    const parsed =
      typeof rawPayload === 'string'
        ? (JSON.parse(rawPayload) as PrintrDatabase)
        : rawPayload;

    if (parsed && Array.isArray(parsed.tokens)) {
      return parsed;
    }

    return null;
  } catch (err) {
    console.warn(
      '[printr/neon-db] Failed to load state from Neon:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

/**
 * Durably upserts the 'main' PrintrDatabase JSONB row in Neon Postgres.
 */
export async function saveStateToNeon(db: PrintrDatabase): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;

  try {
    await ensureSchema();
    const serialized = JSON.stringify(db);
    await sql`
      INSERT INTO printr_state (id, payload, updated_at)
      VALUES ('main', ${serialized}::jsonb, NOW())
      ON CONFLICT (id)
      DO UPDATE SET
        payload = EXCLUDED.payload,
        updated_at = NOW()
    `;
    return true;
  } catch (err) {
    console.warn(
      '[printr/neon-db] Failed to save state to Neon:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

/**
 * Inserts a new partner outreach inquiry into Neon Postgres.
 */
export async function insertPartnerInquiry(
  inquiry: PartnerInquiryRecord
): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;

  try {
    await ensureSchema();
    await sql`
      INSERT INTO partner_inquiries (id, name, contact, company, reason, created_at)
      VALUES (
        ${inquiry.id},
        ${inquiry.name},
        ${inquiry.contact},
        ${inquiry.company},
        ${inquiry.reason},
        ${inquiry.createdAt}
      )
      ON CONFLICT (id) DO NOTHING
    `;
    return true;
  } catch (err) {
    console.warn(
      '[printr/neon-db] Failed to insert partner inquiry:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

/**
 * Lists recent partner inquiries stored in Neon Postgres.
 */
export async function listPartnerInquiries(
  limit = 50
): Promise<PartnerInquiryRecord[]> {
  const sql = getSql();
  if (!sql) return [];

  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));

  try {
    await ensureSchema();
    const rows = (await sql`
      SELECT id, name, contact, company, reason, created_at
      FROM partner_inquiries
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `) as Array<{
      id: string;
      name: string;
      contact: string;
      company: string;
      reason: string;
      created_at: string | number;
    }>;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      contact: row.contact,
      company: row.company,
      reason: row.reason,
      createdAt: Number(row.created_at),
    }));
  } catch (err) {
    console.warn(
      '[printr/neon-db] Failed to list partner inquiries:',
      err instanceof Error ? err.message : String(err)
    );
    return [];
  }
}

/**
 * Runs a lightweight connectivity & schema health check against Neon Postgres.
 */
export async function checkNeonHealth(): Promise<NeonHealthStatus> {
  if (!isNeonConfigured()) {
    return { configured: false, connected: false };
  }

  const sql = getSql();
  if (!sql) {
    return { configured: false, connected: false };
  }

  const startedAt = Date.now();
  try {
    await ensureSchema();
    await sql`SELECT 1 AS ok`;
    return {
      configured: true,
      connected: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Neon connectivity check failed.',
    };
  }
}
