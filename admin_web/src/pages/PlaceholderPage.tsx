// Khung tạm cho các trang sẽ làm ở Phase 2-5.
export default function PlaceholderPage({ phase }: { phase: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-card-soft">
      <p className="text-[15px] font-bold text-foreground">Sắp có</p>
      <p className="mt-1 text-sm text-muted-foreground">Trang này được xây ở {phase}.</p>
    </div>
  )
}
