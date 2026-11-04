// Shared rules for the first-sign-in step (rules S2, P1). Used by the sheet
// and by the server actions, which check again.

export const FIRST_NAME_MAX = 30;

export type ProfileState = {
  first_name: string | null;
  age_ok_at: string | null;
  status: string;
};

/** A profile is finished once the user has given a first name and ticked the age box. */
export function isProfileComplete(profile: Pick<ProfileState, "first_name" | "age_ok_at"> | null): boolean {
  return Boolean(profile?.first_name && profile.age_ok_at);
}

/** Returns the cleaned name, or an error message for the form. */
export function checkFirstName(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const value = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!value) return { ok: false, error: "Add your first name." };
  if (value.length > FIRST_NAME_MAX) return { ok: false, error: `Keep it to ${FIRST_NAME_MAX} letters or fewer.` };
  return { ok: true, value };
}
