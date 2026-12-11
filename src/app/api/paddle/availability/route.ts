import { getPaddleCheckoutConfig, getPaddlePriceId } from "@/services/paddle";

export const dynamic = "force-dynamic";

export function GET() {
	const configured = !!getPaddleCheckoutConfig();
	return Response.json({
		monthly: configured && !!getPaddlePriceId("monthly"),
		yearly: configured && !!getPaddlePriceId("yearly"),
		"day-pass": configured && !!getPaddlePriceId("day-pass"),
	});
}
