import type { Metadata } from "next";

export const metadata: Metadata = {
	title: "Refund Policy | WavesToText",
	description: "How to request a refund for a WavesToText purchase.",
};

export default function RefundPolicyPage() {
	return (
		<main className="container mx-auto max-w-2xl space-y-4 px-4 py-16">
			<h1 className="text-3xl font-semibold">Refund Policy</h1>
			<p className="text-muted-foreground">
				Paddle is the merchant of record for WavesToText purchases. The{" "}
				<a
					className="text-foreground underline underline-offset-4"
					href="https://www.paddle.com/legal/refund-policy"
				>
					Paddle Refund Policy
				</a>{" "}
				explains refund eligibility, applicable withdrawal rights, and how
				Paddle handles requests.
			</p>
			<h2 className="pt-4 text-xl font-semibold">Request a refund</h2>
			<p className="text-muted-foreground">
				Use the support link in your Paddle receipt or visit{" "}
				<a
					className="text-foreground underline underline-offset-4"
					href="https://paddle.net/"
				>
					Paddle buyer support
				</a>{" "}
				and choose “Request refund.”
			</p>
		</main>
	);
}
