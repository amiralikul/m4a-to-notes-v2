import Link from "next/link";
import { PaddleCheckoutOverlay } from "@/components/paddle-checkout-overlay";
import { getPaddleCheckoutConfig } from "@/services/paddle";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
	searchParams,
}: {
	searchParams: Promise<{ _ptxn?: string | string[] }>;
}) {
	const { _ptxn: transactionId } = await searchParams;
	const config = getPaddleCheckoutConfig();
	const validTransaction =
		typeof transactionId === "string" &&
		/^txn_[a-z0-9]{26}$/.test(transactionId);

	return (
		<main className="container mx-auto max-w-lg space-y-5 px-4 py-16 text-center">
			<h1 className="text-3xl font-semibold">Checkout</h1>
			{config && validTransaction ? (
				<PaddleCheckoutOverlay {...config} transactionId={transactionId} />
			) : (
				<p className="text-muted-foreground">
					Open a checkout from the pricing page or a Paddle payment link.
				</p>
			)}
			<div className="flex justify-center gap-4 text-sm">
				<Link className="underline underline-offset-4" href="/pricing">
					View plans
				</Link>
				<Link className="underline underline-offset-4" href="/subscription">
					Your subscription
				</Link>
			</div>
		</main>
	);
}
