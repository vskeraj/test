import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "events";

const getServerSession = vi.fn();
vi.mock("next-auth/next", () => ({ getServerSession: (...a: any[]) => getServerSession(...a) }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn().mockResolvedValue(undefined) }));

const productFind = vi.fn();
const productFindOneAndUpdate = vi.fn();
vi.mock("@/models/Product", () => ({
  default: {
    find: (...a: any[]) => productFind(...a),
    findOneAndUpdate: (...a: any[]) => productFindOneAndUpdate(...a),
  },
}));

const orderCreate = vi.fn();
const orderFindOne = vi.fn();
const orderFindOneAndUpdate = vi.fn();
const orderUpdateOne = vi.fn();
vi.mock("@/models/Order", () => ({
  default: {
    create: (...a: any[]) => orderCreate(...a),
    findOne: (...a: any[]) => orderFindOne(...a),
    findOneAndUpdate: (...a: any[]) => orderFindOneAndUpdate(...a),
    updateOne: (...a: any[]) => orderUpdateOne(...a),
  },
}));

const userFindById = vi.fn();
vi.mock("@/models/User", () => ({
  default: {
    findById: (...a: any[]) => userFindById(...a),
  },
}));

// Default: the buyer has a complete delivery address + phone (required to order).
const withAddress = () => ({
  select: () =>
    Promise.resolve({
      email: "buyer@example.com",
      name: "Buyer",
      address: { city: "Metropolis", road: "Main St", houseNumber: "42" },
      phone: "044123456",
    }),
});

const stripeEventCreate = vi.fn();
const stripeEventDeleteOne = vi.fn();
vi.mock("@/models/StripeEvent", () => ({
  default: {
    create: (...a: any[]) => stripeEventCreate(...a),
    deleteOne: (...a: any[]) => stripeEventDeleteOne(...a),
  },
}));

const piCreate = vi.fn();
const piRetrieve = vi.fn();
const piUpdate = vi.fn();
const piCancel = vi.fn();
const constructEvent = vi.fn();
vi.mock("@/lib/stripe", () => ({
  stripeConfigured: true,
  stripe: {
    paymentIntents: {
      create: (...a: any[]) => piCreate(...a),
      retrieve: (...a: any[]) => piRetrieve(...a),
      update: (...a: any[]) => piUpdate(...a),
      cancel: (...a: any[]) => piCancel(...a),
    },
    webhooks: {
      constructEvent: (...a: any[]) => constructEvent(...a),
    },
  },
}));

import createIntentHandler from "@/pages/api/checkout/create-payment-intent";
import verifyPaymentHandler from "@/pages/api/checkout/verify-payment";
import webhookHandler from "@/pages/api/stripe/webhook";

function mockRes() {
  const res: any = {};
  res.statusCode = 0;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((d: any) => { res.body = d; return res; });
  res.setHeader = vi.fn();
  return res;
}

const BOOK_ID = "507f1f77bcf86cd799439011";
const ORDER_ID = "507f1f77bcf86cd799439022";

