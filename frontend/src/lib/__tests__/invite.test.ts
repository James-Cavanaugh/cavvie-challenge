import { expect, test } from "vitest";
import { codeFromHash, inviteLink } from "../invite";

test("an invite link carries its code to sign-up", () => {
  const link = inviteLink("ABCD-EF2H-JKLM", "https://example.com");
  expect(link).toBe("https://example.com/join#ABCD-EF2H-JKLM");
  expect(codeFromHash(new URL(link).hash)).toBe("ABCD-EF2H-JKLM");
});

test("typed or trimmed links still work, and anything else is ignored", () => {
  expect(codeFromHash("#abcdef2hjklm")).toBe("ABCD-EF2H-JKLM");
  expect(codeFromHash("#ABCD-EF2H-JKLM.")).toBe("ABCD-EF2H-JKLM");
  expect(codeFromHash("")).toBe("");
  expect(codeFromHash("#%E0%A4%A")).toBe("");
});
