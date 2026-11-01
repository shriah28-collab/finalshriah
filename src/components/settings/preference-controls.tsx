import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

export function PreferenceSelect({ label, value, options, onChange, disabled = false }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; disabled?: boolean }) {
  const id = `preference-${label.replace(/\W/g, '-').toLowerCase()}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Select value={value} onValueChange={onChange} disabled={disabled}><SelectTrigger id={id} className="w-full rounded-md"><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}
export function PreferenceSwitch({ label, detail, checked, onChange, disabled = false }: { label: string; detail?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const id = `preference-${label.replace(/\W/g, '-').toLowerCase()}`;
  return <div className="flex items-center justify-between gap-4 border-b border-border py-4 last:border-0"><div className="min-w-0"><Label htmlFor={id} className="leading-normal">{label}</Label>{detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}</div><Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} /></div>;
}