export type BillingInterval = "monthly" | "yearly";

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
