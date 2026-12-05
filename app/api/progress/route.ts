import { NextResponse } from 'next/server'
import { db, ensureSchemaSynced } from '@/db'
import { courseEnrollments, courseProgress, courses } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { authenticateRequest } from '@/lib/server/api-auth'
import { markCourseCompleted, markCourseIncomplete } from '@/lib/programProgress'
import { recordLessonCompletionAndSyncProgress } from '@/lib/course-progress'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        await ensureSchemaSynced()
        const authResult = await authenticateRequest(request)
        if (!authResult.ok) {
            return authResult.response
        }

        const { searchParams } = new URL(request.url)
        const courseIdParam = searchParams.get('courseId')
        const enrollmentIdParam = searchParams.get('enrollmentId')

        const userId = authResult.context.userId

        let targetEnrollmentId: string | null = null

        if (enrollmentIdParam) {
            targetEnrollmentId = enrollmentIdParam
        } else if (courseIdParam) {
            const enrollment = await db.query.courseEnrollments.findFirst({
                where: and(
                    eq(courseEnrollments.userId, userId),
                    eq(courseEnrollments.courseId, Number(courseIdParam))
                ),
                columns: { id: true },
            })
            if (enrollment) {
                targetEnrollmentId = enrollment.id
            }
        }

        if (!targetEnrollmentId) {
            return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 })
        }

        const progress = await db.query.courseProgress.findFirst({
            where: eq(courseProgress.enrollmentId, targetEnrollmentId),
        })

        return NextResponse.json({
            enrollmentId: targetEnrollmentId,
            progress: progress?.progressPercentage ?? 0,
            completed: progress?.completed ?? false,
            lastAccessed: progress?.lastAccessed ?? null,
            completedAt: progress?.completedAt ?? null,
        })
    } catch (err: any) {
        console.error('Fetch progress error:', err)
        return NextResponse.json(
            { error: err?.message || 'Failed to fetch progress' },
            { status: 500 }
        )
    }
}

export async function POST(request: Request) {
    try {
        await ensureSchemaSynced()
        const authResult = await authenticateRequest(request)
        if (!authResult.ok) {
            return authResult.response
        }

        const body = await request.json()
        const { courseId, slug, enrollmentId, lessonId, progressPercentage, completed } = body || {}

        const userId = authResult.context.userId
        let targetEnrollmentId: string | null = null
        let targetCourseId: number | null = courseId ? Number(courseId) : null

        if ((!targetCourseId || Number.isNaN(targetCourseId)) && slug) {
            const course = await db.query.courses.findFirst({
                where: eq(courses.slug, String(slug)),
                columns: { id: true },
            })
            if (course) {
                targetCourseId = course.id
            }
        }

        if (enrollmentId) {
            targetEnrollmentId = enrollmentId
            const enr = await db.query.courseEnrollments.findFirst({
                where: and(
                    eq(courseEnrollments.id, enrollmentId),
                    eq(courseEnrollments.userId, userId)
                ),
                columns: { id: true, courseId: true },
            })
            if (enr) {
                targetCourseId = enr.courseId
            }
        } else if (targetCourseId && !Number.isNaN(targetCourseId)) {
            const enr = await db.query.courseEnrollments.findFirst({
                where: and(
                    eq(courseEnrollments.userId, userId),
                    eq(courseEnrollments.courseId, targetCourseId)
                ),
                columns: { id: true, courseId: true },
            })
            if (enr) {
                targetEnrollmentId = enr.id
            }
        }

        if (!targetEnrollmentId || !targetCourseId) {
            return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 })
        }

        // Lesson-based progress update (when Next / Complete is clicked)
        const numericLessonId = lessonId !== undefined ? Number(lessonId) : undefined
        if (numericLessonId && !Number.isNaN(numericLessonId)) {
            const synced = await recordLessonCompletionAndSyncProgress({
                userId,
                courseId: targetCourseId,
                lessonId: numericLessonId,
            })

            return NextResponse.json({
                success: true,
                enrollmentId: synced.enrollmentId,
                progress: synced.progressPercentage,
                progressPercentage: synced.progressPercentage,
                completed: synced.completed,
                completedCount: synced.completedCount,
                totalLessons: synced.totalLessons,
            })
        }

        const pct = progressPercentage !== undefined ? Number(progressPercentage) : undefined
        const isDone = completed !== undefined ? Boolean(completed) : (pct !== undefined ? pct >= 100 : false)
        const now = new Date()

        const existing = await db.query.courseProgress.findFirst({
            where: eq(courseProgress.enrollmentId, targetEnrollmentId),
            columns: { id: true, progressPercentage: true },
        })

        const nextPct = pct !== undefined
            ? Math.max(Number(existing?.progressPercentage ?? 0), pct)
            : (isDone ? 100 : Number(existing?.progressPercentage ?? 0))

        if (existing) {
            await db
                .update(courseProgress)
                .set({
                    progressPercentage: nextPct,
                    completed: isDone || nextPct >= 100,
                    completedAt: (isDone || nextPct >= 100) ? now : null,
                    lastAccessed: now,
                    updatedAt: now,
                })
                .where(eq(courseProgress.enrollmentId, targetEnrollmentId))
        } else {
            await db.insert(courseProgress).values({
                enrollmentId: targetEnrollmentId,
                progressPercentage: nextPct,
                completed: isDone || nextPct >= 100,
                completedAt: (isDone || nextPct >= 100) ? now : null,
                lastAccessed: now,
                updatedAt: now,
            })
        }

        // Keep program progress in sync
        if (isDone || nextPct >= 100) {
            await markCourseCompleted(userId, targetCourseId)
        } else {
            await markCourseIncomplete(userId, targetCourseId)
        }

        return NextResponse.json({
            success: true,
            enrollmentId: targetEnrollmentId,
            progress: nextPct,
            progressPercentage: nextPct,
            completed: isDone || nextPct >= 100,
        })
    } catch (err: any) {
        console.error('Update progress error:', err)
        return NextResponse.json(
            { error: err?.message || 'Failed to update progress' },
            { status: 500 }
        )
    }
}
