import { NextResponse } from 'next/server'
import { db } from '@/db'
import {
    courses,
    lessons,
    lessonDownloads,
    quizzes,
    quizQuestions,
    lessonQuizCompletions,
    certificationSettings,
    certificationQuestions,
} from '@/db/schema'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { authenticateRequest } from '@/lib/server/api-auth'
import { getCourseCompletedLessonIds } from '@/lib/course-progress'

export const dynamic = 'force-dynamic'

function normalizeLessonTopics(topics: any): { title: string; description: string }[] {
    if (!topics) return []
    if (Array.isArray(topics)) {
        return topics
            .map((item) => {
                if (typeof item === 'string') return { title: item, description: '' }
                if (item && typeof item === 'object') {
                    if (typeof item.title === 'string') {
                        return { title: item.title, description: String(item.description ?? '') }
                    }
                    if (typeof item.key === 'string') {
                        return { title: item.key, description: String(item.value ?? '') }
                    }
                }
                return null
            })
            .filter((item): item is { title: string; description: string } => Boolean(item))
    }
    if (typeof topics === 'object') {
        return Object.entries(topics).map(([title, description]) => ({
            title,
            description: String(description ?? ''),
        }))
    }
    return []
}

export async function GET(
    request: Request,
    { params }: { params: { slug: string; lesson_number: string } }
) {
    try {
        const authResult = await authenticateRequest(request)
        if (!authResult.ok) {
            return authResult.response
        }

        const userId = authResult.context.userId
        const { slug, lesson_number } = params
        const stepOrder = Number(lesson_number)

        if (!stepOrder || isNaN(stepOrder)) {
            return NextResponse.json({ error: 'Valid lesson number required' }, { status: 400 })
        }

        // 1. Fetch course with all lessons
        const course = await db.query.courses.findFirst({
            where: eq(courses.slug, slug),
            with: {
                lessons: {
                    orderBy: (l, { asc }) => [asc(l.stepOrder), asc(l.id)],
                },
            },
        })

        if (!course) {
            return NextResponse.json({ error: 'Course not found' }, { status: 404 })
        }

        const allLessons = course.lessons || []
        const seenStepOrders = new Set(
            allLessons
                .map((l) => l.stepOrder)
                .filter((n): n is number => typeof n === 'number' && n > 0)
        )
        const hasDistinctStepOrders = seenStepOrders.size === allLessons.length

        const lessonNumberFor = (lesson: (typeof allLessons)[number], idx: number) =>
            hasDistinctStepOrders ? (lesson.stepOrder ?? idx + 1) : idx + 1

        const currentLessonIdx = hasDistinctStepOrders
            ? allLessons.findIndex((l) => l.stepOrder === stepOrder)
            : stepOrder >= 1 && stepOrder <= allLessons.length
                ? stepOrder - 1
                : -1

        const resolvedIndex =
            currentLessonIdx !== -1
                ? currentLessonIdx
                : stepOrder >= 1 && stepOrder <= allLessons.length
                    ? stepOrder - 1
                    : -1

        const currentLesson = resolvedIndex >= 0 ? allLessons[resolvedIndex] : undefined

        if (!currentLesson) {
            return NextResponse.json({ error: 'Lesson not found' }, { status: 404 })
        }

        const lessonIds = allLessons.map((l) => l.id)

        // 2. Fetch completions for all lessons in this course (navigation + quizzes)
        const [completedSet, quizCompletions] = await Promise.all([
            getCourseCompletedLessonIds(userId, lessonIds),
            lessonIds.length > 0
                ? db.query.lessonQuizCompletions.findMany({
                    where: and(
                        eq(lessonQuizCompletions.userId, userId),
                        eq(lessonQuizCompletions.lessonId, currentLesson.id)
                    ),
                    columns: { lessonId: true },
                })
                : Promise.resolve([]),
        ])
        const quizCompletedSet = new Set(quizCompletions.map((c) => c.lessonId))

        // 3. Check certification setting and active questions
        const certSetting = await db.query.certificationSettings.findFirst({
            where: eq(certificationSettings.courseId, course.id),
            columns: { enabled: true },
        })

        const activeCertQuestion = certSetting?.enabled
            ? await db.query.certificationQuestions.findFirst({
                where: and(
                    eq(certificationQuestions.courseId, course.id),
                    eq(certificationQuestions.active, true)
                ),
                columns: { id: true },
            })
            : null

        const hasCertification = Boolean(certSetting?.enabled && activeCertQuestion)

        // 4. Fetch downloads for current lesson
        const downloads = await db.query.lessonDownloads.findMany({
            where: eq(lessonDownloads.lessonId, currentLesson.id),
            orderBy: [desc(lessonDownloads.modifiedAt)],
        })

        // 5. Fetch quiz and questions for current lesson
        const quiz = await db.query.quizzes.findFirst({
            where: eq(quizzes.lessonId, currentLesson.id),
        })

        let questions: any[] = []
        let quizCompleted = false

        if (quiz) {
            const qq = await db.query.quizQuestions.findFirst({
                where: eq(quizQuestions.quizId, quiz.id),
            })
            if (qq && Array.isArray(qq.questions)) {
                questions = qq.questions
            }

            quizCompleted = quizCompletedSet.has(currentLesson.id)
        }

        const currentLessonNumber = lessonNumberFor(currentLesson, resolvedIndex)

        const formattedCourse = {
            id: course.id,
            title: course.title,
            slug: course.slug,
            courseId: course.id,
            lessons: allLessons.map((l, idx) => ({
                id: String(l.id),
                title: l.title,
                number: lessonNumberFor(l, idx),
                completed: completedSet.has(l.id),
                progress: completedSet.has(l.id) ? 100 : 0,
                topics: normalizeLessonTopics(l.topics),
            })),
        }

        const formattedLesson = {
            id: String(currentLesson.id),
            title: currentLesson.title,
            description: currentLesson.description || '',
            summary: currentLesson.description || '',
            videoUrl: currentLesson.videoUrl || '',
            step_order: currentLessonNumber,
            topics: normalizeLessonTopics(currentLesson.topics),
        }

        return NextResponse.json({
            courseData: formattedCourse,
            currentLesson: formattedLesson,
            downloads,
            quiz: quiz ? { id: quiz.id, is_required: quiz.isRequired } : null,
            questions,
            quizCompleted,
            hasCertification,
        })
    } catch (err: any) {
        console.error('Fetch lesson data error:', err)
        return NextResponse.json(
            { error: err?.message || 'Failed to fetch lesson data' },
            { status: 500 }
        )
    }
}

