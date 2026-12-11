"use client";

import { initializePaddle, type Paddle } from "@paddle/paddle-js";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export function PaddleCheckoutOverlay({
	environment,
	token,
	transactionId,
}: {
	environment: "sandbox" | "production";
	token: string;
	transactionId: string;
}) {
	const [paddle, setPaddle] = useState<Paddle | null>(null);
	const [error, setError] = useState(false);

	useEffect(() => {
		let mounted = true;
		void initializePaddle({
			environment,
			token,
			checkout: {
				settings: {
					displayMode: "overlay",
					allowLogout: false,
					successUrl: new URL("/checkout/success", window.location.origin).href,
				},
			},
			eventCallback: (event) => {
				if (mounted && event.name === "checkout.error") {
					setError(true);
				}
			},
		})
			.then((instance) => {
				if (!mounted) return;
				if (instance?.Initialized) setPaddle(instance);
				else setError(true);
			})
			.catch(() => {
				if (mounted) setError(true);
			});
		return () => {
			mounted = false;
		};
	}, [environment, token]);

	return (
		<div className="space-y-4">
			{error && (
				<p role="alert" className="text-sm text-destructive">
					Paddle checkout could not load. Try again or return to your
					subscription.
				</p>
			)}
			<Button
				disabled={!paddle && !error}
				onClick={() => {
					setError(false);
					if (paddle) paddle.Checkout.open({ transactionId });
					else window.location.reload();
				}}
			>
				{paddle || error ? "Open checkout" : "Loading checkout…"}
			</Button>
		</div>
	);
}
