import "server-only";
import { db } from "@/db/client";
import { randomToken, sha256Hex } from "@/lib/crypto";

// The permanent QR members keep on their phone (Design.md §5a). Like a
// printed badge, it holds a long-lived member token in full and
// members.qr_token_hash holds only its sha256 (CLAUDE.md invariant #5).
// It has its own column so a member's phone QR and badge never replace
// each other.

// Marks a phone QR so the kiosk can tell it apart from a badge.
export const PHONE_QR_PREFIX = "b2qr:";

// Raised by issuePhoneQr's `deliver` when the QR couldn't reach the member.
export class QrNotDelivered extends Error {}

// Makes a new phone QR for the member and hands its text to `deliver`,
// which sends it to them. The new hash is saved only if delivery succeeds:
// a QR the member never received must not turn off the one they already
// have. Returns false if the member is inactive or delivery failed.
//
// Each new QR replaces the hash, so the member's previous QR stops working:
// /my-qr reset:True is how a lost or leaked QR gets turned off. The token
// can't be shown again later, since only its hash is kept.
export async function issuePhoneQr(
  memberId: string,
  deliver: (qrText: string) => Promise<void>,
): Promise<boolean> {
  try {
    return await db().begin(async (tx) => {
      const token = randomToken();
      const [member] = await tx`
        update members set qr_token_hash = ${sha256Hex(token)}
        where id = ${memberId} and active
        returning id
      `;
      if (!member) return false;
      // Inside the transaction: if this throws, the update rolls back.
      await deliver(PHONE_QR_PREFIX + token);
      return true;
    });
  } catch (e) {
    if (e instanceof QrNotDelivered) return false;
    throw e;
  }
}
