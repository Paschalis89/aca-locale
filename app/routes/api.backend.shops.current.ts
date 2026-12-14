import type {
  LoaderFunctionArgs, ActionFunctionArgs,
} from "react-router";

export async function loader({
  request,
}: LoaderFunctionArgs) {
  const authorization =
    request.headers.get("authorization");

  if (!authorization) {
    return Response.json(
      {
        message:
          "Missing Shopify ID token.",
      },
      {
        status: 401,
      },
    );
  }

  const backendUrl =
    process.env.ACA_LOCALE_BACKEND_URL ??
    "http://127.0.0.1:3001";

  try {
    const response =
      await fetch(
        `${backendUrl}/api/v1/shops/current`,
        {
          headers: {
            Authorization:
              authorization,

            Accept:
              "application/json",
          },
        },
      );

    const body =
      await response.text();

    return new Response(
      body,
      {
        status:
          response.status,

        headers: {
          "Content-Type":
            response.headers.get(
              "content-type",
            ) ??
            "application/json",
        },
      },
    );
  } catch (error) {
    console.error(
      "[ACA Locale] Backend proxy error:",
      error,
    );

    return Response.json(
      {
        message:
          "ACA Locale backend is unavailable.",
      },
      {
        status: 502,
      },
    );
  }
}
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'PATCH') return Response.json({ message: 'Method not allowed.' }, { status: 405 });
  const authorization = request.headers.get('authorization');
  if (!authorization) return Response.json({ message: 'Missing Shopify ID token.' }, { status: 401 });
  try {
    const response = await fetch(`${process.env.ACA_LOCALE_BACKEND_URL ?? 'http://127.0.0.1:3001'}/api/v1/shops/current`, {
      method: 'PATCH', headers: { Authorization: authorization, 'Content-Type': 'application/json' }, body: await request.text(),
    });
    return new Response(await response.text(), { status: response.status, headers: { 'Content-Type': response.headers.get('content-type') ?? 'application/json' } });
  } catch {
    return Response.json({ message: 'Shop settings service unavailable.' }, { status: 502 });
  }
}
