import { useEffect, useRef, useState } from "react";

export function useImageRotation<T extends HTMLElement>(playing: boolean, count: number) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const frameRef = useRef<T>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.1 });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const updateVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  useEffect(() => {
    if (!playing || !visible || !pageVisible || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), 10_000);
    return () => window.clearInterval(timer);
  }, [playing, visible, pageVisible, count]);

  return { frameRef, index: index % count };
}
