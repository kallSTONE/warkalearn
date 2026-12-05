import { db, ensureSchemaSynced } from '@/db'
import {
  courseEnrollments,
  courseProgress,
  lessonCompletions,
  lessonQuizCompletions,
  lessons,
} from '@/db/schema'
import { and, eq, inArray } from 'drizzle-orm'
import { markCourseCompleted } from '@/lib/programProgress'

/**
 * Returns the union of lesson IDs completed either via navigation or quiz submission.
 */
export async function getCourseCompletedLessonIds(
  userId: string,
  lessonIds: number[]
): Promise<Set<number>> {
  await ensureSchemaSynced()
  if (!userId || lessonIds.length === 0) {
    return new Set()
  }

  const [quizRows, lessonRows] = await Promise.all([
    db.query.lessonQuizCompletions.findMany({
      where: and(
        eq(lessonQuizCompletions.userId, userId),
        inArray(lessonQuizCompletions.lessonId, lessonIds)
      ),
      columns: { lessonId: true },
    }),
    db.query.lessonCompletions.findMany({
      where: and(
        eq(lessonCompletions.userId, userId),
        inArray(lessonCompletions.lessonId, lessonIds)
      ),
      columns: { lessonId: true },
    }),
  ])

  const completedSet = new Set<number>()
  quizRows.forEach((r) => completedSet.add(r.lessonId))
  lessonRows.forEach((r) => completedSet.add(r.lessonId))
  return completedSet
}

/**
 * Marks a lesson completed (when provided) and syncs percentage-based course_progress
 * for the user's enrollment in that course.
 */
export async function recordLessonCompletionAndSyncProgress({
  userId,
  courseId,
  lessonId,
}: {
  userId: string
  courseId: number
  lessonId?: number
}) {
  await ensureSchemaSynced()

  if (lessonId !== undefined && Number.isFinite(lessonId)) {
    await db
      .insert(lessonCompletions)
      .values({
        userId,
        courseId,
        lessonId,
        completedAt: new Date(),
      })
      .onConflictDoNothing()
  }

  const enrollment = await db.query.courseEnrollments.findFirst({
    where: and(
      eq(courseEnrollments.userId, userId),
      eq(courseEnrollments.courseId, courseId)
    ),
    columns: { id: true },
  })

  if (!enrollment) {
    return {
      enrolled: false,
      enrollmentId: null,
      progressPercentage: 0,
      completed: false,
      completedCount: 0,
      totalLessons: 0,
    }
  }

  const allLessons = await db.query.lessons.findMany({
    where: eq(lessons.courseId, courseId),
    columns: { id: true },
  })

  const totalLessons = allLessons.length
  const lessonIds = allLessons.map((l) => l.id)
  const completedSet = await getCourseCompletedLessonIds(userId, lessonIds)

  const computedPct =
    totalLessons > 0
      ? Math.min(100, Math.round((completedSet.size / totalLessons) * 100))
      : 100

  const existingProgress = await db.query.courseProgress.findFirst({
    where: eq(courseProgress.enrollmentId, enrollment.id),
  })

  const existingPct = Number(existingProgress?.progressPercentage ?? 0)
  const progressPercentage = Math.max(existingPct, computedPct)
  const isCompleted = progressPercentage >= 100 || Boolean(existingProgress?.completed)
  const now = new Date()

  if (existingProgress) {
    await db
      .update(courseProgress)
      .set({
        progressPercentage,
        completed: isCompleted,
        completedAt: isCompleted ? (existingProgress.completedAt ?? now) : null,
        lastAccessed: now,
        updatedAt: now,
      })
      .where(eq(courseProgress.enrollmentId, enrollment.id))
  } else {
    await db.insert(courseProgress).values({
      enrollmentId: enrollment.id,
      progressPercentage,
      completed: isCompleted,
      completedAt: isCompleted ? now : null,
      lastAccessed: now,
      updatedAt: now,
    })
  }

  if (isCompleted) {
    await markCourseCompleted(userId, courseId)
  }

  return {
    enrolled: true,
    enrollmentId: enrollment.id,
    progressPercentage,
    completed: isCompleted,
    completedCount: completedSet.size,
    totalLessons,
  }
}
