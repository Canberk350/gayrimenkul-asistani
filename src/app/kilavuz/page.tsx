import { readFileSync } from "node:fs";
import path from "node:path";
import { GuideView } from "./guide-view";

export const dynamic = "force-dynamic";

// The one-page user guide (docs/kullanim-kilavuzu.md), shown inside the app.
export default function GuidePage() {
  const text = readFileSync(path.join(process.cwd(), "docs", "kullanim-kilavuzu.md"), "utf8");
  return <GuideView text={text.replace(/^# .*\r?\n/, "")} />;
}
