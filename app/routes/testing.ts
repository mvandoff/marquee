// How the route tests call a loader or an action: directly, with a Request, the way the server
// does, and with whatever it answered read into one shape. Only tests import this.

type Asked = {
  /** The route's params, as its address gives them. */
  params: Record<string, string>;
  /** Fields to post. Without them the request is a GET. */
  form?: Record<string, string>;
  /** The Cookie header the browser would send. */
  cookie?: string;
  /** Any other headers the request comes with. */
  headers?: Record<string, string>;
  /** Made over HTTPS, as the server has a request that came through the proxy in front of it. */
  https?: boolean;
};

export type Answer = {
  status: number;
  /** Where a redirect leads. */
  location: string | null;
  /** The cookies it sets, each as its Set-Cookie value. */
  cookies: string[];
  /** What a loader or action returned, or the body of what it threw. */
  data: any;
};

/**
 * Calls a loader or action at `path` and answers with what it returned or threw: a redirect, a
 * `data()` with its status, or plain data, which is a 200.
 */
export async function call(
  handler: (args: never) => unknown,
  path: string,
  { params, form, cookie, headers: extra, https }: Asked,
): Promise<Answer> {
  const headers = new Headers({ ...extra, ...(cookie ? { Cookie: cookie } : undefined) });
  const request = new Request(`${https ? "https" : "http"}://localhost${path}`, form ? { method: "POST", body: new URLSearchParams(form), headers } : { headers });

  let result: unknown;
  try {
    result = await handler({ params, request, context: {} } as never);
  } catch (thrown) {
    if (thrown instanceof Error) throw thrown;
    result = thrown;
  }

  if (result instanceof Response) {
    return { status: result.status, location: result.headers.get("Location"), cookies: result.headers.getSetCookie(), data: null };
  }
  if (result && typeof result === "object" && "type" in result && result.type === "DataWithResponseInit") {
    const { data, init } = result as unknown as { data: unknown; init: ResponseInit | null };
    return { status: init?.status ?? 200, location: null, cookies: new Headers(init?.headers).getSetCookie(), data };
  }
  return { status: 200, location: null, cookies: [], data: result };
}

/** The cookies an answer set, as the Cookie header the browser would send back. */
export function cookiesFrom(answer: Answer): string {
  return answer.cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}
