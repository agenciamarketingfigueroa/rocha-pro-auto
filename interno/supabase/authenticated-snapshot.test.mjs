// Local PostgreSQL engine; models PostgREST request claims, not JWT verification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';

const uuid = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const capability = 'a'.repeat(64); // Synthetic, never use in production.
const file = async name => readFile(new URL(`./migrations/${name}`, import.meta.url), 'utf8');

test('authenticated snapshots require both an allowlisted user and an independent capability', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role; create role authenticator;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;`);
    await db.exec(await file('001_private_sales.sql'));
    // 003 is independent of stock and must work when 002 is absent.
    await db.exec(await file('003_authenticated_snapshots.sql'));
    const sales = () => db.query("select public.rocha_authenticated_sales_snapshot('2026-12-01','2026-12-02') as result");
    const context = async (id, key) => {
      await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)",
        [id || '', JSON.stringify(key == null ? {} : {'x-rocha-capability': key})]);
    };

    await context(uuid, capability);
    await db.exec('set role authenticated');
    await assert.rejects(sales, /Not authorized/); // Empty allowlist fails closed.
    await db.exec('reset role');
    await db.query("insert into rocha_private.reader_authorizations(user_id,capability_sha256) values ($1, encode(sha256(convert_to($2,'UTF8')),'hex'))", [uuid,capability]);

    await db.exec('set role authenticated');
    const result = (await sales()).rows[0].result;
    assert.deepEqual(result, {as_of:null,rows:[]});
    await assert.rejects(() => db.query("select public.rocha_sales_snapshot('2026-12-01','2026-12-02')"), /permission denied/);
    await assert.rejects(() => db.query('select * from rocha_private.reader_authorizations'), /permission denied/);
    await assert.rejects(() => db.query('select public.rocha_import_sales(\'{}\'::jsonb)'), /permission denied/);
    for (const [id,key] of [[uuid,null],[uuid,'b'.repeat(64)],[uuid,'bad'],[other,capability],[null,capability]]) {
      await context(id,key);
      await assert.rejects(sales, /Not authorized/);
    }
    await context(uuid,capability);
    await assert.rejects(() => db.query("select public.rocha_authenticated_sales_snapshot('2026-01-01','2026-12-01')"), /Invalid range/);
    await db.exec('reset role');
    for (const role of ['anon','service_role','rocha_sales_reader','rocha_sales_importer']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(sales, /permission denied/);
      await db.exec('reset role');
    }

    // Stock wrapper is independently opt-in and inherits the same checks.
    await db.exec(await file('002_stock_snapshot.sql'));
    await db.exec(await file('004_authenticated_stock_snapshot.sql'));
    await db.exec('set role authenticated');
    const stock = () => db.query('select public.rocha_authenticated_stock_snapshot() as result');
    assert.deepEqual((await stock()).rows[0].result, {as_of:null,rows:null});
    await context(uuid, null);
    await assert.rejects(stock, /Not authorized/);
    await assert.rejects(() => db.query('select public.rocha_stock_snapshot()'), /permission denied/);
  } finally { await db.close(); }
});
