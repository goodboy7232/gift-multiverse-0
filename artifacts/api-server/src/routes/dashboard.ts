import { Router } from "express";
import { db, pool } from "@workspace/db";
import { ordersTable, sellRequestsTable, transactionsTable, usersTable } from "@workspace/db";
import { eq, desc, sql, and } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";
import type { JwtPayload } from "../lib/auth.js";

const router = Router();

// GET /api/dashboard/stats
router.get("/dashboard/stats", requireAuth, async (req, res) => {
  try {
    const { userId } = (req as typeof req & { user: JwtPayload }).user;

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);

    const [[orderCount], [pendingOrderCount], [completedOrderCount], [totalSells], [pendingSells]] =
      await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(eq(ordersTable.userId, userId)),
        db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(and(eq(ordersTable.userId, userId), eq(ordersTable.status, "pending"))),
        db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(and(eq(ordersTable.userId, userId), eq(ordersTable.status, "completed"))),
        db.select({ count: sql<number>`count(*)::int` }).from(sellRequestsTable).where(eq(sellRequestsTable.userId, userId)),
        db.select({ count: sql<number>`count(*)::int` }).from(sellRequestsTable).where(and(eq(sellRequestsTable.userId, userId), eq(sellRequestsTable.status, "pending"))),
      ]);

    res.json({
      totalOrders: orderCount?.count ?? 0,
      pendingOrders: pendingOrderCount?.count ?? 0,
      completedOrders: completedOrderCount?.count ?? 0,
      totalSellRequests: totalSells?.count ?? 0,
      pendingSellRequests: pendingSells?.count ?? 0,
      walletBalance: parseFloat(user?.walletBalance ?? "0"),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// GET /api/wallet/transactions
router.get("/wallet/transactions", requireAuth, async (req, res) => {
  try {
    const { userId } = (req as typeof req & { user: JwtPayload }).user;

    const txns = await db
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.userId, userId))
      .orderBy(desc(transactionsTable.createdAt));

    res.json(
      txns.map((t) => ({
        ...t,
        amount: parseFloat(t.amount),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// POST /api/wallet/withdraw — request a withdrawal from wallet balance
router.post("/wallet/withdraw", requireAuth, async (req, res) => {
  const { userId } = (req as typeof req & { user: JwtPayload }).user;
  const { amount, bankDetails } = req.body as { amount?: number; bankDetails?: string };

  if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
    res.status(400).json({ message: "Invalid withdrawal amount" });
    return;
  }
  if (!bankDetails || String(bankDetails).trim().length < 5) {
    res.status(400).json({ message: "Please provide your bank / USDT wallet details" });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ wallet_balance: string }>(
      "SELECT wallet_balance FROM users WHERE id=$1 FOR UPDATE",
      [userId]
    );
    const current = parseFloat(rows[0]?.wallet_balance ?? "0");
    const requested = Number(amount);
    if (requested > current) {
      await client.query("ROLLBACK");
      res.status(400).json({ message: "Insufficient wallet balance" });
      return;
    }
    const newBal = (current - requested).toFixed(2);
    await client.query("UPDATE users SET wallet_balance=$1 WHERE id=$2", [newBal, userId]);
    await client.query(
      "INSERT INTO transactions (user_id, type, amount, description, ref) VALUES ($1,$2,$3,$4,$5)",
      [userId, "debit", requested.toFixed(2), `Withdrawal request — ${bankDetails.trim()}`, "withdrawal"]
    );
    await client.query("COMMIT");
    res.json({ success: true, newBalance: parseFloat(newBal) });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  } finally {
    client.release();
  }
});

// POST /api/wallet/topup — request to add funds (manual bank/USDT payment — admin confirms)
router.post("/wallet/topup", requireAuth, async (req, res) => {
  const { userId } = (req as typeof req & { user: JwtPayload }).user;
  const { amount, paymentMethod } = req.body as { amount?: number; paymentMethod?: string };

  if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
    res.status(400).json({ message: "Invalid amount" });
    return;
  }
  const method = String(paymentMethod ?? "bank").trim();

  try {
    // Record as a pending-note debit (zero) to confirm deposit instruction delivery
    await db.insert(transactionsTable).values({
      userId,
      type: "credit",
      amount: "0.00",
      description: `Topup request ₹${Number(amount).toFixed(0)} via ${method} — awaiting admin confirmation`,
      ref: "topup_pending",
    });
    res.json({ success: true, message: "Topup request recorded. Please complete payment per the instructions shown and your balance will be credited within 1-2 hours." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
});

export default router;
