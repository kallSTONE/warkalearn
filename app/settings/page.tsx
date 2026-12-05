"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { Check, Laptop, Monitor, Moon, Palette, RotateCcw, Settings, Shield, Sun, User as UserIcon } from "lucide-react"

import { useSupabase } from "@/components/providers/supabase-provider"
import { useLanguage } from "@/components/providers/language-provider"
import TransitionLink from "@/components/transition-link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"

type ThemeOption = {
  id: string
  label: string
  description: string
  previewBg: string
  previewCard: string
  previewPrimary: string
  previewAccent: string
  icon: "sun" | "moon" | "palette"
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: "light",
    label: "Light",
    description: "Default crisp light theme for everyday reading.",
    previewBg: "#f5f8fb",
    previewCard: "#ffffff",
    previewPrimary: "#0c2b59",
    previewAccent: "#67b736",
    icon: "sun",
  },
  {
    id: "dark",
    label: "Dark",
    description: "Low-glare dark workspace for night sessions.",
    previewBg: "#020817",
    previewCard: "#0f172a",
    previewPrimary: "#f8fafc",
    previewAccent: "#1e293b",
    icon: "moon",
  },
  {
    id: "corporate",
    label: "Corporate",
    description: "Structured neutral contrast with classic brand accents.",
    previewBg: "#f5f8fb",
    previewCard: "#ffffff",
    previewPrimary: "#0c2b59",
    previewAccent: "#2094d9",
    icon: "palette",
  },
  {
    id: "sunrise",
    label: "Sunrise",
    description: "Bright sky-blue tones with vibrant green highlights.",
    previewBg: "#f4f9fc",
    previewCard: "#ffffff",
    previewPrimary: "#177ec0",
    previewAccent: "#6fc13e",
    icon: "sun",
  },
  {
    id: "ocean",
    label: "Ocean",
    description: "Cool coastal blue palette with balanced contrast.",
    previewBg: "#f3f8fc",
    previewCard: "#ffffff",
    previewPrimary: "#0f539e",
    previewAccent: "#56aa3b",
    icon: "palette",
  },
  {
    id: "darkred",
    label: "Deep Navy",
    description: "High-contrast deep slate theme with bright blue accents.",
    previewBg: "#101824",
    previewCard: "#172331",
    previewPrimary: "#3ba8ea",
    previewAccent: "#6bc445",
    icon: "moon",
  },
]

export default function SettingsPage() {
  const router = useRouter()
  const { user, loading } = useSupabase()
  const { theme, setTheme } = useTheme()
  const { t } = useLanguage()
  const { toast } = useToast()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login")
    }
  }, [loading, user, router])

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-base text-muted-foreground animate-pulse">
          {t("settings.loading", "Loading settings...")}
        </p>
      </div>
    )
  }

  if (!user) return null

  const role = (user.user_metadata?.role ?? "student").toLowerCase()
  const dashboardHref =
    role === "admin"
      ? "/admin/dashboard"
      : role === "reviewer"
        ? "/reviewer"
        : "/dashboard"

  const activeTheme = mounted ? theme || "light" : "light"

  const handleSelectTheme = (nextTheme: string, label: string) => {
    setTheme(nextTheme)
    if (typeof window !== "undefined") {
      localStorage.setItem(`theme_user_${user.id}`, nextTheme)
    }
    toast({
      title: t("settings.appearance.updatedTitle", "Appearance updated"),
      description: `${t("settings.appearance.updatedDesc", "Theme switched to")} ${label}.`,
    })
  }

  return (
    <div className="container max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold font-montserrat md:text-3xl">
            <Settings className="h-6 w-6 text-primary" />
            {t("settings.title", "Settings")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("settings.subtitle", "Manage your account preferences and appearance.")}
          </p>
        </div>

        <Button variant="outline" asChild>
          <TransitionLink href={dashboardHref}>
            {t("settings.backToDashboard", "Back to Dashboard")}
          </TransitionLink>
        </Button>
      </div>

      <Tabs defaultValue="appearance" className="space-y-6">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="appearance" className="flex items-center gap-2">
            <Palette className="h-4 w-4" />
            <span>{t("settings.tabs.appearance", "Appearance")}</span>
          </TabsTrigger>
          <TabsTrigger value="account" className="flex items-center gap-2">
            <UserIcon className="h-4 w-4" />
            <span>{t("settings.tabs.account", "Account")}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="space-y-6 mt-0">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Monitor className="h-5 w-5 text-primary" />
                  {t("settings.appearance.title", "Appearance")}
                </CardTitle>
                <CardDescription className="mt-1">
                  {t(
                    "settings.appearance.description",
                    "Choose the color theme for your account. New visitors start with the Light theme."
                  )}
                </CardDescription>
              </div>

              {mounted && activeTheme !== "light" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleSelectTheme("light", "Light")}
                  className="gap-2 self-start sm:self-auto"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t("settings.appearance.resetLight", "Reset to Light")}
                </Button>
              )}
            </CardHeader>

            <CardContent>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {THEME_OPTIONS.map((option) => {
                  const isSelected = activeTheme === option.id
                  const IconComponent =
                    option.icon === "sun" ? Sun : option.icon === "moon" ? Moon : Laptop

                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleSelectTheme(option.id, option.label)}
                      aria-pressed={isSelected}
                      className={cn(
                        "group relative flex flex-col rounded-xl border p-4 text-left transition-all hover:border-primary/60 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border bg-card"
                      )}
                    >
                      <div
                        className="mb-3 h-20 w-full overflow-hidden rounded-lg border p-2.5 flex flex-col justify-between"
                        style={{ backgroundColor: option.previewBg }}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className="h-2.5 w-14 rounded-full"
                            style={{ backgroundColor: option.previewPrimary }}
                          />
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: option.previewAccent }}
                          />
                        </div>
                        <div
                          className="h-8 w-full rounded-md border p-1.5 flex items-center gap-1.5"
                          style={{ backgroundColor: option.previewCard }}
                        >
                          <span
                            className="h-2 w-8 rounded-full opacity-80"
                            style={{ backgroundColor: option.previewPrimary }}
                          />
                          <span
                            className="h-2 w-5 rounded-full opacity-70"
                            style={{ backgroundColor: option.previewAccent }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-sm">
                          <IconComponent className="h-4 w-4 text-muted-foreground" />
                          <span>{option.label}</span>
                          {option.id === "light" && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              Default
                            </Badge>
                          )}
                        </div>
                        {isSelected && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {option.description}
                      </p>
                    </button>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="account" className="space-y-6 mt-0">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-primary" />
                {t("settings.account.title", "Account details")}
              </CardTitle>
              <CardDescription>
                {t("settings.account.description", "Your signed-in profile and role information.")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border bg-muted/20 p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("settings.account.name", "Full name")}
                  </p>
                  <p className="mt-1 font-medium">
                    {user.user_metadata?.full_name || "User"}
                  </p>
                </div>

                <div className="rounded-lg border bg-muted/20 p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("settings.account.email", "Email")}
                  </p>
                  <p className="mt-1 font-medium break-all">
                    {user.email || "—"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("settings.account.role", "Account role")}
                  </p>
                  <Badge variant="outline" className="mt-1 capitalize">
                    {role}
                  </Badge>
                </div>

                {role === "admin" && (
                  <Button variant="outline" size="sm" asChild>
                    <TransitionLink href="/admin/customization">
                      {t("settings.account.siteCustomization", "Site Customization")}
                    </TransitionLink>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
