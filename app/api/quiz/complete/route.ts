import { NextResponse } from 'next/server'
import { db, ensureSchemaSynced } from '@/db'
import {
    lessons,
    lessonQuizCompletions,
} from '@/db/schema'
import { eq } from 'drizzle-orm'
import { authenticateRequest } from '@/lib/server/api-auth'
import { recordLessonCompletionAndSyncProgress } from '@/lib/course-progress'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
    try {
        await ensureSchemaSynced()
        const authResult = await authenticateRequest(request)
        if (!authResult.ok) {
            return authResult.response
        }

        const userId = authResult.context.userId
        const body = await request.json()
        const { lessonId, quizId } = body || {}

        const numericLessonId = Number(lessonId)
        if (!numericLessonId || isNaN(numericLessonId)) {
            return NextResponse.json({ error: 'Valid lessonId is required' }, { status: 400 })
        }

        // 1. Fetch lesson to get courseId
        const lesson = await db.query.lessons.findFirst({
            where: eq(lessons.id, numericLessonId),
            columns: { id: true, courseId: true },
        })

        if (!lesson) {
            return NextResponse.json({ error: 'Lesson not found' }, { status: 404 })
        }

        const courseId = lesson.courseId

        // 2. Insert quiz completion (idempotent)
        if (quizId) {
            await db
                .insert(lessonQuizCompletions)
                .values({
                    userId,
                    lessonId: numericLessonId,
                    quizId: String(quizId),
                })
                .onConflictDoNothing()
        }

        // 3. Record lesson completion and sync course_progress
        const synced = await recordLessonCompletionAndSyncProgress({
            userId,
            courseId,
            lessonId: numericLessonId,
        })

        return NextResponse.json({
            success: true,
            progressPercentage: synced.progressPercentage,
            completed: synced.completed,
        })
    } catch (err: any) {
        console.error('Record quiz completion error:', err)
        return NextResponse.json(
            { error: err?.message || 'Failed to record quiz completion' },
            { status: 500 }
        )
    }
}
