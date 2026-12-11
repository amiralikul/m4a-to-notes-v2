import { ForbiddenError } from "@/lib/errors";
import { route } from "@/lib/route";
import { getPaddleBillingSubscription } from "@/services/billing-subscriptions";
import {
	createPaddlePortalSession,
	paddleSubscriptionId,
} from "@/services/paddle";
import { z } from "zod";

export const POST = route({
	auth: "required",
	body: z.object({ subscriptionId: paddleSubscriptionId }),
	handler: async ({ userId, body }) => {
		const subscription = await getPaddleBillingSubscription(
			body.subscriptionId,
		);
		if (subscription?.userId !== userId || !subscription.customerId)
			throw new ForbiddenError();

		const portalUrl = await createPaddlePortalSession(subscription.customerId);
		return Response.json(
			{ portalUrl },
			{ headers: { "Cache-Control": "no-store" } },
		);
	},
});
