import * as z from "zod";
import { VISIBLE_ORDER_STATUSES } from "../../db/statuses.js";

// Request shapes for the orders module.

/**
 * GET /api/orders: the signed-in customer's orders, newest first. Draft: B3 replaces it with api.md's page and
 * pageSize. `pending` and `failed` are internal, so they can't even be asked for.
 */
export const listOrdersQuery = z.object({
  status: z.enum(VISIBLE_ORDER_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListOrdersQuery = z.output<typeof listOrdersQuery>;
