import { respond } from "../../../lib/api";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { listActiveListings, listCustomers, loadOffice, officeExists } from "../../../lib/office";

export const dynamic = "force-dynamic";

// The office folder as the screens need it: where it is, whether it is there, its customers.
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.office.failed", () => {
    const office = loadOffice();
    const exists = officeExists(office);
    return { root: office.root, exists, customersDir: office.customersDir, customers: exists ? listCustomers(office) : [], listings: exists ? listActiveListings(office) : [] };
  });
}
