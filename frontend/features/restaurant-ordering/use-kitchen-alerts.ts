"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Order = { id: string; status: string; table: { label: string } };

// Classic mechanical telephone: two short, rapidly trilled rings.
function ring(context: AudioContext) {
  const start = context.currentTime;
  for (const offset of [0, 1]) {
    const at = start + offset;
    const envelope = context.createGain();
    const tremolo = context.createOscillator();
    const depth = context.createGain();
    const pulse = context.createGain();
    pulse.gain.value = 0.65;
    tremolo.frequency.value = 24;
    depth.gain.value = 0.35;
    tremolo.connect(depth).connect(pulse.gain);
    pulse.connect(envelope).connect(context.destination);
    envelope.gain.setValueAtTime(0.001, at);
    envelope.gain.exponentialRampToValueAtTime(0.12, at + 0.025);
    envelope.gain.setValueAtTime(0.12, at + 0.57);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + 0.65);
    const tones = [660, 880].map(frequency => {
      const tone = context.createOscillator();
      tone.type = "triangle";
      tone.frequency.value = frequency;
      tone.connect(pulse);
      tone.start(at);
      tone.stop(at + 0.66);
      return tone;
    });
    tremolo.start(at);
    tremolo.stop(at + 0.66);
    tremolo.onended = () => {
      tones.forEach(tone => tone.disconnect());
      tremolo.disconnect(); depth.disconnect(); pulse.disconnect(); envelope.disconnect();
    };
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
