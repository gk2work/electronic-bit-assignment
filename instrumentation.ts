export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    (process.env.EB_AUTO_SYNC !== "1" && process.env.WA_MODE !== "live") ||
    process.env.EB_SYNTHETIC === "1" ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  const { scheduled } = await import("./lib/source");
  const { followups } = await import("./lib/whatsapp");
  const tick = () =>
    Promise.all([
      process.env.WA_MODE === "live" ? followups() : undefined,
      scheduled(),
    ]).catch(() => console.error("Weekly import failed. Check local storage."));
  void tick();
  setInterval(tick, 60000).unref();
}
