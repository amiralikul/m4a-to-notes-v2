import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

describe("GET /api/auth/providers", () => {
	it.each([
		["test-client-id", "test-client-secret", true],
		["test-client-id", "", false],
		["", "test-client-secret", false],
		["", "", false],
	])(
		"returns only the Google availability flag when configuration is checked",
		async (clientId, clientSecret, googleEnabled) => {
			vi.stubEnv("GOOGLE_CLIENT_ID", clientId);
			vi.stubEnv("GOOGLE_CLIENT_SECRET", clientSecret);

			const { GET } = await import("@/app/api/auth/providers/route");
			const response = GET();

			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(await response.json()).toEqual({ googleEnabled });
		},
	);
});
