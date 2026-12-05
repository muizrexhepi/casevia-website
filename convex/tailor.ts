import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, mutation, internalQuery, internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireTailor } from "./tailorAuth";
import { clientDoc, orderDoc, orderInput, paymentDoc, paymentMethod, estimate, currency, cut } from "./tailorFields";
import { localDay, planFabric } from "../lib/tailor/model";

const clientInput = { name: v.string(), phone: v.string(), notes: v.string() };
const DAY = 86400000;

function fail(message: string): never {
  throw new ConvexError(message);
}

function phoneKey(input: string) {
  return input.replace(/\D/g, "");
}

function searchKey(input: string) {
  return input.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function text(input: string, max: number, required = false) {
  const trimmed = input.trim();
  if (trimmed.length > max || (required && !trimmed)) fail("Kontrolloni tekstin e shënuar.");
  return trimmed;
}

function checkedDay(day: string) {
  const date = Date.parse(day + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date) ||
    new Date(date).toISOString().slice(0, 10) !== day) fail("Zgjidhni një datë të vlefshme.");
  return date;
}

function range(value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) fail("Kontrolloni vlerat numerike.");
  return value;
}

function cents(value: number, min: number) {
  if (!Number.isSafeInteger(value)) fail("Kontrolloni shumën.");
  return range(value, min, 1_000_000_000);
}

async function loadOrder(ctx: QueryCtx | MutationCtx, id: Id<"tailorOrders">) {
  const order = await ctx.db.get(id);
  if (!order) fail("Porosia nuk u gjet.");
  return order;
}

export const clients = query({
  args: { search: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientDoc),
  handler: async (ctx, { search, paginationOpts }) => {
    await requireTailor(ctx);
    const clean = searchKey(search.slice(0, 120));
    const options = { ...paginationOpts, numItems: Math.min(40, paginationOpts.numItems) };
    if (!clean) return ctx.db.query("tailorClients").order("desc").paginate(options);
    const term = /^[+0-9 ().-]+$/.test(clean) ? phoneKey(clean) : clean;
    if (!term) return { page: [], isDone: true, continueCursor: "" };
    return ctx.db.query("tailorClients")
      .withSearchIndex("search_text", (q) => q.search("searchText", term)).paginate(options);
  },
});

export const client = query({
  args: { id: v.id("tailorClients") },
  returns: v.union(clientDoc, v.null()),
  handler: async (ctx, { id }) => {
    await requireTailor(ctx);
    return ctx.db.get(id);
  },
});

export const saveClient = mutation({
  args: { id: v.optional(v.id("tailorClients")), ...clientInput },
  returns: v.id("tailorClients"),
  handler: async (ctx, { id, ...input }) => {
    await requireTailor(ctx);
    const name = text(input.name, 100, true);
    const phone = text(input.phone, 40);
    const data = { name, phone, notes: text(input.notes, 1600), searchText: searchKey(name) + " " + phoneKey(phone) };
    if (!id) return ctx.db.insert("tailorClients", data);
    await ctx.db.patch(id, data);
    return id;
  },
});

export const orders = query({
  args: { clientId: v.id("tailorClients"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(orderDoc),
  handler: async (ctx, { clientId, paginationOpts }) => {
    await requireTailor(ctx);
    return ctx.db.query("tailorOrders").withIndex("by_clientId", (q) => q.eq("clientId", clientId))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(25, paginationOpts.numItems) });
  },
});

export const order = query({
  args: { id: v.id("tailorOrders") },
  returns: v.union(orderDoc, v.null()),
  handler: async (ctx, { id }) => {
    await requireTailor(ctx);
    return ctx.db.get(id);
  },
});

