// Runs once when the server starts (Next.js instrumentation hook): starts the daily backup.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ startBackupSchedule }, { getDb }, { loadAppSettings }] = await Promise.all([
    import("./lib/backup"), import("./lib/db"), import("./lib/app-config"),
  ]);
  startBackupSchedule(getDb, loadAppSettings().backups.keepDaily);
}
