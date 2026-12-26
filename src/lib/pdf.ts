import { UserError } from "./chat";
import { log } from "./log";

/** Prints a page of our own with the Chrome (or Edge) already on the computer. It has no network and runs no scripts. */
export async function htmlToPdf(html: string): Promise<Uint8Array<ArrayBuffer>> {
  const { chromium } = await import("playwright-core");
  for (const channel of ["chrome", "msedge"]) {
    let browser;
    try {
      browser = await chromium.launch({ channel, headless: true, chromiumSandbox: true, timeout: 20_000 });
    } catch (error) {
      log("warn", "pdf.browser_failed", { channel, error: String(error).slice(0, 300) });
      continue;
    }
    try {
      const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
      const page = await context.newPage();
      await page.setContent(html, { timeout: 10_000 });
      return new Uint8Array(await page.pdf({ format: "A4", printBackground: true, margin: { top: "16mm", bottom: "16mm", left: "14mm", right: "14mm" } }));
    } finally {
      await browser.close();
    }
  }
  throw new UserError("PDF hazırlanamadı. Bu bilgisayarda Google Chrome ya da Edge açılamadı.");
}