describe("POST /api/checkout/create-payment-intent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userFindById.mockReturnValue(withAddress());
  });

  it("rejects unauthenticated requests with 401", async () => {
    getServerSession.mockResolvedValue(null);
    const req: any = { method: "POST", body: { items: [{ productId: BOOK_ID, quantity: 1 }] } };
    const res = mockRes();
    await createIntentHandler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it("rejects checkout when the buyer has no delivery address (400 ADDRESS_REQUIRED)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    userFindById.mockReturnValue({
      select: () => Promise.resolve({ address: { city: "", road: "", houseNumber: "" } }),
    });

    const req: any = { method: "POST", body: { items: [{ productId: BOOK_ID, quantity: 1 }] } };
    const res = mockRes();
    await createIntentHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("ADDRESS_REQUIRED");
    expect(piCreate).not.toHaveBeenCalled();
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it("rejects checkout when the buyer has no phone number (400 PHONE_REQUIRED)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    userFindById.mockReturnValue({
      select: () =>
        Promise.resolve({ address: { city: "Metropolis", road: "Main St", houseNumber: "42" }, phone: "" }),
    });

    const req: any = { method: "POST", body: { items: [{ productId: BOOK_ID, quantity: 1 }] } };
    const res = mockRes();
    await createIntentHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("PHONE_REQUIRED");
    expect(piCreate).not.toHaveBeenCalled();
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it("rejects purchases exceeding available stock (409) without creating an order", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    productFind.mockResolvedValue([{ _id: { toString: () => BOOK_ID }, title: "Dune", price: 16.99, stock: 2 }]);

    // Split across two lines to test quantity aggregation
    const req: any = {
      method: "POST",
      body: {
        items: [
          { productId: BOOK_ID, quantity: 2 },
          { productId: BOOK_ID, quantity: 1 },
        ],
      },
    };
    const res = mockRes();
    await createIntentHandler(req, res);

    expect(res.statusCode).toBe(409);
    expect(piCreate).not.toHaveBeenCalled();
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it("computes total server-side and creates PaymentIntent + Order (200)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    productFind.mockResolvedValue([{ _id: { toString: () => BOOK_ID }, title: "Dune", price: 16.99, stock: 5 }]);
    piCreate.mockResolvedValue({ id: "pi_123", client_secret: "cs_123" });
    orderCreate.mockResolvedValue({ _id: { toString: () => ORDER_ID } });

    const req: any = { method: "POST", body: { items: [{ productId: BOOK_ID, quantity: 1 }] } };
    const res = mockRes();
    await createIntentHandler(req, res);

    // 16.99 + 4.99 shipping = 21.98 -> 2198 cents
    expect(piCreate).toHaveBeenCalledWith(expect.objectContaining({ amount: 2198, currency: "usd" }));
    expect(orderCreate).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user1", total_amount: 21.98, paymentStatus: "unpaid", stripePaymentIntentId: "pi_123" })
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ clientSecret: "cs_123", orderId: ORDER_ID, amount: 21.98 });
  });

  it("reuses existing unpaid order and updates PaymentIntent amount instead of creating duplicates", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    productFind.mockResolvedValue([{ _id: { toString: () => BOOK_ID }, title: "Dune", price: 16.99, stock: 5 }]);
    const save = vi.fn().mockResolvedValue(undefined);
    orderFindOne.mockResolvedValue({
      _id: { toString: () => ORDER_ID },
      stripePaymentIntentId: "pi_existing",
      items: [],
      total_amount: 21.98,
      save,
    });
    piRetrieve.mockResolvedValue({
      id: "pi_existing",
      status: "requires_payment_method",
      amount: 2198,
      client_secret: "cs_existing",
      payment_method_types: ["card"],
    });

    const req: any = {
      method: "POST",
      body: { items: [{ productId: BOOK_ID, quantity: 2 }], orderId: ORDER_ID },
    };
    const res = mockRes();
    await createIntentHandler(req, res);

    // 2 * 16.99 = 33.98 (> $30 -> free shipping) -> 3398 cents
    expect(piUpdate).toHaveBeenCalledWith("pi_existing", { amount: 3398 });
    expect(orderCreate).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body.orderId).toBe(ORDER_ID);
    expect(res.body.amount).toBe(33.98);
  });
});

