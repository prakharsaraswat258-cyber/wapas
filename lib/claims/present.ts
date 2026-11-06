// Pure text for claims. Warm, never accusing (brand voice). The notes sent on
// a rejection or decline are written by the database (claims.decision_note),
// so the inbox and the claim page say the same thing.

/** One line for the claimant: where my claim stands. */
export function myClaimLine(claim: { status: string; follow_up_answer: string | null }, finderName: string): string {
  switch (claim.status) {
    case "pending":
      return claim.follow_up_answer ? `Answered. Waiting for ${finderName} to decide.` : `Waiting for ${finderName} to decide.`;
    case "follow_up_asked":
      return `${finderName} asked you one more question.`;
    case "approved":
      return `${finderName} says it's yours.`;
    case "rejected":
      return "Not a match this time.";
    case "declined":
      return "This claim has ended.";
    case "withdrawn":
      return "You withdrew this claim.";
    case "lapsed":
      return "This claim timed out.";
    default:
      return "Claim";
  }
}

/** A short label on the finder's claim card. */
export function finderClaimLabel(claim: { status: string; follow_up_question: string | null; follow_up_answer: string | null }): string {
  switch (claim.status) {
    case "pending":
      return claim.follow_up_answer ? "Answered your follow-up" : "Waiting for you";
    case "follow_up_asked":
      return "Waiting for their answer";
    case "approved":
      return "You said it's theirs";
    case "rejected":
      return "You said it's not theirs";
    case "declined":
      return "Ended";
    case "withdrawn":
      return "Withdrawn";
    case "lapsed":
      return "Timed out";
    default:
      return "";
  }
}

/** "Sent. We'll tell you when Asha decides." */
export function sentLine(finderName: string): string {
  return `Sent. We'll tell you when ${finderName} decides.`;
}

/** Rule C2 message. The date is already formatted for Kolkata. */
export function claimLimitLine(untilText: string): string {
  return `You've reached the claim limit for now. You can claim again on ${untilText}.`;
}
