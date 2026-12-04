import { Suspense } from "react";
import { AuthPageClient } from "@/components/auth-page-client";

function AuthPageFallback() {
	return <div className="min-h-[calc(100vh-4rem)] px-4 py-12" />;
}

export default function AuthPage() {
	return (
		<Suspense fallback={<AuthPageFallback />}>
			<AuthPageClient />
		</Suspense>
	);
}
