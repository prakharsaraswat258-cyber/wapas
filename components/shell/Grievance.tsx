import { connection } from "next/server";

/** The date the Terms, Privacy and Safety pages were last changed. */
export const LEGAL_LAST_UPDATED = "12 November 2026";

export function LastUpdated() {
  return <p className="text-small text-stone">Last updated: {LEGAL_LAST_UPDATED}</p>;
}

/**
 * The grievance officer (IT Rules 2021, CHECK C2). Read at request time, so
 * changing GRIEVANCE_NAME / GRIEVANCE_EMAIL on the host needs no rebuild.
 */
export async function GrievanceOfficer() {
  await connection();
  const name = process.env.GRIEVANCE_NAME?.trim() || "The founder";
  const email = process.env.GRIEVANCE_EMAIL?.trim();
  const address = process.env.GRIEVANCE_ADDRESS?.trim() || "Phagwara, Punjab";
  return (
    <div className="rounded-card border border-line bg-white px-4 py-3">
      <p className="font-bold text-ink">Grievance officer: {name}</p>
      {email && (
        <p>
          Email:{" "}
          <a href={`mailto:${email}`} className="break-all font-bold text-teal underline underline-offset-4">
            {email}
          </a>
        </p>
      )}
      <p>{address}</p>
    </div>
  );
}
