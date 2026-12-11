import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "@/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { PaddleOffer } from "@/lib/pricing";

export const PADDLE_PROVIDER = "paddle";
export const paddleSubscriptionId = z.string().regex(/^sub_[a-z0-9]{26}$/);
const paddleCustomerId = z.string().regex(/^ctm_[a-z0-9]{26}$/);
const paddleTransactionId = z.string().regex(/^txn_[a-z0-9]{26}$/);

export function getPaddlePriceId(offer: PaddleOffer) {
	const priceId = {
		monthly: env.PADDLE_PRO_MONTHLY_PRICE_ID,
		yearly: env.PADDLE_PRO_YEARLY_PRICE_ID,
		"day-pass": env.PADDLE_DAY_PASS_PRICE_ID,
	}[offer];
	return priceId && /^pri_[a-z0-9]{26}$/.test(priceId) ? priceId : undefined;
}

export function getPaddleCheckoutConfig() {
	const environment = env.PADDLE_ENVIRONMENT;
	const token = env.PADDLE_CLIENT_TOKEN;
	const tokenPrefix = environment === "sandbox" ? "test_" : "live_";
	if (
		!token?.startsWith(tokenPrefix) ||
		!env.PADDLE_API_KEY ||
		!env.PADDLE_WEBHOOK_SECRET
	) {
		return null;
	}
	return { environment, token };
}

class PaddleApiError extends AppError {
	constructor(readonly code?: string) {
		super("Paddle billing is temporarily unavailable. Please try again.", 502);
	}
}

async function paddleRequest<T>(
	path: string,
	schema: z.ZodType<T>,
	body?: object,
): Promise<T> {
	const apiKey = env.PADDLE_API_KEY;
	if (!apiKey) throw new AppError("Billing is unavailable.", 503);
	const origin =
		env.PADDLE_ENVIRONMENT === "sandbox"
			? "https://sandbox-api.paddle.com"
			: "https://api.paddle.com";

	const response = await fetch(`${origin}${path}`, {
		method: body ? "POST" : "GET",
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
		},
		body: body ? JSON.stringify(body) : undefined,
		signal: AbortSignal.timeout(8000),
		cache: "no-store",
	}).catch(() => {
		throw new PaddleApiError();
	});

	const payload: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const error = z
			.object({
				error: z.object({ code: z.string() }),
			})
			.safeParse(payload);
		const code = error.data?.error.code;
		if (code !== "customer_already_exists") {
			logger.warn("Paddle API request failed", {
				status: response.status,
				code,
			});
		}
		throw new PaddleApiError(code);
	}

	const result = z.object({ data: schema }).safeParse(payload);
	if (!result.success) throw new PaddleApiError();
	return result.data.data;
}

async function findCustomer(email: string) {
	const matches = await paddleRequest(
		`/customers?${new URLSearchParams({ email })}`,
		z.array(z.object({ id: paddleCustomerId, email: z.string() })),
	);
	return matches.find(
		(customer) => customer.email.toLowerCase() === email.toLowerCase(),
	);
}

export async function getOrCreatePaddleCustomer(email: string) {
	const customer = await findCustomer(email);
	if (customer) return customer.id;

	try {
		const created = await paddleRequest(
			"/customers",
			z.object({ id: paddleCustomerId }),
			{ email },
		);
		return created.id;
	} catch (error) {
		if (
			error instanceof PaddleApiError &&
			error.code === "customer_already_exists"
		) {
			const existing = await findCustomer(email);
			if (existing) return existing.id;
		}
		throw error;
	}
}

function ownerSignature(userId: string, customerId: string, secret: string) {
	return createHmac("sha256", secret)
		.update(JSON.stringify(["wavestotext-paddle-checkout", userId, customerId]))
		.digest();
}

function matchesDigest(signature: string, digest: Buffer) {
	return (
		/^[a-f\d]{64}$/i.test(signature) &&
		timingSafeEqual(Buffer.from(signature, "hex"), digest)
	);
}

export async function createPaddleTransaction(
	userId: string,
	customerId: string,
	priceId: string,
) {
	const secret = env.PADDLE_WEBHOOK_SECRET;
	if (!secret) throw new AppError("Checkout is unavailable.", 503);

	const transaction = await paddleRequest(
		"/transactions",
		z.object({ id: paddleTransactionId }),
		{
			items: [{ price_id: priceId, quantity: 1 }],
			customer_id: customerId,
			custom_data: {
				userId,
				signature: ownerSignature(userId, customerId, secret).toString("hex"),
			},
		},
	);
	return transaction.id;
}

export async function createPaddlePortalSession(customerId: string) {
	const session = await paddleRequest(
		`/customers/${paddleCustomerId.parse(customerId)}/portal-sessions`,
		z.object({
			urls: z.object({
				general: z.object({ overview: z.url({ protocol: /^https$/ }) }),
			}),
		}),
		{},
	);
	return session.urls.general.overview;
}

export function verifyPaddleWebhook(
	body: string,
	header: string,
	secret: string,
) {
	const fields = header.split(";").map((part) => part.trim().split("="));
	const timestamp = fields.find(([key]) => key === "ts")?.[1];
	if (
		!timestamp ||
		!/^\d+$/.test(timestamp) ||
		Math.abs(Date.now() - Number(timestamp) * 1000) > 5000
	) {
		return false;
	}
	const digest = createHmac("sha256", secret)
		.update(`${timestamp}:${body}`)
		.digest();
	return fields.some(
		([key, signature]) =>
			key === "h1" && !!signature && matchesDigest(signature, digest),
	);
}

const dateTime = z.iso.datetime();
export const paddleNotification = z.object({
	event_type: z.string(),
	occurred_at: dateTime,
	data: z.unknown(),
});

export const paddleSubscription = z.object({
	id: paddleSubscriptionId,
	customer_id: paddleCustomerId,
	status: z.enum(["active", "trialing", "past_due", "paused", "canceled"]),
	items: z.array(z.object({ price: z.object({ id: z.string() }) })),
	custom_data: z.unknown(),
	current_billing_period: z.object({ ends_at: dateTime }).nullish(),
	next_billed_at: dateTime.nullish(),
	scheduled_change: z
		.object({ action: z.string(), effective_at: dateTime })
		.nullish(),
});

export type PaddleSubscription = z.infer<typeof paddleSubscription>;

export const paddleTransaction = z.object({
	id: paddleTransactionId,
	status: z.string(),
	customer_id: paddleCustomerId.nullable(),
	subscription_id: paddleSubscriptionId.nullable(),
	items: z.array(
		z.object({
			price: z.object({ id: z.string(), billing_cycle: z.unknown() }),
			quantity: z.number(),
		}),
	),
});

export const paddleAdjustment = z.object({
	transaction_id: paddleTransactionId,
	action: z.string(),
	type: z.string(),
	status: z.string(),
});

export type PaddleTransaction = z.infer<typeof paddleTransaction>;
export type PaddleAdjustment = z.infer<typeof paddleAdjustment>;

export function getPaddleCheckoutOwner(
	subscription: PaddleSubscription,
	secret: string,
) {
	const result = z
		.object({ userId: z.string().min(1), signature: z.string() })
		.safeParse(subscription.custom_data);
	if (!result.success) return null;
	const { userId, signature } = result.data;
	return matchesDigest(
		signature,
		ownerSignature(userId, subscription.customer_id, secret),
	)
		? userId
		: null;
}
