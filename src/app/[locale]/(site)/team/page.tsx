import { redirect } from "next/navigation";

/** Our Team lives on the About page (Harekar, Dec 2026); this address takes you there. */
export default async function TeamPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/about#team`);
}
