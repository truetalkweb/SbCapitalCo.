import { useEffect, useState } from "react";
import { authenticatedFetch } from "../services/authenticatedRequest";
import { BROKER_API_URL } from "../config/terminalConfig";

const url = BROKER_API_URL + "/api/private/study";
async function request(signal, body) {
  const response = await authenticatedFetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.ok) throw Error("Study unavailable");
  return response.json();
}
export function usePrivateStudy(owner, rows, settings, open) {
  const [catalog, setCatalog] = useState(null);
  const [result, setResult] = useState(null);
  const enabled = owner && !!settings?.show;
  const discover = owner && (open || enabled);
  useEffect(() => {
    if (!discover || catalog?.name) return;
    const ctrl = new AbortController();
    request(ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setCatalog(data);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCatalog({ failed: true });
      });
    return () => ctrl.abort();
  }, [discover, catalog?.name]);
  useEffect(() => {
    if (!enabled || !rows.length) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      const bars = rows.map((b) => [
        b.time,
        b.open,
        b.high,
        b.low,
        b.close,
        b.volume ?? null,
      ]);
      request(ctrl.signal, { bars, settings })
        .then((data) => {
          if (!ctrl.signal.aborted) setResult({ rows, settings, data });
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setResult({ rows, settings, failed: true });
        });
    }, 80);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [enabled, rows, settings]);
  const current =
    enabled && result?.rows === rows && result?.settings === settings
      ? result
      : null;
  return {
    schema: owner ? catalog : null,
    data: current?.data,
    failed: current?.failed,
    enabled,
  };
}
