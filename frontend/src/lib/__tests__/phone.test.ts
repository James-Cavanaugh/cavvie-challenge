import { describe, expect, it } from "vitest";
import { cleanPhone, showPhone, textLink } from "../phone";

describe("phone numbers", () => {
  it("stores every way of writing one the same", () => {
    for (const raw of ["(312) 555-0142", "312.555.0142", "1 312 555 0142", "+1 312-555-0142"]) expect(cleanPhone(raw)).toBe("+13125550142");
    expect(cleanPhone("+44 7700 900123")).toBe("+447700900123");
  });
  it("refuses what can't be one", () => {
    for (const raw of ["", "555-0142", "123 456 7890", "call me", "+12", "312 555 0142 ext 5"]) expect(cleanPhone(raw)).toBeNull();
  });
  it("reads well and opens a text", () => {
    expect(showPhone("+13125550142")).toBe("(312) 555-0142");
    expect(textLink("+13125550142", "Hey Tom")).toBe("sms:+13125550142?&body=Hey%20Tom");
  });
});
