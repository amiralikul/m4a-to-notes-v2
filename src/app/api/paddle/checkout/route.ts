import { z } from "zod";
import { db } from "@/db";
import { getServerSession } from "@/lib/auth-server";
import { hasOpenSubscription } from "@/lib/constants/plans";
import { AppError, ForbiddenError, ValidationError } from "@/lib/errors";
import { PADDLE_OFFERS } from "@/lib/pricing";
import { route } from "@/lib/route";
import { usersService } from "@/services";
import { getPaddleCustomerOwner } from "@/services/billing-subscriptions";
import { getDayPassExpiry, registerDayPass } from "@/services/day-passes";
import {
	createPaddleTransaction,
	getOrCreatePaddleCustomer,
	getPaddleCheckoutConfig,
	getPaddlePriceId,
} from "@/services/paddle";

export const POST = route({
	auth: "required",
	body: z.object({ interval: z.enum(PADDLE_OFFERS) }),
	handler: async ({ userId, body }) => {
		const priceId = getPaddlePriceId(body.interval);
		if (!priceId || !getPaddleCheckoutConfig()) {
			throw new AppError("Checkout is unavailable.", 503);
		}

		const user = (await getServerSession())?.user;
		if (!user?.emailVerified) {
			throw new ForbiddenError(
				"Verify your account email before checking out.",
			);
		}

		const entitlements = await usersService.get(userId);
		if (hasOpenSubscription(entitlements?.status)) {
			throw new ValidationError(
				"Manage your existing subscription from the subscription page.",
			);
		}
		if (body.interval === "day-pass" && (await getDayPassExpiry(db, userId))) {
			throw new ValidationError("You already have an active Day Pass.");
		}

		const customerId = await getOrCreatePaddleCustomer(user.email);
		const customerOwner = await getPaddleCustomerOwner(customerId);
		if (customerOwner && customerOwner !== userId) {
			throw new ForbiddenError(
				"This billing profile is linked to another account.",
			);
		}

		const transactionId = await createPaddleTransaction(
			userId,
			customerId,
			priceId,
		);
		if (body.interval === "day-pass") {
			await registerDayPass(db, { transactionId, userId, customerId, priceId });
		}
		return { transactionId };
	},
});
