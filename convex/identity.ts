import { ConvexError } from "convex/values";

type Email = { id: string; email_address: string; verification?: { status: string } };
export async function verifiedEmails(subject: string) {
  const key = process.env.CLERK_SECRET_KEY;
  if (!key) throw new ConvexError("Clerk indisponible.");
  const response = await fetch("https://api.clerk.com/v1/users/" + encodeURIComponent(subject), {
    headers: { Authorization: "Bearer " + key },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new ConvexError("Compte indisponible.");
  const user = (await response.json()) as {
    id: string;
    primary_email_address_id: string;
    email_addresses: Email[];
  };
  if (user.id !== subject) throw new ConvexError("Compte invalide.");
  return user.email_addresses
    .filter((e) => e.verification?.status === "verified")
    .sort(
      (a, b) =>
        Number(b.id === user.primary_email_address_id) - Number(a.id === user.primary_email_address_id),
    )
    .map((e) => e.email_address);
}
