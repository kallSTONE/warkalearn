import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { db } from '@/db'
import { users, profiles } from '@/db/schema'
import { eq } from 'drizzle-orm'

type AuthContext = {
    userId: string
    role: string | null
}

type AuthSuccess = {
    ok: true
    context: AuthContext
}

type AuthFailure = {
    ok: false
    response: NextResponse
}

export async function authenticateRequest(request?: Request): Promise<AuthSuccess | AuthFailure> {
    try {
        // 1. Check NextAuth session via cookies
        const session = await auth()

        if (session?.user?.id) {
            const userId = session.user.id
            const dbUser = await db.query.users.findFirst({
                where: eq(users.id, userId),
                columns: { id: true, name: true, image: true },
            })

            if (!dbUser) {
                return {
                    ok: false,
                    response: NextResponse.json(
                        { error: 'Your session is no longer valid. Please log out and sign in again.' },
                        { status: 401 }
                    ),
                }
            }

            let profile = await db.query.profiles.findFirst({
                where: eq(profiles.id, userId),
                columns: { id: true, role: true },
            })

            if (!profile) {
                await db
                    .insert(profiles)
                    .values({
                        id: userId,
                        fullName: dbUser.name ?? (session.user as any)?.fullName ?? null,
                        avatarUrl: dbUser.image ?? (session.user as any)?.avatarUrl ?? null,
                        role: 'student',
                    })
                    .onConflictDoNothing()

                profile = await db.query.profiles.findFirst({
                    where: eq(profiles.id, userId),
                    columns: { id: true, role: true },
                })
            }

            const role = profile?.role ?? ((session.user as any)?.role as string) ?? 'student'

            return {
                ok: true,
                context: {
                    userId,
                    role,
                },
            }
        }

        // 2. Fallback: If no session cookie, check database directly if userId is available or return 401
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Authentication required. Please sign in.' },
                { status: 401 }
            ),
        }
    } catch (error) {
        console.error('authenticateRequest error:', error)
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Failed to authenticate request.' },
                { status: 500 }
            ),
        }
    }
}

export async function requireAdminRequest(request?: Request): Promise<AuthSuccess | AuthFailure> {
    const authResult = await authenticateRequest(request)

    if (!authResult.ok) {
        return authResult
    }

    if ((authResult.context.role ?? '').toLowerCase() !== 'admin') {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Admin access required.' },
                { status: 403 }
            ),
        }
    }

    return authResult
}

export async function requireStudentRequest(
    request?: Request,
    message = 'Log in with your student account to learn or access resources.'
): Promise<AuthSuccess | AuthFailure> {
    const authResult = await authenticateRequest(request)

    if (!authResult.ok) {
        return authResult
    }

    if ((authResult.context.role ?? '').toLowerCase() !== 'student') {
        return {
            ok: false,
            response: NextResponse.json(
                { error: message },
                { status: 403 }
            ),
        }
    }

    return authResult
}
