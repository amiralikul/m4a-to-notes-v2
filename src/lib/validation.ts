export const SUPPORTED_AUDIO_FORMATS_TEXT =
	"FLAC, MP3, MP4, MPEG, MPGA, M4A, OGG, WAV, WebM";

export const AUDIO_LIMITS = {
	MAX_FILE_SIZE: 100 * 1024 * 1024, // 100MB (Groq URL transcription limit on paid tier) //FIXME
	MAX_FILENAME_LENGTH: 255,
	VALID_MIME_TYPES: [
		"audio/flac",
		"audio/x-flac",
		"audio/mp3",
		"audio/mpga",
		"audio/mpeg",
		"audio/mp4",
		"video/mp4",
		"audio/m4a",
		"audio/x-m4a",
		"audio/ogg",
		"application/ogg",
		"audio/wav",
		"audio/wave",
		"audio/x-wav",
		"audio/webm",
		"video/webm",
	] as readonly string[],
	VALID_EXTENSIONS: [
		".flac",
		".mp3",
		".mp4",
		".mpeg",
		".mpga",
		".m4a",
		".ogg",
		".wav",
		".webm",
	] as readonly string[],
} as const;

const AUDIO_MIME_BY_EXTENSION: Record<string, string> = {
	flac: "audio/flac",
	mp3: "audio/mpeg",
	mp4: "audio/mp4",
	mpeg: "audio/mpeg",
	mpga: "audio/mpeg",
	m4a: "audio/mp4",
	ogg: "audio/ogg",
	wav: "audio/wav",
	webm: "audio/webm",
};

export function audioUploadContentType(filename: string, reported: string) {
	if (AUDIO_LIMITS.VALID_MIME_TYPES.includes(reported)) return reported;
	const extension = filename.split(".").pop()?.toLowerCase() ?? "";
	return AUDIO_MIME_BY_EXTENSION[extension] ?? reported;
}
