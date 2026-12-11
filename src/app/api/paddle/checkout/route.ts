import { z } from "zod";
import { getServerSession } from "@/lib/auth-server";
import { hasOpenSubscription } from "@/lib/constants/plans";
import { AppError, ForbiddenError, ValidationError } from "@/lib/errors";
import { route } from "@/lib/route";
import { usersService } from "@/services";
import { getPaddleCustomerOwner } from "@/services/billing-subscriptions";
import {
	createPaddleTransaction,
	getOrCreatePaddleCustomer,
	getPaddleCheckoutConfig,
	getPaddlePriceId,
} from "@/services/paddle";

export const POST = route({
	auth: "required",
	body: z.object({ interval: z.enum(["monthly", "yearly"]) }),
	handler: async ({ userId, body }) => {
		const priceId = getPaddlePriceId(body.interval);
		if (!priceId || !getPaddleCheckoutConfig()) {
			throw new AppError("Checkout is unavailable.", 503);
		}

		const user = (await getServerSession())?.user;
		if (!user?.emailVerified) {
			throw new ForbiddenError("Verify your account email before subscribing.");
		}

		const entitlements = await usersService.getWithDefaults(userId);
		if (hasOpenSubscription(entitlements.status)) {
			throw new ValidationError(
				"Manage your existing subscription from the subscription page.",
			);
		}

		const customerId = await getOrCreatePaddleCustomer(user.email);
		const customerOwner = await getPaddleCustomerOwner(customerId);
		if (customerOwner && customerOwner !== userId) {
			throw new ForbiddenError(
				"This billing profile is linked to another account.",
			);
		}

		return {
			transactionId: await createPaddleTransaction(userId, customerId, priceId),
		};
	},
});
