"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { useSupabase } from "@/components/providers/supabase-provider"
import { useLanguage } from "@/components/providers/language-provider"
import { translate } from "@/lib/i18n"

import { LessonSidebar } from "@/components/lesson-sidebar"
import { LessonContent } from "@/components/lesson-content"
import { TesfaAssistant } from "@/components/tesfa-assistant"
import { useToast } from "@/hooks/use-toast"

export default function LessonPage() {
  const params = useParams()
  const router = useRouter()
  const slug = params.slug as string
  const lessonNumber = parseInt(params.lesson_number as string, 10)
  const [downloads, setDownloads] = useState<any[]>([])

  const [courseData, setCourseData] = useState<any>(null)
  const [currentLesson, setCurrentLesson] = useState<any>(null)
  const [currentLessonId, setCurrentLessonId] = useState<string>("")
  const [loading, setLoading] = useState(true)

  const { user } = useSupabase()
  const { locale } = useLanguage()
  const { toast } = useToast()
  const t = (key: string, fallback?: string) => translate(locale, key, fallback)

  const [quiz, setQuiz] = useState<any>(null)
  const [questions, setQuestions] = useState<any[]>([])
  const [quizCompleted, setQuizCompleted] = useState(false)
  const [hasCertification, setHasCertification] = useState(false)
  const [advancing, setAdvancing] = useState(false)

  const normalizeTopics = (topics: any): { title: string; description: string }[] => {
    if (!topics) return []
    if (Array.isArray(topics)) {
      return topics
        .map((item) => {
          if (typeof item === "string") return { title: item, description: "" }
          if (item && typeof item === "object") {
            if (typeof item.title === "string") {
              return { title: item.title, description: item.description ?? "" }
            }
            if (typeof item.key === "string") {
              return { title: item.key, description: item.value ?? "" }
            }
          }
          return null
        })
        .filter((item): item is { title: string; description: string } => !!item)
    }
    if (typeof topics === "object") {
      return Object.entries(topics).map(([title, description]) => ({
        title,
        description: String(description ?? ""),
      }))
    }
    return []
  }

  const isAuthChecking = user === undefined
  const userRole = user?.user_metadata?.role
  const isAuthorized = !!user && (userRole === "admin" || userRole === "student" || userRole === "reviewer")

  // ------------------------------
  // Auth check
  // ------------------------------
  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      router.push("/login")
      return
    }
    const role = user.user_metadata?.role
    if (role !== "admin" && role !== "student" && role !== "reviewer") router.push("/")
  }, [user, router])

  // ------------------------------
  // Load course, lesson, downloads
  // ------------------------------
  useEffect(() => {
    if (!slug || !lessonNumber || !user) return

    const load = async () => {
      setLoading(true)

      try {
        const res = await fetch(`/api/courses/${slug}/lesson/${lessonNumber}`, { cache: 'no-store' })
        const data = await res.json()

        if (!res.ok) {
          console.warn("Error loading lesson:", data?.error)
          if (res.status === 404 && lessonNumber !== 1) {
            router.push(`/learn/course/${slug}/lesson/1`)
          }
          setLoading(false)
          return
        }

        setCourseData(data.courseData)
        setHasCertification(Boolean(data.hasCertification))
        setCurrentLesson(data.currentLesson)
        setCurrentLessonId(String(data.currentLesson.id))
        setDownloads(data.downloads || [])
        setQuiz(data.quiz)
        setQuestions(data.questions || [])
        setQuizCompleted(Boolean(data.quizCompleted))
      } catch (err) {
        console.error("Failed to load lesson:", err)
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [slug, lessonNumber, user, router])

  // Reflect completion immediately in sidebar when quiz completes
  useEffect(() => {
    if (!quizCompleted || !currentLessonId) return
    setCourseData((prev: any) => {
      if (!prev) return prev
      const target = prev.lessons.find((l: any) => String(l.id) === String(currentLessonId))
      if (!target) return prev
      if (target.completed && target.progress === 100) return prev
      const updated = {
        ...prev,
        lessons: prev.lessons.map((l: any) =>
          String(l.id) === String(currentLessonId) ? { ...l, completed: true, progress: 100 } : l
        ),
      }
      try {
        localStorage.setItem(`course_lessons_${slug}`, JSON.stringify(updated))
      } catch { }
      return updated
    })
  }, [quizCompleted, currentLessonId, slug])

  // ------------------------------
  // Navigation
  // ------------------------------
  const sortedLessons = courseData?.lessons
    ? [...courseData.lessons].sort((a: any, b: any) => Number(a.number) - Number(b.number))
    : []

  const matchedLessonIdx = currentLesson
    ? sortedLessons.findIndex((l: any) => String(l.id) === String(currentLesson.id))
    : -1

  const currentLessonIndex =
    matchedLessonIdx !== -1
      ? matchedLessonIdx
      : currentLesson
        ? sortedLessons.findIndex((l: any) => Number(l.number) === Number(currentLesson.step_order))
        : -1

  const isFirstLesson = currentLessonIndex <= 0
  const isLastLesson = currentLessonIndex >= 0 && currentLessonIndex === sortedLessons.length - 1
  const isCurrentLessonCompleted = Boolean(
    currentLessonIndex >= 0 && sortedLessons[currentLessonIndex]?.completed
  )

  const handlePrevious = () => {
    if (!courseData || !currentLesson) return
    if (currentLessonIndex > 0) {
      const prev = sortedLessons[currentLessonIndex - 1]
      router.push(`/learn/course/${slug}/lesson/${prev.number}`)
    }
  }

  const handleNext = async () => {
    if (!courseData || !currentLesson || advancing) return
    setAdvancing(true)
    try {
      const res = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: courseData.courseId,
          lessonId: Number(currentLesson.id),
        }),
      })

      const progressData = await res.json().catch(() => ({}))

      setCourseData((prev: any) => {
        if (!prev) return prev
        return {
          ...prev,
          lessons: prev.lessons.map((l: any) =>
            String(l.id) === String(currentLesson.id)
              ? { ...l, completed: true, progress: 100 }
              : l
          ),
        }
      })

      if (currentLessonIndex >= 0 && currentLessonIndex < sortedLessons.length - 1) {
        const next = sortedLessons[currentLessonIndex + 1]
        router.push(`/learn/course/${slug}/lesson/${next.number}`)
        return
      }

      if (isLastLesson && hasCertification) {
        router.push(`/learn/course/${slug}/certification`)
        return
      }

      if (isLastLesson) {
        toast({
          title: t('lessonContent.courseCompleted', 'Course Completed'),
          description:
            typeof progressData?.progressPercentage === 'number'
              ? `Course progress updated to ${progressData.progressPercentage}%.`
              : 'You have completed all lessons in this course.',
        })
      }
    } catch (err) {
      console.warn('Failed to record lesson progress:', err)
      if (currentLessonIndex >= 0 && currentLessonIndex < sortedLessons.length - 1) {
        const next = sortedLessons[currentLessonIndex + 1]
        router.push(`/learn/course/${slug}/lesson/${next.number}`)
      } else if (isLastLesson && hasCertification) {
        router.push(`/learn/course/${slug}/certification`)
      }
    } finally {
      setAdvancing(false)
    }
  }

  if (isAuthChecking) return <div className="p-6 text-center">{t('lesson.authChecking', 'Checking authentication...')}</div>
  if (!isAuthorized) return <div className="p-6 text-center">{t('lesson.authChecking', 'Checking authentication...')}</div>
  if (loading || !courseData || !currentLesson) {
    return <div className="p-6 text-center">{t('lesson.loading', 'Loading lesson...')}</div>
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              {courseData.title || slug.charAt(0).toUpperCase() + slug.slice(1)}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {t('lesson.lesson', 'Lesson')} {currentLesson.step_order} {t('common.of', 'of')} {courseData.lessons.length}
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex flex-col md:flex-row flex-1 md:justify-center overflow-y-auto md:overflow-hidden">
        {/* Sidebar */}
        <div className="hidden md:block h-full overflow-hidden">
          <LessonSidebar
            courseData={courseData}
            currentLessonId={currentLessonId}
            onLessonSelect={(id) => {
              const lesson = courseData.lessons.find((l: any) => String(l.id) === String(id))
              if (lesson) router.push(`/learn/course/${slug}/lesson/${lesson.number}`)
            }}
            hasCertification={hasCertification}
            onCertificationSelect={() => router.push(`/learn/course/${slug}/certification`)}
          />
        </div>

        {/* Lesson Content */}
        <div className="flex-1 h-full overflow-y-auto">
          <LessonContent
            key={currentLessonId}
            lessonNumber={currentLesson.step_order.toString()}
            lessonTitle={currentLesson.title}
            videoUrl={currentLesson.videoUrl}
            summary={currentLesson.summary}
            hasResources={downloads.length > 0}
            topics={normalizeTopics(currentLesson.topics)}
            onPrevious={handlePrevious}
            onNext={handleNext}
            isFirstLesson={isFirstLesson}
            isLastLesson={isLastLesson}
            hasCertification={hasCertification}
            isCurrentLessonCompleted={isCurrentLessonCompleted}
            advancing={advancing}
            courseId={courseData.courseId}
            quiz={quiz}
            questions={questions}
            quizCompleted={quizCompleted}
            setQuizCompleted={setQuizCompleted}
            user={user}
            currentLessonId={currentLessonId}
            downloads={downloads}
          />
        </div>

        {/* Tesfa Assistant */}
        <div className="overflow-hidden">
          <TesfaAssistant />
        </div>
      </div>
    </div>
  )
}
