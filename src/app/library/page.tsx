"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useApp } from "@/lib/app";
import { PageHeader } from "@/components/AppShell";
import { ExerciseLibrary } from "@/components/ExerciseLibrary";
import { Card } from "@/components/ui";

export default function LibraryPage() {
  const { t } = useApp();
  return (
    <>
      <Link href="/workout" className="mb-2 inline-flex h-11 items-center gap-1 text-[15px] font-semibold text-accent-text">
        <ChevronLeft className="h-4 w-4" aria-hidden />{t("nav.workout")}
      </Link>
      <PageHeader title={t("lib.title")} />
      <Card><ExerciseLibrary /></Card>
    </>
  );
}
