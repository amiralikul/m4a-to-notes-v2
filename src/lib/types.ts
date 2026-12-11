// Storage service types
export interface UploadResult {
	key: string;
	url: string;
}

// Error types
export interface ApiError {
	error: string;
	requestId?: string;
	details?: unknown;
}

// User entitlements types
export interface UserEntitlements {
	userId: string;
	plan?: string;
	status?: string;
	expiresAt?: string;
	features: string[];
	limits: {
		dailyTranscriptions?: number;
		maxFileSize?: number;
	};
}

// Log metadata type
export type LogMeta = Record<string, unknown>;
