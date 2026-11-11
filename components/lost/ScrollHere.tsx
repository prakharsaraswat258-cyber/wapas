"use client";

import { useEffect, useRef } from "react";

/** Brings the results into view after a search (the form doesn't scroll the page). */
export function ScrollHere({ id }: { id: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [id]);
  return <span ref={ref} aria-hidden="true" className="block scroll-mt-4" />;
}
