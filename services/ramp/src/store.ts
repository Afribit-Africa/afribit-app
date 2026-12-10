import { DatabaseSync } from 'node:sqlite';
import { RampError, TERMINAL, advances, type OrderStatus, type ProviderOrder } from './types.ts';

export interface OrderRow {
  id: string;
  identity: string;
  client_order_id: string;
  provider: string | null;
  provider_ref: string | null;
  amount_kes: number;
  /** Kept only until the provider accepts the order, so an uncertain start can be retried with the same key. */
  phone: string | null;
  phone_hash: string;
  lightning_address: string;
  status: OrderStatus;
  sats: number | null;
  fee_kes: number | null;
  reason: string | null;
  mpesa_receipt: string | null;
  payment_expires_at: string | null;
  created: number;
  updated: number;
}

export interface Limit { key: string; max: number; windowSeconds: number }

/** One SQLite writer. Replay, limits and order changes are each a single transaction. */
export class RampStore {
  private readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS replay (key TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL, window INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY, identity TEXT NOT NULL, client_order_id TEXT NOT NULL,
        provider TEXT, provider_ref TEXT, amount_kes INTEGER NOT NULL,
        phone TEXT, phone_hash TEXT NOT NULL, lightning_address TEXT NOT NULL,
        status TEXT NOT NULL, sats INTEGER, fee_kes REAL, reason TEXT, mpesa_receipt TEXT, payment_expires_at TEXT,
        created INTEGER NOT NULL, updated INTEGER NOT NULL,
        UNIQUE(identity, client_order_id), UNIQUE(provider, provider_ref));
      CREATE INDEX IF NOT EXISTS orders_pending ON orders(status, updated);
      CREATE TABLE IF NOT EXISTS events (provider TEXT NOT NULL, event_id TEXT NOT NULL, received INTEGER NOT NULL, PRIMARY KEY(provider, event_id));`);
  }

  /** Spends a signed request once and charges every limit, or changes nothing. */
  claim(replayKey: string, replayExpires: number, limits: readonly Limit[], now: number): void {
    this.transaction(() => {
      this.db.prepare('DELETE FROM replay WHERE expires <= ?').run(now);
      this.db.prepare('DELETE FROM limits WHERE start + window <= ?').run(now);
      if (this.db.prepare('SELECT 1 FROM replay WHERE key=?').get(replayKey)) throw new RampError(409, 'authorization_replayed');
      for (const limit of limits) this.consume(limit, now);
      this.db.prepare('INSERT INTO replay VALUES (?,?)').run(replayKey, replayExpires);
    });
  }

  /** Charges limits without a replay key, for checks that run after the request was claimed. */
  charge(limits: readonly Limit[], now: number): void {
    this.transaction(() => { for (const limit of limits) this.consume(limit, now); });
  }

  /** Inserts the order, or returns the one already made for this client order id. */
  create(row: Omit<OrderRow, 'provider' | 'provider_ref' | 'sats' | 'fee_kes' | 'reason' | 'mpesa_receipt' | 'payment_expires_at' | 'updated'>): { order: OrderRow; created: boolean } {
    return this.transaction(() => {
      const existing = this.db.prepare('SELECT * FROM orders WHERE identity=? AND client_order_id=?').get(row.identity, row.client_order_id) as OrderRow | undefined;
      if (existing) return { order: existing, created: false };
      this.db.prepare(`INSERT INTO orders (id, identity, client_order_id, amount_kes, phone, phone_hash, lightning_address, status, created, updated)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(row.id, row.identity, row.client_order_id, row.amount_kes, row.phone, row.phone_hash, row.lightning_address, row.status, row.created, row.created);
      return { order: this.byId(row.id)!, created: true };
    });
  }

  assignProvider(id: string, provider: string, now: number): void {
    this.db.prepare('UPDATE orders SET provider=?, updated=? WHERE id=? AND provider_ref IS NULL').run(provider, now, id);
  }

  /** Records the provider's reference. The phone number is no longer needed after this. */
  accepted(id: string, ref: string, change: Partial<ProviderOrder> & { status: OrderStatus }, now: number): OrderRow {
    this.db.prepare('UPDATE orders SET provider_ref=?, phone=NULL, updated=? WHERE id=?').run(ref, now, id);
    return this.update(id, change, now);
  }

  /** Applies a provider state if it moves the order forward. Older or repeated states are ignored. */
  update(id: string, change: Partial<ProviderOrder> & { status: OrderStatus }, now: number): OrderRow {
    return this.transaction(() => {
      const row = this.byId(id);
      if (!row) throw new RampError(404, 'order_not_found');
      if (!advances(row.status, change.status) && !(row.status === change.status && !TERMINAL.has(row.status))) return row;
      this.db.prepare(`UPDATE orders SET status=?, sats=COALESCE(?, sats), fee_kes=COALESCE(?, fee_kes), reason=COALESCE(?, reason),
        mpesa_receipt=COALESCE(?, mpesa_receipt), payment_expires_at=COALESCE(?, payment_expires_at), updated=?,
        phone=CASE WHEN ? IN ('completed','failed','review') THEN NULL ELSE phone END WHERE id=?`).run(
        change.status, change.sats ?? null, change.feeKes ?? null, change.reason ?? null, change.mpesaReceipt ?? null, change.paymentExpiresAt ?? null,
        now, change.status, id);
      return this.byId(id)!;
    });
  }

  byId(id: string): OrderRow | undefined { return this.db.prepare('SELECT * FROM orders WHERE id=?').get(id) as OrderRow | undefined; }
  owned(identity: string, id: string): OrderRow | undefined {
    return this.db.prepare('SELECT * FROM orders WHERE id=? AND identity=?').get(id, identity) as OrderRow | undefined;
  }
  byRef(provider: string, ref: string): OrderRow | undefined {
    return this.db.prepare('SELECT * FROM orders WHERE provider=? AND provider_ref=?').get(provider, ref) as OrderRow | undefined;
  }
  /** Orders that are not final and have not changed recently, for the background reconciler. */
  stale(olderThan: number, limit = 50): OrderRow[] {
    return this.db.prepare(`SELECT * FROM orders WHERE status NOT IN ('completed','failed') AND updated < ? ORDER BY updated LIMIT ?`).all(olderThan, limit) as unknown as OrderRow[];
  }

  /** True the first time a provider event is seen. */
  firstDelivery(provider: string, eventId: string, now: number): boolean {
    this.db.prepare('DELETE FROM events WHERE received < ?').run(now - 30 * 86_400);
    return this.db.prepare('INSERT OR IGNORE INTO events VALUES (?,?,?)').run(provider, eventId.slice(0, 200), now).changes === 1;
  }

  close(): void { this.db.close(); }

  private consume(limit: Limit, now: number): void {
    const row = this.db.prepare('SELECT start,count FROM limits WHERE key=?').get(limit.key) as { start: number; count: number } | undefined;
    if (!row || now - row.start >= limit.windowSeconds) this.db.prepare('INSERT OR REPLACE INTO limits VALUES (?,?,1,?)').run(limit.key, now, limit.windowSeconds);
    else {
      if (row.count >= limit.max) throw new RampError(429, 'rate_limited');
      this.db.prepare('UPDATE limits SET count=count+1 WHERE key=?').run(limit.key);
    }
  }
  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = work(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}
