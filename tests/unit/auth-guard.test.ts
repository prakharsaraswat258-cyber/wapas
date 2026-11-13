import { expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  getAccount: vi.fn(),
}));

import { getActiveMember } from "@/lib/auth/guard";
import * as accountModule from "@/lib/auth/account";

test("getActiveMember returns account only when signed in, complete, and active", async () => {
  const getAccountMock = vi.mocked(accountModule.getAccount);

  // Signed out
  getAccountMock.mockResolvedValueOnce(null);
  expect(await getActiveMember()).toBeNull();

  // Incomplete profile (missing name)
  getAccountMock.mockResolvedValueOnce({
    id: "user-1",
    email: "user@example.test",
    profile: { first_name: null, age_ok_at: "2026-11-04T10:00:00Z", status: "active" },
  });
  expect(await getActiveMember()).toBeNull();

  // Banned profile
  getAccountMock.mockResolvedValueOnce({
    id: "user-2",
    email: "banned@example.test",
    profile: { first_name: "Aman", age_ok_at: "2026-11-04T10:00:00Z", status: "banned" },
  });
  expect(await getActiveMember()).toBeNull();

  // Active complete member
  const validMember = {
    id: "user-3",
    email: "active@example.test",
    profile: { first_name: "Aman", age_ok_at: "2026-11-04T10:00:00Z", status: "active" },
  };
  getAccountMock.mockResolvedValueOnce(validMember);
  expect(await getActiveMember()).toEqual(validMember);
});
