"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function PaddleBillingPortal({
	subscriptionId,
}: {
	subscriptionId: string;
}) {
	const [opening, setOpening] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function openPortal() {
		setOpening(true);
		setError(null);
		try {
			const response = await fetch("/api/paddle/portal", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ subscriptionId }),
			});
			const result = await response.json();
			if (!response.ok)
				throw new Error(result.error ?? "Unable to open billing.");
			window.location.assign(result.portalUrl);
		} catch (error) {
			setError(
				error instanceof Error ? error.message : "Unable to open billing.",
			);
			setOpening(false);
		}
	}

	return (
		<div className="space-y-2">
			<Button
				onClick={openPortal}
				disabled={opening}
				variant="outline"
				className="w-full"
			>
				{opening ? "Opening billing…" : "Manage billing in Paddle"}
			</Button>
			{error && (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			)}
		</div>
	);
}
