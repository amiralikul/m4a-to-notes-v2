import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { billingSubscriptions, userEntitlements, users } from "@/db/schema";
import { logger } from "@/lib/logger";
import {
	getPaddleCheckoutOwner,
	getPaddlePriceId,
	PADDLE_PROVIDER,
	type PaddleSubscription,
} from "./paddle";

export async function getPaddleBillingSubscription(subscriptionId: string) {
	const [subscription] = await db
		.select()
		.from(billingSubscriptions)
		.where(
			and(
				eq(billingSubscriptions.provider, PADDLE_PROVIDER),
				eq(billingSubscriptions.subscriptionId, subscriptionId),
			),
		)
		.limit(1);
	return subscription;
}

export async function getPaddleCustomerOwner(customerId: string) {
	const [subscription] = await db
		.select({ userId: billingSubscriptions.userId })
		.from(billingSubscriptions)
		.where(
			and(
				eq(billingSubscriptions.provider, PADDLE_PROVIDER),
				eq(billingSubscriptions.customerId, customerId),
			),
		)
		.limit(1);
	return subscription?.userId;
}

function getBillingInterval(subscription: PaddleSubscription) {
	if (
		subscription.items.some(
			({ price }) => price.id === getPaddlePriceId("monthly"),
		)
	) {
		return "monthly";
	}
	if (
		subscription.items.some(
			({ price }) => price.id === getPaddlePriceId("yearly"),
		)
	) {
		return "yearly";
	}
	return null;
}

export async function syncPaddleSubscription(
	subscription: PaddleSubscription,
	occurredAt: string,
	secret: string,
) {
	// Keep Paddle's sub-millisecond precision so earlier notifications cannot overwrite newer ones.
	const [timestamp, fraction = ""] = occurredAt.slice(0, -1).split(".");
	const updatedAt = `${timestamp}.${fraction.padEnd(9, "0")}Z`;
	const interval = getBillingInterval(subscription);

	await db.transaction(async (tx) => {
		const [previous] = await tx
			.select()
			.from(billingSubscriptions)
			.where(
				and(
					eq(billingSubscriptions.provider, PADDLE_PROVIDER),
					eq(billingSubscriptions.subscriptionId, subscription.id),
				),
			)
			.limit(1);
		if (previous && previous.updatedAt >= updatedAt) return;
		if (!previous && !interval) return;

		const userId =
			previous?.userId ?? getPaddleCheckoutOwner(subscription, secret);
		if (
			!userId ||
			(previous && previous.customerId !== subscription.customer_id)
		) {
			logger.warn(
				"Ignoring Paddle subscription without matching checkout ownership",
				{
					subscriptionId: subscription.id,
				},
			);
			return;
		}
		const [user] = await tx
			.select({ id: users.id })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		if (!user) return;

		const [otherOwner] = await tx
			.select({ id: billingSubscriptions.id })
			.from(billingSubscriptions)
			.where(
				and(
					eq(billingSubscriptions.provider, PADDLE_PROVIDER),
					eq(billingSubscriptions.customerId, subscription.customer_id),
					ne(billingSubscriptions.userId, userId),
				),
			)
			.limit(1);
		if (otherOwner) return;

		const currentPeriodEnd =
			subscription.current_billing_period?.ends_at ?? null;
		const snapshot = {
			customerId: subscription.customer_id,
			status: interval ? subscription.status : "none",
			currentPeriodEnd,
			updatedAt,
		};

		await tx
			.insert(billingSubscriptions)
			.values({
				id: subscription.id,
				provider: PADDLE_PROVIDER,
				subscriptionId: subscription.id,
				userId,
				...snapshot,
			})
			.onConflictDoUpdate({
				target: [
					billingSubscriptions.provider,
					billingSubscriptions.subscriptionId,
				],
				set: snapshot,
			});

		// A canceled subscription must not override another subscription that still grants access.
		const [current] = await tx
			.select()
			.from(billingSubscriptions)
			.where(
				and(
					eq(billingSubscriptions.provider, PADDLE_PROVIDER),
					eq(billingSubscriptions.userId, userId),
				),
			)
			.orderBy(
				sql`CASE ${billingSubscriptions.status}
				WHEN 'active' THEN 0 WHEN 'trialing' THEN 0
				WHEN 'past_due' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END`,
				desc(billingSubscriptions.updatedAt),
				desc(billingSubscriptions.subscriptionId),
			)
			.limit(1);
		if (!current) return;

		const [existing] = await tx
			.select({ meta: userEntitlements.meta })
			.from(userEntitlements)
			.where(eq(userEntitlements.userId, userId))
			.limit(1);
		const isUpdatedSubscription = current.subscriptionId === subscription.id;
		const meta: Record<string, unknown> = {
			subscriptionId: current.subscriptionId,
			provider: PADDLE_PROVIDER,
		};

		if (isUpdatedSubscription) {
			meta.interval = interval;
			if (subscription.next_billed_at)
				meta.renewsAt = subscription.next_billed_at;
			if (subscription.scheduled_change?.action === "cancel") {
				meta.endsAt = subscription.scheduled_change.effective_at;
			}
		} else if (existing?.meta?.subscriptionId === current.subscriptionId) {
			Object.assign(meta, existing.meta);
		}

		const status = current.status ?? "none";
		const entitlements = {
			plan: ["active", "trialing", "past_due"].includes(status)
				? "pro"
				: "free",
			status,
			expiresAt: current.currentPeriodEnd,
			meta,
		};

		await tx
			.insert(userEntitlements)
			.values({
				userId,
				features: [],
				limits: {},
				...entitlements,
			})
			.onConflictDoUpdate({
				target: userEntitlements.userId,
				set: entitlements,
			});
	});
}
