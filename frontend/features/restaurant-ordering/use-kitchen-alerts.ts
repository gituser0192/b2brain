"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Order = { id: string; status: string; table: { label: string } };

// A short, locally generated chime; no audio download or external service.
function ring(context: AudioContext) {
  const start = context.currentTime;
  for (const [offset, frequency] of [[0, 784], [0.16, 1047]]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.12, start + offset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.32);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(start + offset);
    oscillator.stop(start + offset + 0.33);
  }
}

export function useKitchenAlerts(orders: Order[], loaded: boolean) {
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const enabled = useRef(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundError, setSoundError] = useState("");
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [alert, setAlert] = useState("");

  const toggleSound = useCallback(async () => {
    if (enabled.current) {
      enabled.current = false;
      setSoundEnabled(false);
      return;
    }
    try {
      if (!window.AudioContext) throw new Error("Audio unavailable");
      const context = audio.current ?? new AudioContext();
      audio.current = context;
      await context.resume();
      if (context.state !== "running") throw new Error("Audio blocked");
      ring(context);
      enabled.current = true;
      setSoundEnabled(true);
      setSoundError("");
    } catch {
      setSoundError("Sound is blocked or unavailable. Check your browser sound permissions and try again.");
    }
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (!seen.current) {
      seen.current = new Set(orders.map(order => order.id));
      return;
    }
    const incoming = orders.filter(order => !seen.current!.has(order.id) && order.status === "CONFIRMED");
    for (const order of orders) seen.current.add(order.id);
    if (!incoming.length) return;
    setNewIds(previous => new Set([...previous, ...incoming.map(order => order.id)]));
    setAlert(incoming.length === 1 ? `New order · ${incoming[0].table.label}` : `${incoming.length} new kitchen orders`);
    if (enabled.current && audio.current) {
      const context = audio.current;
      void context.resume().then(() => { if (enabled.current && context.state === "running") ring(context); }).catch(() => {
        enabled.current = false;
        setSoundEnabled(false);
        setSoundError("Sound was blocked. Enable sound again to retry.");
      });
    }
  }, [orders, loaded]);

  useEffect(() => {
    if (!alert) return;
    const timer = window.setTimeout(() => { setAlert(""); setNewIds(new Set()); }, 30_000);
    return () => window.clearTimeout(timer);
  }, [alert, newIds]);

  useEffect(() => () => { void audio.current?.close().catch(() => {}); audio.current = null; }, []);

  const dismiss = () => { setAlert(""); setNewIds(new Set()); };
  return { soundEnabled, soundError, toggleSound, newIds, alert, dismiss };
}
