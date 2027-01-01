// The hosting proxy can return an empty body or an HTML error page.
export async function readApiResponse(response: Response) {
  const data = await response.json().catch(() => null);
  const object =
    data !== null && typeof data === "object" && !Array.isArray(data);
  if (!response.ok) {
    if (object && typeof data.error === "string" && data.error.trim())
      throw Error(data.error);
    if (response.status >= 500)
      throw Error(
        "SkillBoost is temporarily unavailable (HTTP " +
          response.status +
          "). Please retry later.",
      );
    throw Error("Request failed (HTTP " + response.status + "). Please retry.");
  }
  if (!object)
    throw Error("The server returned an invalid response. Please retry.");
  return data;
}
