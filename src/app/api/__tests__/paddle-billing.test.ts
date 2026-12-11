import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingSubscriptions, userEntitlements, users } from "@/db/schema";
import { cleanupTestDb, createTestDb } from "@/test/db";

const userId = "test-user";
const customerId = "ctm_00000000000000000000000001";
const subscriptionId = "sub_00000000000000000000000001";
const monthlyPriceId = "pri_00000000000000000000000001";
const yearlyPriceId = "pri_00000000000000000000000002";
const dayPassPriceId = "pri_00000000000000000000000003";
const transactionId = "txn_00000000000000000000000001";
const webhookSecret = "test-webhook-secret";
const email = "buyer@example.com";
const portalUrl = "https://customer-portal.paddle.com/test";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
const getServerSession = vi.hoisted(() => vi.fn());

vi.mock("@/db", () => ({
	get db() {
		return testDb;
	},
}));
vi.mock("@/lib/auth-server", () => ({ getServerSession }));
vi.mock("@/env", () => ({
	env: {
		PADDLE_ENVIRONMENT: "sandbox",
		PADDLE_API_KEY: "test-api-key",
		PADDLE_CLIENT_TOKEN: "test_client-token",
		PADDLE_WEBHOOK_SECRET: "test-webhook-secret",
		PADDLE_PRO_MONTHLY_PRICE_ID: "pri_00000000000000000000000001",
		PADDLE_PRO_YEARLY_PRICE_ID: "pri_00000000000000000000000002",
		PADDLE_DAY_PASS_PRICE_ID: "pri_00000000000000000000000003",
	},
}));
vi.mock("@/services", async () => {
	const { UsersService } = await import("@/services/users");
	const { logger } = await import("@/lib/logger");
	return {
		get usersService() {
			return new UsersService(testDb, logger);
		},
	};
});

