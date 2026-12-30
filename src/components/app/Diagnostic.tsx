export function Diagnostic({ value }: { value: unknown }) {
  return <pre className="max-h-96 min-w-0 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">
    {JSON.stringify(value ?? [], null, 2)}
  </pre>
}
