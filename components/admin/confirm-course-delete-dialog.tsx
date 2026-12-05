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
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface ConfirmCourseDeleteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  course: { id: number; title: string } | null
  onDeleted?: (courseId: number) => void
}

/**
 * Confirmation modal requiring exact course title and admin delete password
 * before permanently deleting a course.
 */
export function ConfirmCourseDeleteDialog({
  open,
  onOpenChange,
  course,
  onDeleted,
}: ConfirmCourseDeleteDialogProps) {
  const { toast } = useToast()
  const [enteredCourseName, setEnteredCourseName] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) {
      setEnteredCourseName('')
      setAdminPassword('')
    }
  }, [open])

  const handleConfirmDelete = async () => {
    if (!course) return
    setSubmitting(true)
    try {
      const res = await fetch('/api/admin/courses/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          enteredCourseName,
          password: adminPassword,
        }),
      })

      const payload = await res.json().catch(() => ({}))
      if (!res.ok || payload?.ok === false) {
        const reason = payload?.reason
        const message =
          reason === 'invalid-password'
            ? 'Invalid admin password.'
            : reason === 'name-mismatch'
              ? 'Course name does not match exactly.'
              : reason === 'not-found'
                ? 'Course not found.'
                : payload?.error || 'Failed to delete course.'
        toast({ title: 'Delete blocked', description: message, variant: 'destructive' })
        return
      }

      toast({ title: 'Deleted', description: 'Course removed permanently.' })
      onOpenChange(false)
      onDeleted?.(course.id)
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Unexpected error while deleting course.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!submitting) onOpenChange(nextOpen)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirm course deletion</AlertDialogTitle>
          <AlertDialogDescription>
            This action is permanent and removes all lessons, media, and enrollments for this course. Enter the exact course name and admin delete password to proceed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="delete-course-name">Type the course name exactly</Label>
            <Input
              id="delete-course-name"
              placeholder={course?.title || 'Course name'}
              value={enteredCourseName}
              onChange={(e) => setEnteredCourseName(e.target.value)}
              disabled={submitting}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="delete-admin-password">Admin delete password</Label>
            <Input
              id="delete-admin-password"
              type="password"
              placeholder="Enter admin password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              disabled={submitting}
            />
          </div>
          {course ? (
            <p className="text-xs text-muted-foreground">
              Target course: <span className="font-medium text-foreground">{course.title}</span>
            </p>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault()
              void handleConfirmDelete()
            }}
            disabled={submitting || !enteredCourseName.trim() || !adminPassword}
            className={cn(buttonVariants({ variant: 'destructive' }))}
          >
            {submitting ? 'Deleting...' : 'Delete Permanently'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
