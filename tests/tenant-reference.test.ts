import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";

type TenantRow = Record<string, unknown> & {
  id: string;
  agency_id: string;
  ref: string;
};

const originalFetch = globalThis.fetch;
const persistedTenants: TenantRow[] = [];

process.env.VITE_SUPABASE_URL = "https://tenant-reference-test.supabase.co";
process.env.VITE_SUPABASE_ANON_KEY = "tenant-reference-test-anon-key";

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);

  if (url.pathname.endsWith("/auth/v1/user")) {
    return Response.json({ id: "test-user", email: "test@example.invalid" });
  }

  if (url.pathname.endsWith("/rest/v1/activity_logs")) {
    return new Response(null, { status: 201 });
  }

  if (!url.pathname.endsWith("/rest/v1/tenants")) {
    return Response.json(
      { message: `Unexpected mock request: ${request.method} ${url.pathname}` },
      { status: 500 },
    );
  }

  if (request.method === "GET") {
    const agencyFilter = url.searchParams.get("agency_id") || "";
    const agencyId = agencyFilter.startsWith("eq.")
      ? agencyFilter.slice(3)
      : "";
    const highest = persistedTenants
      .filter(
        (tenant) =>
          tenant.agency_id === agencyId && /^\d{4}$/.test(tenant.ref),
      )
      .map((tenant) => tenant.ref)
      .sort((left, right) => right.localeCompare(left))[0];

    return Response.json(highest ? [{ ref: highest }] : []);
  }

  if (request.method === "POST") {
    const submitted = (await request.json()) as TenantRow[];
    const tenant = submitted[0];
    const duplicate = persistedTenants.some(
      (row) =>
        row.agency_id === tenant.agency_id && row.ref === tenant.ref,
    );

    if (duplicate) {
      return Response.json(
        {
          code: "23505",
          message: "duplicate key value violates unique constraint",
        },
        { status: 409 },
      );
    }

    persistedTenants.push(tenant);
    return Response.json(tenant, { status: 201 });
  }

  return new Response(null, { status: 204 });
};

const { getNextTenantRef, mapTenantFromDb, saveTenantToDb, saveTenantToDbWithLog } =
  await import("../src/lib/supabase/service");

after(() => {
  globalThis.fetch = originalFetch;
});

beforeEach(() => {
  persistedTenants.length = 0;
});

test("generates four-digit references and skips legacy values", () => {
  assert.equal(getNextTenantRef([]), "0001");
  assert.equal(getNextTenantRef(["0001", "LOC-2026-123456", "0042"]), "0043");
  assert.throws(() => getNextTenantRef(["9999"]), /Toutes les références/);
});

test("direct and wizard creation persist, return, and reload agency-scoped refs", async () => {
  const directTenant = {
    nom: "DIRECT",
    prenom: "Test",
    telephone: "770000001",
    email: "direct@example.invalid",
    dateEntree: "2026-12-04",
    loyerMensuel: 100000,
    ref: "LOC-2026-123456",
  };
  const wizardTenant = {
    nom: "ASSISTANT",
    prenom: "Test",
    telephone: "770000002",
    email: "wizard@example.invalid",
    dateEntree: "2026-12-04",
    loyerMensuel: 125000,
  };

  const [directResult, wizardResult] = await Promise.all([
    saveTenantToDbWithLog(directTenant, "agency-a"),
    saveTenantToDb(wizardTenant, "agency-a"),
  ]);

  assert.equal(directResult.success, true);
  assert.equal(wizardResult.success, true);
  assert.match(directResult.data?.ref || "", /^\d{4}$/);
  assert.match(wizardResult.data?.ref || "", /^\d{4}$/);
  assert.notEqual(directResult.data?.ref, wizardResult.data?.ref);
  assert.equal(persistedTenants.length, 2);

  for (const result of [directResult, wizardResult]) {
    const stored = persistedTenants.find((row) => row.id === result.data?.id);
    assert.ok(stored);
    assert.equal(stored.ref, result.data?.ref);
    assert.equal(mapTenantFromDb(stored).ref, stored.ref);
  }

  const otherAgencyResult = await saveTenantToDb(
    { nom: "AUTRE AGENCE", prenom: "Test" },
    "agency-b",
  );
  assert.equal(otherAgencyResult.data?.ref, "0001");
});
