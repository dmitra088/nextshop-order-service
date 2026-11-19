// Value lists shared by the schema's CHECK constraints, the zod request schemas and the code (database.md).
// Statuses are text columns with a CHECK, never pgEnum.

export const ORDER_STATUSES = ["pending", "failed", "processing", "in-transit", "delivered", "cancelled"] as const;
/** `pending` and `failed` are internal: every read of orders filters to these. */
export const VISIBLE_ORDER_STATUSES = ["processing", "in-transit", "delivered", "cancelled"] as const;
export const RETURN_STATUSES = ["requested", "approved", "rejected", "received", "refunded"] as const;
export const RETURN_REASONS = ["changed_mind", "damaged", "not_as_described", "wrong_item", "doesnt_fit"] as const;
export const REFUND_METHODS = ["original", "credit"] as const;
export const PAYMENT_METHODS = ["card", "upi", "netbanking"] as const;
export const EVENT_ACTORS = ["user", "admin", "system"] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type VisibleOrderStatus = (typeof VISIBLE_ORDER_STATUSES)[number];
export type ReturnStatus = (typeof RETURN_STATUSES)[number];
export type ReturnReason = (typeof RETURN_REASONS)[number];
export type RefundMethod = (typeof REFUND_METHODS)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type EventActor = (typeof EVENT_ACTORS)[number];

/** Admin order transitions: target status -> the only status it may start from, and the timestamp it sets. */
export const ORDER_TRANSITIONS = {
  "in-transit": { from: "processing", stamp: "shipped_at" },
  delivered: { from: "in-transit", stamp: "delivered_at" },
  cancelled: { from: "processing", stamp: "cancelled_at" },
} as const satisfies Partial<Record<OrderStatus, { from: OrderStatus; stamp: string }>>;

export const RETURN_TRANSITIONS = {
  approved: { from: "requested", stamp: "approved_at" },
  rejected: { from: "requested", stamp: "rejected_at" },
  received: { from: "approved", stamp: "received_at" },
  refunded: { from: "received", stamp: "refunded_at" },
} as const satisfies Partial<Record<ReturnStatus, { from: ReturnStatus; stamp: string }>>;
