import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import { crmErrorMessage } from "../lib/crm/errors";

describe("production CRM errors", () => {
  it("uses the application payload when production hides the error message", () => {
    const error = new ConvexError(
      "Resend requires requested or opted-in communication",
    );
    error.message =
      "[CONVEX M(outbound:queueSend)] [Request ID: da1ce51e14a5173c] Server Error";
    expect(crmErrorMessage(error)).toBe(error.data);
    expect(
      crmErrorMessage(new ConvexError({ message: "Outbound is paused" })),
    ).toBe("Outbound is paused");
  });
  it("preserves a support reference for unexpected failures without claiming a send failed", () => {
    expect(
      crmErrorMessage(
        new Error(
          "[CONVEX M(outbound:queueSend)] [Request ID: da1ce51e14a5173c] Server Error",
        ),
      ),
    ).toBe(
      "The server could not complete this action. Check its status before retrying. Reference: da1ce51e14a5173c",
    );
    expect(crmErrorMessage(new Error("Reconnect before sending"))).toBe(
      "Reconnect before sending",
    );
  });
});
