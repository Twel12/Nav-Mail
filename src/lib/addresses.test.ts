import { describe, expect, it } from "vitest";
import { maya } from "@/test/fixtures";
import {
  completeAddress,
  formatAddress,
  formatAddresses,
  hasRecipients,
  parseAddresses,
  recipientSummary,
  sameAddress,
  trimRecipients,
  typedAddress,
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
    ).toEqual([
      ["To", "Maya Chen"],
      ["Cc", "Okafor, Leo, ana@x.dev"],
    ]);
  });
});

describe("trimRecipients", () => {
  it("drops stray commas left by picking a suggestion", () => {
    expect(trimRecipients({ to: " maya@example.com, ", cc: ",", bcc: "" })).toEqual({
      to: "maya@example.com",
      cc: "",
      bcc: "",
    });
  });
});

describe("typedAddress", () => {
  it("reads what is being typed after the last comma", () => {
    expect(typedAddress("maya@example.com, le")).toBe("le");
    expect(typedAddress("ma")).toBe("ma");
    expect(typedAddress("maya@example.com, ")).toBe("");
  });

  it("ignores commas inside quoted names", () => {
    expect(typedAddress('"Chen, Maya" <maya@example.com>')).toBe('"Chen, Maya" <maya@example.com>');
  });
});

describe("completeAddress", () => {
  it("replaces what is being typed with the full address", () => {
    expect(completeAddress("ma", maya)).toBe("Maya Chen <maya@example.com>, ");
    expect(completeAddress("leo@example.com, ma", maya)).toBe(
      "leo@example.com, Maya Chen <maya@example.com>, ",
    );
  });
});
