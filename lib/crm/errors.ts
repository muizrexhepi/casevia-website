import { ConvexError } from "convex/values";

export function crmErrorMessage(error: unknown) {
  if (error instanceof ConvexError) {
    if (typeof error.data === "string") return error.data;
    if (
      error.data &&
      typeof error.data === "object" &&
      "message" in error.data &&
      typeof error.data.message === "string"
    )
      return error.data.message;
  }
  if (error instanceof Error) {
    if (error.message.includes("[CONVEX ")) {
      const request = error.message.match(/\[Request ID: ([a-z0-9]+)\]/i)?.[1];
      return `The server could not complete this action. Check its status before retrying.${request ? ` Reference: ${request}` : ""}`;
    }
    return error.message;
  }
  return "Action failed. Please retry.";
}
