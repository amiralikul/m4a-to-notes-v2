"use client";

import {
	AlertCircle,
	ArrowRight,
	Calendar,
	CheckCircle,
	Clock,
	Crown,
	XCircle,
	Zap,
} from "lucide-react";
import Link from "next/link";
import { PaddleBillingPortal } from "@/components/paddle-billing-portal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { useEntitlements } from "@/hooks/use-entitlements";
import {
	getScheduledCancellation,
	hasOpenSubscription,
} from "@/lib/constants/plans";
import { DAY_PASS, PRICING_PLANS } from "@/lib/pricing";
import { useAuth } from "@/hooks/use-auth";

export default function SubscriptionPage() {
	const { user, isLoaded } = useAuth();
	const {
		entitlements,
		loading,
		error,
		refetch: fetchEntitlements,
	} = useEntitlements();

	const getPlanDetails = (planKey: string | undefined) => {
		const plan = planKey ? PRICING_PLANS[planKey.toUpperCase()] : undefined;
		return plan || PRICING_PLANS.FREE;
	};

	const getStatusIcon = (status: string) => {
		switch (status) {
			case "active":
				return <CheckCircle className="w-5 h-5 text-green-500" />;
			case "trialing":
				return <Clock className="w-5 h-5 text-yellow-500" />;
			case "past_due":
				return <AlertCircle className="w-5 h-5 text-orange-500" />;
			case "canceled":
				return <XCircle className="w-5 h-5 text-red-500" />;
			default:
				return <Clock className="w-5 h-5 text-gray-500" />;
		}
	};

	const getStatusBadge = (status: string) => {
		const variants: Record<string, string> = {
			active: "bg-green-100 text-green-800",
			trialing: "bg-yellow-100 text-yellow-800",
			past_due: "bg-orange-100 text-orange-800",
			canceled: "bg-red-100 text-red-800",
			none: "bg-gray-100 text-gray-800",
		};
		return variants[status] || variants.none;
	};

	const getPlanIcon = (plan: string | undefined) => {
		switch (plan) {
			case "pro":
				return <Crown className="w-6 h-6 text-blue-500" />;
				default:
				return <Zap className="w-6 h-6 text-gray-500" />;
		}
	};

	if (!isLoaded) {
		return (
			<div className="min-h-screen flex items-center justify-center">
				<div className="text-lg">Loading...</div>
			</div>
		);
	}

	if (!user) {
		return (
			<div className="min-h-screen flex items-center justify-center">
				<Card className="w-96">
					<CardHeader>
						<CardTitle>Authentication Required</CardTitle>
						<CardDescription>
							Please sign in to view your subscription
						</CardDescription>
					</CardHeader>
				</Card>
			</div>
		);
	}

	if (loading) {
		return (
			<div className="container mx-auto py-8">
				<div className="space-y-6 animate-pulse">
					<div className="h-8 bg-gray-200 rounded w-64"></div>
					<div className="grid gap-6">
						<div className="h-48 bg-gray-200 rounded"></div>
						<div className="h-32 bg-gray-200 rounded"></div>
					</div>
				</div>
			</div>
		);
	}

	const currentPlan = getPlanDetails(entitlements?.plan);
	const dayPassActive = entitlements?.meta?.dayPass === true;
	const dayPassExpiry =
		dayPassActive && entitlements.expiresAt
			? new Date(entitlements.expiresAt).toLocaleString(undefined, {
					dateStyle: "medium",
					timeStyle: "short",
				})
			: null;
	const canSubscribe =
		dayPassActive || !hasOpenSubscription(entitlements?.status);
	const cancellation = getScheduledCancellation(entitlements);
	const subscriptionId = entitlements?.meta?.provider === "paddle"
		? entitlements.meta.subscriptionId
		: undefined;
	const interval = entitlements?.meta?.interval;
	const price = interval === "yearly" ? currentPlan.yearlyPrice : currentPlan.monthlyPrice;

	return (
		<div className="container mx-auto py-8 space-y-8">
			{/* Header */}
			<div className="text-center space-y-2">
				<h1 className="text-3xl font-bold">Your Subscription</h1>
				<p className="text-gray-600">
					Manage your plan and billing preferences
				</p>
			</div>

			{/* Error State */}
			{error && (
				<Card className="border-red-200 bg-red-50">
					<CardContent className="pt-6">
						<div className="flex items-center gap-3 text-red-600">
							<AlertCircle className="w-5 h-5" />
							<span>Failed to load subscription details: {error}</span>
							<Button onClick={fetchEntitlements} size="sm" variant="outline">
								Retry
							</Button>
						</div>
					</CardContent>
				</Card>
			)}

			<div className="grid lg:grid-cols-3 gap-6">
				{/* Current Plan */}
				<div className="lg:col-span-2 space-y-6">
					<Card className="relative overflow-hidden">
						{entitlements?.plan === "pro" && (
							<div className="absolute top-0 right-0 bg-gradient-to-l from-blue-500 to-purple-500 text-white text-xs px-3 py-1 rounded-bl-lg">
								PREMIUM
							</div>
						)}

						<CardHeader>
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-3">
									{getPlanIcon(entitlements?.plan)}
									<div>
										<CardTitle className="flex items-center gap-3">
											{dayPassActive
												? DAY_PASS.name
												: `${currentPlan.name} Plan`}
											{entitlements?.status && (
												<Badge className={getStatusBadge(entitlements.status)}>
													{getStatusIcon(entitlements.status)}
													{entitlements.status.replace("_", " ").toUpperCase()}
												</Badge>
											)}
										</CardTitle>
										<CardDescription>
											{dayPassExpiry
												? `Access ends on ${dayPassExpiry}. No renewal.`
												: cancellation
													? `Scheduled to end on ${cancellation.effectiveDate.toLocaleDateString()}`
													: undefined}
										</CardDescription>
									</div>
								</div>
								{dayPassActive && (
									<div className="text-right text-3xl font-bold">
										${DAY_PASS.price.toFixed(2)}
										<span className="text-sm font-normal text-muted-foreground">
											{" "}
											once
										</span>
									</div>
								)}
								{!dayPassActive &&
									(interval || currentPlan.monthlyPrice === 0) && (
										<div className="text-right text-3xl font-bold">
											${price.toFixed(2)}
											{price > 0 && (
												<span className="text-sm font-normal text-muted-foreground">
													/{interval === "yearly" ? "year" : "month"}
												</span>
											)}
										</div>
									)}
							</div>
						</CardHeader>

						<CardContent className="space-y-6">
							{/* Plan Features */}
							<div>
								<h4 className="font-semibold mb-3">What's included:</h4>
								<div className="grid md:grid-cols-2 gap-2">
									{currentPlan.features.map((feature, index) => (
										<div
											key={index}
											className="flex items-center gap-2 text-sm"
										>
											<CheckCircle className="w-4 h-4 text-green-500" />
											<span>{feature}</span>
										</div>
									))}
								</div>
							</div>

							{/* Subscription Details */}
							{entitlements?.meta && (
								<div className="pt-4 border-t">
									<div className="grid md:grid-cols-2 gap-4 text-sm">
										{entitlements.meta.subscriptionId && (
											<div>
												<span className="font-medium text-gray-500">
													Subscription ID
												</span>
												<div className="font-mono text-xs bg-gray-100 px-2 py-1 rounded mt-1">
													{entitlements.meta.subscriptionId}
												</div>
											</div>
										)}

										{entitlements.meta.renewsAt && !cancellation && (
											<div>
												<span className="font-medium text-gray-500">Next billing date</span>
												<div className="flex items-center gap-1 mt-1">
													<Calendar className="w-4 h-4 text-gray-400" />
													<span>{new Date(entitlements.meta.renewsAt).toLocaleDateString()}</span>
												</div>
											</div>
										)}

										<div>
											<span className="font-medium text-gray-500">
												Last updated
											</span>
											<div className="text-gray-600 mt-1">
												{entitlements.updatedAt ? new Date(entitlements.updatedAt).toLocaleDateString() : "N/A"}
											</div>
										</div>
									</div>
								</div>
							)}
						</CardContent>
					</Card>

					{/* Usage Overview (Placeholder for future implementation) */}
					<Card>
						<CardHeader>
							<CardTitle className="flex items-center gap-2">
								<Zap className="w-5 h-5" />
								Usage This Month
							</CardTitle>
							<CardDescription>
								Track your transcription usage and limits
							</CardDescription>
						</CardHeader>
						<CardContent>
							<div className="bg-gray-50 rounded-lg p-6 text-center">
								<div className="text-gray-500 mb-2">
									<Zap className="w-8 h-8 mx-auto mb-2 text-gray-400" />
									<p>Usage tracking coming soon</p>
								</div>
								<p className="text-sm text-gray-400">
									We&apos;re working on detailed usage analytics for your
									transcription minutes
								</p>
							</div>
						</CardContent>
					</Card>
				</div>

				{/* Upgrade Options */}
				<div className="space-y-6">
						{canSubscribe && (
						<Card>
							<CardHeader>
								<CardTitle>Upgrade to Unlimited</CardTitle>
							</CardHeader>
							<CardContent>
								<Button asChild className="w-full">
									<Link href="/pricing">
										View plans <ArrowRight className="size-4" />
									</Link>
								</Button>
							</CardContent>
						</Card>
					)}

					{subscriptionId && (
						<Card>
							<CardHeader>
								<CardTitle>Billing</CardTitle>
								<CardDescription>
									View invoices, update payment details, or cancel your subscription.
								</CardDescription>
							</CardHeader>
							<CardContent>
								<PaddleBillingPortal subscriptionId={subscriptionId} />
							</CardContent>
						</Card>
					)}

					{/* Support */}
					<Card>
						<CardHeader>
							<CardTitle>Need Help?</CardTitle>
						</CardHeader>
						<CardContent>
							<div className="space-y-3 text-sm">
								<p className="text-gray-600">
									Questions about your subscription or billing?
								</p>
								<Button variant="outline" className="w-full">
									Contact Support
								</Button>
							</div>
						</CardContent>
					</Card>
				</div>
			</div>
		</div>
	);
}
