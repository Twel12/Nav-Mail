import { describe, expect, it } from "vitest";
import {
  formatAddress,
  formatAddresses,
  hasRecipients,
  parseAddresses,
  recipientSummary,
  sameAddress,
} from "./addresses";

describe("formatAddress", () => {
  it("writes name and email", () => {
    expect(formatAddress({ name: "Maya Chen", email: "maya@x.dev" })).toBe(
      "Maya Chen <maya@x.dev>",
    );
  });

  it("uses the bare email when there is no separate name", () => {
    expect(formatAddress({ name: "", email: "maya@x.dev" })).toBe("maya@x.dev");
    expect(formatAddress({ name: "maya@x.dev", email: "maya@x.dev" })).toBe("maya@x.dev");
  });

  it("quotes names that would split the address list", () => {
    expect(formatAddress({ name: 'Chen, Maya "M"', email: "maya@x.dev" })).toBe(
      '"Chen, Maya \\"M\\"" <maya@x.dev>',
    );
  });
});

describe("parseAddresses", () => {
  it("reads what formatAddresses writes", () => {
    const people = [
      { name: "Chen, Maya", email: "maya@x.dev" },
      { name: "leo@x.dev", email: "leo@x.dev" },
      { name: "Sam", email: "sam@x.dev" },
    ];
    expect(parseAddresses(formatAddresses(people))).toEqual(people);
  });

  it("ignores empty entries", () => {
    expect(parseAddresses(" , ")).toEqual([]);
  });
});

describe("sameAddress", () => {
  it("ignores case", () => {
    expect(sameAddress({ name: "", email: "Maya@X.dev" }, { name: "M", email: "maya@x.dev" })).toBe(
      true,
    );
  });
});

describe("hasRecipients", () => {
  it("accepts a message with only Cc or Bcc", () => {
    expect(hasRecipients({ to: " ", cc: "", bcc: "" })).toBe(false);
    expect(hasRecipients({ to: "", cc: "", bcc: "boss@x.dev" })).toBe(true);
  });
});

describe("recipientSummary", () => {
  it("lists names for each filled field", () => {
    expect(
      recipientSummary({
        to: "Maya Chen <maya@x.dev>",
        cc: '"Okafor, Leo" <leo@x.dev>, ana@x.dev',
        bcc: "",
      }),
    ).toBe("To Maya Chen · Cc Okafor, Leo, ana@x.dev");
  });
});
