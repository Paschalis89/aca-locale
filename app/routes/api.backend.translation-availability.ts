import type { LoaderFunctionArgs } from "react-router";

export async function loader({ request }: LoaderFunctionArgs) {
  const authorization = request.headers.get("authorization");
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  };
  if (!authorization) return Response.json({}, { status: 401, headers });
  const base = process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";
  try {
    const response = await fetch(
      base +
        "/api/v1/translations/jobs/fields/availability" +
        new URL(request.url).search,
      { headers: { authorization }, signal: request.signal },
    );
    return new Response(await response.text(), {
      status: response.status,
      headers,
    });
  } catch {
    return Response.json({}, { status: 502, headers });
  }
}
