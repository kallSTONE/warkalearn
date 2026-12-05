"use client"

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useRouteLoading } from '@/components/route-loading-provider'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useToast } from '@/hooks/use-toast'
import { useParams } from 'next/navigation'
import { ConfirmCourseDeleteDialog } from '@/components/admin/confirm-course-delete-dialog'

type Lesson = { id: number; title: string; description?: string | null; estimated_time?: number | null; topics?: any }
type Note = { id: string; content: string; status: string; created_at: string; reviewer_id?: string | null; addressed?: boolean | null }

export default function CourseDetailPage() {
    const params = useParams() as { id: string }
    const id = Number(params?.id)
    const [course, setCourse] = useState<any>(null)
    const [lessons, setLessons] = useState<Lesson[]>([])
    const [loading, setLoading] = useState(false)
    const [reviewNotes, setReviewNotes] = useState<Note[]>([])
    const [currentLessonsPage, setCurrentLessonsPage] = useState(1)
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
    const { toast } = useToast()
    const router = useRouter()
    const { startLoading } = useRouteLoading()
    const lessonsPerPage = 10

    useEffect(() => {
        if (!id) return
        const load = async () => {
            setLoading(true)
            try {
                const res = await fetch(`/api/admin/courses/${id}`, { cache: 'no-store' })
                const data = await res.json()
                if (!res.ok) {
                    toast({ title: 'Error', description: data?.error || 'Failed to load course' })
                    setLoading(false)
                    return
                }
                setCourse(data.course)
                setLessons(data.lessons || [])
                setReviewNotes(data.reviewNotes || [])
            } catch (err: any) {
                toast({ title: 'Error', description: err.message })
            } finally {
                setLoading(false)
            }
        }

        load()
    }, [id])

    const totalLessonPages = Math.max(1, Math.ceil(lessons.length / lessonsPerPage))

    const paginatedLessons = useMemo(() => {
        const start = (currentLessonsPage - 1) * lessonsPerPage
        return lessons.slice(start, start + lessonsPerPage)
    }, [currentLessonsPage, lessons])

    useEffect(() => {
        if (currentLessonsPage > totalLessonPages) {
            setCurrentLessonsPage(totalLessonPages)
        }
    }, [currentLessonsPage, totalLessonPages])

    if (!course) {
        return (
            <div className="p-4 md:p-8">
                <Card className="bg-card max-w-4xl mx-auto shadow-sm">
                        <CardContent className="pt-6">
                        <p>Loading...</p>
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <div className="p-4 md:p-8">
            <Card className="max-w-4xl mx-auto bg-card shadow-sm">
                <CardHeader className="pb-3">
                    <CardTitle className="text-xl md:text-2xl">{course.title}</CardTitle>
                    <CardDescription>{course.category} — {course.level}</CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                    {reviewNotes.length > 0 && (
                        <div className="mb-6">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Reviewer feedback</p>
                                    <div className="text-sm text-muted-foreground">{reviewNotes.length} note{reviewNotes.length === 1 ? '' : 's'}</div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-100">
                                        {reviewNotes.filter(n => n.addressed || n.status === 'resolved').length} addressed
                                    </Badge>
                                    <Badge variant="secondary" className="bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
                                        {reviewNotes.filter(n => !(n.addressed || n.status === 'resolved')).length} open
                                    </Badge>
                                </div>
                            </div>

                            <Card className="border-muted shadow-sm">
                                <CardContent className="p-0">
                                    <ScrollArea className="max-h-64">
                                        <div className="divide-y divide-border">
                                            {reviewNotes.map((n) => {
                                                const isAddressed = n.addressed || n.status === 'resolved'
                                                const statusTone = isAddressed
                                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-100'
                                                    : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'
                                                const initial = n.reviewer_id ? n.reviewer_id.slice(0, 2).toUpperCase() : 'RV'
                                                return (
                                                    <div key={n.id} className="flex gap-3 p-3">
                                                        <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-semibold">
                                                            {initial}
                                                        </div>
                                                        <div className="flex-1 space-y-1">
                                                            <div className="flex items-center gap-2">
                                                                <Badge variant="secondary" className={statusTone}>{isAddressed ? 'addressed' : 'open'}</Badge>
                                                                <span className="text-xs text-muted-foreground">
                                                                    {new Date(n.created_at).toLocaleString()}
                                                                </span>
                                                            </div>
                                                            <p className="text-sm leading-relaxed text-foreground">{n.content}</p>
                                                            <div className="flex gap-2 pt-1">
                                                                <Button
                                                                    size="sm"
                                                                    variant={isAddressed ? 'outline' : 'secondary'}
                                                                    className="h-8 px-3"
                                                                    onClick={async () => {
                                                                        const next = !isAddressed
                                                                        try {
                                                                            const res = await fetch(`/api/admin/courses/${id}`, {
                                                                                method: 'PATCH',
                                                                                headers: { 'Content-Type': 'application/json' },
                                                                                body: JSON.stringify({ noteId: n.id, addressed: next }),
                                                                            })
                                                                            if (!res.ok) {
                                                                                toast({ title: 'Update failed', description: 'Failed to update note' })
                                                                            } else {
                                                                                setReviewNotes((prev) => prev.map((x) => x.id === n.id ? { ...x, addressed: next, status: next ? 'resolved' : 'open' } : x))
                                                                            }
                                                                        } catch (e: any) {
                                                                            toast({ title: 'Update failed', description: e.message })
                                                                        }
                                                                    }}
                                                                >
                                                                    {isAddressed ? 'Mark open' : 'Mark addressed'}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </ScrollArea>
                                </CardContent>
                            </Card>
                        </div>
                    )}

                    <div className="mb-4">
                        <p className="text-muted-foreground">{course.description}</p>
                    </div>

                    <div className="space-y-4">
                        <h3 className="text-lg font-semibold">Lessons</h3>
                        {lessons.length === 0 && <p className="text-muted-foreground">No lessons yet.</p>}
                        {paginatedLessons.map((l) => (
                            <div key={l.id} className="rounded-2xl border border-border/70 p-3 shadow-sm">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                    <div>
                                        <div className="font-medium">{l.title}</div>
                                        <div className="text-sm text-muted-foreground">{l.estimated_time ?? '—'} minutes</div>
                                    </div>
                                    <div>
                                        {l.topics?.video && (
                                            <a className="text-primary underline" href={l.topics.video} target="_blank" rel="noreferrer">Watch</a>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                        {totalLessonPages > 1 && (
                            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="px-3"
                                    onClick={() => setCurrentLessonsPage((prev) => Math.max(1, prev - 1))}
                                    disabled={currentLessonsPage === 1}
                                >
                                    &lt;&lt;
                                </Button>
                                {Array.from({ length: totalLessonPages }, (_, index) => {
                                    const page = index + 1
                                    return (
                                        <Button
                                            key={`lesson-page-${page}`}
                                            size="sm"
                                            variant={currentLessonsPage === page ? 'default' : 'outline'}
                                            className="min-w-10 px-3"
                                            onClick={() => setCurrentLessonsPage(page)}
                                        >
                                            {page}
                                        </Button>
                                    )
                                })}
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="px-3"
                                    onClick={() => setCurrentLessonsPage((prev) => Math.min(totalLessonPages, prev + 1))}
                                    disabled={currentLessonsPage === totalLessonPages}
                                >
                                    &gt;&gt;
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="mt-6 flex flex-col sm:flex-row gap-2">
                        <Button
                            variant="ghost"
                            onClick={() => {
                                startLoading()
                                router.back()
                            }}
                        >
                            Back
                        </Button>
                        <Button
                            onClick={() => {
                                startLoading()
                                router.push(`/admin/courses/${id}/edit`)
                            }}
                        >
                            Edit Course
                        </Button>
                        <Button
                            onClick={() => {
                                startLoading()
                                router.push(`/learn/course/${course.slug}/lesson/1`)
                            }}
                        >
                            View More
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={() => setDeleteDialogOpen(true)}
                        >
                            Delete Course
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <ConfirmCourseDeleteDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                course={course ? { id: Number(course.id ?? id), title: String(course.title ?? '') } : null}
                onDeleted={() => {
                    startLoading()
                    router.push('/admin/courses')
                }}
            />
        </div>
    )
}