describe("POST /api/stripe/webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userFindById.mockReturnValue(withAddress());
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  });

  function rawReq(sig: string | undefined, payload = "{}") {
    const req: any = new EventEmitter();
    req.method = "POST";
    req.headers = sig ? { "stripe-signature": sig } : {};
    process.nextTick(() => {
      req.emit("data", Buffer.from(payload));
      req.emit("end");
    });
    return req;
  }

  it("rejects invalid webhook signatures with 400", async () => {
    constructEvent.mockImplementation(() => { throw new Error("bad sig"); });
    const res = mockRes();
    await webhookHandler(rawReq("bad"), res);
    expect(res.statusCode).toBe(400);
    expect(stripeEventCreate).not.toHaveBeenCalled();
  });

  it("ignores duplicate Stripe event deliveries idempotently", async () => {
    constructEvent.mockReturnValue({ id: "evt_dup", type: "payment_intent.succeeded", data: { object: {} } });
    stripeEventCreate.mockRejectedValue({ code: 11000 });

    const res = mockRes();
    await webhookHandler(rawReq("valid"), res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true, duplicate: true });
    expect(orderFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("marks order paid and decrements stock once on payment_intent.succeeded", async () => {
    const pi = {
      id: "pi_ok",
      amount: 3398,
      amount_received: 3398,
      metadata: { orderId: ORDER_ID, userId: "user1" },
    };
    constructEvent.mockReturnValue({ id: "evt_1", type: "payment_intent.succeeded", data: { object: pi } });
    stripeEventCreate.mockResolvedValue({});
    const orderDoc = {
      _id: ORDER_ID,
      total_amount: 33.98,
      paymentStatus: "unpaid",
      items: [{ productId: BOOK_ID, quantity: 2 }],
    };
    orderFindOne.mockResolvedValue(orderDoc);
    orderFindOneAndUpdate.mockResolvedValue(orderDoc);
    productFindOneAndUpdate.mockResolvedValue({ _id: BOOK_ID, stock: 3 });

    const res = mockRes();
    await webhookHandler(rawReq("valid"), res);

    expect(res.statusCode).toBe(200);
    expect(orderFindOneAndUpdate).toHaveBeenCalledWith(
      { _id: ORDER_ID, inventoryDeducted: { $ne: true } },
      expect.objectContaining({ $set: expect.objectContaining({ paymentStatus: "paid", inventoryDeducted: true }) }),
      { new: false }
    );
    expect(productFindOneAndUpdate).toHaveBeenCalledWith(
      { _id: BOOK_ID, stock: { $gte: 2 } },
      { $inc: { stock: -2 } },
      { new: true }
    );
  });

  it("only marks unpaid orders failed on payment_intent.payment_failed", async () => {
    const pi = { id: "pi_fail", metadata: { orderId: ORDER_ID } };
    constructEvent.mockReturnValue({ id: "evt_2", type: "payment_intent.payment_failed", data: { object: pi } });
    stripeEventCreate.mockResolvedValue({});
    orderFindOneAndUpdate.mockResolvedValue(null);

    const res = mockRes();
    await webhookHandler(rawReq("valid"), res);
    expect(res.statusCode).toBe(200);
    expect(orderFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: "unpaid" }),
      expect.objectContaining({ $set: expect.objectContaining({ paymentStatus: "failed" }) })
    );
  });
});

describe("GET /api/checkout/verify-payment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userFindById.mockReturnValue(withAddress());
  });

  it("returns verified: true when Stripe confirms succeeded and finalizes order", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    const orderDoc = {
      _id: { toString: () => ORDER_ID },
      total_amount: 21.98,
      paymentStatus: "unpaid",
      items: [{ productId: BOOK_ID, quantity: 1 }],
    };
    orderFindOne.mockResolvedValue(orderDoc);
    piRetrieve.mockResolvedValue({
      id: "pi_123",
      status: "succeeded",
      amount: 2198,
      amount_received: 2198,
      metadata: { orderId: ORDER_ID, userId: "user1" },
    });
    orderFindOneAndUpdate.mockResolvedValue(orderDoc);
    productFindOneAndUpdate.mockResolvedValue({ _id: BOOK_ID, stock: 4 });

    const req: any = { method: "GET", query: { payment_intent: "pi_123" } };
    const res = mockRes();
    await verifyPaymentHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ verified: true, status: "paid", orderId: ORDER_ID });
  });
});
