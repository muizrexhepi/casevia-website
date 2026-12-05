import { setupConvexAuth, getAuthUserId } from "@convex-dev/auth/server";
import { setupUsernamePassword } from "@convex-dev/auth/methods/username-password/server";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalMutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";

const core = setupConvexAuth<"tailorOperators">({
  component: components.auth,
  sessionMaxLifetimeSeconds: 604800,
});

export const { signInWithUsernamePassword, changePassword } = setupUsernamePassword(core, {
  component: components.tailorPassword,
  usernameComponent: components.tailorUsername,
}).attachUserCallbacks({ createUser: internal.tailorAuth.rejectRegistration });

export const rejectRegistration = internalMutation({
  args: { method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }) },
  returns: v.id("tailorOperators"),
  handler: async () => { throw new ConvexError("Regjistrimi është i mbyllur."); },
});

// Invoked by the deployment administrator. The currently signed-in CRM owner remains separate.
export const provision = internalMutation({
  args: { username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const password = process.env.TAILOR_SETUP_PASSWORD;
    const username = args.username.trim().toLowerCase();
    if (!password || password.length < 14 || !/^[a-z0-9._-]{3,32}$/.test(username)) {
      throw new Error("Configure a username and temporary password (14 characters minimum).");
    }
    const existing = await ctx.db.query("tailorOperators").withIndex("by_username", (q) => q.eq("username", username)).unique();
    if (existing) throw new Error("This account already exists.");
    const userId = await ctx.db.insert("tailorOperators", { username });
    const named = await ctx.runMutation(components.tailorUsername.public.setUsername, { userId, username });
    const secured = await ctx.runMutation(components.tailorPassword.public._internal_dangerous_setPassword, {
      userId, password, minimumLength: 14,
    });
    if (!named.success || !secured.success) throw new Error("Could not create the tailoring account.");
    return null;
  },
});

async function getOperator(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  const id = userId && ctx.db.normalizeId("tailorOperators", userId);
  return id ? ctx.db.get(id) : null;
}

export async function requireTailor(ctx: QueryCtx | MutationCtx) {
  const user = await getOperator(ctx);
  if (!user) throw new ConvexError("Hyni me llogarinë e ateliesë.");
  return user;
}

export const canAccess = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => !!(await getOperator(ctx)),
});
