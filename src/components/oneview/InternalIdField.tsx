import { Hash } from 'lucide-react'
import { FormField, fieldClass } from '@/components/forms/FormField'

export function InternalIdField({
  label,
  value,
  onChange,
}: {
  label: 'Student ID' | 'Tutor ID'
  value: string
  onChange: (value: string) => void
}) {
  return (
    <FormField label={label} icon={Hash}>
      <input
        required
        maxLength={40}
        className={fieldClass(true)}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
  )
}
