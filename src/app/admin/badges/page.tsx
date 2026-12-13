import type { Metadata } from "next";
import { Button } from "@/components/button";
import { Empty, Section } from "@/components/section";
import { listBadgeHolders } from "@/db/badges";
import { listMembers } from "@/db/members";
import { requireAdmin } from "@/lib/auth";
import { revokeBadgeAction } from "../actions";
import { AdminHeader, AdminMain, PageTitle } from "../admin-header";
import { MakeBadge } from "./make-badge";

export const metadata: Metadata = { title: "Badges" };

export default async function BadgesPage() {
  await requireAdmin();
  const [members, holders] = await Promise.all([listMembers(), listBadgeHolders()]);
  const hasBadge = new Set(holders.map((h) => h.id));
  const options = members
    .filter((m) => m.active)
    .map((m) => ({ id: m.id, name: `${m.first_name} ${m.last_name}`.trim(), hasBadge: hasBadge.has(m.id) }));

  return (
    <>
      <AdminHeader current="badges" />
      <AdminMain>
        <div className="print:hidden">
          <PageTitle title="Badges" />
        </div>

        <div className="grid gap-12 lg:grid-cols-[1fr_320px] lg:gap-14">
          {/* Only the badge itself prints; everything else on the page hides on paper. */}
          <section className="flex flex-col gap-4">
            <div className="flex max-w-[65ch] flex-col gap-1 print:hidden">
              <h2 className="font-title text-[22px] leading-tight">Make a badge</h2>
              <p className="text-sm leading-relaxed text-muted">
                A printed QR for members without a phone. It works at the kiosk until you revoke it, and the kiosk
                says the member&apos;s name out loud on every scan. The code is shown once. To reprint, make a new
                badge, which stops the old one working. A badge doesn&apos;t affect the member&apos;s phone QR from
                /my-qr.
              </p>
            </div>
            <MakeBadge members={options} />
          </section>

          <Section
            title="Badges in use"
            count={holders.length}
            className="print:hidden lg:border-l lg:border-ink lg:pl-10"
          >
            {holders.length === 0 && <Empty>Nobody has a badge.</Empty>}
            {holders.length > 0 && (
              <ul className="border-t border-ink">
                {holders.map((h) => (
                  <li key={h.id} className="border-b border-rule">
                    <form action={revokeBadgeAction} className="flex min-h-12 items-center gap-4 py-2">
                      <input type="hidden" name="memberId" value={h.id} />
                      <span className="flex-1 font-medium">
                        {h.first_name} {h.last_name}
                      </span>
                      <Button variant="danger" size="sm">
                        Revoke
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </AdminMain>
    </>
  );
}