export const saveOrder = mutation({
  args: {
    id: v.optional(v.id("tailorOrders")), expectedUpdatedAt: v.optional(v.number()),
    clientId: v.id("tailorClients"), ...orderInput,
  },
  returns: v.id("tailorOrders"),
  handler: async (ctx, { id, expectedUpdatedAt, clientId, ...input }) => {
    await requireTailor(ctx);
    const previous = id ? await loadOrder(ctx, id) : null;
    if ((previous && previous.clientId !== clientId) || !(await ctx.db.get(clientId))) fail("Klienti nuk u gjet.");
    if (previous && expectedUpdatedAt !== previous.updatedAt) fail("Porosia ka ndryshuar. Rihapni formularin.");
    if (input.due) checkedDay(input.due);
    if (previous && previous.paid > 0 && previous.currency !== input.currency) fail("Monedha e porosisë ka pagesa të regjistruara.");
    for (const value of Object.values(input.measurements)) range(value, 1, 350);
    if (input.widthCm !== undefined) range(input.widthCm, 30, 350);
    const values = {
      ...input,
      title: text(input.title, 120, true),
      description: text(input.description, 2600),
      price: cents(input.price, 0),
      seamCm: range(input.seamCm, 0, 10),
      hemCm: range(input.hemCm, 0, 20),
      reservePct: range(input.reservePct, 0, 50),
      updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1),
    };
    if (!previous) return ctx.db.insert("tailorOrders", { ...values, clientId, paid: 0, version: 1 });
    const changed = values.description !== previous.description ||
      values.widthCm !== previous.widthCm || values.seamCm !== previous.seamCm ||
      values.hemCm !== previous.hemCm || values.reservePct !== previous.reservePct ||
      JSON.stringify(values.measurements) !== JSON.stringify(previous.measurements);
    await ctx.db.patch(previous._id, {
      ...values,
      ...(!input.widthCm ? { widthCm: undefined } : {}),
      ...(changed ? { estimate: undefined, approved: undefined, version: previous.version + 1 } : {}),
    });
    return previous._id;
  },
});

export const payments = query({
  args: { id: v.id("tailorOrders"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(paymentDoc),
  handler: async (ctx, { id, paginationOpts }) => {
    await requireTailor(ctx);
    return ctx.db.query("tailorPayments").withIndex("by_orderId", (q) => q.eq("orderId", id))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(40, paginationOpts.numItems) });
  },
});

async function recordRevenue(ctx: MutationCtx, row: Pick<Doc<"tailorPayments">, "day" | "currency">, total: number, count: number) {
  const current = await ctx.db.query("tailorRevenue").withIndex("by_day_and_currency", (q) =>
    q.eq("day", row.day).eq("currency", row.currency)).unique();
  if (!current) await ctx.db.insert("tailorRevenue", { day: row.day, currency: row.currency, total, count });
  else if (current.count + count === 0) await ctx.db.delete(current._id);
  else await ctx.db.patch(current._id, { total: current.total + total, count: current.count + count });
}

export const addPayment = mutation({
  args: {
    id: v.id("tailorOrders"), amount: v.number(), day: v.string(), method: paymentMethod,
    note: v.string(), requestId: v.string(), currency,
  },
  returns: v.id("tailorPayments"),
  handler: async (ctx, { id, ...input }) => {
    await requireTailor(ctx);
    const order = await loadOrder(ctx, id);
    const requestId = text(input.requestId, 80, true);
    const existing = await ctx.db.query("tailorPayments").withIndex("by_orderId_and_requestId", (q) =>
      q.eq("orderId", id).eq("requestId", requestId)).unique();
    if (existing) return existing._id;
    if (order.currency !== input.currency) fail("Monedha ka ndryshuar. Rihapni formularin e pagesës.");
    checkedDay(input.day);
    if (input.day > localDay()) fail("Data e pagesës është në të ardhmen.");
    const amount = cents(input.amount, 1);
    const row = { ...input, amount, requestId, note: text(input.note, 600), orderId: id, currency: order.currency, voided: false };
    const paymentId = await ctx.db.insert("tailorPayments", row);
    await ctx.db.patch(id, { paid: cents(order.paid + amount, 0) });
    await recordRevenue(ctx, row, amount, 1);
    return paymentId;
  },
});

export const voidPayment = mutation({
  args: { id: v.id("tailorPayments") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireTailor(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.voided) return null;
    const order = await loadOrder(ctx, row.orderId);
    await ctx.db.patch(id, { voided: true });
    await ctx.db.patch(order._id, { paid: order.paid - row.amount });
    await recordRevenue(ctx, row, -row.amount, -1);
    return null;
  },
});

export const revenue = query({
  args: { from: v.string(), to: v.string() },
  returns: v.array(v.object({ day: v.string(), currency, total: v.number(), count: v.number() })),
  handler: async (ctx, { from, to }) => {
    await requireTailor(ctx);
    const days = (checkedDay(to) - checkedDay(from)) / DAY + 1;
    if (days < 1 || days > 366) fail("Zgjidhni një periudhë deri në 366 ditë.");
    const rows = await ctx.db.query("tailorRevenue").withIndex("by_day_and_currency", (q) =>
      q.gte("day", from).lte("day", to)).take(days * 2);
    return rows.map(({ day, currency, total, count }) => ({ day, currency, total, count }));
  },
});

