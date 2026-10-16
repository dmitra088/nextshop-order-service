import * as z from "zod";
import { ORDER_STATUSES } from "../../db/schema.js";

// Request shapes for the orders module.

/** GET /api/orders: the signed-in customer's orders, newest first. */
export const listOrdersQuery = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListOrdersQuery = z.output<typeof listOrdersQuery>;
