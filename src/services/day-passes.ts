import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { paddleDayPasses } from "@/db/schema";
import type { AppDatabase } from "@/db/types";
import { DAY_PASS } from "@/lib/pricing";
import type { PaddleAdjustment, PaddleTransaction } from "./paddle";

const passDurationMs = DAY_PASS.hours * 60 * 60 * 1000;

export async function registerDayPass(
	db: AppDatabase,
	checkout: Pick<
		typeof paddleDayPasses.$inferInsert,
		"transactionId" | "userId" | "customerId" | "priceId"
	>,
) {
	await db.insert(paddleDayPasses).values(checkout).onConflictDoNothing();
}

export async function markDayPassPaid(
	db: AppDatabase,
	payment: PaddleTransaction,
	occurredAt: string,
) {
	const item = payment.items[0];
	if (
		payment.status !== "completed" ||
		payment.subscription_id ||
		!payment.customer_id ||
		payment.items.length !== 1 ||
		!item ||
		item.quantity !== 1 ||
		item.price.billing_cycle !== null
	)
		return;

	await db
		.update(paddleDayPasses)
		.set({ paidAt: new Date(occurredAt) })
		.where(
			and(
				eq(paddleDayPasses.transactionId, payment.id),
				eq(paddleDayPasses.customerId, payment.customer_id),
				eq(paddleDayPasses.priceId, item.price.id),
				isNull(paddleDayPasses.paidAt),
			),
		);
}

export async function revokeDayPass(
	db: AppDatabase,
	adjustment: PaddleAdjustment,
	occurredAt: string,
) {
	if (
		adjustment.status !== "approved" ||
		adjustment.type !== "full" ||
		!["refund", "chargeback"].includes(adjustment.action)
	)
		return;

	await db
		.update(paddleDayPasses)
		.set({ revokedAt: new Date(occurredAt) })
		.where(
			and(
				eq(paddleDayPasses.transactionId, adjustment.transaction_id),
				isNull(paddleDayPasses.revokedAt),
			),
		);
}

export async function getDayPassExpiry(db: AppDatabase, userId: string) {
	const purchases = await db
		.select()
		.from(paddleDayPasses)
		.where(
			and(
				eq(paddleDayPasses.userId, userId),
				isNotNull(paddleDayPasses.paidAt),
				isNull(paddleDayPasses.revokedAt),
			),
		)
		.orderBy(asc(paddleDayPasses.paidAt));

	// Order by payment time so delayed Paddle events cannot change the access duration.
	let expiry = 0;
	for (const { paidAt } of purchases) {
		if (paidAt) expiry = Math.max(expiry, paidAt.getTime()) + passDurationMs;
	}
	return expiry > Date.now() ? new Date(expiry).toISOString() : null;
}
