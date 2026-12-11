export const SUBSCRIPTION_PLANS = {
	FREE: "free",
	PRO: "pro",
} as const;

export const SUBSCRIPTION_STATUS = {
	NONE: "none",
	ACTIVE: "active",
	TRIALING: "trialing",
	PAST_DUE: "past_due",
	PAUSED: "paused",
	CANCELED: "canceled",
} as const;

export function hasOpenSubscription(status: string | null | undefined) {
	return (
		status === "active" ||
		status === "trialing" ||
		status === "past_due" ||
		status === "paused"
	);
}

export interface ScheduledCancellation {
	isScheduled: true;
	effectiveAt: string;
	effectiveDate: Date;
	daysUntilCancellation: number;
}

export function getScheduledCancellation(
	entitlements: { meta?: { endsAt?: string } } | null,
): ScheduledCancellation | null {
	const endsAt = entitlements?.meta?.endsAt;

	if (!endsAt) {
		return null;
	}

	const effectiveDate = new Date(endsAt);
	const now = new Date();

	if (effectiveDate > now) {
		return {
			isScheduled: true,
			effectiveAt: endsAt,
			effectiveDate,
			daysUntilCancellation: Math.ceil(
				(effectiveDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
			),
		};
	}

	return null;
}

export function formatScheduledCancellationMessage(
	entitlements: { meta?: { endsAt?: string } } | null,
): string | null {
	const cancellation = getScheduledCancellation(entitlements);

	if (!cancellation) {
		return null;
	}

	const formattedDate = cancellation.effectiveDate.toLocaleDateString("en-US", {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
	});

	return `Scheduled cancellation\nThis subscription is scheduled to be canceled on ${formattedDate}`;
}
