import { db } from "@/db";
import { env } from "@/env";
import { getErrorMessage } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { syncPaddleSubscription } from "@/services/billing-subscriptions";
import { markDayPassPaid, revokeDayPass } from "@/services/day-passes";
import {
	paddleAdjustment,
	paddleNotification,
	paddleSubscription,
	paddleTransaction,
	verifyPaddleWebhook,
} from "@/services/paddle";

export async function POST(request: Request) {
	const secret = env.PADDLE_WEBHOOK_SECRET;
	if (!secret)
		return Response.json({ error: "Webhook unavailable" }, { status: 503 });

	const body = await request.text();
	const signature = request.headers.get("paddle-signature") ?? "";
	if (!verifyPaddleWebhook(body, signature, secret)) {
		return Response.json({ error: "Invalid signature" }, { status: 401 });
	}

	try {
		const event = paddleNotification.parse(JSON.parse(body));
		if (event.event_type.startsWith("subscription.")) {
			const subscription = paddleSubscription.parse(event.data);
			await syncPaddleSubscription(subscription, event.occurred_at, secret);
		} else if (event.event_type === "transaction.completed") {
			await markDayPassPaid(
				db,
				paddleTransaction.parse(event.data),
				event.occurred_at,
			);
		} else if (
			event.event_type === "adjustment.created" ||
			event.event_type === "adjustment.updated"
		) {
			await revokeDayPass(
				db,
				paddleAdjustment.parse(event.data),
				event.occurred_at,
			);
		}
		return Response.json({ received: true });
	} catch (error) {
		logger.error("Paddle webhook processing failed", {
			error: getErrorMessage(error),
		});
		return Response.json({ error: "Processing failed" }, { status: 500 });
	}
}
