import { AppError } from "@dmitra088/nextshop-service-kit";
import type { RequestHandler } from "express";
import type { ListOrdersQuery } from "./orders.schema.js";
import type { OrdersService } from "./orders.service.js";

/** HTTP in, HTTP out: reads the validated request and the signed-in user, calls the service, shapes the response. */
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** GET /api/orders (behind requireUser; query already parsed by `validate`). */
  list: RequestHandler = async (req, res) => {
    const user = res.locals.user;
    if (!user) throw new AppError(401, "unauthorized", "Sign in to continue.");
    const orders = await this.orders.listForUser(user.id, req.query as unknown as ListOrdersQuery);
    res.json({ orders });
  };
}
