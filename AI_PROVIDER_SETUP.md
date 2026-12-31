# Optional summaries

All core workflows run with no provider credentials. Local fallback returns up to two sentences of the input, capped at 500 characters. It is labeled Local excerpt.

1. Check current model availability, cost controls, allowed age range, geographic availability and retention terms directly with the provider. No model or free allowance has been validated for this deployment. Do not enable access unless eligibility and a hard spend limit can be enforced.
2. Set one server secret, GROQ_KEY, GEMINI_KEY or OPENROUTER_KEY. Set APPROVED_FREE_MODELS to a comma-separated mapping such as groq=VERIFIED_MODEL,gemini=VERIFIED_MODEL,openrouter=VERIFIED_MODEL:free. Replace the placeholders. Never put credentials in browser code.
3. Restart and enable only the selected provider in Admin. In the composer choose Summarize and confirm before sending text. Review the proposed addition before saving. Images and account details are excluded.
4. Limit is five calls per user per rolling day and 50 globally per UTC day. Timeouts, missing configuration and quotas return the local excerpt. OpenRouter requires the free suffix. The other adapters rely on operator approval. Disable the flag and remove credentials to stop access.

There is no automated billing verification or age gate. No live provider was contacted during development. Cloudflare, custom endpoints, Ollama, generated interviews and automated rubric grading remain outstanding.

Level-based explanations also use the selected external provider. Review the text before confirming transmission. Local passage matching, keyword quizzes and resume skill matching work without a provider.
