import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function CheckoutSuccessPage() {
	return (
		<main className="container mx-auto max-w-lg space-y-6 px-4 py-16 text-center">
			<h1 className="text-3xl font-semibold">Checkout complete</h1>
			<p className="text-muted-foreground">
				Paddle is confirming your checkout. Your subscription page will show the
				updated plan once we receive confirmation.
			</p>
			<Button asChild>
				<Link href="/subscription">View your subscription</Link>
			</Button>
		</main>
	);
}
