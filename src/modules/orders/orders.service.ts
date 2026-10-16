import { AppError } from "@dmitra088/nextshop-service-kit";
import type { OrderWithItems } from "../../db/schema.js";
import type { OrdersRepository } from "./orders.repository.js";
import type { ListOrdersQuery } from "./orders.schema.js";

export const NOT_IMPLEMENTED_MESSAGE = "Arrives in Phase 2; the zones use web-kit mock data until then.";

/** Business rules for orders. Talks to the repository, never to Express. */
export class OrdersService {
  constructor(private readonly orders: OrdersRepository) {}

  /** Phase 2: `return this.orders.listForUser(userId, query)`. Callers pass the signed-in user's id, never a client's. */
  listForUser(_userId: string, _query: ListOrdersQuery): Promise<OrderWithItems[]> {
    return Promise.reject(new AppError(501, "not_implemented", NOT_IMPLEMENTED_MESSAGE));
  }
}
