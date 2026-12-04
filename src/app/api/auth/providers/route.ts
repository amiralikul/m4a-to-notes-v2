import { googleAuthConfig } from "@/lib/auth-providers";

export function GET() {
	return Response.json(
		{ googleEnabled: Boolean(googleAuthConfig) },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
