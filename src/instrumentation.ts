import type { Instrumentation } from "next";

/**
 * Writes every unhandled server error as one JSON line to the container's log, so the host's log view
 * (or a log collector) can search and alert on it. Only the error and where it happened are logged:
 * never request bodies, cookies or headers.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const err = error as Error & { digest?: string };
  console.error(
    JSON.stringify({
      level: "error",
      event: "request_error",
      message: err.message,
      digest: err.digest,
      stack: err.stack,
      method: request.method,
      path: request.path.split("?")[0],
      route: context.routePath,
      routeType: context.routeType,
    }),
  );
};
