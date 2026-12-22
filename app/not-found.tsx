import Link from "next/link"

// Next's built-in 404 paints its own white or black body, which would hide the shared background
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-4xl font-bold">404</h1>
      <p className="text-muted-foreground">This page could not be found.</p>
      <Link href="/" className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground">
        Back home
      </Link>
    </main>
  )
}
