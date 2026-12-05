'use client'

import { useEffect, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

interface ConfirmActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  warningText?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'destructive' | 'default'
  loading?: boolean
  requiredText?: string
  requiredTextLabel?: string
  requiredTextPlaceholder?: string
  onConfirm: () => Promise<void> | void
}

/**
 * Reusable confirmation modal for irreversible or high-risk admin actions.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  warningText,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'destructive',
  loading = false,
  requiredText,
  requiredTextLabel,
  requiredTextPlaceholder,
  onConfirm,
}: ConfirmActionDialogProps) {
  const [typedText, setTypedText] = useState('')

  useEffect(() => {
    if (!open) {
      setTypedText('')
    }
  }, [open])

  const requiresMatch = Boolean(requiredText && requiredText.trim().length > 0)
  const isMatched = !requiresMatch || typedText.trim() === requiredText!.trim()

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!loading) onOpenChange(nextOpen)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        {warningText ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {warningText}
          </div>
        ) : null}

        {requiresMatch ? (
          <div className="space-y-2 py-1">
            <Label htmlFor="confirm-required-text">
              {requiredTextLabel || `Type "${requiredText}" to confirm`}
            </Label>
            <Input
              id="confirm-required-text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requiredTextPlaceholder || requiredText}
              disabled={loading}
            />
          </div>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            disabled={loading || !isMatched}
            onClick={(e) => {
              e.preventDefault()
              void onConfirm()
            }}
            className={cn(
              variant === 'destructive' && buttonVariants({ variant: 'destructive' })
            )}
          >
            {loading ? 'Processing...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
