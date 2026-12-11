"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements } from "@/hooks/use-entitlements";
import { hasOpenSubscription } from "@/lib/constants/plans";
import type { BillingInterval } from "@/lib/pricing";

export function PaddleCheckout({
	interval,
	className,
	children,
}: {
	interval: BillingInterval;
	className?: string;
	children: React.ReactNode;
}) {
	const { user, isLoaded } = useAuth();
	const { entitlements, loading } = useEntitlements();
	const [starting, setStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const availability = useQuery({
		queryKey: ["paddle-checkout-availability"],
		queryFn: async ({ signal }): Promise<Record<BillingInterval, boolean>> => {
			const response = await fetch("/api/paddle/availability", { signal });
			if (!response.ok) throw new Error("Unable to check billing availability");
			return response.json();
		},
	});

	async function startCheckout() {
		setStarting(true);
		setError(null);
		try {
			const response = await fetch("/api/paddle/checkout", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ interval }),
			});
			const result = await response.json();
			if (!response.ok)
				throw new Error(result.error ?? "Unable to start checkout.");

			window.location.assign(
				`/checkout?${new URLSearchParams({ _ptxn: result.transactionId })}`,
			);
		} catch (error) {
			setError(
				error instanceof Error ? error.message : "Unable to start checkout.",
			);
			setStarting(false);
		}
	}

	if (!isLoaded || loading || availability.isPending) {
		return (
			<Button disabled className={className}>
				Loading checkout…
			</Button>
		);
	}
	if (
		entitlements?.plan === "pro" &&
		["active", "trialing"].includes(entitlements.status)
	) {
		return (
			<Button disabled className={className}>
				Current plan
			</Button>
		);
	}
	if (hasOpenSubscription(entitlements?.status)) {
		return (
			<Button asChild className={className}>
				<Link href="/subscription">Manage billing</Link>
			</Button>
		);
	}
	if (!availability.data?.[interval]) {
		return (
			<Button disabled className={className}>
				Checkout unavailable
			</Button>
		);
	}
	if (!user) {
		return (
			<Button asChild className={className}>
				<Link href="/auth">Sign in to subscribe</Link>
			</Button>
		);
	}

	return (
		<div className="space-y-2">
			<Button className={className} disabled={starting} onClick={startCheckout}>
				{starting ? "Opening checkout…" : children}
			</Button>
			{error && (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			)}
		</div>
	);
}
