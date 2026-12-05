import { NextResponse } from 'next/server'
import { db, ensureSchemaSynced } from '@/db'
import { profiles, users, courses, courseEnrollments, courseProgress, shopOrders, forumTopics, certificates, liveClassRegistrations } from '@/db/schema'
import { requireAdminRequest } from '@/lib/server/api-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'

type MonthBucket = {
  key: string
  label: string
}

type DashboardStat = {
  label: string
  value: string
  change: string
  icon: string
}

type TrendPoint = {
  month: string
  students: number
  enrollments: number
}

type DistributionPoint = {
  name: string
  value: number
}

type RecentActivity = {
  id: string
  action: string
  detail: string
  time: string
}

type StudentCourse = {
  courseId: number
  title: string
  slug: string
  enrolledAt: string | null
  completed: boolean
  completedAt: string | null
  progressPercentage: number | null
}

type StudentRow = {
  id: string
  number: number
  name: string
  email: string
  enrolledCourses: number
  completedCourses: number
  courses: StudentCourse[]
}

type RevenuePoint = {
  month: string
  revenue: number
  enrollments: number
}

type GrowthPoint = {
  month: string
  students: number
  mentors: number
}

type CoursePerformance = {
  name: string
  completion: number
  rating: number
  enrollments: number
  revenue: number
}

type OverviewResponse = {
  dashboard: {
    stats: DashboardStat[]
    enrollmentTrend: TrendPoint[]
    courseDistribution: DistributionPoint[]
    recentActivity: RecentActivity[]
  }
  students: {
    stats: {
      totalStudents: number
      totalEnrollments: number
      totalCompletions: number
      completionRate: number
    }
    students: StudentRow[]
  }
  analytics: {
    stats: DashboardStat[]
    revenueByMonth: RevenuePoint[]
    userGrowth: GrowthPoint[]
    coursePerformance: CoursePerformance[]
    memberRoles: DistributionPoint[]
    paymentStatusDistribution: DistributionPoint[]
  }
}

type ProfileRow = {
  id: string
  full_name: string | null
  role: string | null
  created_at: string | null
}

type CourseRow = {
  id: number
  title: string
  slug: string
  category: string | null
  created_at: string | null
  published: boolean | null
  is_paid: boolean | null
  price: number | null
  status: string | null
  rating: number | null
}

type EnrollmentRow = {
  amount_paid: number
  id: string
  user_id: string
  course_id: number
  enrolled_at: string | null
  progress_id: string | null
}

type ProgressRow = {
  id: string
  enrollment_id: string
  completed: boolean | null
  completed_at: string | null
  progress_percentage: number | null
}

type OrderRow = {
  id: string
  total_amount: number
  status: string
  created_at: string
}

type TopicRow = {
  id: string
  created_at: string | null
}

type CertificateRow = {
  id: string
  created_at: string
  course_id: number
}

type LiveClassRegistrationRow = {
  id: string
  live_class_id: string
  amount_paid: number
  payment_status: string
  registration_status: string
  created_at: string
}

type FormatableDate = string | null | undefined

const MONTH_COUNT = 6
const PAID_STATUSES = new Set(['paid', 'completed', 'success'])

const getRecentMonths = (count: number): MonthBucket[] => {
  const now = new Date()
  return Array.from({ length: count }, (_, idx) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (count - 1 - idx), 1)
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleString('en-US', { month: 'short' }),
    }
  })
}

const formatPercentChange = (current: number, previous: number) => {
  if (previous <= 0) {
    return current > 0 ? '+100%' : '0%'
  }

  const delta = Math.round(((current - previous) / previous) * 100)
  return `${delta > 0 ? '+' : ''}${delta}%`
}

