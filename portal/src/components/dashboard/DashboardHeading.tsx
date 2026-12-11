export function DashboardHeading({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-tide/60 pb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-mist md:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-fog">{description}</p>}
      </div>
      {children}
    </div>
  );
}