export const imageContext = internalQuery({
  args: { id: v.id("tailorOrders") },
  returns: v.union(v.id("_storage"), v.null()),
  handler: async (ctx, { id }) => {
    await requireTailor(ctx);
    return (await loadOrder(ctx, id)).image ?? null;
  },
});

export const attachImage = internalMutation({
  args: { id: v.id("tailorOrders"), image: v.id("_storage"), previous: v.union(v.id("_storage"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id, image, previous }) => {
    await requireTailor(ctx);
    const order = await loadOrder(ctx, id);
    if ((order.image ?? null) !== previous) fail("Fotografia ndryshoi. Hapni përsëri porosinë.");
    await ctx.db.patch(id, { image, version: order.version + 1, estimate: undefined, approved: undefined });
    if (order.image) await ctx.storage.delete(order.image);
    return null;
  },
});

export const beginEstimate = internalMutation({
  args: { id: v.id("tailorOrders"), requestId: v.string() },
  returns: orderDoc,
  handler: async (ctx, { id, requestId }) => {
    await requireTailor(ctx);
    const order = await loadOrder(ctx, id);
    if (!order.image || !order.widthCm || !order.measurements.bust ||
      !order.measurements.waist || !order.measurements.hips || !order.measurements.length) {
      fail("Shtoni foton, gjerësinë e copës, gjoksin, belin, ijet dhe gjatësinë e fustanit.");
    }
    const now = Date.now();
    if (order.request && order.request.until > now) fail("Llogaritja po bëhet. Prisni pak.");
    const day = localDay(new Date(now));
    const quota = await ctx.db.query("tailorAiUsage").withIndex("by_day", (q) => q.eq("day", day)).unique();
    if (quota && quota.count >= 30) fail("Llogaritjet për sot janë përdorur. Provoni nesër.");
    if (quota) await ctx.db.patch(quota._id, { count: quota.count + 1 });
    else await ctx.db.insert("tailorAiUsage", { day, count: 1 });
    await ctx.db.patch(id, { request: { id: requestId, until: now + 120000 } });
    return order;
  },
});

export const finishEstimate = internalMutation({
  args: { id: v.id("tailorOrders"), requestId: v.string(), version: v.number(), result: v.optional(estimate) },
  returns: v.boolean(),
  handler: async (ctx, { id, requestId, version, result }) => {
    const order = await loadOrder(ctx, id);
    if (order.request?.id !== requestId) return false;
    const matches = order.version === version;
    await ctx.db.patch(id, {
      request: undefined,
      ...(matches && result ? { estimate: result, approved: false } : {}),
    });
    return matches;
  },
});

export const approveEstimate = mutation({
  args: { id: v.id("tailorOrders"), version: v.number() },
  returns: v.null(),
  handler: async (ctx, { id, version }) => {
    await requireTailor(ctx);
    const order = await loadOrder(ctx, id);
    if (!order.estimate || order.version !== version || (order.request && order.request.until > Date.now())) {
      fail("Rihapni llogaritjen aktuale.");
    }
    await ctx.db.patch(id, { approved: true });
    return null;
  },
});

export const reviseCuts = mutation({
  args: { id: v.id("tailorOrders"), version: v.number(), cuts: v.array(cut) },
  returns: v.null(),
  handler: async (ctx, { id, version, cuts }) => {
    await requireTailor(ctx);
    const order = await loadOrder(ctx, id);
    if (!order.estimate || !order.widthCm || order.version !== version ||
      (order.request && order.request.until > Date.now())) fail("Rihapni llogaritjen aktuale.");
    if (cuts.length === 0 || cuts.length > 24) fail("Shënoni nga 1 deri në 24 pjesë.");
    const revised = cuts.map((piece) => {
      if (!Number.isSafeInteger(piece.count)) fail("Sasia e pjesëve duhet të jetë numër i plotë.");
      return {
        name: text(piece.name, 80, true), note: text(piece.note, 500),
        count: range(piece.count, 1, 16),
        widthCm: range(piece.widthCm, 1, 500), lengthCm: range(piece.lengthCm, 1, 550),
      };
    });
    const layout = planFabric(revised, order.widthCm, order.reservePct);
    if (!layout) fail("Të paktën një pjesë është më e gjerë se copa.");
    await ctx.db.patch(id, {
      estimate: { ...order.estimate, ...layout, cuts: revised, steps: [] },
      version: version + 1,
      approved: false,
    });
    return null;
  },
});

export type TailorEstimate = Infer<typeof estimate>;