const formatRelativeTime = (isoDate: FormatableDate) => {
  if (!isoDate) return 'Unknown'
  const then = new Date(isoDate).getTime()
  const now = Date.now()
  const diffMs = Math.max(0, now - then)

  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`

  const months = Math.floor(days / 30)
  return `${months}mo ago`
}

const getMonthKey = (isoDate: FormatableDate, fallback = '') => {
  if (!isoDate) return fallback
  const date = new Date(isoDate)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

const isPublishedCourse = (course: CourseRow) => {
  if (course.published === true) return true
  return typeof course.status === 'string' && course.status.toLowerCase() === 'published'
}

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

const buildPercentDistribution = (counts: Record<string, number>) => {
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0)
  if (total <= 0) {
    return [{ name: 'No data', value: 100 }]
  }

  return Object.entries(counts)
    .map(([name, count]) => ({
      name,
      value: Math.round((count / total) * 100),
    }))
    .filter((entry) => entry.value > 0)
}

export async function GET(request: Request) {
  const authResult = await requireAdminRequest(request)
  if (!authResult.ok) {
    return authResult.response
  }

  try {
    const monthBuckets = getRecentMonths(MONTH_COUNT)
    const currentMonthKey = monthBuckets[monthBuckets.length - 1]?.key ?? ''
    const previousMonthKey = monthBuckets[monthBuckets.length - 2]?.key ?? ''

    await ensureSchemaSynced()

    const [rawProfiles, rawUsers, rawCourses, rawEnrollments, rawProgress, rawOrders, rawTopics, rawCertificates, rawLiveRegistrations] =
      await Promise.all([
        db.select().from(profiles),
        db.select({ id: users.id, email: users.email, name: users.name, createdAt: users.createdAt }).from(users),
        db.select().from(courses),
        db.select().from(courseEnrollments),
        db.select().from(courseProgress),
        db.select().from(shopOrders),
        db.select().from(forumTopics),
        db.select().from(certificates),
        db.select().from(liveClassRegistrations),
      ])

    const userEmailById = new Map<string, string>()
    rawUsers.forEach((u) => {
      if (u.id && u.email) userEmailById.set(u.id, u.email)
    })

    const allProfiles = rawProfiles.map((r) => ({
      id: r.id,
      full_name: r.fullName,
      role: r.role,
      created_at: r.createdAt?.toISOString() ?? '',
    }))

    const allCourses = rawCourses.map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      category: r.category,
      created_at: r.createdAt?.toISOString() ?? '',
      published: r.published,
      is_paid: r.isPaid,
      price: Number(r.price ?? 0),
      status: r.status,
      rating: Number(r.rating ?? 0),
    }))

    const allEnrollments = rawEnrollments.map((r) => ({
      id: r.id,
      user_id: r.userId,
      course_id: r.courseId,
      enrolled_at: r.enrolledAt?.toISOString() ?? '',
      progress_id: r.progressId,
      amount_paid: Number(r.amountPaid ?? 0),
    }))

    const allProgress = rawProgress.map((r) => ({
      id: r.id,
      enrollment_id: r.enrollmentId,
      completed: r.completed,
      completed_at: r.completedAt?.toISOString() ?? null,
      progress_percentage: Number(r.progressPercentage ?? 0),
    }))

    const allOrders = rawOrders.map((r) => ({
      id: r.id,
      total_amount: Number(r.totalAmount ?? 0),
      status: r.status,
      created_at: r.createdAt?.toISOString() ?? '',
    }))

    const allTopics = rawTopics.map((r) => ({
      id: r.id,
      created_at: r.createdAt?.toISOString() ?? '',
    }))

    const allCertificates = rawCertificates.map((r) => ({
      id: r.id,
      course_id: r.courseId,
      created_at: r.createdAt?.toISOString() ?? '',
    }))

    const allLiveRegistrations = rawLiveRegistrations.map((r) => ({
      id: r.id,
      live_class_id: r.liveClassId,
      amount_paid: Number(r.amountPaid ?? 0),
      payment_status: r.paymentStatus,
      registration_status: r.registrationStatus,
      created_at: r.createdAt?.toISOString() ?? '',
    }))

    const courseById = new Map(allCourses.map((course) => [course.id, course]))
    const progressById = new Map(allProgress.map((progress) => [progress.id, progress]))
    const progressByEnrollmentId = new Map(allProgress.map((progress) => [progress.enrollment_id, progress]))

    const paidOrders = allOrders.filter((order) => {
      if (!order.status) return true
      return PAID_STATUSES.has(order.status.toLowerCase())
    })

    const paidLiveClassRegistrations = allLiveRegistrations.filter((registration) => {
      if (!registration.payment_status) return true
      return PAID_STATUSES.has(registration.payment_status.toLowerCase())
    })

    const monthTrendMap = new Map<string, TrendPoint>()
    const revenueTrendMap = new Map<string, RevenuePoint>()
    const growthTrendMap = new Map<string, GrowthPoint>()

    monthBuckets.forEach((month) => {
      monthTrendMap.set(month.key, { month: month.label, students: 0, enrollments: 0 })
      revenueTrendMap.set(month.key, { month: month.label, revenue: 0, enrollments: 0 })
      growthTrendMap.set(month.key, { month: month.label, students: 0, mentors: 0 })
    })

    allProfiles.forEach((profile) => {
      const monthKey = getMonthKey(profile.created_at)
      const bucket = monthTrendMap.get(monthKey)
      const growthBucket = growthTrendMap.get(monthKey)

      if (bucket && (profile.role?.toLowerCase() === 'student')) {
        bucket.students += 1
      }

      if (growthBucket) {
        if ((profile.role?.toLowerCase() === 'student')) {
          growthBucket.students += 1
        }
        if (profile.role?.toLowerCase() === 'mentor') {
          growthBucket.mentors += 1
        }
      }
    })

    allEnrollments.forEach((enrollment) => {
      const monthKey = getMonthKey(enrollment.enrolled_at)
      const trendBucket = monthTrendMap.get(monthKey)
      const revenueBucket = revenueTrendMap.get(monthKey)

      if (trendBucket) {
        trendBucket.enrollments += 1
      }

      if (revenueBucket) {
        revenueBucket.enrollments += 1
      }
    })

    const getEnrollmentRevenueAmount = (enrollment: EnrollmentRow) => {
      if (enrollment.amount_paid !== null && enrollment.amount_paid !== undefined) {
        const numericPaid = Number(enrollment.amount_paid)
        return Number.isFinite(numericPaid) ? numericPaid : 0
      }
      return courseById.get(enrollment.course_id)?.price ?? 0
    }

    const paidCourseEnrollments = allEnrollments.filter((enrollment) => {
      const course = courseById.get(enrollment.course_id)
      return getEnrollmentRevenueAmount(enrollment) > 0 || course?.is_paid === true
    })

    paidOrders.forEach((order) => {
      const monthKey = getMonthKey(order.created_at)
      const revenueBucket = revenueTrendMap.get(monthKey)

      if (revenueBucket) {
        revenueBucket.revenue += Number(order.total_amount || 0)
      }
    })

    paidCourseEnrollments.forEach((enrollment) => {
      const monthKey = getMonthKey(enrollment.enrolled_at)
      const revenueBucket = revenueTrendMap.get(monthKey)
      const coursePrice = getEnrollmentRevenueAmount(enrollment)

      if (revenueBucket) {
        revenueBucket.revenue += coursePrice
      }
    })

    paidLiveClassRegistrations.forEach((registration) => {
      const monthKey = getMonthKey(registration.created_at)
      const revenueBucket = revenueTrendMap.get(monthKey)

      if (revenueBucket) {
        revenueBucket.revenue += Number(registration.amount_paid || 0)
      }
    })

    const totalStudents = allProfiles.filter((profile) => (profile.role?.toLowerCase() === 'student')).length
    const activeCourses = allCourses.filter(isPublishedCourse).length
    const shopRevenue = paidOrders.reduce((sum, order) => sum + Number(order.total_amount || 0), 0)
    const courseRevenue = paidCourseEnrollments.reduce(
      (sum, enrollment) => sum + getEnrollmentRevenueAmount(enrollment),
      0
    )
    const liveClassRevenue = paidLiveClassRegistrations.reduce((sum, registration) => sum + Number(registration.amount_paid || 0), 0)

    const studentsThisMonth = allProfiles.filter(
      (profile) => (profile.role?.toLowerCase() === 'student') && getMonthKey(profile.created_at) === currentMonthKey
    ).length
    const studentsPrevMonth = allProfiles.filter(
      (profile) => (profile.role?.toLowerCase() === 'student') && getMonthKey(profile.created_at) === previousMonthKey
    ).length

    const activeCoursesThisMonth = allCourses.filter(
      (course) => isPublishedCourse(course) && getMonthKey(course.created_at) === currentMonthKey
    ).length
    const activeCoursesPrevMonth = allCourses.filter(
      (course) => isPublishedCourse(course) && getMonthKey(course.created_at) === previousMonthKey
    ).length

    const shopRevenueThisMonth = paidOrders
      .filter((order) => getMonthKey(order.created_at) === currentMonthKey)
      .reduce((sum, order) => sum + Number(order.total_amount || 0), 0)
    const shopRevenuePrevMonth = paidOrders
      .filter((order) => getMonthKey(order.created_at) === previousMonthKey)
      .reduce((sum, order) => sum + Number(order.total_amount || 0), 0)

    const courseRevenueThisMonth = paidCourseEnrollments
      .filter((enrollment) => getMonthKey(enrollment.enrolled_at) === currentMonthKey)
      .reduce((sum, enrollment) => sum + getEnrollmentRevenueAmount(enrollment), 0)
    const courseRevenuePrevMonth = paidCourseEnrollments
      .filter((enrollment) => getMonthKey(enrollment.enrolled_at) === previousMonthKey)
      .reduce((sum, enrollment) => sum + getEnrollmentRevenueAmount(enrollment), 0)

    const liveClassRevenueThisMonth = paidLiveClassRegistrations
      .filter((registration) => getMonthKey(registration.created_at) === currentMonthKey)
      .reduce((sum, registration) => sum + Number(registration.amount_paid || 0), 0)
    const liveClassRevenuePrevMonth = paidLiveClassRegistrations
      .filter((registration) => getMonthKey(registration.created_at) === previousMonthKey)
      .reduce((sum, registration) => sum + Number(registration.amount_paid || 0), 0)

    const totalEnrollments = allEnrollments.length
    const totalCompletions = allEnrollments.filter((enrollment) => {
      const progress = progressById.get(enrollment.progress_id ?? '') ?? progressByEnrollmentId.get(enrollment.id)
      return progress?.completed === true || (typeof progress?.progress_percentage === 'number' && progress.progress_percentage >= 100)
    }).length
    const completionRate = totalEnrollments > 0 ? Math.round((totalCompletions / totalEnrollments) * 100) : 0

    const enrollmentsThisMonth = allEnrollments.filter((enrollment) => getMonthKey(enrollment.enrolled_at) === currentMonthKey).length
    const enrollmentsPrevMonth = allEnrollments.filter((enrollment) => getMonthKey(enrollment.enrolled_at) === previousMonthKey).length

    const completionsThisMonth = allEnrollments.filter((enrollment) => {
      const progress = progressById.get(enrollment.progress_id ?? '') ?? progressByEnrollmentId.get(enrollment.id)
      const completed = progress?.completed === true || (typeof progress?.progress_percentage === 'number' && progress.progress_percentage >= 100)
      return completed && getMonthKey(progress?.completed_at ?? enrollment.enrolled_at) === currentMonthKey
    }).length
    const completionsPrevMonth = allEnrollments.filter((enrollment) => {
      const progress = progressById.get(enrollment.progress_id ?? '') ?? progressByEnrollmentId.get(enrollment.id)
      const completed = progress?.completed === true || (typeof progress?.progress_percentage === 'number' && progress.progress_percentage >= 100)
      return completed && getMonthKey(progress?.completed_at ?? enrollment.enrolled_at) === previousMonthKey
    }).length

    const dashboardRecentPool: Array<{ id: string; action: string; detail: string; at: string | null }> = []

    allEnrollments
      .slice()
      .sort((a, b) => new Date(b.enrolled_at ?? 0).getTime() - new Date(a.enrolled_at ?? 0).getTime())
      .slice(0, 5)
      .forEach((enrollment) => {
        const paidAmount = getEnrollmentRevenueAmount(enrollment)
        const courseTitle = courseById.get(enrollment.course_id)?.title || 'Course'
        dashboardRecentPool.push({
          id: `enrollment-${enrollment.id}`,
          action: paidAmount > 0 ? 'Paid enrollment' : 'New enrollment',
          detail: paidAmount > 0 ? `${courseTitle} (ETB ${paidAmount.toLocaleString()})` : courseTitle,
          at: enrollment.enrolled_at,
        })
      })

    allCertificates
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 5)
      .forEach((certificate) => {
        dashboardRecentPool.push({
          id: `certificate-${certificate.id}`,
          action: 'Certificate issued',
          detail: courseById.get(certificate.course_id)?.title || 'Course',
          at: certificate.created_at,
        })
      })

    allOrders
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 5)
      .forEach((order) => {
        dashboardRecentPool.push({
          id: `order-${(order as any).id}`,
          action: 'Shop order',
          detail: `ETB ${Number(order.total_amount || 0).toLocaleString()} (${order.status || 'unknown'})`,
          at: order.created_at,
        })
      })

    paidLiveClassRegistrations
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 5)
      .forEach((registration) => {
        dashboardRecentPool.push({
          id: `live-registration-${registration.id}`,
          action: 'Live class reservation',
          detail: `ETB ${Number(registration.amount_paid || 0).toLocaleString()}`,
          at: registration.created_at,
        })
      })

    const recentActivity = dashboardRecentPool
      .sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime())
      .slice(0, 6)
      .map((item) => ({
        id: item.id,
        action: item.action,
        detail: item.detail,
        time: formatRelativeTime(item.at),
      }))

    const categoryCounts: Record<string, number> = {}
    allCourses.forEach((course) => {
      const category = (course.category || 'Other').trim() || 'Other'
      categoryCounts[category] = (categoryCounts[category] || 0) + 1
    })

    const courseDistribution = buildPercentDistribution(categoryCounts)

    const userMap = new Map(rawUsers.map((u) => [u.id, u]))
    const profileMap = new Map(rawProfiles.map((p) => [p.id, p]))

    const enrollmentsByUser = new Map<string, EnrollmentRow[]>()
    allEnrollments.forEach((enrollment) => {
      const uid = String(enrollment.user_id || '').toLowerCase().trim()
      const bucket = enrollmentsByUser.get(uid) ?? []
      bucket.push(enrollment)
      enrollmentsByUser.set(uid, bucket)
    })

    const studentCandidateMap = new Map<string, { id: string; name: string; email: string; createdAt: string }>()

    // Check profiles
    rawProfiles.forEach((p) => {
      const role = (p.role || 'student').toLowerCase()
      if (role !== 'admin' && role !== 'reviewer') {
        const u = userMap.get(p.id)
        studentCandidateMap.set(p.id.toLowerCase().trim(), {
          id: p.id,
          name: p.fullName?.trim() || u?.name?.trim() || 'Student',
          email: u?.email || userEmailById.get(p.id) || 'Not available',
          createdAt: p.createdAt?.toISOString() ?? (u?.createdAt ? new Date(u.createdAt).toISOString() : ''),
        })
      }
    })

    // Check users
    rawUsers.forEach((u) => {
      const p = profileMap.get(u.id)
      const role = (p?.role || 'student').toLowerCase()
      if (role !== 'admin' && role !== 'reviewer') {
        const key = u.id.toLowerCase().trim()
        if (!studentCandidateMap.has(key)) {
          studentCandidateMap.set(key, {
            id: u.id,
            name: p?.fullName?.trim() || u.name?.trim() || u.email?.split('@')[0] || 'Student',
            email: u.email || 'Not available',
            createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : (p?.createdAt?.toISOString() ?? ''),
          })
        }
      }
    })

    // Also include any user who has enrollments
    allEnrollments.forEach((e) => {
      const key = String(e.user_id || '').toLowerCase().trim()
      if (!studentCandidateMap.has(key)) {
        const u = userMap.get(e.user_id)
        const p = profileMap.get(e.user_id)
        studentCandidateMap.set(key, {
          id: e.user_id,
          name: p?.fullName?.trim() || u?.name?.trim() || u?.email?.split('@')[0] || 'Enrolled Student',
          email: u?.email || userEmailById.get(e.user_id) || 'Not available',
          createdAt: e.enrolled_at || '',
        })
      }
    })

    const studentCandidates = Array.from(studentCandidateMap.values()).sort((a, b) => {
      const aEnrollments = (enrollmentsByUser.get(a.id.toLowerCase().trim()) ?? []).length
      const bEnrollments = (enrollmentsByUser.get(b.id.toLowerCase().trim()) ?? []).length
      if (bEnrollments !== aEnrollments) return bEnrollments - aEnrollments
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    })

    const studentRows: StudentRow[] = studentCandidates.map((student, index) => {
      const uid = student.id.toLowerCase().trim()
      const studentEnrollments = (enrollmentsByUser.get(uid) ?? [])
        .slice()
        .sort((a, b) => new Date(b.enrolled_at ?? 0).getTime() - new Date(a.enrolled_at ?? 0).getTime())

      const coursesForStudent: StudentCourse[] = studentEnrollments.map((enrollment) => {
        const progress = progressById.get(enrollment.progress_id ?? '') ?? progressByEnrollmentId.get(enrollment.id)
        const completed = progress?.completed === true || (typeof progress?.progress_percentage === 'number' && progress.progress_percentage >= 100)
        const course = courseById.get(Number(enrollment.course_id))

        return {
          courseId: enrollment.course_id,
          title: course?.title || `Course #${enrollment.course_id}`,
          slug: course?.slug || '',
          enrolledAt: enrollment.enrolled_at,
          completed,
          completedAt: progress?.completed_at ?? null,
          progressPercentage: progress?.progress_percentage ?? 0,
        }
      })

      const completedCourses = coursesForStudent.filter((course) => course.completed).length

      return {
        id: student.id,
        number: index + 1,
        name: student.name,
        email: student.email,
        enrolledCourses: coursesForStudent.length,
        completedCourses,
        courses: coursesForStudent,
      }
    })

    const coursePerformance: CoursePerformance[] = allCourses
      .map((course) => {
        const courseEnrollments = allEnrollments.filter((enrollment) => enrollment.course_id === course.id)
        const completedForCourse = courseEnrollments.filter((enrollment) => {
          const progress = progressById.get(enrollment.progress_id ?? '') ?? progressByEnrollmentId.get(enrollment.id)
          return progress?.completed === true || (typeof progress?.progress_percentage === 'number' && progress.progress_percentage >= 100)
        }).length
        const courseTotalRevenue = courseEnrollments.reduce(
          (sum, enrollment) => sum + getEnrollmentRevenueAmount(enrollment),
          0
        )

        return {
          name: course.title,
          completion: courseEnrollments.length > 0 ? Math.round((completedForCourse / courseEnrollments.length) * 100) : 0,
          rating: typeof course.rating === 'number' ? Number(course.rating.toFixed(1)) : 0,
          enrollments: courseEnrollments.length,
          revenue: Math.round(courseTotalRevenue),
        }
      })
      .sort((a, b) => b.enrollments - a.enrollments || b.revenue - a.revenue)
      .slice(0, 5)

    const memberRoleCounts: Record<string, number> = {}
    allProfiles.forEach((profile) => {
      const role = (profile.role || 'unknown').toLowerCase()
      if (role === 'admin') {
        return
      }

      const displayRole = (role === 'student') ? 'Students' : capitalize(role)
      memberRoleCounts[displayRole] = (memberRoleCounts[displayRole] || 0) + 1
    })

    const paymentStatusCounts: Record<string, number> = {}
    allOrders.forEach((order) => {
      const status = (order.status || 'unknown').toLowerCase()
      const displayStatus = status === 'paid' ? 'Paid' : capitalize(status)
      paymentStatusCounts[displayStatus] = (paymentStatusCounts[displayStatus] || 0) + 1
    })

    paidCourseEnrollments.forEach((enrollment) => {
      if (getEnrollmentRevenueAmount(enrollment) > 0) {
        paymentStatusCounts['Paid'] = (paymentStatusCounts['Paid'] || 0) + 1
      }
    })

    paidLiveClassRegistrations.forEach((registration) => {
      const status = (registration.payment_status || 'paid').toLowerCase()
      const displayStatus = status === 'paid' ? 'Paid' : capitalize(status)
      paymentStatusCounts[displayStatus] = (paymentStatusCounts[displayStatus] || 0) + 1
    })

    const totalRevenue = shopRevenue + courseRevenue + liveClassRevenue
    const totalRevenueThisMonth = shopRevenueThisMonth + courseRevenueThisMonth + liveClassRevenueThisMonth
    const totalRevenuePrevMonth = shopRevenuePrevMonth + courseRevenuePrevMonth + liveClassRevenuePrevMonth

    const analyticsStats: DashboardStat[] = [
      {
        label: 'Shop Revenue',
        value: `ETB ${Math.round(shopRevenue).toLocaleString()}`,
        change: formatPercentChange(shopRevenueThisMonth, shopRevenuePrevMonth),
        icon: '🛍️',
      },
      {
        label: 'Course Revenue',
        value: `ETB ${Math.round(courseRevenue).toLocaleString()}`,
        change: formatPercentChange(courseRevenueThisMonth, courseRevenuePrevMonth),
        icon: '💰',
      },
      {
        label: 'Live Class Revenue',
        value: `ETB ${Math.round(liveClassRevenue).toLocaleString()}`,
        change: formatPercentChange(liveClassRevenueThisMonth, liveClassRevenuePrevMonth),
        icon: '🎥',
      },
      {
        label: 'Total Users',
        value: allProfiles.filter((profile) => profile.role?.toLowerCase() !== 'admin').length.toLocaleString(),
        change: formatPercentChange(
          allProfiles.filter((profile) => profile.role?.toLowerCase() !== 'admin' && getMonthKey(profile.created_at) === currentMonthKey).length,
          allProfiles.filter((profile) => profile.role?.toLowerCase() !== 'admin' && getMonthKey(profile.created_at) === previousMonthKey).length
        ),
        icon: '👥',
      },
      {
        label: 'Total Enrollments',
        value: totalEnrollments.toLocaleString(),
        change: formatPercentChange(enrollmentsThisMonth, enrollmentsPrevMonth),
        icon: '📚',
      },
      {
        label: 'Completion Rate',
        value: `${completionRate}%`,
        change: formatPercentChange(completionsThisMonth, completionsPrevMonth),
        icon: '✅',
      },
    ]

    const dashboardStats: DashboardStat[] = [
      {
        label: 'Total Students',
        value: totalStudents.toLocaleString(),
        change: formatPercentChange(studentsThisMonth, studentsPrevMonth),
        icon: '👥',
      },
      {
        label: 'Active Courses',
        value: activeCourses.toLocaleString(),
        change: formatPercentChange(activeCoursesThisMonth, activeCoursesPrevMonth),
        icon: '📚',
      },
      {
        label: 'Total Revenue',
        value: `ETB ${Math.round(totalRevenue).toLocaleString()}`,
        change: formatPercentChange(totalRevenueThisMonth, totalRevenuePrevMonth),
        icon: '💵',
      },
      {
        label: 'Course Revenue',
        value: `ETB ${Math.round(courseRevenue).toLocaleString()}`,
        change: formatPercentChange(courseRevenueThisMonth, courseRevenuePrevMonth),
        icon: '💰',
      },
      {
        label: 'Shop Revenue',
        value: `ETB ${Math.round(shopRevenue).toLocaleString()}`,
        change: formatPercentChange(shopRevenueThisMonth, shopRevenuePrevMonth),
        icon: '🛍️',
      },
      {
        label: 'Live Class Revenue',
        value: `ETB ${Math.round(liveClassRevenue).toLocaleString()}`,
        change: formatPercentChange(liveClassRevenueThisMonth, liveClassRevenuePrevMonth),
        icon: '🎥',
      },
    ]

    const response: OverviewResponse = {
      dashboard: {
        stats: dashboardStats,
        enrollmentTrend: monthBuckets.map((month) => monthTrendMap.get(month.key)!),
        courseDistribution,
        recentActivity,
      },
      students: {
        stats: {
          totalStudents: studentCandidates.length,
          totalEnrollments,
          totalCompletions,
          completionRate,
        },
        students: studentRows,
      },
      analytics: {
        stats: analyticsStats,
        revenueByMonth: monthBuckets.map((month) => revenueTrendMap.get(month.key)!),
        userGrowth: monthBuckets.map((month) => growthTrendMap.get(month.key)!),
        coursePerformance,
        memberRoles: buildPercentDistribution(memberRoleCounts),
        paymentStatusDistribution: buildPercentDistribution(paymentStatusCounts),
      },
    }

    return NextResponse.json(response, { status: 200 })
  } catch (error: any) {
    console.error('Admin overview API error:', error)
    return NextResponse.json(
      { error: error?.message ?? 'Unable to load admin overview.' },
      { status: 500 }
    )
  }
}
