const fetchOriginal = globalThis.fetch;
const transcript = "The blue lantern is by the window.";
const summary = {
	contentType: "general",
	summary: "The speaker describes the location of a blue lantern.",
	sections: [{ key: "keyPoints", label: "Key Points", items: [transcript] }],
};

globalThis.fetch = async (input, options) => {
	const url = new URL(input instanceof Request ? input.url : input);
	if (url.href === "https://api.groq.com/openai/v1/audio/transcriptions") {
		const audioUrl = options?.body?.get("url");
		if (
			typeof audioUrl !== "string" ||
			new URL(audioUrl).origin !== new URL(process.env.S3_ENDPOINT).origin
		) {
			return Response.json(
				{ error: "Expected local S3 audio URL" },
				{ status: 400 },
			);
		}
		const audio = await fetchOriginal(audioUrl);
		if (!audio.ok || (await audio.arrayBuffer()).byteLength === 0) {
			return Response.json(
				{ error: "Could not read signed audio" },
				{ status: 400 },
			);
		}
		return Response.json({ text: transcript });
	}

	if (url.href === "https://api.tokenfactory.nebius.com/v1/chat/completions") {
		const request =
			input instanceof Request ? input : new Request(input, options);
		const payload = await request.json();
		if (
			payload.model !== "openai/gpt-oss-120b" ||
			payload.response_format?.type !== "json_schema" ||
			!payload.messages?.some(({ content }) => content?.includes(transcript))
		) {
			return Response.json(
				{ error: "Unexpected summary request" },
				{ status: 400 },
			);
		}
		return Response.json({
			choices: [{ message: { content: JSON.stringify(summary) } }],
		});
	}

	return fetchOriginal(input, options);
};
