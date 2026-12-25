import { UserError } from "../../../lib/chat";
import { respond, sessionParam } from "../../../lib/api";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { UPLOAD_TOO_BIG_TEXT } from "../../../lib/messages-tr";
import { loadOffice } from "../../../lib/office";
import { saveUpload } from "../../../lib/uploads";

export const dynamic = "force-dynamic";

// The + button and drag-and-drop. Files go to the app's own folder, never into emlak-ofisim.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  return respond("api.uploads.failed", async () => {
    const form = await request.formData();
    const session = sessionParam(form.get("session"));
    if (!session) throw new UserError("Sohbet bulunamadı. Sayfayı yenileyip tekrar deneyin.");
    const max = loadOffice().uploadMaxBytes;
    const files = form.getAll("file").filter((f): f is File => f instanceof File);
    if (files.some((f) => f.size > max)) throw new UserError(UPLOAD_TOO_BIG_TEXT);
    const saved = [];
    for (const file of files) {
      const { id, name, size } = saveUpload(session, file.name, new Uint8Array(await file.arrayBuffer()));
      saved.push({ id, name, size });
    }
    return { files: saved };
  });
}
