import { expect, it } from "vitest";
import { planFor } from "../providers";
import { connectProblem, googleProblem } from "./problems";

const icloud = planFor("alex@icloud.com");
const own = planFor("alex@example.org");

it("explains a refused password", () => {
  const refused = { kind: "auth", message: "Sign-in failed" };
  expect(connectProblem(refused, icloud, "imap.mail.me.com", false)).toMatchObject({
    title: "iCloud didn't accept that password",
    detail: expect.stringMatching(/app password, not/),
  });
  expect(connectProblem(refused, own, "imap.example.org", false).title).toBe(
    "The mail server didn't accept that password",
  );
});

it("tells sending apart from receiving", () => {
  const problem = connectProblem({ kind: "auth", message: "535" }, own, "imap.example.org", true);
  expect(problem).toMatchObject({ title: expect.stringMatching(/sending/), servers: true });
});

it("opens the servers only when they could be wrong", () => {
  const unreachable = { kind: "network", message: "timed out" };
  expect(connectProblem(unreachable, own, "imap.example.org", false).servers).toBe(true);
  expect(connectProblem(unreachable, icloud, "imap.mail.me.com", false).servers).toBe(false);
});

it("explains why Google sign-in stopped", () => {
  const say = (message: string) => googleProblem({ kind: "auth", message }).title;
  expect(say("Sign-in failed: access_denied")).toMatch(/access/);
  expect(say("Sign-in failed: timed out waiting for the browser")).toMatch(/too long/);
  expect(say("Sign-in failed: state mismatch")).toMatch(/didn't finish/);
});
