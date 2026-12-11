export type BillingInterval = "monthly" | "yearly";
export const PADDLE_OFFERS = ["monthly", "yearly", "day-pass"] as const;
export type PaddleOffer = (typeof PADDLE_OFFERS)[number];

export const DAY_PASS = {
	name: "Unlimited Day Pass",
	price: 1,
	hours: 24,
} as const;

interface PricingPlan {
	name: string;
	monthlyPrice: number;
	yearlyPrice: number;
	features: string[];
}

export const PRICING_PLANS: Record<string, PricingPlan> = {
	FREE: {
		name: "Free",
		monthlyPrice: 0,
		yearlyPrice: 0,
		features: [
			"3 transcriptions per day",
			"AI-powered transcription",
			"Export to TXT",
			"Secure file handling",
		],
	},

	PRO: {
		name: "Unlimited",
		monthlyPrice: 9.9,
		yearlyPrice: 90,
		features: [
			"Unlimited transcriptions",
			"AI-powered transcription",
			"Export to TXT",
			"Secure file handling",
		],
	},
};