function jsonRequest(path: string, data: object) {
	return new Request(`https://example.com${path}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

function notification(options: {
	status?: string;
	occurredAt?: string;
	customData?: object | null;
	scheduledChange?: { action: string; effective_at: string } | null;
}) {
	return {
		event_id: "evt_test",
		event_type: "subscription.updated",
		occurred_at: options.occurredAt ?? "2026-12-10T12:00:00.000Z",
		data: {
			id: subscriptionId,
			customer_id: customerId,
			status: options.status ?? "active",
			items: [{ price: { id: yearlyPriceId } }],
			next_billed_at: "2027-12-10T12:00:00.000Z",
			current_billing_period: { ends_at: "2027-12-10T12:00:00.000Z" },
			scheduled_change: options.scheduledChange ?? null,
			custom_data: options.customData ?? null,
		},
	};
}

function webhookRequest(data: object, validSignature = true, ageSeconds = 0) {
	const body = JSON.stringify(data);
	const ts = Math.floor(Date.now() / 1000) - ageSeconds;
	const digest = createHmac("sha256", webhookSecret)
		.update(`${ts}:${body}`)
		.digest("hex");

	return new Request("https://example.com/api/webhook/paddle", {
		method: "POST",
		headers: {
			"Paddle-Signature": `ts=${ts};h1=${validSignature ? digest : "bad"}`,
		},
		body,
	});
}

async function startCheckout(
	interval = "yearly",
	expectedPrice = yearlyPriceId,
) {
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json({ data: [{ id: customerId, email }] }))
		.mockResolvedValueOnce(Response.json({ data: { id: transactionId } }));
	vi.stubGlobal("fetch", upstream);

	const { POST } = await import("@/app/api/paddle/checkout/route");
	const response = await POST(
		jsonRequest("/api/paddle/checkout", {
			interval,
			priceId: monthlyPriceId,
			userId: "other-user",
		}),
	);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ transactionId });
	expect(upstream.mock.calls[0]?.[0]).toContain(
		"https://sandbox-api.paddle.com/customers?",
	);
	expect(upstream.mock.calls[1]?.[0]).toBe(
		"https://sandbox-api.paddle.com/transactions",
	);
	const payload = JSON.parse(String(upstream.mock.calls[1]?.[1]?.body));
	expect(payload).toMatchObject({
		items: [{ price_id: expectedPrice, quantity: 1 }],
		customer_id: customerId,
		custom_data: { userId },
	});
	return payload.custom_data;
}

function dayPassPayment(occurredAt: string, priceId = dayPassPriceId) {
	return {
		event_type: "transaction.completed",
		occurred_at: occurredAt,
		data: {
			id: transactionId,
			status: "completed",
			customer_id: customerId,
			subscription_id: null,
			items: [{ price: { id: priceId, billing_cycle: null }, quantity: 1 }],
		},
	};
}

describe("Paddle billing", () => {
	beforeEach(async () => {
		testDb = await createTestDb();
		await testDb.insert(users).values({
			id: userId,
			name: "Buyer",
			email,
			emailVerified: true,
			createdAt: new Date(),
			updatedAt: new Date(),
		});
		getServerSession.mockResolvedValue({
			user: { id: userId, email, emailVerified: true },
		});
	});

	afterEach(async () => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
		await cleanupTestDb(testDb);
	});

	it("uses the signed-in user and server-side price when starting checkout", async () => {
		await startCheckout();
	});

	it("grants the buyer 24 hours for a completed day pass only once", async () => {
		const paidAt = "2026-12-11T16:00:00.000Z";
		vi.setSystemTime(new Date(paidAt));
		await startCheckout("day-pass", dayPassPriceId);
		const { usersService } = await import("@/services");
		const webhook = await import("@/app/api/webhook/paddle/route");
		expect(await usersService.hasAccess(userId, "pro")).toBe(false);
		expect(
			(
				await webhook.POST(
					webhookRequest(dayPassPayment(paidAt, monthlyPriceId)),
				)
			).status,
		).toBe(200);
		expect(await usersService.hasAccess(userId, "pro")).toBe(false);

		const payment = dayPassPayment(paidAt);
		expect((await webhook.POST(webhookRequest(payment, false))).status).toBe(
			401,
		);
		expect(await usersService.hasAccess(userId, "pro")).toBe(false);
		expect((await webhook.POST(webhookRequest(payment))).status).toBe(200);
		expect((await webhook.POST(webhookRequest(payment))).status).toBe(200);
		expect(await usersService.getWithDefaults(userId)).toMatchObject({
			plan: "pro",
			status: "active",
			expiresAt: "2026-12-12T16:00:00.000Z",
			meta: { dayPass: true },
		});

		vi.setSystemTime(new Date("2026-12-12T16:00:00.000Z"));
		expect(await usersService.hasAccess(userId, "pro")).toBe(false);
	});

	it("does not grant a pass if Paddle never received an app-created checkout", async () => {
		const webhook = await import("@/app/api/webhook/paddle/route");
		const { usersService } = await import("@/services");
		expect(
			(
				await webhook.POST(
					webhookRequest(dayPassPayment(new Date().toISOString())),
				)
			).status,
		).toBe(200);
		expect(await usersService.hasAccess(userId, "pro")).toBe(false);
	});

	it("does not restore refunded access if the payment webhook arrives late", async () => {
		const paidAt = new Date().toISOString();
		await startCheckout("day-pass", dayPassPriceId);
		const webhook = await import("@/app/api/webhook/paddle/route");
		const { usersService } = await import("@/services");
		expect(
			(
				await webhook.POST(
					webhookRequest({
						event_type: "adjustment.updated",
						occurred_at: paidAt,
						data: {
							transaction_id: transactionId,
							action: "refund",
							type: "full",
							status: "approved",
						},
					}),
				)
			).status,
		).toBe(200);
		expect(
			(await webhook.POST(webhookRequest(dayPassPayment(paidAt)))).status,
		).toBe(200);
		expect(await usersService.hasUnlimitedTranscriptions(userId)).toBe(false);
	});

	it("keeps an active subscription when a Day Pass is fulfilled", async () => {
		const paidAt = new Date().toISOString();
		await startCheckout("day-pass", dayPassPriceId);
		const customData = await startCheckout();
		const webhook = await import("@/app/api/webhook/paddle/route");
		const { usersService } = await import("@/services");
		expect(
			(await webhook.POST(webhookRequest(notification({ customData })))).status,
		).toBe(200);
		expect(
			(await webhook.POST(webhookRequest(dayPassPayment(paidAt)))).status,
		).toBe(200);
		expect(await usersService.getWithDefaults(userId)).toMatchObject({
			plan: "pro",
			status: "active",
			meta: { subscriptionId, interval: "yearly" },
		});
	});

	it("rejects checkout for unverified email addresses", async () => {
		getServerSession.mockResolvedValue({
			user: { id: userId, email, emailVerified: false },
		});
		const fetchUpstream = vi.fn();
		vi.stubGlobal("fetch", fetchUpstream);
		const { POST } = await import("@/app/api/paddle/checkout/route");
		const response = await POST(
			jsonRequest("/api/paddle/checkout", { interval: "monthly" }),
		);
		expect(response.status).toBe(403);
		expect(fetchUpstream).not.toHaveBeenCalled();
	});

	it("ignores invalid signatures and unsigned user attribution", async () => {
		const { POST } = await import("@/app/api/webhook/paddle/route");
		const event = notification({ customData: { userId } });
		expect((await POST(webhookRequest(event, false))).status).toBe(401);
		expect((await POST(webhookRequest(event, true, 60))).status).toBe(401);
		expect((await POST(webhookRequest(event))).status).toBe(200);
		expect(await testDb.select().from(billingSubscriptions)).toEqual([]);
	});

	it("keeps access through scheduled cancellation and ignores stale events after cancellation", async () => {
		const customData = await startCheckout();
		const { POST } = await import("@/app/api/webhook/paddle/route");
		const endsAt = "2027-12-10T12:00:00.000Z";
		const scheduled = notification({
			customData,
			scheduledChange: { action: "cancel", effective_at: endsAt },
		});
		expect((await POST(webhookRequest(scheduled))).status).toBe(200);
		expect((await testDb.select().from(userEntitlements))[0]).toMatchObject({
			plan: "pro",
			status: "active",
			meta: { subscriptionId, endsAt, interval: "yearly" },
		});

		const canceled = notification({ status: "canceled", occurredAt: endsAt });
		expect((await POST(webhookRequest(canceled))).status).toBe(200);
		expect((await POST(webhookRequest(scheduled))).status).toBe(200);
		expect((await testDb.select().from(userEntitlements))[0]).toMatchObject({
			plan: "free",
			status: "canceled",
		});
		expect(await testDb.select().from(billingSubscriptions)).toHaveLength(1);
	});

	it("blocks a new checkout while payment is overdue", async () => {
		const customData = await startCheckout();
		const webhook = await import("@/app/api/webhook/paddle/route");
		expect(
			(
				await webhook.POST(
					webhookRequest(notification({ customData, status: "past_due" })),
				)
			).status,
		).toBe(200);

		const fetchUpstream = vi.fn();
		vi.stubGlobal("fetch", fetchUpstream);
		const checkout = await import("@/app/api/paddle/checkout/route");
		const response = await checkout.POST(
			jsonRequest("/api/paddle/checkout", { interval: "monthly" }),
		);
		expect(response.status).toBe(400);
		expect(fetchUpstream).not.toHaveBeenCalled();
	});

	it("preserves active access when another subscription is canceled", async () => {
		const customData = await startCheckout();
		const webhook = await import("@/app/api/webhook/paddle/route");
		const initial = notification({
			customData,
			occurredAt: "2026-12-10T12:00:00.000001Z",
		});
		expect((await webhook.POST(webhookRequest(initial))).status).toBe(200);

		const other = notification({
			customData,
			occurredAt: "2026-12-10T12:00:00.000002Z",
		});
		other.data.id = "sub_00000000000000000000000002";
		expect((await webhook.POST(webhookRequest(other))).status).toBe(200);

		other.occurred_at = "2026-12-10T12:00:00.000003Z";
		other.data.status = "canceled";
		expect((await webhook.POST(webhookRequest(other))).status).toBe(200);
		expect((await testDb.select().from(userEntitlements))[0]).toMatchObject({
			plan: "pro",
			status: "active",
			meta: { subscriptionId },
		});
	});

	it("creates portal links only for the subscription owner", async () => {
		await testDb.insert(billingSubscriptions).values({
			id: "paddle-sub",
			provider: "paddle",
			subscriptionId,
			customerId,
			userId,
		});
		const upstream = vi
			.fn()
			.mockResolvedValue(
				Response.json({ data: { urls: { general: { overview: portalUrl } } } }),
			);
		vi.stubGlobal("fetch", upstream);

		const { POST } = await import("@/app/api/paddle/portal/route");
		const request = () => jsonRequest("/api/paddle/portal", { subscriptionId });
		getServerSession.mockResolvedValue({ user: { id: "other-user" } });
		expect((await POST(request())).status).toBe(403);
		expect(upstream).not.toHaveBeenCalled();

		getServerSession.mockResolvedValue({ user: { id: userId } });
		const response = await POST(request());
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ portalUrl });
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(upstream).toHaveBeenCalledWith(
			`https://sandbox-api.paddle.com/customers/${customerId}/portal-sessions`,
			expect.objectContaining({ method: "POST" }),
		);
	});
});
