import { NextResponse } from 'next/server'
import { db, ensureSchemaSynced } from '@/db'
import { users, profiles } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { requireAdminRequest } from '@/lib/server/api-auth'

export const dynamic = 'force-dynamic'

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  await ensureSchemaSynced()
  const authResult = await requireAdminRequest(request)
  if (!authResult.ok) {
    return authResult.response
  }

  try {
    const studentId = String(params?.id || '').trim()
    if (!studentId) {
      return NextResponse.json({ error: 'Student ID is required.' }, { status: 400 })
    }

    if (studentId === authResult.context.userId) {
      return NextResponse.json(
        { error: 'You cannot delete your own active admin account.' },
        { status: 400 }
      )
    }

    const existingProfile = await db.query.profiles.findFirst({
      where: eq(profiles.id, studentId),
      columns: { id: true, role: true },
    })

    if (existingProfile?.role?.toLowerCase() === 'admin') {
      return NextResponse.json(
        { error: 'Admin accounts cannot be deleted from the students view.' },
        { status: 403 }
      )
    }

    const [deletedUser] = await db
      .delete(users)
      .where(eq(users.id, studentId))
      .returning({ id: users.id })

    if (!deletedUser) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 })
    }

    return NextResponse.json({ ok: true, id: deletedUser.id }, { status: 200 })
  } catch (error: any) {
    console.error('Admin delete student error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to delete student.' },
      { status: 500 }
    )
  }
}
