// Порт: що застосунку треба знати про стан сховища, без знання, яке воно.
export type ProbeResult = { ok: true } | { ok: false; reason: string };

export interface HealthProbe {
  check(): ProbeResult;
}
