'use client'

import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { inputCls } from '@/components/settings/ui'

type PasswordInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { id: string }

// A password field with a show/hide toggle. Hidden by default; the toggle doesn't submit the form.
export function PasswordInput({ className, id, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false)
  const label = visible ? 'Hide password' : 'Show password'

  return (
    <div className="relative">
      <input {...props} id={id} type={visible ? 'text' : 'password'} className={cn(inputCls, className, 'pr-10')} />
      <button
        type="button"
        onClick={() => setVisible(v => !v)}
        disabled={props.disabled}
        aria-label={label}
        aria-pressed={visible}
        aria-controls={id}
        title={label}
        className="absolute inset-y-0 right-0 flex items-center px-3 rounded-r-md text-gray-400 hover:text-gray-600
                   focus:outline-none focus-visible:text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {visible ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
      </button>
    </div>
  )
}
