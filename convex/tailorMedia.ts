import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action } from "./_generated/server";

export const savePhoto = action({
  args: { id: v.id("tailorOrders"), bytes: v.bytes() },
  returns: v.null(),
  handler: async (ctx, { id, bytes }): Promise<null> => {
    const previous: Id<"_storage"> | null = await ctx.runQuery(internal.tailor.imageContext, { id });
    const header = new Uint8Array(bytes);
    if (bytes.byteLength > 1_500_000 || !(header[0] === 255 && header[1] === 216 && header[2] === 255)) {
      throw new ConvexError("Zgjidhni një fotografi të vlefshme.");
    }
    const image = await ctx.storage.store(new Blob([bytes], { type: "image/jpeg" }));
    try {
      await ctx.runMutation(internal.tailor.attachImage, { id, image, previous });
    } catch (error) {
      await ctx.storage.delete(image);
      throw error;
    }
    return null;
  },
});

export const readPhoto = action({
  args: { id: v.id("tailorOrders") },
  returns: v.union(v.bytes(), v.null()),
  handler: async (ctx, { id }): Promise<ArrayBuffer | null> => {
    const image: Id<"_storage"> | null = await ctx.runQuery(internal.tailor.imageContext, { id });
    const blob = image && await ctx.storage.get(image);
    return blob ? blob.arrayBuffer() : null;
  },
});
