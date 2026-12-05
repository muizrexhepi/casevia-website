import { v } from "convex/values";

export const currency = v.union(v.literal("EUR"), v.literal("MKD"));
export const status = v.union(
  v.literal("new"), v.literal("sewing"), v.literal("fitting"), v.literal("ready"), v.literal("delivered"),
);
export const paymentMethod = v.union(v.literal("cash"), v.literal("transfer"), v.literal("other"));
export const tailoringMeasurements = v.object({
  bust: v.optional(v.number()), waist: v.optional(v.number()), hips: v.optional(v.number()),
  length: v.optional(v.number()), shoulder: v.optional(v.number()), back: v.optional(v.number()),
  sleeve: v.optional(v.number()), arm: v.optional(v.number()),
});
export const fabricInputs = {
  description: v.string(),
  measurements: tailoringMeasurements,
  widthCm: v.optional(v.number()),
  seamCm: v.number(),
  hemCm: v.number(),
  reservePct: v.number(),
};
export const orderInput = {
  title: v.string(), status, due: v.string(), price: v.number(), currency,
  ...fabricInputs,
};
export const cut = v.object({
  name: v.string(), count: v.number(), widthCm: v.number(), lengthCm: v.number(), note: v.string(),
});
export const placement = v.object({
  piece: v.number(), x: v.number(), y: v.number(), widthCm: v.number(), lengthCm: v.number(),
});
export const estimate = v.object({
  description: v.string(),
  assumptions: v.array(v.string()),
  checks: v.array(v.string()),
  steps: v.optional(v.array(v.string())),
  cuts: v.array(cut),
  layout: v.array(placement),
  lengthCm: v.number(),
  buyCm: v.number(),
});
export const tailorClient = {
  name: v.string(), phone: v.string(), notes: v.string(), searchText: v.string(),
};
export const tailorOrder = {
  ...orderInput,
  clientId: v.id("tailorClients"),
  image: v.optional(v.id("_storage")),
  paid: v.number(),
  updatedAt: v.number(),
  version: v.number(),
  estimate: v.optional(estimate),
  approved: v.optional(v.boolean()),
  request: v.optional(v.object({ id: v.string(), until: v.number() })),
};
export const tailorPayment = {
  orderId: v.id("tailorOrders"), amount: v.number(), day: v.string(),
  currency, method: paymentMethod, note: v.string(),
  requestId: v.string(), voided: v.boolean(),
};
export const clientDoc = v.object({ _id: v.id("tailorClients"), _creationTime: v.number(), ...tailorClient });
export const orderDoc = v.object({ _id: v.id("tailorOrders"), _creationTime: v.number(), ...tailorOrder });
export const paymentDoc = v.object({ _id: v.id("tailorPayments"), _creationTime: v.number(), ...tailorPayment });
